import { describe, expect, it } from "vitest";
import { buildManualResult } from "@/lib/manual";
import { buildItems, runPackingJob } from "@/lib/packing/engine";
import type { ContainerResult, ContainerSpec, PackedItem } from "@/lib/packing/types";
import { commitPackingSupport, packingLoadDeltas, packingSupport, recomputeContainer, revalidateContainer,
  slopePairWarning, SpatialHash, type SupportState } from "@/lib/packing/validate";
import { itemCenterOfGravity } from "@/lib/packing/wedge";
import { makeGood, makeJob } from "./fixtures";

const limits = (l: number, w: number, h: number): ContainerSpec =>
  ({ name: "Test", l, w, h, maxLoad: 200000, doorW: w, doorH: h, singleContainer: true });

const carton = (patch: Partial<PackedItem> = {}): PackedItem => ({ refId: 1, name: "Carton", x: 0, y: 120, z: 0,
  L: 500, W: 400, H: 100, count: 1, weight: 1000, priority: 2, group: "", isPallet: false, ...patch });

function checkManual(items: PackedItem[], spec: ContainerSpec) {
  const seen = new Set<number>();
  const goods = items.filter(({ refId }) => !seen.has(refId) && seen.add(refId)).map((item) => makeGood({
    id: item.refId, name: item.name, l: item.L, w: item.W, h: item.H, shape: item.shape, l2: item.l2, h2: item.h2,
    weight: item.weight / 1000, maxTopWeight: (item.maxTopWeight ?? 0) / 1000,
  }));
  const rows = items.map((item, i) => ({ key: i + 1, goodId: item.refId, orient: "LWH",
    x: String(item.x), y: String(item.y), z: String(item.z), wedgeFlip: item.wedgeFlip }));
  return buildManualResult(spec, 0, rows, goods);
}

function incremental(items: PackedItem[]) {
  const state: SupportState = { items: [], hash: new SpatialHash(500), supportLinks: new Map(), hasWedge: true };
  const tryPlacement = (item: PackedItem) => {
    const support = packingSupport(state, item);
    const deltas = packingLoadDeltas(state, item, support);
    if (!deltas) return false;
    commitPackingSupport(state, item, support, deltas);
    state.items.push(item);
    state.hash.insert(item);
    return true;
  };
  for (const item of items) expect(tryPlacement(item), item.name).toBe(true);
  return tryPlacement;
}

describe("static reactions in shaped layouts", () => {
  it("transmits the eccentric load through both beams and rejects the inverted L carton at x=531.39", () => {
    const spec = limits(1500, 800, 1500);
    const base = carton({ name: "Inverted L", x: 200, L: 1000, H: 1000, shape: "l_shaped", l2: 400,
      h1: 1000, h2: 600, wedgeAxis: "x", wedgeHeightAxis: "z", wedgeFlip: true, weight: 10000 });
    const left = carton({ refId: 2, x: 200, z: 1000 });
    const right = { ...left, x: 700 };
    const beam = carton({ refId: 3, x: 200, z: 1100, L: 1000 });
    const top = carton({ refId: 4, x: 400, z: 1200, L: 200, weight: 100000 });
    const beneath = [base, left, right, beam];
    const full = [...beneath, top];
    expect(full.reduce((sum, item) => sum + item.weight * itemCenterOfGravity(item).x, 0) / 113000).toBeCloseTo(531.39, 2);
    expect(revalidateContainer({ items: beneath }, spec, 0).ok).toBe(true);
    expect(revalidateContainer({ items: full }, spec, 0).errors).toEqual([expect.stringContaining("Inverted L」：累计载荷的合重心")]);
    expect(checkManual(full, spec).rowErrors).toEqual([expect.objectContaining({ row: 1, message: expect.stringContaining("合重心") })]);
    const tryPlacement = incremental(beneath);
    expect(tryPlacement(top)).toBe(false);
    expect(tryPlacement({ ...top, x: 800 })).toBe(true);
  });

  it("rejects an eccentric 110 kg slope pair assembly on a support limited to 60 kg", () => {
    const spec = limits(1500, 800, 1500);
    const left = carton({ name: "Left support", x: 100, maxTopWeight: 60000 });
    const right = carton({ refId: 2, name: "Right support", x: 600 });
    const base = carton({ refId: 3, name: "Triangle", x: 100, z: 100, L: 1000, H: 1000, h1: 1000, h2: 0,
      shape: "triangle", wedgeAxis: "x", wedgeHeightAxis: "z", pairId: "slope", baseStackable: true, stackable: false, weight: 5000 });
    const mate = { ...base, wedgeFlip: true, stackable: true };
    const top = carton({ refId: 4, x: 100, z: 1100, L: 200, weight: 100000 });
    const beneath = [left, right, base, mate];
    const full = [...beneath, top];
    expect([base, mate, top].reduce((sum, item) => sum + item.weight * itemCenterOfGravity(item).x, 0) / 110000).toBeCloseTo(236.36, 2);
    expect(revalidateContainer({ items: beneath }, spec, 0).ok).toBe(true);
    const result = revalidateContainer({ items: full }, spec, 0);
    expect(result.errors).toEqual([expect.stringContaining("Left support」：累计上层承重")]);
    expect(result.items[0].loadAbove).toBeGreaterThanOrEqual(80000);
    expect(result.items[0].loadAbove! + result.items[1].loadAbove!).toBeCloseTo(110000);
    expect(checkManual(full, spec).rowErrors).toEqual([expect.objectContaining({ row: 1, message: expect.stringContaining("承重") })]);
    const tryPlacement = incremental(beneath);
    expect(tryPlacement(top)).toBe(false);
    expect(tryPlacement({ ...top, x: 500 })).toBe(true);
  });

  it("keeps both horizontal moments across three noncollinear supports", () => {
    const spec = limits(1000, 1000, 500);
    const pads = [carton({ x: 0, y: 0, L: 500, W: 500, shape: "l_shaped", l2: 10,
      h1: 100, h2: 20, wedgeAxis: "x", wedgeHeightAxis: "z" }),
    carton({ x: 500, y: 0, L: 500, W: 500 }), carton({ x: 0, y: 500, L: 1000, W: 500 })];
    const deck = carton({ x: 0, y: 0, z: 100, L: 1000, W: 1000, weight: 10000 });
    const eccentric = carton({ x: 100, y: 200, z: 200, L: 200, W: 200, weight: 10000 });
    const result = revalidateContainer({ items: [...pads, deck, eccentric] }, spec, 0);
    expect(result.errors).toEqual([]);
    const reactions = result.items.slice(0, 3).map(({ loadAbove }) => loadAbove!);
    expect(reactions.every((reaction) => reaction >= 0)).toBe(true);
    expect(reactions.reduce((sum, reaction) => sum + reaction)).toBeCloseTo(20000);
    expect(reactions[0] * 245 + reactions[1] * 750 + reactions[2] * 500).toBeCloseTo(7000000);
    expect(reactions[0] * 250 + reactions[1] * 250 + reactions[2] * 750).toBeCloseTo(8000000);
  });

  it("uses the full contact hull when two closest points cannot balance a staggered gap", () => {
    const spec = limits(1000, 1000, 500);
    const left = carton({ x: 0, y: 0, L: 490, W: 900, shape: "l_shaped", l2: 10,
      h1: 100, h2: 20, wedgeAxis: "x", wedgeHeightAxis: "z" });
    const right = carton({ x: 510, y: 100, L: 490, W: 900 });
    const beam = carton({ x: 0, y: 0, z: 100, L: 1000, W: 1000 });
    const top = carton({ x: 400, y: 0, z: 200, L: 200, W: 100, weight: 100000 });
    const result = revalidateContainer({ items: [left, right, beam, top] }, spec, 0);
    expect(result.errors).toEqual([]);
    expect(result.items[0].loadAbove! + result.items[1].loadAbove!).toBeCloseTo(101000);
    expect(incremental([left, right, beam])(top)).toBe(true);
  });

  it("uses the light base and the left-hand tail carton for the pallet center of gravity", () => {
    const spec = limits(1500, 800, 500);
    const good = makeGood({ shape: "triangle", l: 200, w: 400, h: 100, qty: 1, weight: 100, isPallet: true,
      palletL: 1000, palletW: 400, palletH: 100, palletWeight: 1, allowRotate: false });
    const [built] = buildItems([good], spec);
    const pallet = { ...built, x: 100, y: 120, z: 100 };
    const support = carton({ x: 300, L: 1000 });
    expect(itemCenterOfGravity(pallet).x).toBeCloseTo(170.96, 2);
    expect(itemCenterOfGravity({ ...pallet, L: pallet.W, W: pallet.L }).y).toBeCloseTo(190.96, 2);
    expect(revalidateContainer({ items: [support, pallet] }, spec, 0).errors).toEqual([expect.stringContaining("支撑不足")]);
    expect(incremental([support])(pallet)).toBe(false);
    expect(revalidateContainer({ items: [{ ...support, x: 100 }, pallet] }, spec, 0).ok).toBe(true);
  });
});

describe("persisted shaped cargo handling", () => {
  it("uses the persisted stacking mark for old pallets and warns for reconstructed steep pairs", () => {
    const spec = limits(600, 400, 800);
    const good = makeGood({ shape: "triangle", l: 600, w: 400, h: 600, qty: 2, isPallet: true,
      palletL: 600, palletW: 400, palletH: 100 });
    const [packed] = runPackingJob(makeJob([good], spec)).result.containers[0].items;
    const pallet = { ...packed, stackable: true, wedgePallet: { ...packed.wedgePallet!, cartonStackable: undefined,
      cartonAllowFlip: undefined, cartons: packed.wedgePallet!.cartons.map((part) => ({ ...part, pairId: undefined })) } };
    expect(revalidateContainer({ items: [{ ...pallet, stackable: false }] }, spec, 0).errors).toContainEqual(expect.stringContaining("禁止堆叠"));
    const container: ContainerResult = { index: 0, items: [pallet], spec, loadRate: 0, usedVol: 0, usedWeight: 0, warnings: [] };
    recomputeContainer(container, spec, 0, spec.l * spec.w * spec.h, spec.maxLoad);
    expect(container.warnings).toContain(slopePairWarning);
    expect(pallet.wedgePallet.cartons.every(({ pairId }) => pairId === undefined)).toBe(true);
    expect(revalidateContainer({ items: [{ ...pallet, wedgePallet: { ...pallet.wedgePallet, cartonAllowFlip: true } }] }, spec, 0).ok).toBe(true);
  });

  it("rejects illegal mirrors at final validation and accepts upright pairing with rotation off", () => {
    const spec = limits(1000, 400, 1000);
    const good = makeGood({ shape: "triangle", l: 1000, w: 400, h: 1000, qty: 2, allowRotate: false });
    const rows = [false, true].map((wedgeFlip, i) => ({ key: i + 1, goodId: good.id, orient: "LWH", x: "0", y: "0", z: "0", wedgeFlip }));
    const manual = buildManualResult(spec, 0, rows, [good]);
    expect(manual.rowErrors).toEqual([]);
    const auto = runPackingJob(makeJob([good], spec)).result.containers[0];
    expect(auto.items.map(({ wedgeFlip }) => wedgeFlip)).toEqual([false, true]);
    expect(revalidateContainer(auto, spec, 0).ok).toBe(true);
    const [base, flipped] = auto.items;
    for (const reversed of [{ wedgeSlopeReversed: true }, { wedgeHeightReversed: true }]) {
      expect(revalidateContainer({ items: [{ ...base, ...reversed }] }, spec, 0).errors).toEqual([expect.stringContaining("朝向")]);
      expect(revalidateContainer({ items: [{ ...base, ...reversed, allowRotate: true, doNotRoll: true }] }, spec, 0).errors)
        .toEqual([expect.stringContaining("朝向")]);
    }
    for (const restriction of [{ allowWedgePair: false }, { doNotRoll: true }]) {
      expect(revalidateContainer({ items: [base, { ...flipped, ...restriction }] }, spec, 0).errors).toEqual([expect.stringContaining("朝向")]);
      expect(buildManualResult(spec, 0, rows, [{ ...good, ...restriction }]).rowErrors).toEqual([expect.objectContaining({ row: 2 })]);
    }
    // thisWayUp=true with allowRotate=true must still reject height reversal at final validation.
    const uprightGood = makeGood({ shape: "l_shaped", l: 1000, w: 400, h: 1000, l2: 400, h2: 600, qty: 1, allowRotate: true, thisWayUp: true, allowWedgePair: false });
    const uprightPlaced = runPackingJob(makeJob([uprightGood], spec)).result.containers[0].items[0];
    expect(revalidateContainer({ items: [{ ...uprightPlaced, wedgeHeightReversed: true }] }, spec, 0).errors).toEqual([expect.stringContaining("朝向")]);
  });

  it("uses actual pallet base footprint so overhanging cargo cannot lean on a non-contacting support", () => {
    const spec = limits(1500, 600, 600);
    const palletGood = makeGood({
      shape: "triangle", l: 1040, w: 400, h: 100, h2: 0, weight: 100, qty: 1,
      isPallet: true, palletL: 1000, palletW: 400, palletH: 100, palletWeight: 1, allowWedgePair: false,
    });
    const [rawPallet] = runPackingJob(makeJob([palletGood], limits(1200, 500, 500))).result.containers[0].items;
    const pallet = { ...rawPallet, x: 100, y: 0, z: 100 }; // real pallet base is x=[120, 1120]
    const sideSupport = carton({ refId: 10, name: "边座", x: 0, y: 0, z: 0, L: 119, W: 400, H: 100, weight: 5_000 });
    const mainSupport = carton({ refId: 11, name: "主座", x: 120, y: 0, z: 0, L: 1000, W: 400, H: 100, weight: 5_000, maxTopWeight: 95_000 });
    expect(revalidateContainer({ items: [sideSupport, mainSupport, pallet] }, spec, 0).ok).toBe(false);
    // Overhanging left support 5mm clear of real pallet base cannot stabilize a tipping pallet.
    const tipPalletGood = makeGood({
      shape: "triangle", l: 208, w: 400, h: 100, h2: 0, weight: 100, qty: 1,
      isPallet: true, palletL: 180, palletW: 400, palletH: 100, palletWeight: 1, allowWedgePair: false,
    });
    const [rawTip] = runPackingJob(makeJob([tipPalletGood], limits(500, 500, 500))).result.containers[0].items;
    const tipPallet = { ...rawTip, x: 56, y: 0, z: 100 }; // overhangL=14 -> base x=[70, 250]
    const nonContact = carton({ refId: 12, name: "悬空左座", x: 0, y: 0, z: 0, L: 65, W: 400, H: 100, weight: 5_000 });
    const rightSupport = carton({ refId: 13, name: "右座", x: 250, y: 0, z: 0, L: 200, W: 400, H: 100, weight: 5_000 });
    expect(revalidateContainer({ items: [nonContact, rightSupport, tipPallet] }, spec, 0).ok).toBe(false);
  });

  it("shares collinear three-support loads evenly and keeps four-support seam reactions order-independent", () => {
    // Three collinear supports each rated 40 kg carrying a centered 90 kg load -> 30/30/30 kg passes.
    const colSpec = limits(1500, 500, 600);
    const s1 = carton({ refId: 21, name: "左支座", x: 0, y: 0, z: 0, L: 300, W: 400, H: 100, weight: 5_000, maxTopWeight: 40_000 });
    const s2 = carton({ refId: 22, name: "中支座", x: 400, y: 0, z: 0, L: 300, W: 400, H: 100, weight: 5_000, maxTopWeight: 40_000 });
    const s3 = carton({ refId: 23, name: "右支座", x: 800, y: 0, z: 0, L: 300, W: 400, H: 100, weight: 5_000, maxTopWeight: 40_000 });
    const marker = {
      ...runPackingJob(makeJob([makeGood({ shape: "l_shaped", l: 200, w: 400, h: 200, l2: 100, h2: 100, weight: 0, qty: 1, allowWedgePair: false })], colSpec)).result.containers[0].items[0],
      x: 1200, y: 0, z: 0,
    };
    const beam = carton({ refId: 24, name: "顶梁", x: 0, y: 0, z: 100, L: 1100, W: 400, H: 100, weight: 90_000 });
    const colCheck = revalidateContainer({ items: [s1, s2, s3, beam, marker] }, colSpec, 0);
    expect(colCheck.errors).toEqual([]);
    expect(colCheck.ok).toBe(true);

    // Four supports with load CG on the seam x=300 between front-left (60 kg cap) and front-right (120 kg cap): order-independent.
    const seamSpec = limits(1200, 1000, 600);
    const fl = carton({ refId: 31, name: "前左", x: 0, y: 0, z: 0, L: 300, W: 300, H: 100, weight: 5_000, maxTopWeight: 60_000 });
    const fr = carton({ refId: 32, name: "前右", x: 300, y: 0, z: 0, L: 300, W: 300, H: 100, weight: 5_000, maxTopWeight: 120_000 });
    const bl = carton({ refId: 33, name: "后左", x: 0, y: 300, z: 0, L: 300, W: 300, H: 100, weight: 5_000, maxTopWeight: 120_000 });
    const br = carton({ refId: 34, name: "后右", x: 300, y: 300, z: 0, L: 300, W: 300, H: 100, weight: 5_000, maxTopWeight: 120_000 });
    const plate = carton({ refId: 35, name: "跨板", x: 0, y: 0, z: 100, L: 600, W: 600, H: 100, weight: 1_000 });
    const heavy = carton({ refId: 36, name: "偏载重箱", x: 200, y: 50, z: 200, L: 200, W: 200, H: 100, weight: 100_000 });
    const seamMarker = { ...marker, x: 800, y: 0, z: 0 };
    const orderA = revalidateContainer({ items: [fl, fr, bl, br, plate, heavy, seamMarker] }, seamSpec, 0);
    const orderB = revalidateContainer({ items: [fr, fl, br, bl, plate, heavy, seamMarker] }, seamSpec, 0);
    expect(orderA.errors).toEqual([]);
    expect(orderA.ok).toBe(true);
    expect(orderB.ok).toBe(orderA.ok);
    const flLoadA = orderA.items.find((it) => it.refId === 31)?.loadAbove ?? 0;
    const flLoadB = orderB.items.find((it) => it.refId === 31)?.loadAbove ?? 0;
    expect(Math.abs(flLoadA - flLoadB)).toBeLessThan(1e-6);
  });
});
