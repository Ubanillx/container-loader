/**
 * 新旧引擎等价性测试。
 * - 新引擎：直接 import runPackingJob（TS，本进程）
 * - oracle：tests/packing/legacy-worker/container-loader-worker.js（原始旧 Worker，
 *   经 worker_threads 垫片运行）
 * 断言 result 与 result.goods 深度相等；异常路径断言 message 与 code。
 * 不设字段白名单：结构化克隆两侧完全同构（worker 消息本身也是结构化克隆）。
 */
import { Worker } from "node:worker_threads";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { runPackingJob } from "@/lib/packing/engine";
import type { PackingJob, PackingResult } from "@/lib/packing/types";
import { fixtureScenarios, fuzzJobs } from "./fixtures";

const RUNNER = fileURLToPath(new URL("./legacy-worker/runner.js", import.meta.url));
const LEGACY_WORKER = fileURLToPath(new URL("./legacy-worker/container-loader-worker.js", import.meta.url));

interface OracleError {
  message?: string;
  code?: string;
}

interface OracleOutcome {
  result?: unknown;
  goods?: unknown;
  error?: OracleError;
  fatal?: string;
}

interface EngineOutcome {
  result?: unknown;
  goods?: unknown;
  error?: { message: string; code?: string };
}

function runOracle(job: PackingJob): Promise<OracleOutcome> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(RUNNER, { workerData: { script: LEGACY_WORKER, job } });
    const outcome: OracleOutcome = {};
    worker.on("message", (message: { __shim?: string; message?: { type?: string; result?: unknown; goods?: unknown; message?: string; code?: string }; error?: string }) => {
      if (message.__shim === "message" && message.message) {
        if (message.message.type === "result") {
          outcome.result = message.message.result;
          outcome.goods = message.message.goods;
        } else if (message.message.type === "error") {
          outcome.error = { message: message.message.message, code: message.message.code };
        }
      } else if (message.__shim === "fatal") {
        outcome.fatal = message.error;
      } else if (message.__shim === "done") {
        worker.terminate().then(() => resolve(outcome));
      }
    });
    worker.on("error", reject);
  });
}

function runEngine(job: PackingJob): EngineOutcome {
  try {
    const output = runPackingJob(job);
    // 与 Worker 消息一致：结构化克隆后再比较
    return { result: structuredClone(output.result), goods: structuredClone(output.goods) };
  } catch (err) {
    const error = err as Error & { code?: string };
    return { error: { message: error.message, code: error.code } };
  }
}

async function compare(job: PackingJob, label: string): Promise<PackingResult | null> {
  const oracle = await runOracle(job);
  const engine = runEngine(structuredClone(job));
  if (oracle.fatal) throw new Error(`${label}: oracle fatal: ${oracle.fatal}`);
  if (oracle.error || engine.error) {
    expect(engine.error?.message, `${label}: error message`).toBe(oracle.error?.message);
    // 真实 Worker 壳会把无 code 的异常归为 PACKING_ERROR；直接调 engine 时为 undefined
    expect(engine.error?.code ?? "PACKING_ERROR", `${label}: error code`).toBe(
      oracle.error?.code ?? "PACKING_ERROR"
    );
    return null;
  }
  expect(engine.result, `${label}: result`).toEqual(oracle.result);
  expect(engine.goods, `${label}: goods`).toEqual(oracle.goods);
  return oracle.result as PackingResult;
}

describe("parity: 固定场景", () => {
  for (const scenario of fixtureScenarios) {
    it(scenario.name, async () => {
      const result = await compare(scenario.job, scenario.name);
      if (result) {
        expect(result.budgetExhausted, `${scenario.name}: budgetExhausted`).toBe(false);
      }
    }, 120000);
  }
});

describe("parity: 种子随机 fuzz", () => {
  const cases = fuzzJobs(60);
  it("60 个固定种子随机任务", async () => {
    for (const scenario of cases) {
      await compare(scenario.job, scenario.name);
    }
  }, 600000);
});
