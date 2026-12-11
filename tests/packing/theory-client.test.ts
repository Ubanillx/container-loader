import { expect, it, vi } from "vitest";
import { requestTheoryCapacity, type TheoryResponse } from "@/lib/packing/theoryClient";
import { containerSpec, makeGood } from "./fixtures";

it("dispatches the small-carton capacity calculation off-thread and drops cancelled replies", () => {
  const worker = { postMessage: vi.fn(), terminate: vi.fn(), onmessage: null as ((event: { data: TheoryResponse }) => void) | null };
  vi.stubGlobal("Worker", vi.fn(function () { return worker; }));
  try {
    const good = makeGood({ l: 250, w: 200, h: 150 });
    const input = { spec: containerSpec("45HQ"), good, gap: 0, hasZones: false };
    const callback = vi.fn();
    const cancel = requestTheoryCapacity(input, callback);
    expect(worker.postMessage).toHaveBeenCalledWith(input);
    expect(callback).not.toHaveBeenCalled();
    const response = { result: null, good };
    worker.onmessage?.({ data: response });
    expect(callback).toHaveBeenCalledExactlyOnceWith(response);
    expect(worker.terminate).toHaveBeenCalledTimes(1);
    cancel();
    const cancelled = requestTheoryCapacity(input, callback);
    cancelled();
    worker.onmessage?.({ data: response });
    expect(callback).toHaveBeenCalledTimes(1);
    expect(worker.terminate).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
  }
});
