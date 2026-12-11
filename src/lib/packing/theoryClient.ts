import type { ContainerSpec, Goods, TheoryCapacityResult } from "./types";

export interface TheoryRequest { spec: ContainerSpec; gap: number; good: Goods; hasZones: boolean }
export type TheoryResponse = { result: TheoryCapacityResult | null; good: Goods } | { error: string };

export function requestTheoryCapacity(request: TheoryRequest, onResult: (response: TheoryResponse) => void): () => void {
  const worker = new Worker(new URL("./theoryWorker.ts", import.meta.url), { type: "module", name: "theory-capacity" });
  let active = true;
  const timeout = setTimeout(() => finish({ error: "timeout" }), 3000);
  function cancel() {
    if (!active) return;
    active = false;
    clearTimeout(timeout);
    worker.terminate();
  }
  function finish(response: TheoryResponse) {
    if (!active) return;
    cancel();
    onResult(response);
  }
  worker.onmessage = (event: MessageEvent<TheoryResponse>) => finish(event.data);
  worker.onerror = (event) => {
    event.preventDefault();
    finish({ error: "worker" });
  };
  try {
    worker.postMessage(request);
  } catch (error) {
    cancel();
    throw error;
  }
  return cancel;
}
