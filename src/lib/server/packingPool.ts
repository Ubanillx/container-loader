import "server-only";

import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { Worker } from "node:worker_threads";
import type { PackingJobOutput } from "@/lib/packing/engine";
import type { PackingJob } from "@/lib/packing/types";

export type PoolOutput = PackingJobOutput & { threadId: number; durationMs: number; usedWorker: boolean };
type WorkerReply = { taskId: number; threadId: number } & (
  { ok: true } & PackingJobOutput | { ok: false; error: string; code?: string }
);
type RunOptions = { timeoutMs?: number; signal?: AbortSignal };
type Task = {
  id: number;
  job: PackingJob;
  timeoutMs: number;
  resolve: (output: PoolOutput) => void;
  reject: (reason: unknown) => void;
  cleanup: () => void;
};
type Slot = { worker: Worker; active?: { task: Task; start: number; timer: ReturnType<typeof setTimeout> } };

function poolSize() {
  const configured = Number(process.env.PACKING_WORKER_CONCURRENCY?.trim() || NaN);
  return Number.isFinite(configured) ? Math.max(1, Math.min(16, Math.trunc(configured)))
    : Math.max(1, Math.min(4, os.availableParallelism?.() ?? os.cpus().length));
}

class PackingPool {
  readonly size = poolSize();
  readonly script = path.resolve(process.cwd(), "generated", "packing-worker.cjs");
  private readonly slots = new Set<Slot>();
  private readonly retiring = new Set<Promise<number>>();
  private readonly queue: Task[] = [];
  private nextId = 0;
  private closed = false;

  get stats() {
    return { size: this.size, workers: this.slots.size, busy: [...this.slots].filter((slot) => slot.active).length,
      queued: this.queue.length, usedWorker: existsSync(this.script) };
  }

  run(job: PackingJob, { timeoutMs = (job.timeBudgetMs || 20_000) + 5_000, signal }: RunOptions = {}): Promise<PoolOutput> {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(signal.reason);
      if (this.closed) return reject(new Error("Packing pool is shut down"));
      const abort = () => {
        const slot = [...this.slots].find((slot) => slot.active?.task === task);
        if (slot) this.retire(slot, signal?.reason);
        else {
          const index = this.queue.indexOf(task);
          if (index !== -1) this.queue.splice(index, 1);
          task.cleanup();
          reject(signal?.reason);
        }
      };
      const task: Task = { id: ++this.nextId, job, timeoutMs, resolve, reject,
        cleanup: () => signal?.removeEventListener("abort", abort) };
      signal?.addEventListener("abort", abort, { once: true });
      this.queue.push(task);
      this.dispatch();
    });
  }

  private createSlot(): Slot {
    const worker = new Worker(this.script);
    const slot: Slot = { worker };
    worker.on("message", (message: WorkerReply) => {
      const active = slot.active;
      if (!active || message.taskId !== active.task.id) return;
      this.clearActive(slot);
      if (message.ok) {
        const { result, goods, threadId } = message;
        active.task.resolve({ result, goods, threadId, durationMs: performance.now() - active.start, usedWorker: true });
      } else {
        const error = new Error(message.error) as Error & { code?: string };
        if (message.code !== undefined) error.code = message.code;
        active.task.reject(error);
      }
      this.dispatch();
    });
    worker.on("error", (error) => this.retire(slot, error));
    worker.on("exit", (code) => this.retire(slot, new Error(`Packing worker exited (${code})`)));
    this.slots.add(slot);
    return slot;
  }

  private clearActive(slot: Slot) {
    const active = slot.active;
    if (active) {
      clearTimeout(active.timer);
      active.task.cleanup();
      slot.active = undefined;
    }
    slot.worker.unref();
    return active;
  }

  private retire(slot: Slot, reason: unknown) {
    if (!this.slots.delete(slot)) return;
    this.clearActive(slot)?.task.reject(reason);
    // Keep a terminating worker in the capacity count until its thread exits.
    slot.worker.ref();
    const termination = slot.worker.terminate();
    this.retiring.add(termination);
    const done = () => {
      this.retiring.delete(termination);
      this.dispatch();
    };
    void termination.then(done, done);
  }

  private dispatch() {
    while (!this.closed && this.queue.length) {
      let slot = [...this.slots].find((slot) => !slot.active);
      if (!slot && this.slots.size + this.retiring.size >= this.size) return;
      const task = this.queue.shift()!;
      try {
        slot ??= this.createSlot();
        const workerSlot = slot;
        slot.worker.ref();
        slot.active = { task, start: performance.now(), timer: setTimeout(() => {
          this.retire(workerSlot, new Error(`装柜计算超时（${task.timeoutMs} ms）`));
        }, task.timeoutMs) };
        slot.worker.postMessage({ taskId: task.id, job: task.job });
      } catch (error) {
        if (slot?.active?.task === task) this.retire(slot, error);
        else {
          task.cleanup();
          task.reject(error);
        }
      }
    }
  }

  async shutdown() {
    this.closed = true;
    const error = new Error("Packing pool is shut down");
    for (const task of this.queue.splice(0)) {
      task.cleanup();
      task.reject(error);
    }
    for (const slot of this.slots) this.retire(slot, error);
    await Promise.allSettled(this.retiring);
  }
}

const host = globalThis as typeof globalThis & { containerLoaderPackingPool?: PackingPool };
const getPool = () => host.containerLoaderPackingPool ??= new PackingPool();

export async function runPackingInPool(job: PackingJob, options?: RunOptions): Promise<PoolOutput> {
  const pool = getPool();
  if (pool.stats.usedWorker || !process.env.VITEST) return pool.run(job, options);
  // Direct Vitest invocations can run before the npm lifecycle builds the worker.
  const { runPackingJob } = await import("@/lib/packing/engine");
  options?.signal?.throwIfAborted();
  const start = performance.now();
  return { ...runPackingJob(job), threadId: 0, durationMs: performance.now() - start, usedWorker: false };
}

export async function runPackingBatchInPool(jobs: PackingJob[], options?: { maxConcurrency?: number; timeoutMs?: number }) {
  const results: PromiseSettledResult<PoolOutput>[] = new Array(jobs.length);
  const { size, usedWorker } = getPackingPoolStats();
  const concurrency = Math.min(jobs.length, usedWorker ? Math.max(1, Math.min(size, options?.maxConcurrency ?? size)) : 1);
  let next = 0;
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (next < jobs.length) {
      const index = next++;
      try {
        results[index] = { status: "fulfilled", value: await runPackingInPool(jobs[index], { timeoutMs: options?.timeoutMs }) };
      } catch (reason) {
        results[index] = { status: "rejected", reason };
      }
    }
  }));
  return results;
}

export const getPackingPoolStats = () => getPool().stats;

export async function shutdownPackingPool() {
  const pool = host.containerLoaderPackingPool;
  await pool?.shutdown();
  if (host.containerLoaderPackingPool === pool) delete host.containerLoaderPackingPool;
}
