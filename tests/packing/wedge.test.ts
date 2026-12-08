import { describe, expect, it } from "vitest";
import { applyNumberField, createGoods, validateGoodsListForCompute } from "@/lib/goods";
import { buildManualResult } from "@/lib/manual";
import { buildItems, runPackingJob } from "@/lib/packing/engine";
import { theoryCapacity } from "@/lib/packing/theory";
import type { ContainerSpec, Goods, PackedItem } from "@/lib/packing/types";
import { clearanceOverlap, computeWeightBalance, revalidateContainer, validateGoodsInput } from "@/lib/packing/validate";
import { isWedgeItem, itemCenterOfGravity, itemVolume, pointInPolygon, polygonIntersectionArea,
  polygonsOverlap, wedgeWorldPolygon2D } from "@/lib/packing/wedge";
import { deleteItem, ResultEditError, rotateItem } from "@/lib/resultEdit";
import { makeJob } from "./fixtures";

const spec = (l = 600, w = 400, h = 400, overrides: Partial<ContainerSpec> = {}): ContainerSpec =>
  ({ name: "Test", l, w, h, doorW: w, doorH: h, maxLoad: 100000, singleContainer: true, ...overrides });
const wedge = (partial: Partial<Goods> = {}): Goods => ({ ...createGoods(1), name: "Wedge", l: 600, w: 400, h: 400,
  weight: 10, qty: 2, shape: "triangle", ...partial });
const box = (partial: Partial<Goods> = {}): Goods => ({ ...createGoods(2), name: "Box", l: 600, w: 400, h: 100,
  weight: 10, qty: 1, ...partial });
const run = (goods: Goods[], container = spec()) => runPackingJob(makeJob(goods, container)).result;
const physical = (partial: Partial<PackedItem> = {}): PackedItem => ({ refId: 1, name: "Wedge", x: 0, y: 0, z: 0,
  L: 600, W: 400, H: 400, count: 1, weight: 10000, priority: 2, group: "", isPallet: false,
  shape: "trapezoid", h1: 400, h2: 100, wedgeAxis: "x", wedgeHeightAxis: "z", ...partial });

function assertSafe(result: ReturnType<typeof run>, count: number) {
  expect(result.containers.flatMap((c) => c.items).reduce((sum, item) => sum + item.count, 0) +
    result.unplaced.reduce((sum, item) => sum + item.count, 0)).toBe(count);
  expect(result.rejectedOrders ?? []).toEqual([]);
  for (const container of result.containers) expect(revalidateContainer(container, container.spec, container.gap ?? 0).errors).toEqual([]);
}

describe("wedge geometry", () => {
  it.each([0, 0.005, 2, 100])("computes volume, analytical centroid and seam for H2=%s", (h2) => {
    const a = physical({ h2, shape: h2 === 100 ? "trapezoid" : "triangle", pairId: "p" });
    const b = physical({ ...a, z: h2, wedgeFlip: true });
    if (!isWedgeItem(a) || !isWedgeItem(b)) throw new Error("Expected wedge fixture");
    const pa = wedgeWorldPolygon2D(a);
    const pb = wedgeWorldPolygon2D(b);
    expect(pa).toHaveLength(h2 === 0 ? 3 : 4);
    expect(pointInPolygon([10, 10], pa)).toBe(true);
    expect(polygonsOverlap(pa, pb)).toBe(false);
    expect(polygonIntersectionArea(pa, pb)).toBeCloseTo(0);
    expect(clearanceOverlap(a, b, 30)).toBe(false);
    expect(clearanceOverlap(a, { ...b, z: b.z - 1 }, 0)).toBe(true);
    expect(itemVolume(a)).toBe(600 * 400 * (400 + h2) / 2);
    const cg = itemCenterOfGravity(a);
    expect(cg.x).toBeCloseTo(600 * (400 + 2 * h2) / (3 * (400 + h2)));
    expect(cg.z).toBeCloseTo((400 ** 2 + 400 * h2 + h2 ** 2) / (3 * (400 + h2)));
    expect(computeWeightBalance({ items: [a, b] }, spec())?.cg).toEqual({ x: 300, y: 200, z: (400 + h2) / 2 });
  });

  it("honors clearance for a copied pair id with the wrong SKU or origin", () => {
    const a = physical({ pairId: "p" });
    const b = physical({ pairId: "p", wedgeFlip: true, z: 100 });
    expect(clearanceOverlap(a, b, 10)).toBe(false);
    expect(clearanceOverlap(a, { ...b, refId: 2 }, 10)).toBe(true);
    expect(clearanceOverlap(a, { ...b, x: 1 }, 10)).toBe(true);
  });

  it("clips support footprints and half-container mass, and detects collisions across different axes", () => {
    const triangle = physical({ shape: "triangle", h2: 0 });
    expect(computeWeightBalance({ items: [triangle] }, spec())?.innerWeight).toBe(7500);
    const shortBox = physical({ shape: undefined, x: 430, z: 250, L: 100, W: 400, H: 100 });
    expect(clearanceOverlap(triangle, shortBox, 0)).toBe(false);
    expect(clearanceOverlap(triangle, { ...shortBox, z: 60 }, 0)).toBe(true);
    const horizontal = physical({ wedgeHeightAxis: "y" });
    expect(clearanceOverlap(triangle, horizontal, 0)).toBe(true);
    expect(clearanceOverlap(horizontal, { ...shortBox, y: 350 }, 0)).toBe(false);
    const overhang = physical({ refId: 2, shape: undefined, z: 400, x: 450, y: 240, L: 100, W: 100, H: 100 });
    expect(revalidateContainer({ items: [horizontal, overhang] }, spec(600, 500, 500), 0).ok).toBe(false);
    const stacked = { ...horizontal, z: 400 };
    expect(revalidateContainer({ items: [horizontal, stacked] }, spec(600, 500, 800), 0).ok).toBe(true);
  });

  it("validates wedge heights in both input entry points without adding box fields", () => {
    expect(createGoods(5)).not.toHaveProperty("shape");
    const triangle = wedge();
    applyNumberField(triangle, "h2", 0.05, "cm");
    expect(triangle.h2).toBe(0.5);
    for (const validate of [validateGoodsInput, validateGoodsListForCompute]) {
      expect(() => validate([wedge()])).not.toThrow();
      expect(() => validate([wedge({ h2: 0.5 })])).not.toThrow();
      expect(() => validate([wedge({ shape: "trapezoid", h2: 0 })])).toThrow();
      expect(() => validate([wedge({ h2: 400 })])).toThrow();
      expect(() => validate([wedge({ h2: NaN })])).toThrow();
    }
  });
});

describe("wedge packing", () => {
  it("packs two triangles in one full carton envelope, across an undersized pair door, and in a locked equal-dimension orientation", () => {
    const triangle = run([wedge()]);
    expect(triangle.containers[0].loadRate).toBe(1);
    expect(triangle.containers[0].items.map(({ wedgeFlip, stackDepth, pairId }) => [wedgeFlip, stackDepth, pairId])).toEqual([[false, 1, "1:1"], [true, 2, "1:1"]]);
    assertSafe(triangle, 2);
    const trapezoid = run([wedge({ shape: "trapezoid", h2: 100 })], spec(600, 400, 500, { doorH: 400 }));
    expect(trapezoid.containers[0].items.map(({ z, H }) => [z, H])).toEqual([[0, 400], [100, 400]]);
    assertSafe(trapezoid, 2);
    const locked = run([wedge({ l: 400, orientation: "WLH" })], spec(400, 400));
    expect(locked.containers[0].items.every((item) => item.wedgeAxis === "y")).toBe(true);
    expect(() => rotateItem(locked, 0, 0)).toThrow(ResultEditError);
  });

  it("warns for steep upright mates and keeps shallow or single wedges quiet", () => {
    expect(run([wedge()]).containers[0].warnings).toContainEqual(expect.stringContaining("缠绕膜"));
    expect(run([wedge({ h: 200 })], spec()).containers[0].warnings).not.toContainEqual(expect.stringContaining("缠绕膜"));
    expect(run([wedge({ qty: 1 })]).containers[0].warnings).not.toContainEqual(expect.stringContaining("缠绕膜"));
  });

  it("uses each pallet cell's remaining headroom and validates the tail pallet", () => {
    const cargo = wedge({ shape: "trapezoid", l: 300, w: 200, h: 300, h2: 100, qty: 15, isPallet: true,
      palletL: 600, palletW: 400, palletH: 100, allowRotate: false });
    const limits = spec(1200, 400, 800, { maxLoad: 200000, strictStackLayers: true });
    expect(buildItems([cargo], limits).map(({ H, count }) => [H, count])).toEqual([[800, 12], [500, 3]]);
    assertSafe(run([cargo], limits), 15);
  });

  it("keeps pallet cartons upright and unrotated when rotation or rolling is forbidden", () => {
    const limits = spec(1000, 1000, 900);
    const base = { isPallet: true, palletL: 400, palletW: 600, palletH: 100, qty: 2 };
    for (const cargo of [wedge(base), wedge({ ...base, shape: "l_shaped", l2: 300, h2: 200 })]) {
      expect(buildItems([{ ...cargo }], limits)[0].wedgePallet?.cartons[0].wedgeAxis).toBe("y");
      expect(buildItems([{ ...cargo, allowRotate: false }], limits)).toEqual([]);
      expect(buildItems([{ ...cargo, doNotRoll: true }], limits)).toEqual([]);
    }
  });

  it("reads geometrically valid older slope pallets with no persisted seam identifiers", () => {
    const cargo = wedge({ shape: "trapezoid", h2: 100, isPallet: true, palletL: 600, palletW: 400, palletH: 100 });
    const limits = spec(600, 400, 600);
    const [pallet] = run([cargo], limits).containers[0].items;
    const old = { ...pallet, wedgePallet: { ...pallet.wedgePallet!, cartonAllowFlip: undefined,
      cartons: pallet.wedgePallet!.cartons.map((carton) => ({ ...carton, pairId: undefined })) } };
    expect(revalidateContainer({ items: [old] }, limits, 0).ok).toBe(true);
    old.wedgePallet.cartons[1].z += 1;
    expect(revalidateContainer({ items: [old] }, limits, 0).ok).toBe(false);
  });

  it("shares strict layer limits between theoretical, automatic and fixed wedge loads", () => {
    const limits = spec(1200, 400, 1400, { strictStackLayers: true });
    const cargo = wedge({ shape: "trapezoid", h2: 100, maxLayers: 3, qty: 8, orientation: "LWH" });
    const result = run([cargo], limits);
    expect(theoryCapacity(limits, 0, cargo)?.total).toBe(6);
    expect(run([{ ...cargo, qty: "" }], limits).autoFilled?.qty).toBe(6);
    expect(result.containers[0].items).toHaveLength(6);
    expect(result.unplaced).toHaveLength(2);
    assertSafe(result, 8);
  });

  it("uses the real HWL bottom face for single-carton theory and loading", () => {
    const cargo = wedge({ qty: 1, thisWayUp: false, orientation: "HWL" });
    const limits = spec(400, 400, 600, { strictStackLayers: true });
    const result = run([cargo], limits);
    expect(result.unplaced).toEqual([]);
    expect(result.containers[0].items[0]).toMatchObject({ L: 400, W: 400, H: 600, wedgeAxis: "z" });
    expect(theoryCapacity(limits, 0, cargo)?.total).toBe(1);
    expect(run([{ ...cargo, qty: "" }], limits).autoFilled?.qty).toBe(1);
  });

  it("uses available headroom for odd pieces and agrees with automatic quantity and theory", () => {
    const good = wedge({ shape: "trapezoid", h2: 100, qty: 3 });
    const container = spec(600, 400, 900);
    const result = run([good], container);
    expect(result.containers[0].items.map(({ z, stackable }) => [z, stackable])).toEqual([[0, false], [100, true], [500, false]]);
    expect(theoryCapacity(container, 0, good)?.total).toBe(3);
    expect(run([{ ...good, qty: "" }], container).autoFilled?.qty).toBe(3);
    assertSafe(result, 3);
  });

  it("retries unplaced pairs as singles and emits one record for each loose carton", () => {
    const good = wedge({ shape: "trapezoid", h2: 100, qty: 4 });
    const result = run([good], spec(1200, 400, 400));
    expect(result.containers[0].items).toHaveLength(2);
    expect(result.unplaced).toHaveLength(2);
    expect(result.unplaced.every((item) => item.H === 400 && item.h2 === 100 && item.shape === "trapezoid" && !item.pairId && item.count === 1)).toBe(true);
    assertSafe(result, 4);
  });

  it("uses spare payload for a single when the next pair is too heavy", () => {
    const container = spec(1800, 400, 500, { maxLoad: 30000 });
    const result = run([wedge({ qty: 4 })], container);
    expect(result.containers[0].items).toHaveLength(3);
    expect(result.unplaced).toHaveLength(1);
    assertSafe(result, 4);
  });

  it("pairs side-standing wedges, stacks by real footprints and rotates both around their joint center", () => {
    const container = spec(1000, 1000, 600);
    const good = wedge({ l: 600, w: 300, h: 500, h2: 100, shape: "trapezoid", qty: 4, thisWayUp: false, noStand: true });
    const result = run([{ ...good, orientation: "LHW" }], container);
    assertSafe(result, 4);
    expect(result.containers[0].items.map((item) => item.wedgeHeightAxis)).toEqual(["y", "y", "y", "y"]);
    const rotated = rotateItem(run([{ ...good, qty: 2 }], { ...container, h: 450, doorH: 450 }), 0, 0);
    expect(rotated.containers[0].items.map(({ wedgeAxis, wedgeHeightAxis, x }) => [wedgeAxis, wedgeHeightAxis, x])).toEqual([["y", "x", 100], ["y", "x", 0]]);
    assertSafe(rotated, 2);
  });

  it("respects pair permission, load limits and strict layer limits in mixed cargo", () => {
    const container = spec(600, 400, 500, { strictStackLayers: true });
    for (const overrides of [{ allowWedgePair: false }, { maxLayers: 1 }, { maxTopWeight: 9 }, { doNotRoll: true }, { doNotStack: true }]) {
      const result = run([wedge(overrides)], container);
      expect(result.containers[0].items).toHaveLength(1);
      expect(result.unplaced).toHaveLength(1);
      assertSafe(result, 2);
    }
    for (const maxLayers of [2, 3]) {
      const result = run([wedge({ maxLayers, maxTopWeight: 20 }), box({ priority: 3 })], container);
      expect(result.unplaced).toHaveLength(maxLayers === 2 ? 1 : 0);
      assertSafe(result, 3);
    }
    const insufficient = run([wedge({ maxTopWeight: 19 }), box({ priority: 3 })], container);
    expect(insufficient.unplaced).toHaveLength(1);
    assertSafe(insufficient, 3);
    const loose = run([wedge({ qty: 1 }), box({ priority: 3 })], container);
    expect(loose.unplaced).toHaveLength(1);
    assertSafe(loose, 2);
  });

  it("packs a fleet with physical volume bounds and preserves loose residual quantities", () => {
    const container = spec();
    const good = wedge({ qty: 5 });
    const job = makeJob([good], container);
    const result = runPackingJob({ ...job, fleet: [{ type: "Test", maxCount: 2, spec: container }] }).result;
    expect(result.containers).toHaveLength(2);
    expect(result.unplaced).toMatchObject([{ shape: "triangle", count: 1, H: 400 }]);
    assertSafe(result, 5);
  });

  it("constructs paired pallet cells, supports odd partial layers and counts tare and solid volume", () => {
    const good = wedge({ shape: "trapezoid", h2: 100, isPallet: true, palletL: 600, palletW: 400, palletH: 100,
      palletWeight: 5, palletMaxLoad: 30, qty: 3 });
    const container = spec(600, 400, 1100);
    const units = buildItems([{ ...good }], container);
    expect(units[0]).toMatchObject({ count: 3, H: 1000, goodsH: 900, weight: 35000, wedgePallet: { cartons: expect.arrayContaining([
      expect.objectContaining({ z: 100, wedgeFlip: false }), expect.objectContaining({ z: 200, wedgeFlip: true }),
      expect.objectContaining({ z: 600, wedgeFlip: false }),
    ]) } });
    const result = run([good], container);
    expect(result.containers[0].usedVol).toBe(600 * 400 * 100 + 3 * 600 * 400 * 250);
    expect(result.containers[0].weightBalance?.cg.z).toBeCloseTo((5000 * 50 + 20000 * 350 + 10000 * 740) / 35000);
    expect(theoryCapacity(container, 0, { ...good })).toMatchObject({ boxEquiv: 3, palletHmm: 1000 });
    assertSafe(result, 3);
  });

  it("estimates paired pallet headroom and limits each pallet by the container payload", () => {
    const good = wedge({ shape: "trapezoid", h2: 100, isPallet: true, palletL: 600, palletW: 400, palletH: 100,
      palletWeight: 5, qty: "" });
    expect(theoryCapacity(spec(600, 400, 1000), 0, { ...good })).toMatchObject({ boxEquiv: 3, palletHmm: 1000 });
    const container = spec(600, 400, 1100, { maxLoad: 25000 });
    expect(theoryCapacity(container, 0, { ...good })).toMatchObject({ boxEquiv: 2, palletHmm: 600 });
    expect(run([good], container).autoFilled?.qty).toBe(2);
  });
});

describe("manual wedge editing", () => {
  it("recognizes an inverted manual mate independent of row order and blocks orphaned top pieces", () => {
    const good = wedge({ shape: "trapezoid", h2: 100 });
    const container = spec(600, 400, 500);
    const row = { goodId: good.id, x: "0", y: "0", orient: "LWH" };
    const top = { ...row, key: 2, z: "100", wedgeFlip: true };
    const bottom = { ...row, key: 1, z: "0" };
    const built = buildManualResult(container, 0, [top, bottom], [good]);
    expect(built.rowErrors).toEqual([]);
    expect(buildManualResult(container, 0, [top], [good]).rowErrors).toHaveLength(1);
    expect(() => deleteItem(built.result, 0, 1)).toThrow(ResultEditError);
    const removed = deleteItem(built.result, 0, 0);
    expect(removed.containers[0].items[0]).not.toHaveProperty("pairId");
    expect(removed.unplaced[0]).toMatchObject({ wedgeFlip: true, shape: "trapezoid" });
  });

  it("rotates an upright pair together and keeps the seam aligned after each quarter turn", () => {
    let result = run([wedge({ shape: "trapezoid", h2: 100 })], spec(1000, 1000, 500, { balanceLength: true }));
    const baseline = result.containers[0].items.map(({ x, y, z, L, W, H }) => [x, y, z, L, W, H]);
    // Center the test pair so four quarter turns fit within the walls.
    const start = result.containers[0].items;
    for (const item of start) item.y = 300;
    for (let turn = 0; turn < 4; turn++) {
      result = rotateItem(result, 0, 1);
      assertSafe(result, 2);
    }
    expect(result.containers[0].items.map(({ x, y, z, L, W, H }) => [x, y, z, L, W, H])).toEqual(baseline.map((dims) => [dims[0], 300, ...dims.slice(2)]));
  });
});
