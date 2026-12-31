import { PACKING_WORKER_VERSION, WORKER_TIMEOUT_MS } from "./constants";
import type { Goods, PackingProgress, PackingResult, WorkerInMessage, WorkerOutMessage } from "./types";

export interface PackingClientCallbacks {
  onProgress?: (progress: PackingProgress) => void;
  onResult: (result: PackingResult, goods: Goods[]) => void;
  /** kind: timeout 不弹 alert（原版仅更新状态文案）；其余由调用方 alert */
  onError: (message: string, kind: "timeout" | "version" | "load" | "worker") => void;
}

export interface PackingHandle {
  cancel: () => void;
}

/**
 * 创建 Worker 并驱动一次计算（对应原版 ye() 的 Worker 生命周期部分）。
 * 版本不一致、加载失败、超时、error 消息都会走向 onError；cancel 静默终止。
 */
export function runPackingJob(job: WorkerInMessage, cb: PackingClientCallbacks): PackingHandle {
  let worker: Worker;
  try {
    worker = new Worker(new URL("./worker.ts", import.meta.url), {
      type: "module",
      name: "container-loader-worker",
    });
  } catch (e) {
    cb.onError(`后台计算启动失败，请刷新页面后重试：${(e as Error).message}`, "load");
    return { cancel: () => {} };
  }

  let finished = false;
  const watchdog = setTimeout(() => {
    if (finished) return;
    cleanup();
    cb.onError("计算超时", "timeout");
  }, WORKER_TIMEOUT_MS * ("loadPlan" in job && job.loadPlan ? Math.max(1, job.loadPlan.loads.length) : 1));

  function cleanup() {
    finished = true;
    clearTimeout(watchdog);
    worker.terminate();
  }

  worker.onerror = (e) => {
    e.preventDefault();
    if (finished) return;
    cleanup();
    cb.onError(`后台计算加载失败，请刷新后重试：${e.message}`, "load");
  };

  worker.onmessage = (ev: MessageEvent<WorkerOutMessage>) => {
    if (finished) return;
    const data = ev.data;
    if (data.type === "ready") {
      if (data.version !== PACKING_WORKER_VERSION) {
        cleanup();
        cb.onError("工具版本不一致，请强制刷新页面后重试", "version");
        return;
      }
      worker.postMessage(job);
      return;
    }
    if (data.type === "progress") {
      cb.onProgress?.(data.progress);
      return;
    }
    if (data.type === "error") {
      cleanup();
      cb.onError(data.message || "计算失败", "worker");
      return;
    }
    if (data.type === "result") {
      cleanup();
      cb.onResult(data.result, data.goods);
    }
  };

  return {
    cancel: () => {
      if (finished) return;
      cleanup();
    },
  };
}
