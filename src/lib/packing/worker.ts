/**
 * Worker 协议壳（对应旧版 Worker 底部 onmessage/ready）。
 * 只做消息收发；所有算法在 ./engine 中。不得访问 DOM（无 document）。
 */
import { PACKING_WORKER_VERSION } from "./constants";
import { runPackingJob } from "./engine";
import { reorderContainer } from "./reorderContainer";
import type { WorkerInMessage, WorkerOutMessage } from "./types";

interface WorkerScope {
  onmessage: ((event: MessageEvent<WorkerInMessage>) => void) | null;
  postMessage: (message: WorkerOutMessage) => void;
}

const scope = self as unknown as WorkerScope;

scope.onmessage = (event) => {
  try {
    if ("job" in event.data) {
      const result = reorderContainer(event.data);
      scope.postMessage({ type: "result", goods: event.data.job.goods, result });
      return;
    }
    const output = runPackingJob(event.data, (progress) => {
      scope.postMessage({ type: "progress", progress });
    });
    scope.postMessage({ type: "result", goods: output.goods, result: output.result });
  } catch (err) {
    const error = err as Error & { code?: string };
    scope.postMessage({
      type: "error",
      message: error.message,
      code: error.code || "PACKING_ERROR",
    });
  }
};

// 与旧版一致：脚本加载完成即宣告 ready，主线程校验版本后再投递 job
scope.postMessage({ type: "ready", version: PACKING_WORKER_VERSION });
