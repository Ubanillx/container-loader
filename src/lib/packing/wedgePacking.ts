import { MAX_PACKING_ITEMS, PACKING_EPS } from "./constants";
import { applyHandlingMarks, effectiveOrientationCodes, handlingOrientationCodes, type Dims, type OrientationCode } from "./orientation";
import type { ContainerSpec, Goods, PackedItem } from "./types";
import { fitCount, toCount, toGrams, usableHeight } from "./units";
import { canEnter } from "./tiltLoading";
import { AXIS_DIM, canPairWedge, canStackWedgePair, isWedgeGood, lShapePairOffsets, validWedgeHeight, wedgeAxes, wedgeH2,
  type LShapePairMode, type WedgeShape } from "./wedge";
import { validateShapeLayout } from "./validate";

export interface WedgeOrientation {
  code: OrientationCode;
  dims: Dims;
  sideTop: boolean;
  pairOffset?: { du: number; dv: number; stackDepth?: number };
}

export function lShapePairModes(good: Pick<Goods, "l" | "l2" | "h" | "h2" | "shape" | "allowWedgePair" | "doNotRoll" |
  "doNotStack" | "maxLayers" | "maxTopWeight" | "weight">, verticalAxis: string) {
  if (good.shape !== "l_shaped" || !validWedgeHeight(good) || !canPairWedge(good)) return [];
  const l2 = good.l2!;
  const h2 = good.h2!;
  const offsets = lShapePairOffsets(good.l, l2, good.h, h2);
  const modes: LShapePairMode[] = ["vertical", "horizontal"];
  if (verticalAxis === "W") return modes.map((mode) => ({ mode, ...offsets[mode], stackDepth: 1 }));
  // Check a unit-width section in its actual gravity direction. Rotating this
  // section about z gives the other allowed heading with identical support.
  const standing = verticalAxis === "L";
  const axes = wedgeAxes(standing ? "HWL" : "LWH");
  const base: PackedItem = { refId: 0, name: "", count: 1, isPallet: false, priority: 2, group: "", pairId: "pair", x: 0, y: 0, z: 0,
    L: standing ? good.h : good.l, W: 1, H: standing ? good.l : good.h, h1: good.h, h2, shape: "l_shaped", l2, ...axes,
    weight: toGrams(good.weight), maxTopWeight: toGrams(good.maxTopWeight), maxLayers: toCount(good.maxLayers), stackable: !good.doNotStack };
  return modes.flatMap((mode) => {
    const { du, dv } = offsets[mode];
    const lower = { ...base };
    const flipped = { ...base, [axes.wedgeAxis]: du, [axes.wedgeHeightAxis]: dv, wedgeFlip: true };
    let valid = true;
    validateShapeLayout([lower, flipped], {}, 0, () => { valid = false; });
    if (!valid) return [];
    const stackDepth = Math.max(lower.stackDepth ?? 1, flipped.stackDepth ?? 1);
    return [{ mode, du, dv, stackDepth }];
  });
}

export function wedgeOrientations(good: Goods, pair: boolean): WedgeOrientation[] {
  const marks = applyHandlingMarks({ ...good });
  const codes = good.allowedOrientations?.length || (good.orientation && good.orientation !== "auto")
    ? effectiveOrientationCodes(good) : handlingOrientationCodes(good);
  if (good.shape === "l_shaped") {
    return codes.flatMap((code) => {
      const sideTop = !!marks.allowSideTop && code[2] === "W";
      const choices = pair ? lShapePairModes(good, code[2]) : [undefined];
      return choices.map((pairOffset) => {
        const span = { L: good.l + (pairOffset?.du ?? 0), W: good.w, H: good.h + (pairOffset?.dv ?? 0) };
        return { code, dims: [...code].map((axis) => span[axis as keyof typeof span]) as Dims, sideTop, ...(pairOffset ? { pairOffset } : {}) };
      });
    }).sort((a, b) => a.dims[0] * a.dims[1] * a.dims[2] - b.dims[0] * b.dims[1] * b.dims[2]);
  }
  // Standing a pair on its slope axis leaves one carton resting on a sloping edge.
  const height = good.h + (pair ? wedgeH2(good) : 0);
  const spans = { L: good.l, W: good.w, H: height };
  return codes.filter((code) => !pair || (canPairWedge(good) && (code[2] === "W" || (code[2] === "H" && canStackWedgePair(good)))))
    .map((code) => ({ code, dims: [...code].map((key) => spans[key as keyof typeof spans]) as Dims,
      sideTop: !!marks.allowSideTop && code[2] === "W" }));
}

export interface WedgeGridCell {
  orientation: WedgeOrientation;
  nx: number;
  ny: number;
  pairs: number;
  singles: number;
  x: number;
  y: number;
  z?: number;
}

export interface WedgeGridPlan {
  code: OrientationCode;
  total: number;
  perLayer: number;
  layers: number;
  paired: boolean;
  cells: WedgeGridCell[];
  single: WedgeOrientation;
  doorAdjusted?: boolean;
  loadable?: boolean;
  layerCounts?: number[];
}

type WedgeGridSpec = Pick<ContainerSpec, "l" | "w" | "h" | "topGap" | "doorW" | "doorH" | "strictStackLayers"> & Partial<Pick<ContainerSpec, "maxLoad">>;

/** Verify one column before repeating it throughout a grid. Capacity, auto-fill and fixed packing share the same columns. */
export function wedgeGridPlans(good: Goods, spec: WedgeGridSpec, gap: number, allowPairs = true, onlyCode?: OrientationCode) {
  const marks = applyHandlingMarks({ ...good });
  const weight = toGrams(good.weight);
  const weightLimit = weight > 0 ? Math.floor((spec.maxLoad ?? Infinity) / weight) : Infinity;
  const height = usableHeight(spec);
  const singles = wedgeOrientations(marks, false).filter(({ code, dims }) =>
    (!onlyCode || onlyCode === code) && canEnter(spec, ...dims));
  const pairs = allowPairs ? wedgeOrientations(marks, true).filter(({ code }) => !onlyCode || onlyCode === code) : [];
  const base: PackedItem = { refId: good.id, x: 0, y: 0, z: 0, L: good.l, W: good.w, H: good.h, name: good.name,
    count: 1, isPallet: false, priority: good.priority, group: good.group, weight, maxTopWeight: toGrams(good.maxTopWeight),
    maxLayers: toCount(good.maxLayers), baseStackable: marks.stackable, stackable: marks.stackable };
  if (!isWedgeGood(good)) return [];
  const data = { shape: good.shape, h1: good.h, h2: wedgeH2(good), l2: good.l2, single: singles, orientations: pairs };
  const loose = { ...base };
  wedgeUnits.set(loose, data);
  const parts = (unit: PackedItem, orientation: WedgeOrientation, layer: number) => {
    const [L, W, H] = orientation.dims;
    return wedgeUnitParts(unit, { x: 0, y: 0, z: layer * H, L, W, H }, orientation);
  };
  const maximum = (limit: number, fits: (count: number) => boolean) => {
    let lo = 0;
    let hi = Math.min(limit, MAX_PACKING_ITEMS);
    if (hi > 0 && fits(hi)) return hi;
    while (lo < hi) {
      const count = Math.ceil((lo + hi) / 2);
      if (fits(count)) lo = count;
      else hi = count - 1;
    }
    return lo;
  };
  const safe = (items: PackedItem[]) => {
    let ok = true;
    validateShapeLayout(items, spec, 0, () => { ok = false; });
    return ok;
  };
  const singleColumns = singles.map((orientation) => {
    const h = orientation.dims[2];
    const layers = maximum(Math.min(fitCount(height, h, 0), weightLimit, base.maxLayers || Infinity,
      !marks.stackable || orientation.sideTop || (orientation.code[2] === "H" && good.shape !== "l_shaped") ? 1 : Infinity,
      base.maxTopWeight && weight ? 1 + Math.floor(base.maxTopWeight / weight) : Infinity),
      (count) => safe(Array.from({ length: count }, (_, layer) => parts(loose, orientation, layer)[0])));
    return { orientation, layers };
  });
  const region = (length: number, width: number, x: number, y: number): WedgeGridCell | undefined => {
    let best: WedgeGridCell | undefined;
    for (const { orientation, layers } of singleColumns) {
      const [L, W] = orientation.dims;
      const nx = fitCount(length + gap, L, gap);
      const ny = fitCount(width + gap, W, gap);
      if (nx * ny * layers > (best ? best.nx * best.ny * best.singles : 0)) best = { orientation, nx, ny, pairs: 0, singles: layers, x, y };
    }
    return best;
  };
  const plans: WedgeGridPlan[] = [];
  for (const { orientation: single, layers } of singleColumns) {
    for (const paired of [undefined, ...pairs.filter(({ code }) => code === single.code)]) {
      const orientation = paired ?? single;
      const [L, W, H] = orientation.dims;
      const nx = fitCount(spec.l, L, gap), ny = fitCount(spec.w, W, gap);
      if (!(nx && ny)) continue;
      const column = (count: number) => Array.from({ length: count }, (_, layer) => {
        const unit = { ...base, weight: weight * 2, count: 2 };
        wedgeUnits.set(unit, { ...data, pairId: `grid:${layer}` });
        return parts(unit, orientation, layer);
      }).flat();
      const depth = pairStackDepth(good.h, data.h2, orientation);
      const pairLayers = paired ? maximum(Math.min(fitCount(height, H, 0), Math.floor((base.maxLayers || Infinity) / depth),
        Math.max(1, Math.ceil(weightLimit / 2))), (count) => safe(column(count))) : 0;
      if (paired && !pairLayers) continue;
      const [l, w, h] = single.dims;
      const mainSingles = paired ? Number(pairLayers * H + h <= height + PACKING_EPS && safe([...column(pairLayers),
        ...wedgeUnitParts(loose, { x: 0, y: 0, z: pairLayers * H, L: l, W: w, H: h }, single)])) : layers;
      if (!(pairLayers || mainSingles)) continue;
      const cells: WedgeGridCell[] = [{ orientation, nx, ny, pairs: pairLayers, singles: mainSingles, x: gap, y: gap }];
      const usedL = nx * (L + gap), usedW = ny * (W + gap);
      const right = region(spec.l - gap - usedL, spec.w - gap, gap + usedL, gap);
      const side = region(usedL, spec.w - gap - usedW, gap, gap + usedW);
      if (right) cells.push(right);
      if (side) cells.push(side);
      const total = Math.min(MAX_PACKING_ITEMS, weightLimit, cells.reduce((sum, cell) => sum + cell.nx * cell.ny * (2 * cell.pairs + cell.singles), 0));
      if (total > 0) plans.push({ code: orientation.code, total, perLayer: nx * ny * (paired ? 2 : 1), layers: pairLayers + mainSingles,
        paired: !!paired, cells, single });
    }
  }
  return plans.sort((a, b) => b.total - a.total || Number(b.paired) - Number(a.paired));
}

export function wedgeGridCapacity(good: Goods, spec: WedgeGridSpec, gap: number) {
  return wedgeGridPlans(good, spec, gap)[0] ?? null;
}

export function pairStackDepth(h: number, h2: number, orientation: WedgeOrientation): number {
  if (orientation.pairOffset?.stackDepth) return orientation.pairOffset.stackDepth;
  return orientation.code[2] === "H" && (!orientation.pairOffset || orientation.pairOffset.dv > PACKING_EPS ||
    Math.abs(h2 - h / 2) <= PACKING_EPS / 2) ? 2 : 1;
}

interface WedgeUnit {
  shape: WedgeShape;
  h1: number;
  h2: number;
  l2?: number;
  pairId?: string;
  single: WedgeOrientation[];
  orientations: WedgeOrientation[];
  good?: Goods;
}

const wedgeUnits = new WeakMap<PackedItem, WedgeUnit>();

export function wedgeUnit(item: PackedItem) {
  return wedgeUnits.get(item);
}

export function createWedgeUnits(base: PackedItem, good: Goods, qty: number, spec: Partial<ContainerSpec> & { h: number; doorW: number; doorH: number; gap?: number }): PackedItem[] {
  if (!isWedgeGood(good)) return [];
  const preferred = spec.uniformOrientation && spec.l && spec.w ? wedgeGridCapacity(good, { ...spec, l: spec.l, w: spec.w }, spec.gap ?? 0)?.code : undefined;
  const single = wedgeOrientations(good, false).filter((o) => !preferred || o.code === preferred);
  const orientations = wedgeOrientations(good, true).filter((o) => !preferred || o.code === preferred);
  const data = { good: { ...good }, shape: good.shape, h1: good.h, h2: wedgeH2(good), single, ...(good.shape === "l_shaped" ? { l2: good.l2 } : {}) };
  const pairs = orientations.length ? Math.floor(qty / 2) : 0;
  const items: PackedItem[] = [];
  for (let index = 0; index < pairs; index++) {
    const item = { ...base, H: good.h + (good.shape === "l_shaped" ? 0 : data.h2), weight: base.weight * 2, count: 2 };
    wedgeUnits.set(item, { ...data, orientations, pairId: `${good.id}:${index + 1}` });
    items.push(item);
  }
  for (let index = 2 * pairs; index < qty; index++) {
    const item = { ...base };
    wedgeUnits.set(item, { ...data, orientations: single });
    items.push(item);
  }
  return items;
}

export function singleWedgeUnit(item: PackedItem): PackedItem {
  const data = wedgeUnits.get(item);
  if (!data?.pairId) return item;
  const single = { ...item, H: data.h1, weight: item.weight / 2, count: 1 };
  wedgeUnits.set(single, { ...data, orientations: data.single, pairId: undefined });
  return single;
}

export function wedgeUnitParts(unit: PackedItem, placement: Pick<PackedItem, "x" | "y" | "z" | "L" | "W" | "H">,
  orientation: WedgeOrientation, pairId?: string): PackedItem[] {
  const data = wedgeUnits.get(unit)!;
  const axes = wedgeAxes(orientation.code);
  const dimension = AXIS_DIM[axes.wedgeHeightAxis];
  const length = AXIS_DIM[axes.wedgeAxis];
  const offset = orientation.pairOffset;
  const base: PackedItem = {
    ...unit, ...placement, ...axes, [dimension]: data.h1, shape: data.shape, h1: data.h1, h2: data.h2,
    ...(data.good?.doNotRoll ? { doNotRoll: true } : {}),
    ...(data.good?.allowWedgePair === false ? { allowWedgePair: false } : {}),
    ...(data.shape === "l_shaped" ? { [length]: unit.L, l1: unit.L, l2: data.l2, wedgeSlopeReversed: false, wedgeHeightReversed: false } : {}),
    wedgeFlip: false, count: 1, weight: unit.weight / unit.count,
    stackable: unit.baseStackable !== false && !orientation.sideTop && (data.shape === "l_shaped" || axes.wedgeHeightAxis !== "z"),
    sideTop: orientation.sideTop, allowedOrientations: data.single.map((o) => o.dims), allowedWedgeOrientations: data.single.map((o) => o.code),
    ...(data.pairId ? { pairId: pairId ?? data.pairId } : {}),
  };
  delete base.sideTopDims;
  if (!data.pairId) return [base];
  const flip = { ...base, [axes.wedgeAxis]: base[axes.wedgeAxis] + (offset?.du ?? 0),
    [axes.wedgeHeightAxis]: base[axes.wedgeHeightAxis] + (offset?.dv ?? data.h2), wedgeFlip: true,
    stackable: unit.baseStackable !== false && !orientation.sideTop };
  return [base, flip];
}

export function unpackUnplacedWedge(item: PackedItem): PackedItem[] {
  const data = wedgeUnits.get(item);
  if (!data) return [item];
  const single = singleWedgeUnit(item);
  const orientation: WedgeOrientation = { code: "LWH", dims: [single.L, single.W, single.H], sideTop: false };
  return Array.from({ length: item.count }, () => {
    const [part] = wedgeUnitParts(single, { x: 0, y: 0, z: 0, L: single.L, W: single.W, H: single.H }, orientation);
    delete part._zone;
    delete part._zoneIdx;
    return part;
  });
}
