import { describe, expect, it } from "vitest";
import { applyNumberField, createGoods, validateGoodsListForCompute } from "@/lib/goods";
import { buildManualResult } from "@/lib/manual";
import { buildItems, runPackingJob } from "@/lib/packing/engine";
import { theoryCapacity } from "@/lib/packing/theory";
import type { ContainerSpec, Goods, PackedItem } from "@/lib/packing/types";
import { clearanceOverlap, revalidateContainer, validateGoodsInput } from "@/lib/packing/validate";
import { contactFaces, contactPolygons, fractionBefore, isWedgeItem, itemCenterOfGravity, itemSubBoxes, itemVolume, matchingLShapeMate,
  pointInsideItem, polygonArea, prismsOverlap, wedgeLocalPolygon2D } from "@/lib/packing/wedge";
import { wedgeOrientations } from "@/lib/packing/wedgePacking";
import { deleteItem, rotateItem } from "@/lib/resultEdit";
import { makeGood, makeJob } from "./fixtures";

const good = (patch: Partial<Goods> = {}) => makeGood({ id: 1, name: "L-carton", shape: "l_shaped", l: 1000, l2: 500,
  w: 800, h: 1000, h2: 500, qty: 2, ...patch });
const spec = (l: number, w: number, h: number, patch: Partial<ContainerSpec> = {}): ContainerSpec =>
  ({ name: "Test", l, w, h, doorW: w, doorH: h, maxLoad: 100000, singleContainer: true, ...patch });
const pack = (goods: Goods[], container: ContainerSpec) => runPackingJob(makeJob(goods, container)).result;
const placed = (patch: Partial<PackedItem> = {}): PackedItem => ({ refId: 1, name: "L-carton", shape: "l_shaped", x: 0, y: 0, z: 0,
  L: 1000, W: 800, H: 1000, l1: 1000, l2: 500, h1: 1000, h2: 500, wedgeAxis: "x", wedgeHeightAxis: "z",
  count: 1, weight: 10000, priority: 2, group: "", isPallet: false, ...patch });

function expectSafe(result: ReturnType<typeof pack>, total: number) {
  const loaded = result.containers.flatMap((container) => container.items);
  expect(loaded.reduce((sum, item) => sum + item.count, 0) + result.unplaced.reduce((sum, item) => sum + item.count, 0)).toBe(total);
  expect(result.rejectedOrders ?? []).toEqual([]);
  for (const container of result.containers) expect(revalidateContainer(container, container.spec, container.gap ?? 0).errors).toEqual([]);
}

describe("L shaped carton geometry and support", () => {
  it("uses two solids for volume, centroid, mass splits and the shared interior face", () => {
    const item = placed();
    if (!isWedgeItem(item)) throw new Error("Missing profile");
    expect(itemSubBoxes(item)).toEqual([
      { x: 0, y: 0, z: 0, L: 500, W: 800, H: 1000 }, { x: 500, y: 0, z: 0, L: 500, W: 800, H: 500 },
    ]);
    expect(itemVolume(item)).toBe(600e6);
    expect(itemCenterOfGravity(item)).toEqual({ x: 1250 / 3, y: 400, z: 1250 / 3 });
    expect(fractionBefore(item, "x", 500)).toBeCloseTo(2 / 3);
    expect(fractionBefore(item, "y", 200)).toBe(0.25);
    expect(fractionBefore(item, "z", 250)).toBeCloseTo(1 / 3);
    expect(pointInsideItem(item, { x: 500, y: 400, z: 200 })).toBe(true);
    expect(pointInsideItem(item, { x: 500, y: 400, z: 700 })).toBe(false);
    expect(wedgeLocalPolygon2D(item)).toEqual([[0, 0], [1000, 0], [1000, 500], [500, 500], [500, 1000], [0, 1000]]);
    for (const wedgeFlip of [false, true]) for (const wedgeSlopeReversed of [false, true]) for (const wedgeHeightReversed of [false, true]) {
      const transformed = { ...item, wedgeFlip, wedgeSlopeReversed, wedgeHeightReversed };
      const polygon = wedgeLocalPolygon2D(transformed);
      const signed = polygon.reduce((sum, [x, y], i) => {
        const [nextX, nextY] = polygon[(i + 1) % polygon.length];
        return sum + x * nextY - y * nextX;
      }, 0);
      expect(signed / 2).toBe(750000);
      expect(itemVolume(transformed)).toBe(600e6);
    }
  });

  it("seats cargo on the ledge and rejects a floating box, penetration and insufficient gap", () => {
    const base = placed();
    const loose = placed({ refId: 2, shape: undefined, L: 100, W: 100, H: 100, x: 500, y: 100, z: 500 });
    expect(clearanceOverlap(base, loose, 0)).toBe(false);
    expect(clearanceOverlap(base, loose, 10)).toBe(true);
    expect(clearanceOverlap(base, { ...loose, x: 490 }, 0)).toBe(true);
    expect(clearanceOverlap(base, { ...loose, z: 499 }, 0)).toBe(true);
    expect(revalidateContainer({ items: [loose, base] }, spec(1100, 900, 1100), 0).items[0].stackDepth).toBe(2);
    expect(revalidateContainer({ items: [{ ...loose, z: 501 }, base] }, spec(1100, 900, 1100), 0).ok).toBe(false);
    expect(contactPolygons(base, false)).toEqual([[[0, 0], [1000, 0], [1000, 800], [0, 800]]]);
    expect(contactFaces(base, true).map(({ z, polygon }) => [z, polygonArea(polygon)])).toEqual([[1000, 400000], [500, 400000]]);
    const side = placed({ W: 1000, H: 800, wedgeHeightAxis: "y" });
    expect(contactPolygons(side, false)).toHaveLength(2);
    expect(contactPolygons(side, false).reduce((sum, polygon) => sum + polygonArea(polygon), 0)).toBe(750000);
    expect(revalidateContainer({ items: [side, { ...side, z: 800 }] }, spec(1000, 1000, 1600), 0).ok).toBe(true);
  });

  it("rejects the combined eccentric load on a floor-seated inverted L carton", () => {
    const base = placed({ W: 400, l2: 400, h2: 600, wedgeFlip: true });
    const top = placed({ refId: 2, shape: undefined, L: 200, W: 400, H: 100, z: 1000, weight: 100000 });
    const limits = spec(1000, 400, 1100, { maxLoad: 120000 });
    const checked = revalidateContainer({ items: [top, base] }, limits, 0);
    expect(checked.errors).toEqual([expect.stringContaining("合重心")]);
    const rows = [
      { key: 1, goodId: 1, orient: "LWH", x: "0", y: "0", z: "0", wedgeFlip: true },
      { key: 2, goodId: 2, orient: "LWH", x: "0", y: "0", z: "1000" },
    ];
    const cargo = [good({ w: 400, l2: 400, h2: 600 }), makeGood({ id: 2, l: 200, w: 400, h: 100, weight: 100 })];
    expect(buildManualResult(limits, 0, rows, cargo).rowErrors).toEqual([expect.objectContaining({ row: 1, message: expect.stringContaining("合重心") })]);
    expect(revalidateContainer({ items: [{ ...top, x: 600 }, base] }, limits, 0).ok).toBe(true);
  });

  it("transmits 3.75 kg through the recessed support, independent of box-bottom order", () => {
    const base = placed({ W: 400, l2: 400, h2: 100, wedgeFlip: true });
    const bottom = placed({ refId: 2, shape: undefined, L: 400, W: 400, H: 50, weight: 1000 });
    const top = { ...bottom, refId: 3, z: 50, maxTopWeight: 1000 };
    const limits = spec(1000, 400, 1000);
    const checked = revalidateContainer({ items: [base, top, bottom] }, limits, 0);
    expect(checked.errors).toEqual([expect.stringContaining("累计上层承重")]);
    expect(checked.items.map(({ stackDepth }) => stackDepth)).toEqual([3, 2, 1]);
    expect(checked.items[1].loadAbove).toBeCloseTo(3750);
    expect(checked.items[2].loadAbove).toBeCloseTo(4750);
    const rows = [base, top, bottom].map((item, i) => ({ key: i, goodId: item.refId, orient: "LWH", x: "0", y: "0",
      z: String(item.z), wedgeFlip: item.wedgeFlip }));
    const cargo = [good({ w: 400, l2: 400, h2: 100 }), makeGood({ id: 2, l: 400, w: 400, h: 50, weight: 1 }),
      makeGood({ id: 3, l: 400, w: 400, h: 50, weight: 1, maxTopWeight: 1 })];
    expect(buildManualResult(limits, 0, rows, cargo).rowErrors).toEqual([expect.objectContaining({ row: 2, message: expect.stringContaining("承重") })]);
  });

  it("rejects the 2% ledge contact even when both bottom faces touch its mate", () => {
    const base = placed({ W: 400, l2: 990, h2: 500, pairId: "p" });
    const flip = { ...base, z: 500, wedgeFlip: true };
    const result = revalidateContainer({ items: [base, flip] }, spec(1000, 400, 1500), 0);
    expect(result.errors).toEqual([expect.stringContaining("支撑不足")]);
  });

  it("requires finite positive cutouts strictly within the outer dimensions", () => {
    for (const validate of [validateGoodsInput, validateGoodsListForCompute]) {
      expect(() => validate([good()])).not.toThrow();
      for (const value of [undefined, 0, -10, 1000, 1200, NaN, Infinity]) {
        expect(() => validate([good({ l2: value })])).toThrow();
        expect(() => validate([good({ h2: value })])).toThrow();
      }
    }
    const carton = good();
    applyNumberField(carton, "l2", 40.05, "cm");
    expect(carton.l2).toBeCloseTo(400.5);
    const box = createGoods(2);
    applyNumberField(box, "l2", 50, "cm");
    expect(box).not.toHaveProperty("l2");
  });

  it("waives horizontal clearance only for matching mates and still rejects penetration", () => {
    const base = placed({ x: 20, y: 20, pairId: "pair" });
    const flip = { ...base, x: 520, wedgeFlip: true };
    expect(prismsOverlap(base, flip, 20)).toBe(false);
    expect(clearanceOverlap(base, flip, 20)).toBe(false);
    expect(prismsOverlap(base, { ...flip, pairId: undefined }, 20)).toBe(true);
    expect(clearanceOverlap(base, { ...flip, x: 519 }, 0)).toBe(true);
    expect(revalidateContainer({ items: [flip, base] }, spec(1540, 840, 1000), 20).ok).toBe(true);
  });
});

describe("L shaped carton packing", () => {
  it.each(["WHL", "HWL"] as const)("recognizes standing %s mates and checks both contact faces", (orientation) => {
    const cargo = good({ orientation, l: 730, w: 690, h: 770, l2: 280, h2: 450, thisWayUp: false, weight: 17 });
    const [length, width] = orientation === "WHL" ? [690, 770] : [770, 690];
    const limits = spec(length, width, 1180, { strictStackLayers: true });
    const result = pack([cargo], limits);
    expectSafe(result, 2);
    const [base, mate] = result.containers[0].items;
    expect(base).toMatchObject({ z: 0, stackDepth: 1, loadAbove: 17000 });
    expect(mate).toMatchObject({ z: 450, stackDepth: 2, wedgeFlip: true });
    expect(matchingLShapeMate(base, mate)).toBe(true);
    expect(matchingLShapeMate(base, { ...mate, z: 451 })).toBe(false);
    expect(matchingLShapeMate(base, { ...mate, pairId: undefined })).toBe(false);
    // Raising the cutout to 470 leaves only 600/770 supported, below 80%.
    for (const restriction of [{ h2: 470 }, { doNotStack: true }, { maxLayers: 1 },
      { maxTopWeight: 16.9 }, { allowWedgePair: false }]) {
      expect(wedgeOrientations({ ...cargo, ...restriction }, true)).toEqual([]);
    }
  });

  it.each([[1000, 800, 1500, 0, 500], [1500, 800, 1000, 500, 0]])("fills a %s×%s×%s envelope across a single-carton door", (l, w, h, x, z) => {
    const limits = spec(l, w, h, { doorH: 1000, strictStackLayers: true });
    const carton = good({ orientation: "LWH" });
    const result = pack([carton], limits);
    const container = result.containers[0];
    expect(container.loadRate).toBe(1);
    expect(container.items[1]).toMatchObject({ x, z, wedgeFlip: true, stackDepth: 2, l1: 1000, l2: 500 });
    expect(container.items[0].loadAbove).toBeCloseTo(z === 0 ? 10000 / 3 : 10000);
    expect(matchingLShapeMate(...container.items as [PackedItem, PackedItem])).toBe(true);
    expect(theoryCapacity(limits, 0, carton)?.total).toBe(2);
    expect(pack([{ ...carton, qty: "" }], limits).autoFilled?.qty).toBe(2);
    expectSafe(result, 2);
  });

  it("handles asymmetric vertical, horizontal and floor-profile mates, and falls back to unpaired cartons", () => {
    const vertical = pack([good({ l2: 650, h2: 300 })], spec(1000, 800, 1700));
    expect(vertical.unplaced).toHaveLength(1);
    const horizontal = pack([good({ l2: 400, h2: 600 })], spec(1600, 800, 1000));
    expect(horizontal.containers[0].items[1]).toMatchObject({ x: 600, z: 0, wedgeFlip: true, stackDepth: 1 });
    expect(wedgeOrientations(good({ h2: 550, l2: 990, orientation: "LWH" }), true).every(({ pairOffset }) => pairOffset?.dv !== 0)).toBe(true);
    const side = good({ l2: 300, h2: 350, thisWayUp: false, orientation: "LHW", qty: 4 });
    expect(wedgeOrientations(side, true)).toHaveLength(2);
    const sideResult = pack([side], spec(1400, 1650, 1600));
    expect(sideResult.unplaced).toHaveLength(0);
    expect(sideResult.containers[0].items.map(({ z, wedgeFlip }) => [z, wedgeFlip])).toEqual([[0, false], [0, true], [800, false], [800, true]]);
    const singles = pack([good({ l2: 300, h2: 300 })], spec(2000, 800, 1000));
    expect(singles.containers[0].items.map(({ pairId, wedgeFlip }) => [pairId, wedgeFlip])).toEqual([[undefined, false], [undefined, false]]);
    for (const result of [vertical, horizontal, singles]) expectSafe(result, 2);
    expectSafe(sideResult, 4);
  });

  it("packs an odd carton above a pair, handles mixed cargo and preserves a fleet remainder", () => {
    const odd = pack([good({ qty: 3 })], spec(1000, 800, 2500));
    expect(odd.containers[0].items.map(({ z }) => z)).toEqual([0, 500, 1500]);
    expectSafe(odd, 3);
    const mixed = pack([good(), makeGood({ id: 2, l: 400, w: 800, h: 300, qty: 1 }),
      makeGood({ id: 3, shape: "triangle", l: 400, w: 800, h: 100, qty: 2 }),
      makeGood({ id: 4, shape: "trapezoid", l: 400, w: 800, h: 100, h2: 30, qty: 2 })], spec(2500, 800, 1500));
    expect(mixed.unplaced).toHaveLength(0);
    expect(mixed.containers[0].items.find(({ refId }) => refId === 2)).not.toHaveProperty("l2");
    expectSafe(mixed, 7);
    const container = spec(1000, 800, 1500);
    const fleet = runPackingJob({ ...makeJob([good({ qty: 5 })], container), fleet: [{ type: "Test", maxCount: 2, spec: container }] }).result;
    expect(fleet.containers).toHaveLength(2);
    expect(fleet.unplaced).toMatchObject([{ count: 1, shape: "l_shaped", l2: 500 }]);
    expectSafe(fleet, 5);
  });

  it("fills multiple horizontal pair levels when height is available", () => {
    const carton = good({ qty: 4, orientation: "LWH" });
    const limits = spec(1500, 800, 2000, { doorH: 1000 });
    const result = pack([carton], limits);
    expect(result.containers[0].loadRate).toBe(1);
    expect(theoryCapacity(limits, 0, carton)?.total).toBe(4);
    expectSafe(result, 4);
  });

  it("charges a floor-seated horizontal mate only for the load transferred through its ledge", () => {
    const limits = spec(1500, 800, 1000);
    const carton = good({ maxTopWeight: 3.334, orientation: "LWH" });
    const result = pack([carton], limits);
    expect(result.containers[0].items[0].loadAbove).toBeCloseTo(10000 / 3);
    expect(theoryCapacity(limits, 0, carton)?.total).toBe(2);
    expect(pack([{ ...carton, maxTopWeight: 3.333 }], limits).unplaced).toHaveLength(1);
    expectSafe(result, 2);
  });

  it("packs the offset upright pair using its real 90% contact area", () => {
    const cargo = good({ w: 400, l2: 450, h2: 450, orientation: "LWH" });
    const limits = spec(1100, 400, 1550);
    const result = pack([cargo], limits);
    expect(result.unplaced).toEqual([]);
    expect(result.containers[0].items[1]).toMatchObject({ x: 100, z: 550, wedgeFlip: true });
    expect(result.containers[0].loadRate).toBeCloseTo(0.9355, 4);
    expect(theoryCapacity(limits, 0, cargo)?.total).toBe(2);
    expectSafe(result, 2);
  });

  it("clips pallet layers to carton handling limits and rechecks altered persisted pallets", () => {
    const limits = spec(1600, 800, 2100, { strictStackLayers: true });
    const carton = good({ isPallet: true, palletL: 1600, palletW: 800, palletH: 100, qty: 4 });
    const base = buildItems([carton], limits)[0];
    expect(base.count).toBe(4);
    for (const handling of [{ doNotStack: true }, { maxTopWeight: 10 }, { maxLayers: 2 }]) {
      const units = buildItems([{ ...carton, ...handling }], limits);
      expect(units[0].count).toBeLessThan(4);
      const forged = { ...base, x: 0, y: 0, z: 0, maxTopWeight: "maxTopWeight" in handling ? 10000 : 0,
        maxLayers: handling.maxLayers ?? 0, wedgePallet: { ...base.wedgePallet!, cartonStackable: !handling.doNotStack } };
      expect(revalidateContainer({ items: [forged] }, limits, 0).ok).toBe(false);
      const packed = pack([{ ...carton, ...handling }], limits);
      expectSafe(packed, 4);
    }
  });

  it("rejects the reported 400×600 cutout pallet stack at the carton limits", () => {
    const limits = spec(1600, 800, 2100, { strictStackLayers: true });
    const cargo = good({ isPallet: true, palletL: 1600, palletW: 800, palletH: 100, l2: 400, h2: 600, qty: 4 });
    expect(buildItems([{ ...cargo }], limits)[0].count).toBe(4);
    for (const marks of [{ doNotStack: true }, { maxTopWeight: 10 }]) {
      const result = pack([{ ...cargo, ...marks }], limits);
      expect(result.containers[0].items[0].count).toBeLessThan(4);
      expectSafe(result, 4);
    }
  });

  it.each(["wedgeFlip", "wedgeSlopeReversed", "wedgeHeightReversed"] as const)("blocks manual %s with restricted rotation", (flag) => {
    const row = { key: 1, goodId: 1, orient: "LWH", x: "0", y: "0", z: "0", [flag]: true };
    const restricted = flag === "wedgeFlip" ? { allowWedgePair: false } : { allowRotate: false };
    for (const marks of [restricted, { doNotRoll: true }]) {
      expect(buildManualResult(spec(1000, 800, 1000), 0, [row], [good(marks)]).rowErrors).toHaveLength(1);
    }
    if (flag === "wedgeHeightReversed") expect(buildManualResult(spec(1000, 800, 1000), 0, [row], [good()]).rowErrors).toHaveLength(1);
  });

  it("automatically uses the exposed ledge for loose cargo and enforces its top load", () => {
    const carton = good({ qty: 1, maxTopWeight: 10 });
    const loose = makeGood({ id: 2, l: 500, w: 800, h: 500, qty: 1, priority: 3 });
    const limits = spec(1000, 800, 1000);
    const result = pack([carton, loose], limits);
    expect(result.containers[0].items[1]).toMatchObject({ x: 500, y: 0, z: 500, stackDepth: 2 });
    expect(result.containers[0].loadRate).toBe(1);
    expectSafe(result, 2);
    expect(pack([carton, { ...loose, weight: 11 }], limits).unplaced).toHaveLength(1);
  });

  it.each([[1000, 1500, 0, 600], [1500, 1000, 500, 100]])("supports vertical and horizontal pallets (%s mm)", (l, h, x, z) => {
    const carton = good({ isPallet: true, palletL: l, palletW: 800, palletH: 100, palletWeight: 5 });
    const limits = spec(l, 800, h + 100);
    const [pallet] = buildItems([carton], limits);
    expect(pallet).toMatchObject({ count: 2, H: h + 100, weight: 25000, wedgePallet: { l2: 500, cartons: [
      { x: 0, z: 100, l2: 500, wedgeFlip: false }, { x, z, l2: 500, wedgeFlip: true },
    ] } });
    expect(theoryCapacity(limits, 0, carton)).toMatchObject({ boxEquiv: 2, palletHmm: h + 100 });
    const result = pack([carton], limits);
    expect(result.containers[0].usedVol).toBe(l * 800 * 100 + 1200e6);
    expectSafe(result, 2);
  });

  it("matches manual mates independently of row order, rotates both and removes the pair together", () => {
    const row = { goodId: 1, x: "200", y: "300", orient: "LWH" };
    const top = { ...row, key: 2, z: "500", wedgeFlip: true };
    const bottom = { ...row, key: 1, z: "0" };
    const limits = spec(1400, 1400, 1500);
    expect(buildManualResult(limits, 0, [top], [good()]).rowErrors).toHaveLength(1);
    const manual = buildManualResult(limits, 0, [top, bottom], [good()]);
    expect(manual.rowErrors).toEqual([]);
    const rotated = rotateItem(manual.result, 0, 0);
    expect(rotated.containers[0].items.every(({ wedgeAxis }) => wedgeAxis === "y")).toBe(true);
    expectSafe(rotated, 2);
    const deleted = deleteItem(rotated, 0, 0);
    expect(deleted.containers[0].items).toHaveLength(0);
    expect(deleted.unplaced).toHaveLength(2);
  });
});
