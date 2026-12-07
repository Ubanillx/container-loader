import { describe, expect, it } from "vitest";
import { hasPartialFleetCosts } from "@/lib/fleetConfig";
import { buildItems, pack, runPackingJob, validateContainer } from "@/lib/packing/engine";
import type { ContainerSpec, FleetOption, Goods, PackingJob, PackingResult } from "@/lib/packing/types";
import { containerSpec, makeGood, makeJob } from "./fixtures";

const option = (type: string, cost?: number, maxCount = 99): FleetOption => ({
  type, cost, maxCount, spec: containerSpec(type, { balanceLength: true }),
});
const standardRates = () => [option("20GP", 2000), option("40GP", 2500), option("40HQ", 2600)];
const runFleet = (goods: Goods[], fleet: FleetOption[], extra: Partial<PackingJob> = {}) =>
  runPackingJob({ ...makeJob(goods, fleet[0].spec, { order: "inside" }), fleet, ...extra }).result;
const verifyLayouts = (result: PackingResult) => {
  for (const container of result.containers) {
    const validation = validateContainer(container, container.spec, result.gap ?? 0);
    expect(validation.errors).toEqual([]);
    expect(validation.ok).toBe(true);
  }
};
const verifyFull = (result: PackingResult, containers: number, cost: number) => {
  expect(result.unplaced).toEqual([]);
  expect(result.containers).toHaveLength(containers);
  expect(result.fleetCost).toBe(cost);
  verifyLayouts(result);
};

const fullWidth = { h: 2000, w: 2200, allowRotate: false, doNotStack: true };
const denseAndBulkyGoods = () => [
  makeGood({ ...fullWidth, name: "A", l: 3540, weight: 600, qty: 1 }),
  makeGood({ ...fullWidth, name: "B", l: 2950, weight: 500, qty: 1 }),
  makeGood({ ...fullWidth, name: "C", l: 1770, weight: 10000, qty: 1 }),
  makeGood({ ...fullWidth, name: "D", l: 1180, weight: 9000, qty: 3 }),
];
const largeShipment = () => [
  makeGood({ l: 600, w: 400, h: 400, weight: 12, qty: 1200 }),
  makeGood({ l: 500, w: 500, h: 450, weight: 15, qty: 900 }),
  makeGood({ l: 800, w: 600, h: 500, weight: 25, qty: 500 }),
  makeGood({ l: 400, w: 300, h: 300, weight: 6, qty: 1500 }),
  makeGood({ l: 1000, w: 700, h: 600, weight: 40, qty: 250 }),
];

// Optional diagnostics for a reproducible acceptance run without adding timing assertions.
function measure(label: string, run: () => PackingResult) {
  const start = performance.now();
  const result = run();
  if (process.env.FLEET_COST_TIMINGS === "1") {
    console.info(label, JSON.stringify({
      ms: Number((performance.now() - start).toFixed(1)),
      containers: result.containers.length,
      plan: result.fleetPlan,
      cost: result.fleetCost,
      unplaced: result.unplaced.reduce((sum, item) => sum + item.count, 0),
      exhausted: result.fleetBudgetExhausted,
    }));
  }
  return result;
}

describe("fleet cost regressions", () => {
  it("keeps the 8000 pure-type baseline for a 110t shipment", () => {
    const result = measure("1 heavy", () => runFleet([makeGood({ l: 600, w: 400, h: 300, weight: 500, qty: 220 })], standardRates()));
    verifyFull(result, 4, 8000);
    expect(result.fleetPlan).toEqual([{ type: "20GP", count: 4 }]);
    expect(result.containers.reduce((sum, c) => sum + c.usedWeight, 0)).toBe(110_000_000);
  });

  it("does not raise the cost when three larger types are added", () => {
    const goods = [makeGood({ l: 2900, w: 2100, h: 2100, weight: 500, qty: 8, allowRotate: false, doNotStack: true })];
    const result = measure("2 optional types", () => runFleet(goods, [option("20GP", 100), option("40GP", 350), option("40HQ", 350), option("45HQ", 350)]));
    verifyFull(result, 4, 400);
    expect(result.fleetPlan).toEqual([{ type: "20GP", count: 4 }]);
  });

  it("pairs dense and bulky goods to load 38.1t in two 20GPs", () => {
    const result = measure("3 complementary cargo", () => runFleet(denseAndBulkyGoods(), [option("20GP", 100)]));
    verifyFull(result, 2, 200);
    expect(result.containers.map((c) => c.usedWeight).sort((a, b) => a - b)).toEqual([18_600_000, 19_500_000]);
  });

  it("recovers the single 20GP layout by trying the door order", () => {
    const goods = [[1140, 570, 1], [1710, 1140, 2], [2280, 1710, 1], [2850, 570, 2]]
      .map(([l, w, qty]) => makeGood({ l, w, qty, h: 1200, weight: 100, doNotStack: true }));
    const spec = containerSpec("20GP", { singleContainer: true, balanceLength: true });
    expect(pack(buildItems(goods, spec), spec, 0, "inside").unplaced.length).toBeGreaterThan(0);
    const result = measure("4 four orders", () => runFleet(goods, [option("20GP", 100)]));
    verifyFull(result, 1, 100);
  });

  it("finishes the 495.45 m³ shipment after the search budget expires", () => {
    const normal = measure("5a large default budget", () => runFleet(largeShipment(), standardRates(), { timeBudgetMs: 12000 }));
    expect(normal.unplaced).toEqual([]);
    expect(normal.containers.flatMap((c) => c.items).reduce((sum, item) => sum + item.count, 0)).toBe(4350);
    verifyLayouts(normal);
    const result = measure("5b large fallback", () => runFleet(largeShipment(), standardRates(), { timeBudgetMs: 100 }));
    expect(result.fleetBudgetExhausted).toBe(true);
    expect(result.warnings).toContain("柜队搜索已达到时间预算。");
    expect(result.unplaced).toEqual([]);
    expect(result.containers.flatMap((c) => c.items).reduce((sum, item) => sum + item.count, 0)).toBe(4350);
    verifyLayouts(result);
  }, 45_000);

  it("skips the incompatible cabinet for a 2400mm locked item and preserves other SKUs", () => {
    const high = makeGood({ l: 1000, w: 1200, h: 2400, qty: 1, orientation: "LWH" });
    const fleet = [option("20GP", 100), option("40HQ", 260)];
    const result = measure("6 locked orientation", () => runFleet([high], fleet));
    verifyFull(result, 1, 260);
    expect(result.fleetPlan).toEqual([{ type: "40HQ", count: 1 }]);
    expect(result.fleetBenchmark).toMatchObject({ minContainers: 1, minCost: 260, costComplete: true, hasExplicitCosts: true });
    const low = makeGood({ l: 1000, w: 1200, h: 1700, qty: 1 });
    const mixed = runFleet([high, low], fleet);
    verifyFull(mixed, 1, 260);
    expect(mixed.fleetBenchmark?.minCost).toBe(260);
    const narrowed = { ...fleet[0], spec: { ...fleet[0].spec, h: 2450 } };
    const partial = runFleet([high, low], [narrowed]);
    expect(partial.containers[0].items).toMatchObject([{ refId: low.id }]);
    expect(partial.unplaced).toMatchObject([{ refId: high.id, reasonCode: "exceeds_door" }]);
  });

  it("reports split groups, partial quotes, and an inventory-aware lower bound", () => {
    const goods = [makeGood({ ...fullWidth, l: 4000, weight: 18_000, qty: 1, group: " PO-01 " }),
      makeGood({ ...fullWidth, l: 4000, weight: 18_000, qty: 1, group: "PO-01" })];
    const fleet = [option("20GP"), option("40GP", 350)];
    expect(hasPartialFleetCosts(fleet)).toBe(true);
    expect(hasPartialFleetCosts([option("20GP", 0), option("40GP", 350)])).toBe(false);
    const result = measure("7 warnings and lower bound", () => runFleet(goods, fleet));
    verifyFull(result, 2, 2);
    expect(result.fleetBenchmark).toEqual({ minContainers: 2, minCost: 2, costComplete: false, hasExplicitCosts: true });
    expect(result.warnings).toContain("同组货物「PO-01」分布在不同货柜（柜 1、柜 2）");
    expect(result.warnings).toContain("部分柜型未报价。请补齐全部运价，或全部留空以按柜数比较。");
    expect(runFleet(goods, fleet, { lang: "en" }).warnings).toContain("Cargo group “PO-01” spans multiple containers (Cntr 1, Cntr 2).");
    expect(runFleet(goods, fleet, { lang: "ja" }).warnings.some((warning) => warning.includes("一部のコンテナタイプに運賃がありません"))).toBe(true);
    expect(result.containers.every((c) => c.fleetUnitCost === undefined)).toBe(true);
    const priced = runFleet(goods, [option("20GP", 100, 1), option("40GP", 350)]);
    expect(priced.fleetBenchmark?.minCost).toBe(450);
    verifyFull(priced, 2, 450);
    expect(priced.containers.map((c) => c.fleetUnitCost).sort()).toEqual([100, 350]);
    const capped = runFleet([makeGood({ ...fullWidth, l: 3900, qty: 2, weight: 100 })],
      [option("20GP", 100), option("40GP", 350)], { fleetMaxTotal: 1 });
    verifyFull(capped, 1, 350);
    expect(capped.fleetBenchmark?.minCost).toBeGreaterThan(100);
  });

  it("enforces lower-box stack limits and reserves 150mm only when requested", () => {
    const spec: ContainerSpec = { name: "stack", l: 1000, w: 1000, h: 2000, doorW: 1000, doorH: 2000, maxLoad: 10_000_000, singleContainer: true };
    const cargo = [makeGood({ l: 1000, w: 1000, h: 500, weight: 10, qty: 2, maxLayers: 2 }),
      makeGood({ l: 1000, w: 1000, h: 500, weight: 0, qty: 2 })];
    const job = makeJob(cargo, spec);
    const legacy = runPackingJob(job).result;
    expect(legacy.containers[0].items).toHaveLength(4);
    expect(runPackingJob({ ...job, topGap: 0, strictStackLayers: false }).result).toEqual(legacy);
    expect(runPackingJob({ ...job, spec: { ...spec, topGap: 0, strictStackLayers: false } }).result).toEqual(legacy);
    expect(legacy.fleetBenchmark).toBeUndefined();
    const strict = measure("8a strict stack", () => runPackingJob({ ...job, strictStackLayers: true }).result);
    expect(strict.containers[0].items).toHaveLength(2);
    expect(strict.unplaced).toHaveLength(2);
    expect(validateContainer(legacy.containers[0], { ...spec, strictStackLayers: true }, 0).ok).toBe(false);
    verifyLayouts(strict);
    const clearance = measure("8b top clearance", () => runPackingJob({ ...job, topGap: 150 }).result);
    expect(clearance.containers[0].items).toHaveLength(3);
    expect(clearance.unplaced).toHaveLength(1);
    expect(validateContainer(legacy.containers[0], { ...spec, topGap: 150 }, 0).ok).toBe(false);
    verifyLayouts(clearance);

    const flat = makeGood({ h: 500, l: 1000, w: 1000, qty: 4 });
    const grid = runPackingJob({ ...job, goods: [flat], topGap: 150 }).result;
    expect(grid.containers[0].items).toHaveLength(3);
    verifyLayouts(grid);
    const pallet = makeGood({ isPallet: true, palletL: 1200, palletW: 1000, palletH: 150, h: 600,
      l: 400, w: 300, palletPerLayer: 1, palletLayers: 3, qty: 3 });
    const palletSpec = { ...spec, l: 1200, h: 2050, doorH: 2050 };
    expect(buildItems([{ ...pallet }], palletSpec).map((item) => item.count)).toEqual([3]);
    expect(buildItems([{ ...pallet }], { ...palletSpec, topGap: 150 }).map((item) => item.count)).toEqual([2, 1]);
    expect(buildItems([{ ...pallet }], { ...palletSpec, topGap: 2100 })).toEqual([]);
  });
});
