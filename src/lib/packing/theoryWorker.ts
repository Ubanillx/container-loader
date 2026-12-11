import { theoryCapacity } from "./theory";
import type { TheoryRequest, TheoryResponse } from "./theoryClient";
import { withPackingBudget } from "./validate";

self.onmessage = ({ data }: MessageEvent<TheoryRequest>) => {
  const { spec, gap, good, hasZones } = data;
  let response: TheoryResponse;
  try {
    response = { result: withPackingBudget(2000, () => theoryCapacity(spec, gap, good, hasZones)), good };
  } catch (error) {
    response = { error: (error as { code?: string }).code === "PACKING_TIMEOUT" ? "timeout" : "worker" };
  }
  self.postMessage(response);
};
