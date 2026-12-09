import { parentPort, threadId } from "node:worker_threads";
import { runPackingJob } from "@/lib/packing/engine";
import type { PackingJob } from "@/lib/packing/types";

if (!parentPort) throw new Error("Packing worker must run in a worker thread");
const port = parentPort;

port.on("message", ({ taskId, job }: { taskId: number; job: PackingJob }) => {
  try {
    const { result, goods } = runPackingJob(job);
    port.postMessage({ taskId, ok: true, result, goods, threadId });
  } catch (error) {
    const code = error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : undefined;
    port.postMessage({ taskId, ok: false, error: error instanceof Error ? error.message : String(error), code, threadId });
  }
});
