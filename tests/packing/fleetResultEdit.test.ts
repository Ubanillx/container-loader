import { describe, expect, it } from "vitest";
import { runPackingJob } from "@/lib/packing/engine";
import { deleteItem, rotateItem } from "@/lib/resultEdit";
import { containerSpec, makeGood, makeJob } from "./fixtures";

describe("editing a fleet result", () => {
  it("retains the actual container's dimensions, payload and capacity after a rotation or removal", () => {
    const small = containerSpec("20GP", { maxLoad: 5_000 });
    const large = containerSpec("40HQ");
    const job = makeJob([makeGood({ l: 500, w: 500, qty: 2, weight: 10 })], small);
    const { result } = runPackingJob({ ...job, fleet: [
      { type: small.name, spec: small, maxCount: 1 },
      { type: large.name, spec: large, maxCount: 1 },
    ] });
    const rotated = rotateItem(result, 0, 0);
    const edited = deleteItem(rotated, 0, 0);
    const container = edited.containers[0];
    expect(container.spec.name).toBe(large.name);
    expect(container.spec.maxLoad).toBe(large.maxLoad);
    expect(container.loadRate).toBeCloseTo(container.usedVol / (large.l * large.w * large.h), 12);
    expect(container.items).toHaveLength(1);
    expect(edited.unplaced).toHaveLength(1);
  });
});
