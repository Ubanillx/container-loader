import { describe, expect, it } from "vitest";
import { runPackingJob } from "@/lib/packing/engine";
import { loaderSequence } from "@/lib/packing/loadingGuideRoute";
import { theoryCapacity } from "@/lib/packing/theory";
import { revalidateContainer } from "@/lib/packing/validate";
import { containerSpec, makeGood, makeJob } from "./fixtures";

const spec = containerSpec("40HQ", { singleContainer: true, balanceLength: true });
const trapezoid = { shape: "trapezoid", l: 1490, w: 820, h: 550, h2: 270 } as const;
const cases = [
  { ...trapezoid, target: 132 },
  { shape: "trapezoid", l: 900, w: 530, h: 550, h2: 220, target: 342 },
  { shape: "l_shaped", l: 1000, w: 660, h: 560, h2: 280, l2: 500, target: 252 },
  { shape: "trapezoid", l: 1000, w: 580, h: 600, h2: 280, target: 284 },
  { shape: "l_shaped", l: 1000, w: 580, h: 590, h2: 295, l2: 500, target: 284 },
] as const;

describe("40HQ single-SKU layouts", () => {
  it("repairs an unsupported mixed floor even below the 40HQ door", () => {
    const good = makeGood({ shape: "trapezoid", l: 700, w: 720, h: 670, h2: 270,
      weight: 11.5, thisWayUp: false, allowWedgePair: true, qty: 0 });
    for (const type of ["40GP", "40HQ"] as const) {
      const limits = containerSpec(type, { balanceLength: true, singleContainer: true });
      const capacity = theoryCapacity(limits, 0, good)!.total;
      expect(capacity).toBeGreaterThanOrEqual(270);
      for (const qty of [0, 258, 270]) {
        const job = makeJob([{ ...good, qty }], limits, { order: "inside" });
        const { result } = runPackingJob({ ...job, palletCartonRules: true,
          fleet: [{ type, maxCount: 1, spec: limits }], fleetMaxTotal: 1 });
        if (!qty) expect(result.autoFilled?.qty).toBe(capacity);
        expect(result.unplaced).toHaveLength(0);
        expect(result.containers).toHaveLength(1);
        const [container] = result.containers;
        expect(revalidateContainer(container, limits, 0).errors).toEqual([]);
        expect(loaderSequence(container.items, limits)).toHaveLength(qty || capacity);
      }
    }
  });

  it("promotes a 181-carton layout after filling it past the 186-carton leader", () => {
    const good = makeGood({ shape: "trapezoid", l: 1140, w: 780, h: 570, h2: 200,
      weight: 11.5, thisWayUp: false, allowWedgePair: true, qty: 0 });
    const capacity = theoryCapacity(spec, 0, good)!.total;
    expect(capacity).toBeGreaterThanOrEqual(187);
    const { result } = runPackingJob({ ...makeJob([good], spec, { order: "inside" }), palletCartonRules: true });
    expect(result.autoFilled?.qty).toBe(capacity);
    expect(result.unplaced).toHaveLength(0);
    const [container] = result.containers;
    expect(revalidateContainer(container, spec, 0).errors).toEqual([]);
    expect(loaderSequence(container.items, spec)).toHaveLength(capacity);
  });

  for (const { target, ...dimensions } of cases) {
    it(`loads ${target} ${dimensions.shape} cartons with automatic and fixed quantities`, () => {
      const good = makeGood({ ...dimensions, weight: 20, qty: 0, allowWedgePair: true });
      const theory = theoryCapacity(spec, 0, good)!;
      expect(theory.total).toBeGreaterThanOrEqual(target);
      const job = { ...makeJob([good], spec, { order: "inside" }), palletCartonRules: true };
      for (const qty of [0, theory.total]) {
        const { result } = runPackingJob({ ...job, goods: [{ ...good, qty }] });
        if (!qty) expect(result.autoFilled?.qty).toBe(theory.total);
        expect(result.unplaced).toHaveLength(0);
        expect(result.containers).toHaveLength(1);
        const [container] = result.containers;
        expect(container.items).toHaveLength(theory.total);
        expect(container.usedWeight).toBe(theory.total * 20000);
        expect(revalidateContainer(container, spec, 0).errors).toEqual([]);
        expect(loaderSequence(container.items, spec)).toHaveLength(theory.total);
        if (target === 284) {
          expect(container.items.filter(item => !item.pairId)).toHaveLength(4);
          expect(container.items.filter(item => item.x >= 11000).every(item => item.z + item.H <= spec.doorH)).toBe(true);
        } else {
          expect(new Set(container.items.map(item => item.wedgeAxis))).toEqual(new Set(["x", "y"]));
        }
      }
    });
  }

  it("mixes a standing L-pair floor with two side floors in either order", () => {
    const good = makeGood({ shape: "l_shaped", l: 730, w: 690, h: 770, l2: 280, h2: 450,
      weight: 17, thisWayUp: false, allowWedgePair: true, qty: 0 });
    const job = { ...makeJob([good], spec, { order: "inside" }), palletCartonRules: true,
      fleet: [{ type: "40HQ", maxCount: 1, spec }], fleetMaxTotal: 1 };
    expect(theoryCapacity(spec, 0, good)?.total).toBe(222);
    const standingFloors = new Set<number>();
    for (const [qty, planIndex] of [[0, 0], [180, 0], [222, 0], [222, 1]]) {
      const { result } = runPackingJob({ ...job, goods: [{ ...good, qty }], planIndex, explicitPlanSelection: planIndex > 0 });
      if (!qty) expect(result.autoFilled?.qty).toBe(222);
      expect(result.unplaced).toHaveLength(0);
      expect(result.containers).toHaveLength(1);
      const [container] = result.containers;
      expect(container.usedWeight).toBe((qty || 222) * 17000);
      expect(revalidateContainer(container, spec, 0).errors).toEqual([]);
      expect(loaderSequence(container.items, spec)).toHaveLength(qty || 222);
      if (qty !== 222) continue;
      const standing = container.items.filter(item => item.wedgeAxis === "z");
      expect(standing).toHaveLength(102);
      standingFloors.add(Math.min(...standing.map(item => item.z)));
      expect(Math.max(...container.items.map(item => item.z + item.H))).toBe(2560);
    }
    expect(standingFloors).toEqual(new Set([0, 1380]));
  });

  it.each([600, 660])("fills the recessed side across mixed levels with standing disabled (L2=%i)", (l2) => {
    const limits = { ...spec, singleContainer: false };
    const good = makeGood({ shape: "l_shaped", l: 1200, w: 400, h: 500, l2, h2: 250,
      weight: 1, thisWayUp: false, noStand: true, allowWedgePair: true, qty: 0 });
    const job = { ...makeJob([good], limits, { order: "inside" }), palletCartonRules: true };
    const result = runPackingJob(job).result;
    expect(result.autoFilled?.qty).toBe(384);
    expect(result._plans?.[result._planSel!]).toMatchObject({ total: 384, loadable: true, recommended: true });
    expect(result._plans?.[1]).toMatchObject({ total: 382, loadable: true });
    expect(theoryCapacity(limits, 0, good)).toMatchObject({ total: 384, layerCounts: [60, 60, 60, 60, 74, 70] });
    const fixed = runPackingJob({ ...job, goods: [{ ...good, qty: 384 }] }).result;
    for (const trial of [result, fixed]) {
      expect(trial.unplaced).toHaveLength(0);
      expect(trial.containers).toHaveLength(1);
      const [container] = trial.containers;
      const top = container.items.filter(item => item.z + item.H > limits.doorH);
      const sideY = 2 * good.l - l2;
      const side = top.filter(item => item.y === sideY);
      expect(side).toHaveLength(12);
      const end = Math.max(...side.map(item => item.x + item.L));
      expect(end).toBeLessThanOrEqual(limits.l - good.l);
      const pair = container.items.filter(item => item.x === end && item.y === sideY && item.z >= 1600);
      expect(pair.map(item => item.z).sort()).toEqual([1600, 1850]);
      expect(pair[0].pairId).toBeTruthy();
      expect(pair[0].pairId).toBe(pair[1].pairId);
      expect(Math.max(...pair.map(item => item.z + item.H))).toBe(2350);
      expect(revalidateContainer(container, limits, 0).errors).toEqual([]);
      expect(loaderSequence(container.items, limits)).toHaveLength(384);
    }
  });

  it("uses a single carton in the side pocket when the payload cannot take another pair", () => {
    const limits = { ...spec, maxLoad: 383000 };
    const good = makeGood({ shape: "l_shaped", l: 1200, w: 400, h: 500, l2: 660, h2: 250,
      weight: 1, thisWayUp: false, noStand: true, allowWedgePair: true, qty: 0 });
    const { result } = runPackingJob({ ...makeJob([good], limits), palletCartonRules: true });
    const [container] = result.containers;
    expect(result.autoFilled?.qty).toBe(383);
    expect(container.usedWeight).toBe(limits.maxLoad);
    expect(container.items.filter(item => !item.pairId)).toMatchObject([{ y: 1740, z: 1600 }]);
    expect(revalidateContainer(container, limits, 0).ok).toBe(true);
    expect(loaderSequence(container.items, limits)).toHaveLength(383);
  });

  it("respects orientation locks, single-container fleet inventory and odd weight limits", () => {
    const good = makeGood({ ...trapezoid, qty: 0, weight: 20 });
    const job = { ...makeJob([good], spec), palletCartonRules: true };
    const locked = runPackingJob({ ...job, uniformOrientation: true }).result;
    expect(locked.autoFilled?.qty).toBe(96);
    expect(new Set(locked.containers[0].items.map(item => item.wedgeAxis)).size).toBe(1);
    const fleet = [{ type: "40HQ", maxCount: 1, spec }];
    const fixed = runPackingJob({ ...job, goods: [{ ...good, qty: 132 }], fleet, fleetMaxTotal: 1 }).result;
    expect(fixed.containers[0].items).toHaveLength(132);
    const limited = { ...spec, maxLoad: 131 * 20000 };
    const result = runPackingJob({ ...job, spec: limited }).result;
    expect(result.autoFilled?.qty).toBe(131);
    expect(result.containers[0].items.filter(item => !item.pairId)).toHaveLength(1);
    expect(revalidateContainer(result.containers[0], limited, 0).ok).toBe(true);
  });

  it("flags the blocked second level of a single column and auto-fills only the accessible pair", () => {
    const limits = { ...spec, l: 1500, w: 800, h: 2000, doorW: 800, doorH: 1000 };
    const good = makeGood({ shape: "l_shaped", l: 1000, w: 800, h: 1000, l2: 500, h2: 500, orientation: "LWH", qty: 0 });
    expect(theoryCapacity(limits, 0, good)).toMatchObject({ total: 4, loadable: false });
    const result = runPackingJob({ ...makeJob([good], limits), palletCartonRules: true }).result;
    expect(result.autoFilled?.qty).toBe(2);
    expect(loaderSequence(result.containers[0].items, limits)).toHaveLength(2);
  });

  it("also compares strips for one-height rectangular cartons", () => {
    const good = makeGood({ l: 1000, w: 660, h: 500, qty: 0 });
    expect(theoryCapacity(spec, 0, good)?.total).toBe(210);
    const result = runPackingJob({ ...makeJob([good], spec), palletCartonRules: true }).result;
    expect(result.autoFilled?.qty).toBe(210);
    expect(loaderSequence(result.containers[0].items, spec)).toHaveLength(210);
  });
});
