import { describe, expect, it } from "vitest";
import { buildItems, pack, runPackingJob } from "@/lib/packing/engine";
import { loaderSequence } from "@/lib/packing/loadingGuideRoute";
import { getPackingDeadline, revalidateContainer, setPackingDeadline } from "@/lib/packing/validate";
import type { Goods } from "@/lib/packing/types";
import { containerSpec, makeGood, makeJob } from "./fixtures";

const shapes = [{ shape: "triangle" }, { shape: "trapezoid", h2: 100 }, { shape: "l_shaped", l2: 250, h2: 250 }] as const;
const sample = (patch: Partial<Goods> = {}) => makeGood({ l: 500, w: 300, h: 500, qty: 1500, weight: 1, ...patch });
const fleetGoods = (weight = 1) => [...shapes, {}].map((shape, index) => sample({ id: index + 1, l: 350 + 20 * index, w: 270, h: 300,
  qty: 100, weight, ...shape, ...(index === 2 ? { l2: 195, h2: 150 } : {}) }));

describe("shape grid scale", () => {
  it.each([0, 10])("retains independently validated grid slots with %s mm clearance", (gap) => {
    const spec = containerSpec("40HQ", { singleContainer: true });
    for (const shape of shapes) {
      const good = sample(shape);
      const start = performance.now();
      const result = runPackingJob(makeJob([good], spec, { gap })).result;
      const ms = performance.now() - start;
      const [container] = result.containers;
      console.info(`${shape.shape} gap=${gap} ${ms.toFixed(1)} ms · ${container.items.length}/1500 · ${(container.loadRate * 100).toFixed(1)}%`);
      expect(ms).toBeLessThan(1000);
      expect(result.budgetExhausted).toBe(false);
      expect(container.items.length).toBeGreaterThan(850);
      expect(result.unplaced.length + container.items.length).toBe(1500);
      expect(revalidateContainer(container, spec, gap).errors).toEqual([]);
    }
  });

  it("fills the end of the trapezoid grid with 16 rotated cartons at 10 mm clearance", () => {
    const spec = containerSpec("40HQ", { singleContainer: true });
    const start = performance.now();
    const { result } = runPackingJob(makeJob([sample({ ...shapes[1], qty: "" })], spec, { gap: 10 }));
    console.info(`Trapezoid auto ${(performance.now() - start).toFixed(1)} ms · ${result.autoFilled?.qty} cartons`);
    expect(result.autoFilled?.qty).toBe(1360);
    const { items } = result.containers[0];
    expect(items.filter(item => item.x === 11740 && item.L === 300)).toHaveLength(16);
    expect(loaderSequence(items, spec)).toHaveLength(1360);
    expect(revalidateContainer(result.containers[0], spec, 10).ok).toBe(true);
    expect(result.unplaced).toHaveLength(0);
    expect(result.budgetExhausted).toBe(false);
  });

  it.each([0, 10])("keeps a two-container mixed-SKU incumbent with %s mm clearance", (gap) => {
    const spec = containerSpec("20GP", { singleContainer: true });
    const goods = fleetGoods(100);
    const job = makeJob(goods, spec, { gap });
    const mixedStart = performance.now();
    const mixed = runPackingJob(job).result;
    console.info(`Mixed 4-SKU 20GP gap=${gap} ${(performance.now() - mixedStart).toFixed(1)} ms · ${mixed.containers[0]?.items.length}/400`);
    const start = performance.now();
    const { result } = runPackingJob({ ...job, fleet: [{ type: "20GP", spec, maxCount: 2 }], fleetMaxTotal: 2 });
    const placed = result.containers.reduce((sum, container) => sum + container.items.length, 0);
    console.info(`Mixed fleet 2×20GP gap=${gap} ${(performance.now() - start).toFixed(1)} ms · ${placed}/400`);
    expect(result.containers).toHaveLength(2);
    expect(placed).toBe(400);
    expect(result.containers.every((container) => new Set(container.items.map(({ refId }) => refId)).size > 1)).toBe(true);
    expect(result.unplaced.length + placed).toBe(400);
    for (const container of result.containers) expect(revalidateContainer(container, spec, gap).errors).toEqual([]);
  });

  it("preserves a physically verified prefix when a mixed trial reaches its deadline", () => {
    const spec = containerSpec("20GP", { singleContainer: true });
    const items = buildItems(fleetGoods(), spec);
    const deadline = getPackingDeadline();
    const clock = Date.now;
    let ticks = 0;
    Date.now = () => 1000 + Math.floor(ticks++ / 24);
    setPackingDeadline(1008);
    try {
      const partial = pack(items, spec, 10, "bottom", true);
      expect(partial.budgetExhausted).toBe(true);
      expect(partial.containers[0]?.items.length).toBeGreaterThan(0);
      expect(partial.unplaced.length).toBeGreaterThan(0);
      setPackingDeadline(Infinity);
      expect(revalidateContainer(partial.containers[0], spec, 10).ok).toBe(true);
    } finally {
      Date.now = clock;
      setPackingDeadline(deadline);
    }
  });
});
