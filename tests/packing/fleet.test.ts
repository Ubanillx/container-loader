import { describe, expect, it, vi } from "vitest";
import { runPackingJob } from "@/lib/packing/engine";
import type { FleetOption } from "@/lib/packing/types";
import { containerSpec, makeGood, makeJob } from "./fixtures";

const option = (type: string, maxCount = 20, cost = 1): FleetOption => ({ type, spec: containerSpec(type), maxCount, cost });

describe("fleet packing", () => {
  it("leaves the legacy path unchanged when fleet is absent", () => {
    const job = makeJob([makeGood({ qty: 20 })], containerSpec("40HQ"));
    expect(runPackingJob({ ...job })).toEqual(runPackingJob(job));
  });

  it("loads two 40HQ containers", () => {
    const job = makeJob([makeGood({ l: 6000, w: 2300, h: 2500, qty: 4 })], containerSpec("40HQ"));
    const result = runPackingJob({ ...job, fleet: [option("20GP", 0), option("40HQ")] }).result;
    expect(result.fleetPlan).toEqual([{ type: "40HQ", count: 2 }]);
    expect(result.unplaced).toHaveLength(0);
  });

  it("chooses a lower-cost combination", () => {
    const job = makeJob([makeGood({ l: 5500, w: 2300, h: 2200, qty: 3 })], containerSpec("40HQ"));
    const result = runPackingJob({ ...job, fleet: [option("20GP", 20, 1), option("40HQ", 20, 1.5)] }).result;
    expect(result.fleetPlan).toEqual([{ type: "20GP", count: 1 }, { type: "40HQ", count: 1 }]);
    expect(result.fleetCost).toBe(2.5);
  });

  it("respects limits and retains unplaced cargo", () => {
    const job = makeJob([makeGood({ l: 6000, w: 2300, h: 2500, qty: 4 })], containerSpec("40HQ"));
    const result = runPackingJob({ ...job, fleet: [option("20GP", 0), option("40HQ", 1)] }).result;
    expect(result.containers).toHaveLength(1);
    expect(result.unplaced.reduce((sum, item) => sum + item.count, 0)).toBe(2);
  });

  it("reports cargo that cannot fit any type", () => {
    const job = makeJob([makeGood({ l: 30000, w: 30000, h: 30000, qty: 2 })], containerSpec("40HQ"));
    const result = runPackingJob({ ...job, fleet: [option("20GP"), option("40HQ")] }).result;
    expect(result.unplaced.reduce((sum, item) => sum + item.count, 0)).toBe(2);
  });

  it("places the automatic item only in the last container", () => {
    const job = makeJob([makeGood({ id: 1, l: 6000, w: 2300, h: 2500, qty: 3 }), makeGood({ id: 2, l: 2000, w: 1000, h: 1000, qty: "" })], containerSpec("40HQ"));
    const result = runPackingJob({ ...job, fleet: [option("20GP", 0), option("40HQ")] }).result;
    expect(result.autoFilled?.qty).toBeGreaterThan(0);
    expect(result.containers.slice(0, -1).flatMap((container) => container.items).some((item) => item.refId === 2)).toBe(false);
    expect(result.containers.at(-1)?.items.some((item) => item.refId === 2)).toBe(true);
  });

  it("returns the same result for the same input", () => {
    const job = makeJob([makeGood({ qty: 20 })], containerSpec("40HQ"));
    const fleet = [option("20GP"), option("40HQ")];
    expect(runPackingJob({ ...job, fleet })).toEqual(runPackingJob({ ...job, fleet }));
  });

  it("enforces the inventory of a single selected type", () => {
    const job = makeJob([makeGood({ l: 6000, w: 2300, h: 2500, qty: 4 })], containerSpec("40HQ"));
    const result = runPackingJob({ ...job, fleet: [option("40HQ", 1)] }).result;
    expect(result.containers).toHaveLength(1);
    expect(result.unplaced.reduce((sum, item) => sum + item.count, 0)).toBe(2);
  });

  it("enforces the total number across types", () => {
    const job = makeJob([makeGood({ l: 6000, w: 2300, h: 2500, qty: 4 })], containerSpec("40HQ"));
    const result = runPackingJob({ ...job, fleet: [option("20GP", 0), option("40HQ", 3)], fleetMaxTotal: 1 }).result;
    expect(result.containers).toHaveLength(1);
    expect(result.unplaced.reduce((sum, item) => sum + item.count, 0)).toBe(2);
  });

  it("applies the total limit to a separate automatic-cargo container", () => {
    const job = makeJob([
      makeGood({ id: 1, l: 12000, w: 2300, h: 2500, qty: 1 }),
      makeGood({ id: 2, l: 1000, w: 1000, h: 1000, qty: "" }),
    ], containerSpec("40HQ"));
    const result = runPackingJob({ ...job, fleet: [option("40HQ", 2)], fleetMaxTotal: 1 }).result;
    expect(result.containers).toHaveLength(1);
    expect(result.unplaced.some((item) => item.refId === 2)).toBe(true);
  });

  it("can open more than twenty containers when inventory permits", () => {
    const job = makeJob([makeGood({ l: 12000, w: 2300, h: 2500, qty: 21 })], containerSpec("40HQ"));
    const result = runPackingJob({ ...job, fleet: [option("40HQ", 21)] }).result;
    expect(result.containers).toHaveLength(21);
    expect(result.unplaced).toHaveLength(0);
  });

  it("loads automatic cargo after unplaceable fixed cargo", () => {
    const job = makeJob([
      makeGood({ id: 1, l: 30000, w: 2300, h: 2500, qty: 1 }),
      makeGood({ id: 2, l: 1000, w: 1000, h: 1000, qty: "" }),
    ], containerSpec("40HQ"));
    const result = runPackingJob({ ...job, fleet: [option("20GP", 0), option("40HQ", 1)] }).result;
    expect(result.containers).toHaveLength(1);
    expect(result.containers[0].items.some((item) => item.refId === 2)).toBe(true);
    expect(result.unplaced.some((item) => item.refId === 1)).toBe(true);
  });

  it("puts automatic cargo after fixed cargo that fits a different type", () => {
    const job = makeJob([
      makeGood({ id: 1, l: 12000, w: 2300, h: 2500, qty: 1 }),
      makeGood({ id: 2, l: 1000, w: 1000, h: 1000, qty: "" }),
    ], containerSpec("40HQ"));
    const result = runPackingJob({ ...job, fleet: [option("20GP", 1, 0), option("40HQ", 1)] }).result;
    expect(result.containers).toHaveLength(2);
    expect(result.containers[0].items.some((item) => item.refId === 1)).toBe(true);
    expect(result.containers[0].items.some((item) => item.refId === 2)).toBe(false);
    expect(result.containers[1].items.some((item) => item.refId === 2)).toBe(true);
  });

  it("reports an automatic pallet whose layout cannot be built", () => {
    const job = makeJob([makeGood({
      id: 1, qty: "", isPallet: true, l: 400, w: 300, h: 250,
      palletL: 100, palletW: 100, palletPerLayer: 1,
    })], containerSpec("40HQ"));
    const result = runPackingJob({ ...job, fleet: [option("20GP", 1), option("40HQ", 1)] }).result;
    expect(result.unplaced).toMatchObject([{ refId: 1, count: 1 }]);
    expect(result.autoFilled).toBeNull();
  });

  it("preserves the fixed pallet's remaining box count", () => {
    const pallet = makeGood({ id: 1, qty: 9, isPallet: true, l: 400, w: 300, h: 250, palletPerLayer: 1, palletLayers: 1 });
    const job = makeJob([pallet], containerSpec("40HQ"));
    const result = runPackingJob({ ...job, fleet: [option("40HQ", 0)] }).result;
    expect(result.containers).toHaveLength(0);
    expect(result.unplaced.reduce((sum, item) => sum + item.count, 0)).toBe(9);
  });

  it("applies each container's own weight limit", () => {
    const job = makeJob([makeGood({ l: 6000, w: 2300, h: 2500, weight: 200, qty: 2 })], containerSpec("40HQ"));
    const lightDuty: FleetOption = { type: "light-duty", maxCount: 1, spec: containerSpec("40HQ", { name: "light-duty", maxLoad: 100_000 }) };
    const heavyDuty: FleetOption = { type: "heavy-duty", maxCount: 1, spec: containerSpec("40HQ", { name: "heavy-duty", maxLoad: 400_000 }) };
    const result = runPackingJob({ ...job, fleet: [lightDuty, heavyDuty] }).result;
    expect(result.fleetPlan).toEqual([{ type: "heavy-duty", count: 1 }]);
    expect(result.unplaced).toHaveLength(0);
    expect(result.containers[0].usedWeight).toBeLessThanOrEqual(result.containers[0].spec.maxLoad);
  });

  it("uses the configured display name in the fleet plan", () => {
    const job = makeJob([makeGood({ qty: 1 })], containerSpec("40HQ"));
    const custom: FleetOption = { type: "custom-uuid", maxCount: 1, spec: containerSpec("40HQ", { name: "自定义高柜" }) };
    const result = runPackingJob({ ...job, fleet: [custom] }).result;
    expect(result.fleetPlan).toEqual([{ type: "自定义高柜", count: 1 }]);
  });

  it("tries the two-box cargo before a larger single box under a one-container cap", () => {
    const doubleBox: FleetOption = {
      type: "double", maxCount: 1,
      spec: { name: "双箱柜", l: 1800, w: 800, h: 700, doorW: 800, doorH: 700, maxLoad: 160_000 },
    };
    const longBox: FleetOption = {
      type: "long", maxCount: 1,
      spec: { name: "长件柜", l: 1500, w: 700, h: 600, doorW: 700, doorH: 600, maxLoad: 130_000 },
    };
    const job = makeJob([
      makeGood({ id: 1, name: "A", l: 900, w: 800, h: 700, weight: 80, qty: 2 }),
      makeGood({ id: 2, name: "B", l: 1500, w: 700, h: 600, weight: 130, qty: 1 }),
    ], doubleBox.spec);
    const limited = runPackingJob({ ...job, fleet: [doubleBox, longBox], fleetMaxTotal: 1 }).result;
    expect(limited.containers).toHaveLength(1);
    expect(limited.containers[0].spec.name).toBe("双箱柜");
    expect(limited.containers[0].items.filter((item) => item.refId === 1).reduce((sum, item) => sum + item.count, 0)).toBe(2);
    expect(limited.unplaced.reduce((sum, item) => sum + item.count, 0)).toBe(1);

    const unlimited = runPackingJob({ ...job, fleet: [doubleBox, longBox], fleetMaxTotal: 2 }).result;
    expect(unlimited.containers).toHaveLength(2);
    expect(unlimited.unplaced).toHaveLength(0);
    expect(unlimited.fleetPlan).toEqual([{ type: "双箱柜", count: 1 }, { type: "长件柜", count: 1 }]);
  });

  it("honors explicit unloading priority when comparing partial plans", () => {
    const job = makeJob([
      makeGood({ id: 1, name: "ordinary", l: 900, w: 800, h: 700, weight: 80, qty: 2, priority: 2 }),
      makeGood({ id: 2, name: "priority", l: 1500, w: 700, h: 600, weight: 130, qty: 1, priority: 1 }),
    ], { name: "双箱柜", l: 1800, w: 800, h: 700, doorW: 800, doorH: 700, maxLoad: 160_000 });
    const result = runPackingJob({ ...job, fleet: [{ type: "double", spec: job.spec, maxCount: 1 }], fleetMaxTotal: 1 }).result;
    expect(result.containers[0].items.some((item) => item.refId === 2)).toBe(true);
  });

  it("marks the result when the fleet time budget expires", () => {
    const job = makeJob([makeGood({ qty: 2 })], containerSpec("40HQ"), { timeBudgetMs: 100 });
    const clock = vi.spyOn(Date, "now");
    let tick = 0;
    clock.mockImplementation(() => tick++ * 150);
    try {
      const result = runPackingJob({ ...job, fleet: [option("40HQ", 1)] }).result;
      expect(result.fleetBudgetExhausted).toBe(true);
    } finally {
      clock.mockRestore();
    }
  });

  it("continues to another type after a local trial timeout", () => {
    const job = makeJob([makeGood({ qty: 1 })], containerSpec("40HQ"), { timeBudgetMs: 8000 });
    const clock = vi.spyOn(Date, "now");
    let calls = 0;
    clock.mockImplementation(() => ++calls <= 3 ? 0 : 3000);
    try {
      const result = runPackingJob({ ...job, fleet: [option("20GP", 1), option("40HQ", 1)] }).result;
      expect(result.fleetBudgetExhausted).toBe(true);
      expect(result.containers).toHaveLength(1);
      expect(result.unplaced).toHaveLength(0);
    } finally {
      clock.mockRestore();
    }
  });

  it("rejects a fleet without selected types", () => {
    const job = makeJob([makeGood({ qty: 1 })], containerSpec("40HQ"));
    expect(() => runPackingJob({ ...job, fleet: [] })).toThrow();
  });
});
