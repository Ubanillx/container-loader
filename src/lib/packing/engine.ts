/**
 * 装箱引擎：旧版 container-loader-worker.js（.reference/worker.beauty.js）的完整移植。
 * 方箱沿用旧版算法；斜面箱以独立的几何与朝向规则扩展落位。
 *
 * 旧版移植时的结构调整：
 *   1. currentPalletSpec()（读 document）→ 显式 PalletSpec 参数，缺省不提供默认值。
 *   2. window.__clPlanIdx → 模块级 planIndex（setPlanIndex）；packUniformGrid 读取该值。
 *   3. isEn/isJa 由 runPackingJob 根据 job.lang 设置（旧版在 worker onmessage 设置）。
 *   4. buildItems/calculateAutoQuantity 的 goods 默认参数移除，改为显式传入。
 */
import { AUTO_QUANTITY_NOTICE, MAX_AUTO_QUANTITY, MAX_PACKING_ITEMS, PACK_ORDERS, PACKING_EPS } from "./constants";
import type {
  ContainerResult,
  ContainerSpec,
  Goods,
  PackOrder,
  PackedItem,
  PackingJob,
  PackingResult,
  PlanOption,
  UnplacedItem,
} from "./types";
import { applyHandlingMarks, clearDerivedHandlingMarks, effectiveOrientationCodes, manualOrientationLock, orientations, resolveOrientationLock, selectedSideTopDims } from "./orientation";
import { solveFleet } from "./fleetSolver";
import { solveAssignedFleet } from "./assignedFleet";
import { createPackingProgress, type PackingProgressObserver } from "./progress";
import {
  SpatialHash,
  type SupportResult,
  type SupportState,
  checkPackingTime,
  clearanceNeighbors,
  clearanceOverlap,
  commitPackingSupport,
  getPackingDeadline,
  packingLoadDeltas,
  packingSupport,
  inside,
  recomputeContainer,
  setPackingDeadline,
  sideTopDims,
  syncSideTop,
  validateGoodsInput,
  withPackingBudget,
} from "./validate";
import { makeWedgePallet, palletLevelLayout, syncPalletQuantity, wedgePalletPlan, type PalletSpec } from "./pallet";
import { fitCount, toCount, toGrams, toMm, usableHeight } from "./units";
import { contactFaces, goodVolume, isLShapeItem, isWedgeGood, isWedgeItem, itemVolume, pointInPolygon, pointInsideItem, polygonIntersectionArea } from "./wedge";
import { createWedgeUnits, singleWedgeUnit, unpackUnplacedWedge, wedgeGridPlans, wedgeUnit, wedgeUnitParts, type WedgeOrientation } from "./wedgePacking";
import { canLoadLayerPlan, floorPlan, layerCombinationPlans, unitWeightLimit, type LayerPlan, type LayerRegion } from "./layerPlans";
import { canEnterAfterGroups, loaderSequence } from "./loadingGuideRoute";
import { canEnter, fitsStraight, recoveryMessage } from "./tiltLoading";
import { interiorPreview } from "./interiorPreview";
import { hasPackingZones } from "./zones";
import { FactoryFront, factoryKey, factoryOrder } from "./factoryZones";
import { improvedShapePlans, shapeCandidates } from "./shapePlans";
import type { WedgeGridPlan } from "./wedgePacking";

// 供主线程复用的 Worker 侧符号（contract §3）
export { applyHandlingMarks, orientations, resolveOrientationLock } from "./orientation";
export {
  computeWeightBalance,
  revalidateContainer as validateContainer,
  recomputeContainer as finalizeContainer,
  validateGoodsInput,
} from "./validate";

// ---------------------------------------------------------------------------
// 模块级运行时状态（替代旧版全局 window / isEn / isJa）
// ---------------------------------------------------------------------------

let isEn = false;
let isJa = false;
type GridSelection = "default" | "explicit" | "autoQuantity" | "autoTrial";
// Dense single-SKU jobs use a complete-layer probe once they exceed this size.
const DENSE_AUTO_TRIAL_UNITS = 5000;

function hasLoadingSequence(result: PackingResult): boolean {
  return result.containers.length > 0 && result.containers.every((container) => loaderSequence(container.items, container.spec) !== null);
}
/** 旧版 window.__clPlanIdx（同一 job 内的 uniform grid 方案选择） */
let planIndex = 0;

/** 显式设置 uniform grid 方案序号（语义同 PackingJob.planIndex） */
export function setPlanIndex(index: number): void {
  planIndex = Math.max(0, Number(index) || 0);
}


/** 由 runPackingJob 按 job.lang 设置（旧 worker onmessage 行为） */
export function setPackingLang(lang?: string): void {
  isEn = String(lang || "").startsWith("en");
  isJa = String(lang || "").startsWith("ja");
}

// ---------------------------------------------------------------------------
// 内部类型
// ---------------------------------------------------------------------------

interface Point {
  x: number;
  y: number;
  z: number;
}

interface WorkContainer extends ContainerResult, SupportState {
  factoryFront?: FactoryFront;
  points: Point[];
  pointSet: Set<string>;
}

interface ZoneRange {
  x0: number;
  x1: number;
}

interface Zone {
  key: number | string;
  items: PackedItem[];
  vol: number;
  priority: number;
  maxDim: number;
  x0: number;
  x1: number;
  len: number;
  overlap?: number;
}

interface Bounds {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  z1: number;
}

/** 旧版 `t._zone` 运行时是区间对象（类型契约写作 number，保持运行时不变） */
function zoneOf(item: PackedItem): ZoneRange | undefined {
  return item._zone as unknown as ZoneRange | undefined;
}

function packingUnitVolume(item: PackedItem): number {
  const wedge = wedgeUnit(item);
  return wedge ? goodVolume({ l: item.L, w: item.W, h: wedge.h1, h2: wedge.h2, l2: wedge.l2, shape: wedge.shape }) * item.count : itemVolume(item);
}

function setZone(item: PackedItem, zone: ZoneRange, index: number): void {
  item._zone = zone as unknown as number;
  item._zoneIdx = index;
}

// ---------------------------------------------------------------------------
// 货物展开（buildItems）
// ---------------------------------------------------------------------------

export function isValidGoodSize(good: Pick<Goods, "l" | "w" | "h">): boolean {
  return toMm(good.l) > 0 && toMm(good.w) > 0 && toMm(good.h) > 0;
}

/** 把 Goods[] 展开为装柜单元（托盘按整托展开），需显式传入容器托盘参数 */
export function buildItems(goodsList: Goods[], palletSpec: PalletSpec & Partial<ContainerSpec> & { gap?: number }): PackedItem[] {
  validateGoodsInput(goodsList);
  const out: PackedItem[] = [];
  for (const input of goodsList) {
    const good = palletSpec.legacyCartonLayout ? input : { ...input };
    if (!palletSpec.legacyCartonLayout) clearDerivedHandlingMarks(good);
    applyHandlingMarks(good);
    const wedge = isWedgeGood(good);
    if (!palletSpec.legacyCartonLayout && !good.isPallet && !wedge) {
      good.lockedOrientation = palletSpec.gap === undefined ? manualOrientationLock(good) :
        resolveOrientationLock(good, { ...palletSpec, w: palletSpec.w ?? palletSpec.doorW }, palletSpec.gap);
    }
    const dimL = wedge ? good.l : toMm(good.l);
    const dimW = wedge ? good.w : toMm(good.w);
    const dimH = wedge ? good.h : toMm(good.h);
    const unitWeight = toGrams(good.weight);
    const qty = toCount(good.qty);
    if (!(dimL > 0 && dimW > 0 && dimH > 0 && qty > 0)) continue;

    if (good.isPallet) {
      const palletL = toMm(good.palletL);
      const palletW = toMm(good.palletW);
      const palletH = Math.max(1, toMm(good.palletH) || 150);
      const wedgePlan = wedge ? wedgePalletPlan({ ...good, palletL, palletW, palletH }, palletSpec) : null;
      if (wedge && !wedgePlan) continue;
      const perLayer = wedgePlan?.perLayer ?? syncPalletQuantity(good, palletSpec);
      if (wedgePlan) {
        good.perPallet = wedgePlan.perPallet;
        good.palletResolvedLayers = wedgePlan.layers;
        good.palletLayerNote = wedgePlan.reason;
      }
      const layout = wedgePlan?.layout ?? palletLevelLayout(palletL, palletW, dimL, dimW, Number(good.palletPerLayer),
        palletSpec.legacyCartonLayout || good.allowRotate !== false);
      const resolvedLayers = toCount(good.palletResolvedLayers);
      if (!(perLayer > 0 && resolvedLayers > 0 && layout)) continue;
      const perPallet = Math.max(1, toCount(good.perPallet) || perLayer * resolvedLayers);
      const unitL = Math.max(palletL, layout.usedL || palletL);
      const unitW = Math.max(palletW, layout.usedW || palletW);
      good.perPallet = perPallet;
      const units = Math.ceil(qty / perPallet);
      if (out.length + units > MAX_PACKING_ITEMS) {
        throw new Error("装载单元超过 " + MAX_PACKING_ITEMS + " 件，请分批计算");
      }
      for (let k = 0; k < units; k++) {
        const count = k < units - 1 ? perPallet : qty - perPallet * (units - 1);
        if (count <= 0) continue;
        const wedgePallet = wedgePlan && makeWedgePallet(good, wedgePlan, count, palletL, palletW, palletH);
        const goodsHeight = wedgePallet ? wedgePallet.height : Math.max(1, Math.ceil(count / perLayer)) * dimH;
        out.push({
          refId: good.id,
          name: good.name + (units > 1 ? " 托" + (k + 1) : ""),
          L: unitL,
          W: unitW,
          H: palletH + goodsHeight,
          weight: count * unitWeight + toGrams(good.palletWeight),
          allowRotate: !!good.allowRotate,
          allowSide: false,
          priority: +good.priority || 2,
          group: good.group || "",
          isPallet: true,
          count,
          colorKey: good.id,
          palletH,
          goodsH: goodsHeight,
          faceLock: good.palletFace === "long" || good.palletFace === "short" ? good.palletFace : "",
          palletL,
          palletW,
          overhangL: Math.max(0, (unitL - palletL) / 2),
          overhangW: Math.max(0, (unitW - palletW) / 2),
          stackable: !wedge && good.stackable !== false,
          maxTopWeight: toGrams(good.maxTopWeight),
          maxLayers: toCount(good.maxLayers),
          ...(wedgePallet ? { wedgePallet: wedgePallet.cargo } : {}),
        } as unknown as PackedItem);
      }
    } else {
      if (out.length + qty > MAX_PACKING_ITEMS) {
        throw new Error("装载单元超过 " + MAX_PACKING_ITEMS + " 件，请分批计算");
      }
      const base = {
          refId: good.id,
          name: good.name,
          L: dimL,
          W: dimW,
          H: dimH,
          weight: unitWeight,
          allowRotate: !!good.allowRotate,
          allowSide: !!good.allowSide,
          allowSideW: !!good.allowSideW,
          allowStandL: !!good.allowStandL,
          priority: +good.priority || 2,
          group: good.group || "",
          isPallet: false,
          count: 1,
          colorKey: good.id,
          stackable: good.stackable !== false,
          maxTopWeight: toGrams(good.maxTopWeight),
          maxLayers: toCount(good.maxLayers),
          lockedOrientation: (good.lockedOrientation || null) as unknown as string | null,
          allowSideTop: !!good.allowSideTop,
          sideTopDims: good.allowSideTop ? sideTopDims(dimL, dimW, dimH) : null,
          baseStackable: good.stackable !== false,
      } as unknown as PackedItem;
      if (wedge) out.push(...createWedgeUnits(base, good, qty, palletSpec));
      else {
        if (good.allowedOrientations?.length) {
          const codes = effectiveOrientationCodes(good);
          base.allowedOrientations = orientations(base, codes);
          if (good.allowSideTop) base.sideTopDims = selectedSideTopDims(dimL, dimW, dimH, codes);
        }
        for (let k = 0; k < qty; k++) out.push({ ...base });
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// 落位辅助（placedItem / overlap / inside）
// ---------------------------------------------------------------------------

function insideBox(x: number, y: number, z: number, box: Parameters<typeof pointInsideItem>[0]): boolean {
  if (isWedgeItem(box)) return pointInsideItem(box, { x, y, z });
  return x > box.x && x < box.x + box.L && y > box.y && y < box.y + box.W && z > box.z && z < box.z + box.H;
}

function placedItem(item: PackedItem, placement: Partial<PackedItem>): PackedItem {
  return syncSideTop({
    ...item,
    ...placement,
    allowedOrientations: item.allowedOrientations || orientations(item),
    loadAbove: 0,
  });
}

// ---------------------------------------------------------------------------
// 分区（planZones）
// ---------------------------------------------------------------------------

export function planZones(items: PackedItem[], x0: number, x1: number, overlap?: number): Zone[] | null {
  const byKey = new Map<number | string, Zone>();
  for (const item of items) {
    const key =
      item.refId != null ? item.refId : item.colorKey != null ? item.colorKey : "__nogroup__";
    let zone = byKey.get(key);
    if (!zone) {
      zone = { key, items: [], vol: 0, priority: 0, maxDim: 0, x0, x1, len: 0 };
      byKey.set(key, zone);
    }
    zone.items.push(item);
    zone.vol += packingUnitVolume(item);
    const priority = +item.priority || 2;
    if (priority > zone.priority) zone.priority = priority;
    const maxDim = Math.max(item.L, item.W, item.H);
    if (maxDim > zone.maxDim) zone.maxDim = maxDim;
  }
  const zones = [...byKey.values()];
  if (zones.length < 2) return null;
  zones.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    const aKey = a.key as unknown as string;
    const bKey = b.key as unknown as string;
    return aKey < bKey ? -1 : aKey > bKey ? 1 : 0;
  });
  const totalVol = zones.reduce((sum, zone) => sum + zone.vol, 0) || 1;
  const available = Math.max(1, x1 - x0);
  let cursor = x1;
  for (const zone of zones) {
    const length = Math.max(1, (available * zone.vol) / totalVol);
    zone.x1 = cursor;
    zone.x0 = Math.max(x0, cursor - length);
    zone.len = zone.x1 - zone.x0;
    cursor = zone.x0;
  }
  for (let i = 0; i < zones.length - 1; i++) {
    const left = zones[i];
    const right = zones[i + 1];
    const requestedOverlap = Number(overlap) || 0;
    let overlapLen =
      requestedOverlap > 0 ? requestedOverlap : (left.maxDim + right.maxDim) / 2;
    overlapLen = Math.max(0, Math.min(overlapLen, Math.min(left.len, right.len) / 2));
    left.x0 = Math.max(x0, left.x0 - overlapLen);
    left.overlap = overlapLen;
  }
  zones.forEach((zone, index) => {
    const range: ZoneRange = { x0: zone.x0, x1: zone.x1 };
    for (const item of zone.items) setZone(item, range, index);
  });
  return zones;
}

// ---------------------------------------------------------------------------
// 砖式整托排布（packBrick）
// ---------------------------------------------------------------------------

export function packBrick(
  items: PackedItem[],
  spec: ContainerSpec,
  gap: number,
  order: PackOrder,
  modern = false,
): PackingResult | null {
  const contL = +spec.l;
  const contW = +spec.w;
  const contH = usableHeight(spec);
  const maxLoad = +spec.maxLoad;
  const doorW = +spec.doorW || contW;
  const doorH = +spec.doorH || +spec.h;
  const gapL = +gap;
  const gapW = +gap;
  const first = items[0];
  const unitL = +first.L;
  const unitW = +first.W;
  const bounds: Bounds = { x0: gapL, x1: contL - gapL, y0: gapW, y1: contW - gapW, z0: 0, z1: contH - 0 };
  const minSide = Math.min(unitL, unitW);
  const maxPerRow = minSide > 0 ? Math.max(1, Math.floor(contW / minSide)) : 0;
  if (maxPerRow > 4096) return null;
  const orientationPairs = (
    [
      [unitL, unitW],
      [unitW, unitL],
    ] as [number, number][]
  ).filter((pair) => pair[1] <= doorW + 1e-6 && items.every((item) => +item.H <= doorH + 1e-6));
  if (orientationPairs.length === 0) return null;

  let bestCount = 0;
  let best: { oA: [number, number]; oB: [number, number]; rA: number; rB: number } | null = null;
  for (const orA of orientationPairs) {
    for (const orB of orientationPairs) {
      for (let rowsA = 1; rowsA <= maxPerRow; rowsA++) {
        for (let rowsB = 0; rowsB <= maxPerRow - rowsA; rowsB++) {
          if (!(rowsB & 255)) checkPackingTime();          const rows = rowsA + rowsB;
          if (rowsA * orA[1] + rowsB * orB[1] + Math.max(0, rows - 1) * gapW > contW - 2 * gapW + 1e-6) continue;
          const count =
            rowsA * fitCount(contL, orA[0], gapL) + rowsB * fitCount(contL, orB[0], gapL);
          if (count > bestCount) {
            bestCount = count;
            best = { oA: orA, oB: orB, rA: rowsA, rB: rowsB };
          }
        }
      }
    }
  }
  if (!best) return null;
  const chosen = best as { oA: [number, number]; oB: [number, number]; rA: number; rB: number };

  const fromDoor = order === "door" || order === "side";
  const unitQueue = items.slice();
  unitQueue.sort(
    (a, b) =>
      (Number(a.priority) || 2) - (Number(b.priority) || 2) ||
      (a.group < b.group ? -1 : a.group > b.group ? 1 : 0) ||
      (Number(b.weight) || 0) - (Number(a.weight) || 0)
  );
  const containers: ContainerResult[] = [];
  const warnings: string[] = [];

  const rowOrder = fromDoor
    ? [
        { n: chosen.rB, o: chosen.oB },
        { n: chosen.rA, o: chosen.oA },
      ]
    : [
        { n: chosen.rA, o: chosen.oA },
        { n: chosen.rB, o: chosen.oB },
      ];
  let rowY = bounds.y0;
  const rowsList: { o: [number, number]; y0: number }[] = [];
  for (const group of rowOrder) {
    for (let k = 0; k < group.n; k++) {
      rowsList.push({ o: group.o, y0: rowY });
      rowY += group.o[1] + gapW;
    }
  }
  const cells: { x: number; y: number; L: number; W: number; key: number }[] = [];
  for (let idx = 0; idx < rowsList.length; idx++) {
    const row = rowsList[idx];
    const perRow = fitCount(contL, row.o[0], gapL);
    for (let k = 0; k < perRow; k++) {
      cells.push({
        x: bounds.x0 + k * (row.o[0] + gapL),
        y: row.y0,
        L: row.o[0],
        W: row.o[1],
        key: order === "inside" ? 1e4 * k + idx : 1e4 * idx + k,
      });
    }
  }
  if (cells.length === 0) return null;
  if (items.some((item) => +item.H > bounds.z1 + 1e-6 || +item.weight > maxLoad)) return null;
  cells.sort((a, b) => a.key - b.key);

  const interiorVol = contL * contW * spec.h;
  let iterations = 0;
  const pool = unitQueue;
  while (pool.length > 0) {
    checkPackingTime();
    if (spec.singleContainer && containers.length) break;
    if (++iterations > 2e5) break;
    const container: ContainerResult = {
      index: containers.length,
      items: [],
      usedVol: 0,
      usedWeight: 0,
      warnings: [],
      spec,
      loadRate: 0,
    };
    containers.push(container);
    const stackSlots = cells.map((cell) => ({
      x: cell.x,
      y: cell.y,
      L: cell.L,
      W: cell.W,
      usedH: 0,
      items: [] as PackedItem[],
    }));
    let placedAny = false;
    for (const slot of stackSlots) {
      let progress = true;
      while (progress) {
        checkPackingTime();
        progress = false;
        let pick = -1;
        let pickHeight = -1;
        for (let idx = 0; idx < pool.length; idx++) {
          const cand = pool[idx];
          if (slot.usedH + +cand.H > bounds.z1 + 1e-6) continue;
          if ((Number(cand.maxLayers) || 0) > 0 && slot.items.length + 1 > Number(cand.maxLayers)) continue;
          if (container.usedWeight + +cand.weight > maxLoad + 1e-6) continue;
          let ok = true;
          for (let s = 0; s < slot.items.length; s++) {
            const below = slot.items[s];
            const maxTop = Number(below.maxTopWeight) || 0;
            if (below.stackable === false || (spec.strictStackLayers &&
              Number(below.maxLayers) > 0 && slot.items.length - s + 1 > Number(below.maxLayers))) {
              ok = false;
              break;
            }
            if (!(maxTop > 0)) continue;
            let aboveWeight = +cand.weight || 0;
            for (let q = s + 1; q < slot.items.length; q++) {
              aboveWeight += +slot.items[q].weight || 0;
            }
            if (aboveWeight > maxTop) {
              ok = false;
              break;
            }
          }
          if (ok && +cand.H > pickHeight) {
            pickHeight = +cand.H;
            pick = idx;
          }
        }
        if (pick >= 0) {
          const unit = pool[pick];
          const placed: PackedItem = {
            ...unit,
            allowedOrientations: orientations(unit),
            x: slot.x,
            y: slot.y,
            z: slot.usedH,
            L: slot.L,
            W: slot.W,
            H: +unit.H,
            name: unit.name,
            refId: unit.refId,
            priority: unit.priority,
            group: unit.group,
            isPallet: true,
            count: unit.count,
            colorKey: unit.colorKey,
            weight: unit.weight,
            stackable: unit.stackable !== false,
            allowRotate: unit.allowRotate !== false,
            maxTopWeight: Number(unit.maxTopWeight) || 0,
            palletH: Number(unit.palletH) || 150,
            goodsH: +unit.H - (Number(unit.palletH) || 150),
          };
          container.items.push(placed);
          container.usedVol += slot.L * slot.W * +unit.H;
          container.usedWeight += +unit.weight;
          slot.usedH += +unit.H;
          slot.items.push(unit);
          pool.splice(pick, 1);
          progress = true;
          placedAny = true;
        }
      }
    }
    if (!placedAny && pool.length > 0) return null;
    recomputeContainer(container, spec, gap, interiorVol, maxLoad, true, modern);
    warnings.push(...container.warnings);
    if (!placedAny) break;
  }
  if ((pool.length > 0 && !spec.singleContainer) || containers.length === 0) return null;
  return {
    containers,
    unplaced: pool.map((item) => ({ ...item, reason: "限定单柜：当前方案未找到可用位置" })),
    warnings,
    spec,
    gap,
    interiorVol,
    maxLoad,
    _plan: "brick",
    _perLayer:
      chosen.rA * Math.floor(contL / chosen.oA[0]) + chosen.rB * Math.floor(contL / chosen.oB[0]),
  } as unknown as PackingResult;
}

// ---------------------------------------------------------------------------
// 主装箱（pack）
// ---------------------------------------------------------------------------

export function pack(
  inputItems: PackedItem[],
  spec: ContainerSpec,
  gap: number,
  order: PackOrder,
  fleetTrial = false,
  selection?: GridSelection,
  separateFloors = false,
): PackingResult {
  checkPackingTime();
  if (inputItems.length > MAX_PACKING_ITEMS) throw new Error("装载单元过多，请分批计算");
  if (
    ![spec.l, spec.w, spec.h, spec.doorW, spec.doorH, spec.maxLoad, gap].every(Number.isFinite) ||
    Math.min(spec.l, spec.w, spec.h, spec.doorW, spec.doorH, spec.maxLoad) <= 0 ||
    gap < 0 ||
    2 * gap >= Math.min(spec.l, spec.w)
  ) {
    throw new Error("柜型参数无效");
  }
  if (
    inputItems.some(
      (item) =>
        ![item.L, item.W, item.H, item.weight].every(Number.isFinite) ||
        Math.min(item.L, item.W, item.H) <= 0 ||
        item.weight < 0
    )
  ) {
    throw new Error("货物尺寸或重量无效");
  }
  const items = inputItems.slice();
  const hasWedgeUnits = items.some((item) => wedgeUnit(item));
  const hasLShapes = hasWedgeUnits && items.some((item) => wedgeUnit(item)?.shape === "l_shaped");
  const hasWedge = hasWedgeUnits || items.some((item) => item.wedgePallet || (item.shape && item.shape !== "box"));
  const sample = items[Math.floor(items.length / 2)];
  const cellSize = hasWedge && sample ? Math.max(80, Math.min(500, Math.max(sample.L, sample.W, sample.H))) : 500;
  const startedAt = Date.now();
  const contL = +spec.l;
  const contW = +spec.w;
  const contH = usableHeight(spec);
  const maxLoad = +spec.maxLoad;
  const gapL = +gap;
  const gapW = +gap;
  const bounds: Bounds = { x0: gapL, x1: contL - gapL, y0: gapW, y1: contW - gapW, z0: 0, z1: contH - 0 };
  const sameSku = !!spec.sameSkuStackOnly;
  const noLoose = !!spec.noLooseOnPallet;
  const factories = spec.strictGroups ? factoryOrder(items, spec.groupOrder) : [];
  const splitZones = factories.length > 1;
  if (spec.strictGroups) spec = { ...spec, groupOrder: spec.groupOrder ?? factories, zonePacking: false };
  const ranks = new Map(factories.map((key, i) => [key, i]));
  const zones = hasPackingZones(spec, items)
    ? planZones(items, bounds.x0, bounds.x1, spec.zoneOverlap) : null;
  const packOrder: PackOrder = splitZones && order === "door" ? "inside" : order || "bottom";
  let maxUnitHeight = 1;
  for (const item of items) {
    const height = item.isPallet
      ? (Number(item.palletH) || 0) + (Number(item.goodsH) || 0)
      : Math.max(item.L, item.W, item.H);
    if (height > maxUnitHeight) maxUnitHeight = height;
  }
  const priorityRank: Record<number, number | undefined> = { 1: 0, 2: 1, 3: 2 };
  items.sort(
    (a, b) =>
      (splitZones ? ranks.get(factoryKey(a))! - ranks.get(factoryKey(b))! : 0) ||
      (zones ? (a._zoneIdx ?? 0) - (b._zoneIdx ?? 0) : 0) ||
      (priorityRank[a.priority] ?? 1) - (priorityRank[b.priority] ?? 1) ||
      (a.group < b.group ? -1 : a.group > b.group ? 1 : 0) ||
      b.L * b.W * b.H - a.L * a.W * a.H
  );

  // 同规格整托：优先砖式排布
  if (!splitZones && !zones && items.length > 0 && items.every((item) => item.isPallet && item.allowRotate && !item.faceLock)) {
    const first = items[0];
    if (
      items.every(
        (item) => +item.L === +first.L && +item.W === +first.W && Number(item.palletH) === Number(first.palletH)
      ) &&
      +first.L !== +first.W
    ) {
      try {
        const brick = packBrick(items, spec, gap, packOrder, Boolean(selection));
        if (brick && brick.containers.length > 0) return brick;
      } catch (err) {
        if ((err as { code?: string }).code !== "INVALID_PACKING_LAYOUT") throw err;
      }
    }
  }
  // 同规格散货：优先统一网格
  if (!zones && hasWedgeUnits && wedgeUnit(items[0]) && items.every((item) =>
    item.refId === items[0].refId && wedgeUnit(item))) {
    try {
      const grid = packWedgeGrid(items, spec, gap, packOrder, items[0], fleetTrial, selection);
      if (grid) return grid;
    } catch (err) {
      if ((err as { code?: string }).code !== "INVALID_PACKING_LAYOUT") throw err;
    }
  }
  if (!splitZones && !hasWedgeUnits && !zones && items.length > 0 && items.every((item) => !item.isPallet)) {
    const first = items[0];
    if (
      items.every(
        (item) =>
          +item.L === +first.L &&
          +item.W === +first.W &&
          +item.H === +first.H &&
          !!item.allowRotate === !!first.allowRotate &&
          !!item.allowSide === !!first.allowSide &&
          !!item.allowSideW === !!first.allowSideW &&
          !!item.allowStandL === !!first.allowStandL &&
          item.allowedOrientations?.join(";") === first.allowedOrientations?.join(";") &&
          (!item.allowedOrientations || item.sideTopDims?.join(";") === first.sideTopDims?.join(";")) &&
          (Number(item.weight) || 0) === (Number(first.weight) || 0) &&
          (Number(item.maxTopWeight) || 0) === (Number(first.maxTopWeight) || 0) &&
          (Number(item.maxLayers) || 0) === (Number(first.maxLayers) || 0) &&
          (item.stackable !== false) === (first.stackable !== false) &&
          item.priority === first.priority &&
          item.group === first.group &&
          !!item.allowSideTop === !!first.allowSideTop
      )
    ) {
      const modern = Boolean(selection || first.allowedOrientations);
      const options = uniformGridOptions(spec, gap, first, modern);
      const place = (index: number) => placeGridOptions(items, spec, gap, packOrder, first, options, index, modern);
      let grid: PackingResult | null = null;
      const loadLimit = unitWeightLimit(first.weight, spec.maxLoad);
      if (modern && (options[0]?.total ?? 0) < loadLimit) {
        try {
          const layered = packLayeredGrid(items, spec, gap, packOrder, first, options[0]?.total ?? 0, selection);
          if (layered) return layered;
        } catch (err) {
          if ((err as { code?: string }).code !== "INVALID_PACKING_LAYOUT") throw err;
        }
      }
      try {
        grid = modern ? selectGridPlacement(place, planIndex, selection) : place(planIndex);
      } catch (err) {
        if ((err as { code?: string }).code !== "INVALID_PACKING_LAYOUT") throw err;
      }
      try {
        const uniformCapacity = Math.min(grid?._plans?.[0]?.total ?? 0, loadLimit);
        if (!modern && (uniformCapacity < loadLimit || !grid)) {
          // Keep the demand-based gate for callers on the legacy orientation contract.
          const uniform = !planIndex || !grid || (grid.containers.length === 1 && !grid.unplaced.length)
            ? grid : place(0);
          const layered = packLegacyLayeredGrid(items, spec, gap, packOrder, first, uniform, 0);
          if (layered && (!uniform || betterThan(layered, uniform) || fillsEarlierContainer(layered, uniform))) {
            grid = planIndex ? packLegacyLayeredGrid(items, spec, gap, packOrder, first, uniform, planIndex) : layered;
          }
        }
      } catch (err) {
        const code = (err as { code?: string }).code;
        if (code === "PACKING_TIMEOUT" && grid) return grid;
        if (code !== "INVALID_PACKING_LAYOUT") throw err;
      }
      if (grid && grid.containers.length > 0) return grid;
    }
  }

  const containers: WorkContainer[] = [];
  const warnings: string[] = [];

  const pointKey = (x: number, y: number, z: number) => {
    const digits = hasLShapes ? 3 : 0;
    return x.toFixed(digits) + "," + y.toFixed(digits) + "," + z.toFixed(digits);
  };

  function addPoint(container: WorkContainer, x: number, y: number, z: number): void {
    if (x < bounds.x0 - 1e-6 || y < bounds.y0 - 1e-6 || z < bounds.z0 - 1e-6) return;
    if (x > bounds.x1 + 1e-6 || y > bounds.y1 + 1e-6 || z > bounds.z1 + 1e-6) return;
    const key = pointKey(x, y, z);
    if (container.pointSet.has(key)) return;
    const occupied = container.hash.intersects({ x, y, z, L: 1, W: 1, H: 1 }, hasWedge
      ? (box) => insideBox(x, y, z, box)
      : (box) => inside(x, y, z, box));
    if (occupied) return;
    container.pointSet.add(key);
    container.points.push({ x, y, z });
    let cursor = container.points.length - 1;
    while (cursor > 0 && container.points[cursor - 1].z > container.points[cursor].z) {
      const swap = container.points[cursor - 1];
      container.points[cursor - 1] = container.points[cursor];
      container.points[cursor] = swap;
      cursor--;
    }
  }

  /** 求 (x,y) 位置在 z 阈值以下可落点的顶面高度（旧 S） */
  function supportTopAt(
    container: WorkContainer,
    x: number,
    y: number,
    zLimit: number
  ): Point {
    let top = bounds.z0;
    for (const item of container.items) {
      if (hasLShapes && isLShapeItem(item)) {
        for (const face of contactFaces(item, true)) {
          if (face.z <= zLimit + PACKING_EPS && pointInPolygon([x, y], face.polygon)) top = Math.max(top, face.z);
        }
        continue;
      }
      const itemTop = item.z + item.H;
      if (itemTop > zLimit + 0.01) continue;
      if (x >= item.x - 0.01 && x <= item.x + item.L + 0.01 && y >= item.y - 0.01 && y <= item.y + item.W + 0.01) {
        top = Math.max(top, itemTop);
      }
    }
    return { x, y, z: top };
  }

  function newContainer(): WorkContainer {
    const container: WorkContainer = {
      index: containers.length,
      items: [],
      usedVol: 0,
      usedWeight: 0,
      warnings: [],
      spec,
      loadRate: 0,
      points: [],
      pointSet: new Set(),
      hash: new SpatialHash(cellSize),
      supportLinks: new Map(),
      hasWedge,
    };
    if (spec.strictGroups) container.factoryFront = new FactoryFront(gap,
      sameSku || separateFloors ? undefined : spec.groupOrder, spec.manualGroupOrder);
    containers.push(container);
    addPoint(container, bounds.x0, bounds.y0, bounds.z0);
    if (zones) for (const zone of zones) addPoint(container, zone.x0, bounds.y0, bounds.z0);
    return container;
  }

  function prunePoints(container: WorkContainer): void {
    if (container.points.length < MAX_PACKING_ITEMS) return;
    const keepAbove = 3 * maxUnitHeight;
    let maxZ = 0;
    for (const point of container.points) if (point.z > maxZ) maxZ = point.z;
    const threshold = maxZ - keepAbove;
    if (threshold <= 0) return;
    container.points = container.points.filter((point) => point.z >= threshold - 1e-6);
    container.pointSet = new Set(
      container.points.map(({ x, y, z }) => pointKey(x, y, z))
    );
  }

  function placementScore(placement: { x: number; y: number; z: number; L: number; W: number }, item: PackedItem): number {
    if (!splitZones && item.priority === 3) return 1e6 * placement.z + 1e3 * (bounds.x1 - (placement.x + placement.L)) + placement.y;
    switch (packOrder) {
      case "inside":
        return 1e6 * placement.x + 1e3 * placement.z + placement.y;
      case "door":
        return 1e6 * (bounds.x1 - (placement.x + placement.L)) + 1e3 * placement.z + placement.y;
      case "side":
        return 1e6 * placement.y + 1e3 * placement.z + placement.x;
      default:
        return 1e6 * placement.z + 1e3 * placement.x + placement.y;
    }
  }

  interface Placement {
    x: number;
    y: number;
    z: number;
    L: number;
    W: number;
    H: number;
    weight: number;
    maxLayers?: number;
    refId: number;
    support: SupportResult;
    deltas: Map<PackedItem, number>;
    wedgeParts?: SupportedPart[];
  }

  const gridCache = new Map<string, PlacementChoice[]>();

  function findPlacement(item: PackedItem, container: WorkContainer): Placement | null {
    if (container.usedWeight + (Number(item.weight) || 0) > maxLoad + 1e-6) return null;
    let bestPlacement: Placement | null = null;
    let bestScore = Infinity;
    let foundZ: number | null = null;
    if (fleetTrial) {
      if (Date.now() > getPackingDeadline()) return null;
    } else checkPackingTime();
    const wedge = hasWedgeUnits ? wedgeUnit(item) : undefined;
    const cacheKey = wedge ? "" : [
      item.isPallet,
      item.L,
      item.W,
      item.H,
      item.allowRotate,
      item.allowSide,
      item.allowSideW,
      item.allowStandL,
      item.faceLock,
      item.maxLayers,
      item.stackable,
      item.maxTopWeight,
      item.weight,
      item.allowSideTop,
      item.lockedOrientation,
      item.allowedOrientations?.join(";"),
      item.allowedOrientations ? item.sideTopDims?.join(";") : undefined,
    ].join("|");
    let choices: readonly PlacementChoice[] | undefined = wedge?.orientations ?? gridCache.get(cacheKey);
    if (!choices) {
      const boxChoices: PlacementChoice[] = [];
      for (const orientation of orientations(item)) {
        if (!canEnter(spec, ...orientation, item.isPallet)) continue;
        let layers = fitCount(contH, orientation[2], 0);
        if (Number(item.maxLayers) > 0) layers = Math.min(layers, Number(item.maxLayers));
        if (item.stackable === false) layers = Math.min(layers, 1);
        if (Number(item.maxTopWeight) > 0 && item.weight > 0) {
          layers = Math.min(layers, 1 + Math.floor(Number(item.maxTopWeight) / item.weight));
        }
        if (item.sideTopDims && item.sideTopDims.some((d) => d.join("|") === orientation.join("|"))) {
          layers = Math.min(layers, 1);
        }
        const grid = fitCount(contL, orientation[0], gapL) * fitCount(contW, orientation[1], gapW) * layers;
        boxChoices.push({ dims: orientation, gridBonus: hasWedgeUnits ? 0 : -1e12 * grid });
      }
      gridCache.set(cacheKey, boxChoices);
      choices = boxChoices;
    }
    const fastBox = !container.hasWedge;
    const zone = zoneOf(item);
    const { hash } = container;
    const front = container.factoryFront;
    const checkEntry = splitZones && ranks.get(factoryKey(item))! > 0;
    if (front) {
      for (const edge of front.begin(factoryKey(item))) {
        addPoint(container, Math.max(edge.x, gap), Math.max(edge.y, gap), 0);
        addPoint(container, Math.max(edge.x, gap), gap, 0);
      }
    }

    for (const point of container.points) {
      if (fleetTrial) {
        if (Date.now() > getPackingDeadline()) return bestPlacement;
      } else checkPackingTime();
      if (packOrder === "bottom" && foundZ !== null && point.z > foundZ + 1e-6) break;
      if (point.x < bounds.x0 - 0.01 || point.y < bounds.y0 - 0.01 || point.z < bounds.z0 - 0.01) continue;
      for (const choice of choices) {
        const [dimL, dimW, dimH] = choice.dims;
        const right = point.x + dimL;
        if (right > bounds.x1 + 0.01 || point.y + dimW > bounds.y1 + 0.01 || point.z + dimH > bounds.z1 + 0.01) continue;
        if (zone && (point.x < zone.x0 - 0.01 || right > zone.x1 + 0.01)) continue;
        const candidate = {
          x: point.x,
          y: point.y,
          z: point.z,
          L: dimL,
          W: dimW,
          H: dimH,
          weight: item.weight,
          maxLayers: item.maxLayers,
          refId: item.refId,
        };
        if (front && !front.allows(candidate)) continue;
        if (choice.code) {
          const parts = checkWedgePlacement(container, wedgeUnitParts(item, candidate, choice), spec, gap);
          if (!parts) continue;
          const score = placementScore(candidate, item);
          if (checkEntry && score < bestScore && parts.some(part => !canEnterAfterGroups(part.item, spec, hash))) continue;
          if (score < bestScore) {
            bestScore = score;
            bestPlacement = { ...candidate, support: parts[0].support, deltas: parts[0].deltas, wedgeParts: parts };
          }
          foundZ ??= point.z;
          continue;
        }
        let supported = candidate as PackedItem;
        if (fastBox) {
          if (hash.hasBoxCollision(candidate, gap) || hash.hasBoxAbove(candidate)) continue;
        } else {
          if (clearanceNeighbors(container, candidate, gap).some((other) => clearanceOverlap(candidate, other, gap))) continue;
          const top = candidate.z + dimH;
          if (hash.intersects({ x: candidate.x, y: candidate.y, z: top - PACKING_EPS, L: dimL, W: dimW, H: 2 * PACKING_EPS },
            (other) => touchesAbove(candidate, other))) continue;
          supported = { ...candidate, isPallet: item.isPallet, wedgePallet: item.wedgePallet,
            palletH: item.palletH, palletL: item.palletL, palletW: item.palletW } as PackedItem;
        }
        const support = packingSupport(container, supported);
        const deltas = packingLoadDeltas(container, supported, support, sameSku, noLoose, spec.strictStackLayers);
        if (!deltas) continue;
        const score = choice.gridBonus + placementScore(candidate, item);
        if (checkEntry && score < bestScore && !canEnterAfterGroups({ ...item, ...candidate }, spec, hash)) continue;
        if (foundZ === null) foundZ = point.z;
        if (score < bestScore) {
          bestScore = score;
          bestPlacement = { ...candidate, support, deltas };
        }
      }
    }
    return bestPlacement;
  }

  function placeItem(item: PackedItem, container: WorkContainer, placement: Placement): void {
    const { support, deltas, wedgeParts, ...geometry } = placement;
    const placed = wedgeParts ? geometry : placedItem(item, geometry);
    container.factoryFront?.add(placed);
    if (wedgeParts) {
      for (const part of wedgeParts) commitPart(container, part.item, part.support, part.deltas);
    } else {
      commitPart(container, placed as PackedItem, support, deltas);
    }
    container.usedWeight += item.weight;
    const neighborOrigins = [
      { x: placed.x + placed.L + gapL, y: placed.y, z: placed.z },
      { x: placed.x, y: placed.y + placed.W + gapW, z: placed.z },
      { x: placed.x, y: placed.y, z: placed.z + placed.H },
    ];
    for (const origin of neighborOrigins) {
      const top = supportTopAt(container, origin.x, origin.y, origin.z);
      addPoint(container, top.x, top.y, top.z);
    }
    if (wedgeParts && hasLShapes && wedgeParts.some(({ item }) => isLShapeItem(item))) {
      for (const { item } of wedgeParts) {
        for (const { z, polygon } of contactFaces(item, true)) addPoint(container, polygon[0][0], polygon[0][1], z);
      }
      container.points = container.points.filter(({ x, y, z }) => !wedgeParts.some(({ item }) => insideBox(x, y, z, item)));
    } else {
      container.points = container.points.filter((point) => !inside(point.x, point.y, point.z, placed));
    }
    const originKey = pointKey(bounds.x0, bounds.y0, bounds.z0);
    if (!container.pointSet.has(originKey)) {
      container.points.push({ x: bounds.x0, y: bounds.y0, z: bounds.z0 });
      container.pointSet.add(originKey);
    }
    container.pointSet = new Set(
      container.points.map(({ x, y, z }) => pointKey(x, y, z))
    );
    prunePoints(container);
  }

  function placeWedgePairAsSingles(item: PackedItem, index: number, candidates: WorkContainer[]): number {
    const single = singleWedgeUnit(item);
    if (zoneOf(item)) setZone(single, zoneOf(item)!, item._zoneIdx!);
    let placed = 0;
    for (let carton = 0; carton < 2; carton++) {
      for (const container of candidates) {
        const placement = findPlacement(single, container);
        if (!placement) continue;
        placeItem(single, container, placement);
        if (single.group) noteGroup(single.group, container);
        placed++;
        break;
      }
    }
    if (placed === 1) items.splice(index + 1, 0, single);
    return placed;
  }

  function unplacedReason(item: PackedItem): string {
    if ((Number(item.weight) || 0) > maxLoad) return "单件重量超过柜型限重";
    const fits = (wedgeUnit(item)?.orientations.map((o) => o.dims) ?? orientations(item)).filter(
      (o) => o[0] <= bounds.x1 - bounds.x0 + 0.01 && o[1] <= bounds.y1 - bounds.y0 + 0.01 && o[2] <= bounds.z1 - bounds.z0 + 0.01
    );
    if (fits.length === 0) return "单件尺寸超过柜内可用空间";
    if (fits.some((o) => canEnter(spec, ...o, item.isPallet))) return "当前约束下无法生成安全放置位置";
    return "单件可放入柜内，但无法通过当前柜门";
  }

  const groupHome: Record<string, number> = Object.create(null);
  const completedGroups: Record<string, boolean> = Object.create(null);
  const unplaced: (PackedItem & { reason: string })[] = [];

  const noteGroup = (group: string, container: WorkContainer): void => {
    if (groupHome[group] == null) groupHome[group] = container.index;
    else if (groupHome[group] !== container.index && !completedGroups[group]) {
      completedGroups[group] = true;
      warnings.push("分组「" + group + "」无法完全同柜，已拆分到多个柜");
    }
  };

  let failedItem: PackedItem | undefined;
  const failedWedgeUnits = hasWedgeUnits ? new Set<string>() : undefined;
  let partialTrial = false;
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    if (fleetTrial && Date.now() > getPackingDeadline()) {
      for (let rest = index; rest < items.length; rest++) {
        unplaced.push(...unpackUnplacedWedge(items[rest]).map((part) => ({ ...part, reason: "试排时间预算已用完" })));
      }
      partialTrial = true;
      break;
    }
    checkPackingTime();
    if (Date.now() - startedAt > 25e3) {
      for (let rest = index; rest < items.length; rest++) {
        unplaced.push(...unpackUnplacedWedge(items[rest]).map((part) => ({ ...part, reason: "计算超时，未继续装载" })));
      }
      warnings.push("计算超时(25s)，剩余 " + (items.length - index) + " 件未装入");
      break;
    }
    // Repeated boxes of a failed SKU have the same placements until the layout changes.
    if (fleetTrial && !hasWedgeUnits && failedItem && item.refId === failedItem.refId && item.L === failedItem.L &&
      item.W === failedItem.W && item.H === failedItem.H && item.weight === failedItem.weight) {
      unplaced.push({ ...item, reason: "限定单柜：当前方案未找到满足尺寸、承重及堆叠条件的位置" });
      continue;
    }
    const wedge = hasWedgeUnits ? wedgeUnit(item) : undefined;
    const failureKey = wedge ? `${item.refId}:${item.count}` : "";
    const full = spec.singleContainer && containers.length > 0;
    if (full && failedWedgeUnits?.has(failureKey)) {
      unplaced.push(...unpackUnplacedWedge(item).map((part) => ({ ...part, reason: "限定单柜：当前方案未找到安全位置" })));
      continue;
    }
    failedItem = undefined;
    let placed = false;
    const candidates: WorkContainer[] = [];
    if (item.group && groupHome[item.group] != null) candidates.push(containers[groupHome[item.group]]);
    for (const container of containers.slice().sort((a, b) => b.usedVol - a.usedVol || a.index - b.index)) {
      if (!candidates.includes(container)) candidates.push(container);
    }
    for (const container of candidates) {
      const placement = findPlacement(item, container);
      if (placement) {
        placeItem(item, container, placement);
        if (item.group) noteGroup(item.group, container);
        placed = true;
        failedWedgeUnits?.clear();
        break;
      }
    }
    if (!placed) {
      if (wedge?.pairId && candidates.length && placeWedgePairAsSingles(item, index, candidates) > 0) {
        failedWedgeUnits?.clear();
        continue;
      }
      if (full) {
        if (wedge) failedWedgeUnits?.add(failureKey);
        if (fleetTrial) failedItem = item;
        unplaced.push(...unpackUnplacedWedge(item).map((part) => ({ ...part, reason: "限定单柜：当前方案未找到满足尺寸、承重及堆叠条件的位置" })));
        continue;
      }
      const container = newContainer();
      const placement = findPlacement(item, container);
      if (placement) {
        placeItem(item, container, placement);
        if (item.group) noteGroup(item.group, container);
      } else {
        containers.pop();
        if (wedge?.pairId) {
          const single = singleWedgeUnit(item);
          if (zoneOf(item)) setZone(single, zoneOf(item)!, item._zoneIdx!);
          items.splice(index + 1, 0, single, single);
        } else unplaced.push(...unpackUnplacedWedge(item).map((part) => ({ ...part, reason: unplacedReason(item) })));
      }
    }
  }

  const interiorVol = contL * contW * spec.h;
  const trialDeadline = getPackingDeadline();
  if (fleetTrial) setPackingDeadline(Infinity);
  try {
    for (const container of containers) {
      recomputeContainer(container, spec, gap, interiorVol, maxLoad, true, Boolean(selection) && !zones);
      delete container.factoryFront;
      clearPackingInternals(container);
    }
  } finally {
    if (fleetTrial) setPackingDeadline(trialDeadline);
  }
  if (unplaced.length) {
    warnings.push(
      "有 " +
        unplaced.reduce((sum, item) => sum + (+item.count || 1), 0) +
        " 件货物未装载；请检查未装载清单并调整柜型/柜门/限重"
    );
  }
  return {
    containers,
    unplaced: unplaced as UnplacedItem[],
    ...(partialTrial ? { budgetExhausted: true } : {}),
    warnings,
    spec,
    gap,
    interiorVol,
    maxLoad,
  };
}

interface SupportedPart {
  item: PackedItem;
  support: SupportResult;
  deltas: Map<PackedItem, number>;
}

type PlacementChoice = WedgeOrientation | { dims: [number, number, number]; gridBonus: number; code?: undefined };

function touchesAbove(a: Parameters<typeof contactFaces>[0], b: PackedItem): boolean {
  if (isLShapeItem(a) || isLShapeItem(b)) return contactFaces(a, true).some((top) => contactFaces(b, false).some((bottom) =>
    Math.abs(top.z - bottom.z) <= PACKING_EPS && polygonIntersectionArea(top.polygon, bottom.polygon) > 0));
  if (Math.abs(b.z - (a.z + a.H)) > PACKING_EPS) return false;
  if (isWedgeItem(a) || isWedgeItem(b)) return contactFaces(a, true).some((top) => contactFaces(b, false).some((bottom) =>
    polygonIntersectionArea(top.polygon, bottom.polygon) > 0));
  return Math.min(a.x + a.L, b.x + b.L) > Math.max(a.x, b.x) && Math.min(a.y + a.W, b.y + b.W) > Math.max(a.y, b.y);
}

function checkWedgePlacement(state: SupportState, parts: PackedItem[], spec: ContainerSpec, gap: number): SupportedPart[] | null {
  const checked: SupportedPart[] = [];
  for (const item of parts) {
    if (!canEnter(spec, item.L, item.W, item.H, item.isPallet)) return null;
    if (clearanceNeighbors(state, item, gap).some((other) => clearanceOverlap(item, other, gap) || touchesAbove(item, other))) return null;
    const prior = checked[0];
    if (prior && clearanceOverlap(item, prior.item, gap)) return null;
    const seamBase = prior?.item;
    const support = packingSupport(state, item, seamBase);
    if (prior) (state.supports ??= new Map()).set(prior.item, prior.support);
    const deltas = packingLoadDeltas(state, item, support, spec.sameSkuStackOnly, spec.noLooseOnPallet,
      spec.strictStackLayers, prior?.deltas);
    if (prior) state.supports!.delete(prior.item);
    if (!deltas) return null;
    item.stackDepth = support.depth;
    checked.push({ item, support, deltas });
  }
  return checked;
}

function commitPart(state: WorkContainer, item: PackedItem, support: SupportResult, deltas: Map<PackedItem, number>): void {
  commitPackingSupport(state, item, support, deltas);
  state.items.push(item);
  state.hash.insert(item);
  state.usedVol += state.hasWedge ? itemVolume(item) : item.L * item.W * item.H;
}

function clearPackingInternals(container: ContainerResult): void {
  const record = container as unknown as Record<string, unknown>;
  delete record.hash;
  delete record.points;
  delete record.pointSet;
  delete record.supportLinks;
  delete record.hasWedge;
  delete record.supports;
  delete record.loads;
  for (const item of container.items) {
    delete item._tag;
    if ((item.shape && item.shape !== "box") || item.wedgePallet) {
      delete item._zone;
      delete item._zoneIdx;
    }
  }
}

// ---------------------------------------------------------------------------
// 同规格网格排布（packUniformGrid）
// ---------------------------------------------------------------------------

interface GridOption {
  uL: number;
  uW: number;
  uH: number;
  nX: number;
  nY: number;
  maxZ: number;
  main: number;
  regs: LayerRegion[];
  total: number;
  loadRate: number;
  desc: string;
  baseDesc?: string;
  loadable?: boolean;
  recommended?: boolean;
  liftCount?: number;
}

function layeredGridOptions(plans: LayerPlan[], spec: ContainerSpec, sample: PackedItem): GridOption[] {
  return plans.map((plan) => ({
    uL: 0, uW: 0, uH: 0, nX: 0, nY: 0, maxZ: 0, main: 0,
    regs: plan.regions, total: plan.total,
    liftCount: plan.regions.every(r => fitsStraight(spec, r.uW, r.uH))
      ? plan.regions.reduce((sum, r) => sum + (r.oz + r.uH > (spec.doorH || spec.h) + PACKING_EPS ? r.n : 0), 0)
      : undefined,
    loadRate: plan.total * sample.L * sample.W * sample.H / (spec.l * spec.w * spec.h),
    desc: (plan.doorAdjusted ? (isEn ? "Door clearance · " : isJa ? "扉側調整 · " : "门端留位 · ") : "") +
      (isEn ? "Mixed layers " : isJa ? "混合レイヤー " : "混合层 ") +
      [...new Set(plan.regions.map((region) => region.uH))].join(" / "),
  }));
}

function gridDoorPoses(sample: PackedItem, spec: ContainerSpec) {
  return orientations(sample).filter((pose) => canEnter(spec, ...pose, sample.isPallet));
}

function packLegacyLayeredGrid(items: PackedItem[], spec: ContainerSpec, gap: number, order: PackOrder,
  sample: PackedItem, baseline: PackingResult | null, index: number): PackingResult | null {
  if (baseline?.containers.length === 1 && !baseline.unplaced.length) return null;
  const plans = layerCombinationPlans(sample, spec, gap, gridDoorPoses(sample, spec), false);
  return placeGridOptions(items, spec, gap, order, sample, layeredGridOptions(plans, spec, sample), index);
}

function packLayeredGrid(items: PackedItem[], spec: ContainerSpec, gap: number, order: PackOrder,
  sample: PackedItem, uniformCapacity: number, selection?: GridSelection): PackingResult | null {
  const poses = gridDoorPoses(sample, spec);
  const plans = layerCombinationPlans(sample, spec, gap, poses);
  // Switching plan families based on the entered quantity made a smaller
  // order fit worse than a larger one under the same card number.
  if (!plans.length || plans[0].total <= uniformCapacity) return null;
  const auto = selection === "autoTrial" || selection === "autoQuantity";
  const loadable: boolean[] = [];
  for (const [index, plan] of plans.entries()) {
    const confirmed = canLoadLayerPlan(plan, spec, gap, sample, poses);
    loadable.push(confirmed);
    if (selection === "autoTrial" && confirmed) {
      loadable.push(...plans.slice(index + 1).map(() => false));
      break;
    }
  }
  const options = layeredGridOptions(plans, spec, sample);
  let recommended = loadable.indexOf(true);
  if (!auto && recommended >= 0 && items.length <= plans[recommended].total) {
    // A smaller verified grid can satisfy this order without lifting above the header.
    const direct = options.findIndex((option, i) => loadable[i] && option.total >= items.length && !option.liftCount);
    if (direct >= 0) recommended = direct;
  }
  for (const [index, option] of options.entries()) {
    option.loadable = loadable[index];
    option.recommended = index === recommended;
  }
  const explicit = selection === "explicit" || planIndex > 0;
  // Honor fixed single-container demand when it exceeds the recommendation.
  // This still leaves the warning on the unverified high-capacity card.
  const fixedAboveRecommendation = !auto && recommended >= 0 &&
    items.length > plans[recommended].total && items.length <= plans[0].total;
  const selected = explicit ? planIndex : fixedAboveRecommendation ? 0 : Math.max(0, recommended);
  const place = (index: number) => placeGridOptions(items, spec, gap, order, sample, options, index, true);
  const placed = place(selected);
  if (!placed || placed._planSel === undefined || !placed._plans) return placed;
  const active = placed._plans[placed._planSel];
  if (auto && !explicit && recommended < 0) {
    if (!placed.unplaced.length && hasLoadingSequence(placed)) {
      for (const option of placed._plans) option.recommended = option === active;
      active.loadable = true;
      active.total = placed.containers[0].items.length;
      active.loadRate = placed.containers[0].loadRate;
      return placed;
    }
    for (const [index, option] of placed._plans.entries()) {
      if (index === placed._planSel || option.total < items.length) continue;
      const alternative = place(index);
      if (!alternative || alternative.unplaced.length || !hasLoadingSequence(alternative)) continue;
      for (const plan of placed._plans) plan.recommended = plan === option;
      option.loadable = true;
      option.total = alternative.containers[0].items.length;
      option.loadRate = alternative.containers[0].loadRate;
      alternative._plans = placed._plans;
      return alternative;
    }
    return placed;
  }
  if (!active.loadable) {
    // A partially filled grid can have a clear route. Preserve the full-grid
    // capacity so choosing the card never changes its position or comparison.
    if (placed.containers.every((c) => c.items.length < active.total) && hasLoadingSequence(placed)) {
      active.orderLoadable = true;
    }
    return placed;
  }
  if (!placed.containers.some((container) =>
    container.items.length < active.total && loaderSequence(container.items, container.spec) === null)) return placed;

  // Truncation can change the balancing shift and the lift space at the door.
  active.loadable = false;
  if (!active.recommended) return placed;
  active.recommended = false;
  for (const [index, option] of placed._plans.entries()) {
    if (!option.loadable) continue;
    const alternative = place(index);
    if (!alternative || alternative.containers.some((container) =>
      container.items.length < option.total && loaderSequence(container.items, container.spec) === null)) {
      option.loadable = false;
      continue;
    }
    option.recommended = true;
    if (explicit || fixedAboveRecommendation) return placed;
    alternative._plans = placed._plans;
    return alternative;
  }
  return placed;
}

export function packUniformGrid(
  items: PackedItem[],
  spec: ContainerSpec,
  gap: number,
  order: PackOrder,
  sample: PackedItem,
  requestedPlanIndex = planIndex,
): PackingResult | null {
  if (wedgeUnit(sample)) return packWedgeGrid(items, spec, gap, order, sample);
  const options = uniformGridOptions(spec, gap, sample);
  return placeGridOptions(items, spec, gap, order, sample, options, requestedPlanIndex);
}

function uniformGridOptions(spec: ContainerSpec, gap: number, sample: PackedItem, mixRows = true): GridOption[] {
  const contL = +spec.l;
  const contW = +spec.w;
  const contH = usableHeight(spec);
  const gapL = +gap;
  const gapW = +gap;
  const candidates = gridDoorPoses(sample, spec);
  const sideTopKeys = new Set((sample.sideTopDims || []).map((d) => d.join("|")));
  const isSideTop = (l: number, w: number, h: number) => sideTopKeys.has(l + "|" + w + "|" + h);
  const maxLayers = Number(sample.maxLayers) || 0;
  const maxTopWeight = Number(sample.maxTopWeight) || 0;
  const sampleWeight = +sample.weight || 0;
  const stackLayers = (height: number) => {
    let layers = fitCount(contH, height, 0);
    if (maxLayers > 0) layers = Math.min(layers, maxLayers);
    if (sample.stackable === false) return Math.min(layers, 1);
    if (maxTopWeight > 0 && sampleWeight > 0) {
      layers = Math.min(layers, 1 + Math.floor(maxTopWeight / sampleWeight));
    }
    return layers;
  };
  const rowCount = (total: number, unit: number, step: number) =>
    total + 1e-9 >= unit ? Math.max(0, Math.floor((total + step + 1e-9) / (unit + step))) : 0;

  const fillRegion = (
    out: LayerRegion[],
    x: number,
    y: number,
    z: number,
    availL: number,
    availW: number,
    availH: number,
    baseLayers: number,
    depth: number
  ): number => {
    if (depth > 3 || !(availL > 0 && availW > 0 && availH > 0)) return 0;
    let maxStack = Infinity;
    if (sample.stackable === false) maxStack = baseLayers >= 1 ? 0 : 1;
    if (maxLayers > 0) maxStack = Math.min(maxStack, maxLayers - baseLayers);
    if (maxTopWeight > 0 && sampleWeight > 0) {
      maxStack = Math.min(maxStack, 1 + Math.floor(maxTopWeight / sampleWeight) - baseLayers);
    }
    if (!(maxStack >= 1)) return 0;
    let choice: LayerRegion | null = null;
    for (const top of [false, true]) {
      if (choice) break;
      for (const [uL, uW, uH] of candidates) {
        if (isSideTop(uL, uW, uH) !== top) continue;
        const nx = rowCount(availL, uL, gapL);
        const ny = rowCount(availW, uW, gapW);
        const nz = Math.min(rowCount(availH, uH, 0), maxStack, top ? 1 : Infinity);
        const count = nx * ny * nz;
        if (count > (choice ? choice.n : 0)) {
          choice = { ox: x, oy: y, oz: z, uL, uW, uH, nx, ny, nz, n: count, top };
        }
      }
    }
    if (!choice) return 0;
    const region = choice as LayerRegion;
    out.push({ ...region });
    const usedL = region.nx * (region.uL + gapL);
    const usedW = region.ny * (region.uW + gapW);
    const usedH = region.nz * region.uH;
    const remainL = usedL - gapL;
    const remainW = usedW - gapW;
    return (
      region.n +
      fillRegion(out, x + usedL, y, z, availL - usedL, availW, availH, baseLayers, depth + 1) +
      fillRegion(out, x, y + usedW, z, remainL, availW - usedW, availH, baseLayers, depth + 1) +
      (region.top ? 0 : fillRegion(out, x, y, z + usedH, remainL, remainW, availH - usedH, baseLayers + region.nz, depth + 1))
    );
  };

  const options: GridOption[] = [];
  for (const [uL, uW, uH] of candidates) {
    if (uH > contH + 0.01) continue;
    const sideTop = isSideTop(uL, uW, uH);
    const nx = fitCount(contL, uL, gapL);
    const ny = fitCount(contW, uW, gapW);
    const maxZ = sideTop ? Math.min(stackLayers(uH), 1) : stackLayers(uH);
    const main = nx * ny * maxZ;
    if (main <= 0) continue;
    const mainL = gapL + nx * (uL + gapL);
    const mainW = gapW + ny * (uW + gapW);
    const mainH = 0 + maxZ * (uH + 0);
    const regs: LayerRegion[] = [];
    const gapFill =
      fillRegion(regs, mainL, gapW, 0, contL - gapL - mainL, contW - 2 * gapW, contH, 0, 1) +
      fillRegion(regs, gapL, mainW, 0, mainL - 2 * gapL, contW - gapW - mainW, contH, 0, 1) +
      (sideTop ? 0 : fillRegion(regs, gapL, gapW, mainH, mainL - 2 * gapL, mainW - 2 * gapW, contH - mainH, maxZ, 1));
    const topFill = regs.reduce((sum, region) => sum + (region.oz > 1e-9 ? region.n : 0), 0);
    const total = main + gapFill;
    const volume =
      main * uL * uW * uH + regs.reduce((sum, region) => sum + region.n * region.uL * region.uW * region.uH, 0);
    const prefix = isEn ? "Main: " : isJa ? "主配置: " : "主体 ";
    const baseDesc = prefix + uL + "×" + uW + "×" + uH;
    const suffix = gapFill
      ? isEn
        ? `, gap-fill +${gapFill} boxes` + (topFill ? ` (top ${topFill})` : "")
        : isJa
          ? `、空隙補充 ${gapFill} 箱` + (topFill ? `（上部 ${topFill} 箱）` : "")
          : `，余量混装补空 ${gapFill} 箱` + (topFill ? `（含头顶 ${topFill} 箱）` : "")
      : "";
    options.push({
      uL,
      uW,
      uH,
      nX: nx,
      nY: ny,
      maxZ,
      main,
      regs,
      total,
      loadRate: volume / (contL * contW * spec.h),
      desc: baseDesc + suffix,
      baseDesc,
    });
  }
  if (mixRows && !sideTopKeys.size && candidates.length > 1 && candidates.every((pose) => pose[2] === candidates[0][2])) {
    const floor = floorPlan(spec, gap, candidates, false);
    const layers = stackLayers(floor.height);
    const total = floor.total * layers;
    if (total > Math.max(0, ...options.map((option) => option.total))) {
      const desc = isEn ? "Mixed rows" : isJa ? "縦横混載" : "横纵混排";
      options.push({ uL: 0, uW: 0, uH: 0, nX: 0, nY: 0, maxZ: 0, main: 0, total, desc,
        regs: floor.regions.map((region) => ({ ...region, nz: layers, n: region.n * layers })),
        loadRate: total * sample.L * sample.W * sample.H / (contL * contW * spec.h) });
    }
  }
  if (candidates.length && candidates.every(([, w, h]) => h * 2 > contH + PACKING_EPS && !fitsStraight(spec, w, h))) {
    for (const option of options) reserveTiltSpace(option, spec, gap, sample);
  }
  return options.sort((a, b) => b.total - a.total || a.regs.length - b.regs.length);
}

/** A single layer of tall cartons can be trimmed without removing supports.
 * Break actual insertion cycles at the door, keeping the deeper slots intact.
 * The resulting slots are shared by fixed orders, auto fill and theory.
 */
function reserveTiltSpace(option: GridOption, spec: ContainerSpec, gap: number, sample: PackedItem) {
  if (option.total > MAX_PACKING_ITEMS) return;
  const limit = Math.min(option.total, unitWeightLimit(sample.weight, spec.maxLoad));
  if (!limit) return;
  const trial = placeGridOptions(Array<PackedItem>(limit).fill(sample), { ...spec, singleContainer: true, balanceLength: false },
    gap, "inside", sample, [option], 0, true);
  const items = trial?.containers[0]?.items;
  if (!items) return;
  const cycle: PackedItem[] = [];
  const attempts = Math.min(items.length, 32);
  for (let i = 0; i <= attempts; i++) {
    cycle.length = 0;
    if (loaderSequence(items, spec, undefined, cycle)) {
      if (!i) return;
      option.loadRate *= items.length / option.total;
      option.total = items.length;
      option.main = option.maxZ = 0;
      option.regs = items.map(({ x, y, z, L, W, H }) => ({
        ox: x, oy: y, oz: z, uL: L, uW: W, uH: H, nx: 1, ny: 1, nz: 1, n: 1, top: false,
      }));
      option.desc = option.baseDesc ?? option.desc;
      return;
    }
    if (!cycle.length || items.length === 1) return;
    const remove = cycle.sort((a, b) => b.x - a.x || b.y - a.y)[0];
    items.splice(items.indexOf(remove), 1);
  }
}

export function tiltGridCapacity(spec: ContainerSpec, gap: number, sample: PackedItem) {
  return uniformGridOptions(spec, gap, sample)[0]?.total ?? 0;
}

/** Confirm uniform theoretical capacity against the same coordinates as the grid packer. */
export function canLoadUniformCapacity(spec: ContainerSpec, gap: number, sample: PackedItem, preferredTotal: number) {
  if (preferredTotal > MAX_PACKING_ITEMS) return false;
  const options = uniformGridOptions(spec, gap, sample);
  const items = Array<PackedItem>(preferredTotal).fill(sample);
  for (let index = 0; index < Math.min(3, options.length) && options[index].total >= preferredTotal; index++) {
    try {
      const result = placeGridOptions(items, { ...spec, singleContainer: true }, gap, "inside", sample, options, index, true);
      if (result && !result.unplaced.length && hasLoadingSequence(result)) return true;
    } catch (error) {
      if ((error as { code?: string }).code !== "INVALID_PACKING_LAYOUT") throw error;
    }
  }
  return false;
}

function placeGridOptions(items: PackedItem[], spec: ContainerSpec, gap: number, order: PackOrder,
  sample: PackedItem, options: GridOption[], requestedPlanIndex: number, modern = false): PackingResult | null {
  const contL = +spec.l;
  const contW = +spec.w;
  const maxLoad = +spec.maxLoad;
  const gapL = +gap;
  const gapW = +gap;
  if (!options.length || (+sample.weight || 0) > maxLoad) return null;
  // The mixed-layer menu already has stable card indices and a recommended
  // candidate. Do not invalidate those indices by sorting tied capacities again.
  if (options[0].loadable === undefined) options.sort((a, b) => b.total - a.total || a.regs.length - b.regs.length);
  const weightLimit = modern ? unitWeightLimit(sample.weight, maxLoad) : Infinity;
  const planOptions: PlanOption[] = options.slice(0, 3).map(({ desc, baseDesc, total, loadRate, loadable, recommended, liftCount }) => {
    const capacity = Math.min(total, weightLimit);
    return {
      desc: capacity < total ? baseDesc ?? desc : desc,
      total: capacity, loadRate: loadRate * (capacity / total),
      ...(loadable !== undefined && { loadable, recommended }),
      ...(loadable && liftCount !== undefined && { liftCount }),
    };
  });
  const selectedIndex = Math.min(Math.max(0, requestedPlanIndex | 0), planOptions.length - 1);
  const plan = options[selectedIndex];
  const routeScore = (x: number, y: number, z: number, l: number): number =>
    order === "door"
      ? 1e6 * (contL - (x + l)) + 1e3 * z + y
      : order === "side"
        ? 1e6 * y + 1e3 * z + x
        : order === "inside"
          ? 1e6 * x + 1e3 * z + y
          : 1e6 * z + 1e3 * x + y;
  const interiorVol = contL * contW * spec.h;
  const containers: ContainerResult[] = [];
  let cursor = 0;
  while (cursor < items.length && (!spec.singleContainer || !containers.length)) {
    checkPackingTime();
    const forcedTopWeight = Number(sample.maxTopWeight) || 0;
    const slots: {
      x: number;
      y: number;
      z: number;
      rz: number;
      uL: number;
      uW: number;
      uH: number;
    }[] = [];
    if (plan.total > 4 * MAX_PACKING_ITEMS) return null;
    for (let layer = 0; layer < plan.maxZ; layer++)
      for (let row = 0; row < plan.nY; row++)
        for (let col = 0; col < plan.nX; col++) {
          if (!(slots.length & 255)) checkPackingTime();
          slots.push({
            x: gapL + col * (plan.uL + gapL),
            y: gapW + row * (plan.uW + gapW),
            z: 0 + layer * (plan.uH + 0),
            rz: 0,
            uL: plan.uL,
            uW: plan.uW,
            uH: plan.uH,
          });
        }
    for (const region of plan.regs)
      for (let layer = 0; layer < region.nz; layer++)
        for (let row = 0; row < region.ny; row++)
          for (let col = 0; col < region.nx; col++) {
            if (!(slots.length & 255)) checkPackingTime();
            const x = region.ox + col * (region.uL + gapL);
            const y = region.oy + row * (region.uW + gapW);
            const z = (region.oz != null ? region.oz : 0) + layer * (region.uH + 0);
            slots.push({
              x,
              y,
              z,
              rz: region.oz != null ? region.oz : 0,
              uL: region.uL,
              uW: region.uW,
              uH: region.uH,
            });
          }
    slots.sort((a, b) => (a.rz || 0) - (b.rz || 0) || routeScore(a.x, a.y, a.z, a.uL) - routeScore(b.x, b.y, b.z, b.uL));
    const container: ContainerResult = {
      index: containers.length,
      items: [],
      usedVol: 0,
      usedWeight: 0,
      warnings: [],
      spec,
      loadRate: 0,
    };
    for (const slot of slots) {
      if (!(container.items.length & 255)) checkPackingTime();
      if (cursor >= items.length) break;
      const unit = items[cursor];
      if (container.usedWeight + unit.weight > maxLoad + 1e-6) break;
      cursor++;
      const placed = syncSideTop({
        ...unit,
        allowedOrientations: orientations(unit),
        x: slot.x,
        y: slot.y,
        z: slot.z,
        L: slot.uL,
        W: slot.uW,
        H: slot.uH,
        name: unit.name,
        refId: unit.refId,
        priority: unit.priority,
        group: unit.group,
        isPallet: false,
        count: unit.count,
        colorKey: unit.colorKey,
        weight: unit.weight,
        stackable: unit.stackable !== false,
        allowRotate: unit.allowRotate !== false,
        maxTopWeight: forcedTopWeight,
      });
      container.items.push(placed);
      container.usedVol += slot.uL * slot.uW * slot.uH;
      container.usedWeight += unit.weight;
    }
    recomputeContainer(container, spec, gap, interiorVol, maxLoad, true, modern);
    containers.push(container);
  }
  return {
    containers,
    unplaced: items.slice(cursor).map((item) => ({ ...item, reason: capacityShortfallReason(containers.at(-1), maxLoad, item) })),
    warnings: [],
    spec,
    gap,
    interiorVol,
    maxLoad,
    _plans: planOptions,
    _planSel: selectedIndex,
  };
}

function selectGridPlacement(place: (index: number) => PackingResult | null, index: number, selection?: GridSelection): PackingResult | null {
  const initial = place(index);
  if (!initial?._plans) return initial;
  const auto = selection === "autoTrial" || selection === "autoQuantity";
  if (selection === "autoTrial" && initial.unplaced.length && initial._planSel === 0) return initial;
  const explicit = selection === "explicit" || index > 0;
  const plans = initial._plans;
  const initialIndex = initial._planSel ?? 0;
  let winner = initial;
  let recommended = false;
  for (const [i, plan] of plans.entries()) {
    let candidate: PackingResult | null;
    try {
      candidate = i === initialIndex ? initial : place(i);
    } catch (error) {
      if ((error as { code?: string }).code !== "INVALID_PACKING_LAYOUT") throw error;
      candidate = null;
    }
    plan.loadable = !!candidate && hasLoadingSequence(candidate);
    plan.recommended = plan.loadable && !recommended;
    if (plan.recommended) {
      recommended = true;
      if (!explicit && candidate && candidate.unplaced.length <= initial.unplaced.length &&
        candidate.containers.length <= initial.containers.length) winner = candidate;
    }
    if (auto && !explicit && winner === candidate && plan.loadable && candidate && !candidate.unplaced.length && candidate.containers.length === 1) {
      const container = candidate.containers[0];
      plan.total = container.items.reduce((sum, item) => sum + item.count, 0);
      plan.loadRate = container.loadRate;
    }
    if (selection === "autoTrial" && plan.recommended) break;
  }
  winner._plans = plans;
  return winner;
}

/**
 * Names the actual limit when weight stopped the grid. A bare "not enough room"
 * sends the crew looking at dimensions when the container is simply at payload.
 */
function capacityShortfallReason(container: ContainerResult | undefined, maxLoad: number, item: PackedItem): string {
  const base = "限定单柜：当前方案容量不足";
  if (!container || !(maxLoad > 0) || !Number.isFinite(maxLoad)) return base;
  const units = Math.max(1, Number(item.count) || 1);
  const needed = (Number(item.weight) || 0) * units;
  const headroom = maxLoad - container.usedWeight;
  if (!(needed > 0) || needed <= headroom + 0.5) return base;
  // Format from integer grams: dividing grams by 1000 in floating point loses a
  // gram at large magnitudes, and a 1 g shortfall must never print as a different
  // number. `%` and the subtraction below stay exact for safe integers.
  const kg = (grams: number) => {
    const whole0 = Math.round(grams);
    const abs = Math.abs(whole0);
    const remainder = abs % 1000;
    const whole = (abs - remainder) / 1000;
    const fraction = remainder ? `.${String(remainder).padStart(3, "0").replace(/0+$/, "")}` : "";
    return `${whole0 < 0 ? "-" : ""}${whole.toLocaleString("en-US")}${fraction}`;
  };
  return `${base}。本柜已装 ${kg(container.usedWeight)} kg／限重 ${kg(maxLoad)} kg，再装 ${units} 箱超出 ${kg(needed - headroom)} kg`;
}

function packWedgeGrid(items: PackedItem[], spec: ContainerSpec, gap: number, order: PackOrder, sample: PackedItem, fleetTrial = false,
  selection?: GridSelection): PackingResult | null {
  const info = wedgeUnit(sample)!;
  const demand = items.reduce((sum, item) => sum + item.count, 0);
  // A small factory batch only needs one valid arrangement. Try the regular
  // paired grid before running the more expensive maximum-capacity search.
  if (fleetTrial && (spec.keepSkuTogether || spec.strictGroups) && !planIndex && selection !== "explicit") {
    const heading = spec.uniformOrientation ? info.single[0]?.code : undefined;
    const base = wedgeGridPlans(info.good!, spec, gap, !!info.pairId, heading);
    for (const plan of base.slice(0, 3)) {
      if (plan.total < demand) break;
      try {
        const trial = placeWedgeGrid(demand, spec, gap, order, sample, true, [plan], 0, Boolean(selection));
        if (!trial.unplaced.length && hasLoadingSequence(trial)) return trial;
      } catch (error) {
        if ((error as { code?: string }).code !== "INVALID_PACKING_LAYOUT") throw error;
      }
    }
  }
  const options = wedgeMenuPlans(info.good!, spec, gap, !!info.pairId, Boolean(selection));
  if (!options.length) return null;
  const place = (index: number) => placeWedgeGrid(demand, spec, gap, order, sample, fleetTrial, options, index, Boolean(selection));
  const recommended = options.findIndex(p => p.loadable);
  const explicit = selection === "explicit" || planIndex > 0;
  const useRecommended = recommended >= 0 && (demand <= options[recommended].total ||
    (!spec.singleContainer && Math.ceil(demand / options[recommended].total) === Math.ceil(demand / options[0].total)));
  const index = explicit ? planIndex : useRecommended ? recommended : 0;
  const result = place(index);
  const active = result._plans![result._planSel!];
  // A partial layer and a reversed loading order need their own path check.
  if (selection && result.containers.length && (order === "door" || demand % active.total !== 0 || result.budgetExhausted)) {
    active.orderLoadable = hasLoadingSequence(result);
  }
  return result;
}

// Cache compact cells only. Each placement still gets fresh carton identities,
// support links, and validation of the actual (possibly partial) demand.
const shapeMenus = new Map<string, WedgeGridPlan[]>();

function wedgeMenuPlans(good: Goods, spec: ContainerSpec, gap: number, allowPairs: boolean, modern: boolean) {
  const key = JSON.stringify([{ ...good, qty: 0 }, spec, gap, allowPairs, modern]);
  const cached = shapeMenus.get(key);
  if (cached) return cached;
  const sample = buildItems([{ ...good, qty: allowPairs ? 2 : 1 }], { ...spec, gap })[0];
  if (!sample) return [];
  const preferred = spec.uniformOrientation ? wedgeUnit(sample)?.single[0]?.code : undefined;
  const base = wedgeGridPlans(good, spec, gap, allowPairs, preferred);
  const candidates = shapeCandidates(base, good, spec, gap);
  const options: WedgeGridPlan[] = [];
  // Evaluate actual pairs before reducing the search to three UI cards.
  // A blocked full grid may stay selectable, but cannot hide a smaller verified layout.
  const test = (plan: WedgeGridPlan) => {
    checkPackingTime();
    try {
      const result = placeWedgeGrid(plan.total, { ...spec, singleContainer: true }, gap, "inside", sample, false, [plan], 0, modern);
      plan.loadable = !result.unplaced.length && hasLoadingSequence(result);
      return true;
    } catch (error) {
      if ((error as { code?: string }).code !== "INVALID_PACKING_LAYOUT") throw error;
      plan.loadable = false;
      return false;
    }
  };
  const reserveLoose = modern && candidates.some(plan => !plan.paired);
  for (const candidate of candidates) {
    if (reserveLoose && options.length === 2 && options.every(plan => plan.paired) && candidate.paired) continue;
    if (!test(candidate)) continue;
    if (!options.length || candidate.loadable || (reserveLoose && !candidate.paired && options.every(plan => plan.paired))) options.push(candidate);
    if (options.length === 3 || (!modern && candidate.loadable)) break;
  }
  const leader = options.findIndex(plan => plan.loadable);
  if (leader >= 0) {
    const original = options[leader];
    // Reserve time to materialize the order. A short trial must not cache
    // a lower capacity for subsequent runs with a longer deadline.
    try {
      const available = getPackingDeadline() - Date.now() - 150;
      withPackingBudget(Math.min(3000, available), () => {
        // Legacy jobs use a single grid. The interactive planner can search
        // beyond the display cards, including untested paired alternatives.
        const pool = modern ? candidates.slice(candidates.indexOf(original)) : [original];
        for (const best of improvedShapePlans(pool, base, good, spec, gap, test)) {
          // Publish each completed improvement in case a later trial times out.
          if (leader > 0 && best.total >= options[0].total) {
            options[0] = best;
            options[leader] = original;
          } else {
            options[leader] = best;
          }
        }
      });
    } catch (error) {
      if ((error as { code?: string }).code !== "PACKING_TIMEOUT") throw error;
      return options;
    }
  }
  if (shapeMenus.size >= 64) shapeMenus.delete(shapeMenus.keys().next().value!);
  shapeMenus.set(key, options);
  return options;
}

export function recommendedWedgeCapacity(spec: ContainerSpec, gap: number, good: Goods) {
  const plans = wedgeMenuPlans(good, spec, gap, true, true);
  // With a single footprint there is no door lane to rearrange. Report its
  // geometric stack with the access flag, even if auto-fill must use fewer cartons.
  const largest = plans[0];
  if (!largest || largest.cells.every(cell => cell.nx === 1 && cell.ny === 1 && cell.x === gap && cell.y === gap)) {
    return largest;
  }
  const verified = plans.find(plan => plan.loadable);
  return verified?.paired ? verified : largest;
}

export function canLoadWedgeCapacity(spec: ContainerSpec, gap: number, good: Goods, total: number): boolean {
  const plans = wedgeMenuPlans(good, spec, gap, true, true);
  if (plans.some(plan => plan.total === total && plan.loadable)) return true;
  const items = buildItems([{ ...good, qty: total }], { ...spec, gap });
  const sample = items[0];
  if (!sample) return false;
  const options = wedgeMenuPlans(good, spec, gap, !!wedgeUnit(sample)?.pairId, true);
  return options.some((option, index) => {
    if (option.total < total) return false;
    try {
      const result = placeWedgeGrid(total, { ...spec, singleContainer: true }, gap, "inside", sample, false, options, index, true);
      return !result.unplaced.length && hasLoadingSequence(result);
    } catch (error) {
      if ((error as { code?: string }).code !== "INVALID_PACKING_LAYOUT") throw error;
      return false;
    }
  });
}

function placeWedgeGrid(demand: number, spec: ContainerSpec, gap: number, order: PackOrder, sample: PackedItem, fleetTrial: boolean,
  options: ReturnType<typeof wedgeGridPlans>, requestedPlanIndex: number, modern: boolean): PackingResult {
  const info = wedgeUnit(sample)!;
  const interiorVol = spec.l * spec.w * spec.h;
  const maxLoad = spec.maxLoad;
  const selected = Math.min(Math.max(0, requestedPlanIndex | 0), options.length - 1);
  const plan = options[selected];
  const single = singleWedgeUnit(sample);
  const containers: ContainerResult[] = [];
  let remaining = demand;
  let truncated = false;
  while (remaining && (!spec.singleContainer || !containers.length)) {
    const container: ContainerResult = { index: containers.length, items: [], usedVol: 0, usedWeight: 0, warnings: [], spec, loadRate: 0 };
    let room = Math.min(remaining, plan.total);
    const put = (cell: (typeof plan.cells)[number], column: number, row: number, z: number, paired: boolean) => {
      const orientation = paired ? cell.orientation : info.single.find(({ code }) => code === cell.orientation.code)!;
      const [L, W, H] = orientation.dims;
      const [length, width] = cell.orientation.dims;
      const x = cell.x + (order === "door" ? cell.nx - column - 1 : column) * (length + gap);
      const y = cell.y + row * (width + gap);
      const parts = wedgeUnitParts(paired ? sample : single, { x, y, z, L, W, H }, orientation,
        paired ? `${sample.refId}:${demand - remaining + container.items.length + 1}` : undefined);
      container.items.push(...parts);
      room -= parts.length;
    };
    for (const cell of plan.cells) {
      const height = cell.orientation.dims[2];
      for (let level = 0; level < cell.pairs + cell.singles && room; level++) {
        for (let row = 0; row < cell.ny && room; row++) {
          for (let column = 0; column < cell.nx && room; column++) {
            if (!(container.items.length & 63) && Date.now() > getPackingDeadline()) {
              if (!fleetTrial) checkPackingTime();
              truncated = true;
              room = 0;
              break;
            }
            put(cell, column, row, (cell.z ?? 0) + level * height, level < cell.pairs && room > 1);
          }
        }
      }
    }
    if (!container.items.length) break;
    const trialDeadline = getPackingDeadline();
    if (fleetTrial) setPackingDeadline(Infinity);
    try {
      recomputeContainer(container, spec, gap, interiorVol, maxLoad, true, modern);
    } finally {
      if (fleetTrial) setPackingDeadline(trialDeadline);
    }
    containers.push(container);
    remaining -= container.items.length;
    if (truncated) break;
  }
  const reason = truncated ? "试排时间预算已用完" : "限定单柜：当前方案容量不足";
  const loose = unpackUnplacedWedge(single)[0];
  const unplaced = Array.from({ length: remaining }, () => ({ ...loose, reason }));
  const volume = itemVolume(loose);
  return { containers, unplaced, warnings: [], spec, gap, interiorVol, maxLoad,
    ...(truncated ? { budgetExhausted: true } : {}),
    _plans: options.map(({ cells, total, doorAdjusted, loadable }, index) => {
      const poses = [...new Set(cells.map(c => c.orientation.dims.join("×")))];
      const prefix = doorAdjusted ? (isEn ? "Door clearance · " : isJa ? "扉側調整 · " : "门端留位 · ") : "";
      return { desc: prefix + poses.join(" / "), total, loadRate: total * volume / interiorVol,
        loadable, recommended: index === options.findIndex(option => option.loadable) };
    }), _planSel: selected };
}

// ---------------------------------------------------------------------------
// 自动数量（calculateAutoQuantity）
// ---------------------------------------------------------------------------

export function autoQuantityUpperBound(good: Goods, spec: ContainerSpec, gap: number): number {
  const unitVolume = goodVolume(good);
  if (!(unitVolume > 0)) return 0;
  let bound = Math.floor(((spec.l - 2 * gap) * (spec.w - 2 * gap) * usableHeight(spec)) / unitVolume);
  if (toGrams(good.weight) > 0) {
    bound = Math.min(bound, Math.floor(spec.maxLoad / toGrams(good.weight)));
  }
  return Math.max(0, bound);
}

export function calculateAutoQuantity(
  good: Goods,
  spec: ContainerSpec,
  gap: number,
  order: PackOrder,
  goodsList: Goods[],
  legacyCartonLayout = false,
  selection?: "default" | "explicit",
): { qty: number; error?: string } {
  const upper = autoQuantityUpperBound(good, spec, gap);
  if (!(upper > 0)) {
    return { qty: 0, error: "该货物无法装入当前柜型，请检查尺寸、朝向和承重" };
  }
  if (upper > MAX_AUTO_QUANTITY) {
    return {
      qty: 0,
      error: "自动估算上限为 " + MAX_AUTO_QUANTITY + " 件；请填写固定数量或改用托盘模式",
    };
  }
  let lo = 0;
  let hi = upper;
  let firstProbe: number | undefined;
  const confirmAccess = selection !== "explicit" && !planIndex && Boolean(selection || !legacyCartonLayout || good.allowedOrientations);
  if (isWedgeGood(good) && !good.isPallet && goodsList.length === 1) {
    const plans = wedgeMenuPlans(good, spec, gap, true, Boolean(selection || !legacyCartonLayout));
    const plan = plans[Math.min(Math.max(0, planIndex | 0), plans.length - 1)];
    if (plan) {
      const verified = plans.find(candidate => candidate.loadable);
      if (selection === "explicit" || planIndex || (!confirmAccess && !verified?.paired)) {
        return { qty: Math.min(upper, plan.total) };
      }
      if (verified) return { qty: Math.min(upper, verified.total) };
      firstProbe = Math.min(upper, plan.total);
    }
  }
  const originalQty = good.qty;
  const trialSpec = confirmAccess ? { ...spec, singleContainer: true } : spec;
  const denseCartons = confirmAccess && upper > DENSE_AUTO_TRIAL_UNITS && goodsList.length === 1 && !good.isPallet && !isWedgeGood(good);
  if (denseCartons) {
    const sample = buildItems([{ ...good, qty: 1 }], { ...trialSpec, gap, legacyCartonLayout })[0];
    if (sample) {
      const poses = gridDoorPoses(sample, spec);
      const plans = layerCombinationPlans(sample, spec, gap, poses);
      const largest = plans[0];
      const uniformTotal = uniformGridOptions(spec, gap, sample)[0]?.total ?? 0;
      if (largest && largest.total > uniformTotal) {
        const verified = plans.find((plan) => canLoadLayerPlan(plan, spec, gap, sample, poses));
        // A complete layer below the header is a better first probe than the
        // midpoint when the full grid contains a blocked upper layer.
        const belowHeader = largest.regions.reduce((count, region) =>
          count + (region.oz + region.uH <= spec.doorH + PACKING_EPS ? region.n : 0), 0);
        const capacity = Math.min(upper, verified?.total ?? belowHeader);
        if (capacity >= Math.ceil(upper / 2)) firstProbe = capacity;
      }
      firstProbe ??= Math.min(upper, uniformTotal) || upper;
    }
    firstProbe ??= upper;
  }
  const orderList = denseCartons ? [order] : [order, ...PACK_ORDERS.filter((o) => o !== order)];
  try {
    while (lo < hi) {
      checkPackingTime();
      const midpoint = Math.ceil((lo + hi) / 2);
      const mid = firstProbe ?? midpoint;
      firstProbe = undefined;
      good.qty = mid;
      const units = buildItems(goodsList, { ...spec, gap, legacyCartonLayout });
      const trialSelection = confirmAccess ? "autoTrial" : selection;
      let fits = false;
      for (const candidateOrder of orderList) {
        let result: PackingResult;
        try {
          result = pack(units, trialSpec, gap, candidateOrder, false, trialSelection);
        } catch (error) {
          if ((error as { code?: string }).code !== "INVALID_PACKING_LAYOUT" || !confirmAccess) throw error;
          continue;
        }
        const selectedPlan = result._plans?.[result._planSel ?? 0];
        if (!result.unplaced.length && result.containers.length === 1 &&
          (!confirmAccess || (selectedPlan?.orderLoadable ?? selectedPlan?.loadable ?? hasLoadingSequence(result)))) {
          fits = true;
          break;
        }
      }
      if (fits) lo = mid;
      else hi = mid - 1;
    }
  } finally {
    good.qty = originalQty;
  }
  return lo > 0 ? { qty: lo } : { qty: 0, error: "当前货物组合不能在一个柜中放入该自动数量项" };
}

/** 契约别名 */
export const autoQuantity = calculateAutoQuantity;

// ---------------------------------------------------------------------------
// 方案比较辅助
// ---------------------------------------------------------------------------

function countUnplaced(result: PackingResult): number {
  return (result.unplaced || []).reduce((sum, item) => sum + (+item.count || 1), 0);
}

function worstBalance(result: PackingResult): number {
  let worst = 0;
  result.containers.forEach((container) => {
    if (container.weightBalance && container.items.length > 1) {
      worst = Math.max(worst, container.weightBalance.lengthRatio, container.weightBalance.widthRatio);
    }
  });
  return worst;
}

function groundBoxes(result: PackingResult): number {
  let count = 0;
  result.containers.forEach((container) =>
    container.items.forEach((item) => {
      if ((+item.z || 0) <= 0.01) count++;
    })
  );
  return count;
}

function maxStackTop(result: PackingResult): number {
  let top = 0;
  result.containers.forEach((container) =>
    container.items.forEach((item) => {
      const value = (+item.z || 0) + (+item.H || 0);
      if (value > top) top = value;
    })
  );
  return top;
}

function fillsEarlierContainer(candidate: PackingResult, current: PackingResult): boolean {
  if (candidate.containers.length !== current.containers.length) return false;
  if (countUnplaced(candidate) > countUnplaced(current)) return false;
  const load = (result: PackingResult) =>
    (result.containers[0]?.items ?? []).reduce((sum, item) => sum + (Number(item.count) || 1), 0);
  return load(candidate) > load(current);
}

/**
 * Same container count but the earlier container carries more cargo. The grid
 * tie-break in `betterThan` counts floor boxes across all containers, so a
 * "131 + 16" split can beat "146 + 1" purely because the nearly empty second
 * container puts 16 boxes on the floor. Filling earlier containers keeps the
 * reported single-container capacity and the actual plan consistent.
 */
function betterThan(candidate: PackingResult, current: PackingResult, candidateAccess?: boolean, currentAccess?: boolean): boolean {
  const candidateUnplaced = countUnplaced(candidate);
  const currentUnplaced = countUnplaced(current);
  if (candidateUnplaced !== currentUnplaced) return candidateUnplaced < currentUnplaced;
  if (candidate.containers.length !== current.containers.length) {
    return candidate.containers.length < current.containers.length;
  }
  if (candidateAccess !== currentAccess) return candidateAccess === true;
  const candidateVol = candidate.containers.reduce((sum, container) => sum + (+container.usedVol || 0), 0);
  const currentVol = current.containers.reduce((sum, container) => sum + (+container.usedVol || 0), 0);
  if (candidateVol !== currentVol) return candidateVol > currentVol;
  if (candidate.spec?.balanceLength) {
    const worstLength = (result: PackingResult) =>
      Math.max(0, ...result.containers.map((container) => container.weightBalance?.lengthRatio || 0));
    const diff = worstLength(candidate) - worstLength(current);
    if (Math.abs(diff) > 1e-9) return diff < 0;
  }
  const candidateGround = groundBoxes(candidate);
  const currentGround = groundBoxes(current);
  if (candidateGround !== currentGround) return candidateGround > currentGround;
  const candidateTop = maxStackTop(candidate);
  const currentTop = maxStackTop(current);
  return Math.abs(candidateTop - currentTop) > 1
    ? candidateTop < currentTop
    : worstBalance(candidate) < worstBalance(current) - 1e-9;
}

// ---------------------------------------------------------------------------
// 任务入口（runPackingJob）
// ---------------------------------------------------------------------------

export interface PackingJobOutput {
  result: PackingResult;
  goods: Goods[];
}

function packingSpec(job: PackingJob, spec: ContainerSpec): ContainerSpec {
  const { topGap: specTopGap, strictStackLayers: specStrictStackLayers, ...base } = spec;
  const topGap = job.topGap ?? specTopGap ?? 0;
  const strictStackLayers = job.strictStackLayers ?? specStrictStackLayers;
  return {
    ...base,
    ...(topGap > 0 ? { topGap } : {}),
    ...(strictStackLayers === true ? { strictStackLayers } : {}),
  };
}

/** Search deterministic container sequences using the existing single-container packer. */
export function packFleet(job: PackingJob, onProgress?: PackingProgressObserver): PackingResult {
  if (!job.fleet) return runPackingJob(job, onProgress).result;
  const progress = onProgress && !job.loadPlan ? createPackingProgress(job.lang, "fleet", ["prepare", "baseline", "search", "consolidate", "validate"], 1, onProgress) : undefined;
  progress?.start("prepare", progress.text("checkingFleet"));
  if (!job.fleet.length) throw new Error("请至少选择一种可用货柜");
  setPackingLang(job.lang);
  setPlanIndex(job.palletCartonRules && !job.explicitPlanSelection && job.goods.some((good) => toCount(good.qty) === 0) ? 0 : job.planIndex);
  validateGoodsInput(job.goods, job.lang);
  if (!job.goods.length || job.goods.some((good) => !isValidGoodSize(good))) {
    throw new Error("请为全部货物填写有效的长、宽、高");
  }
  const goods = job.goods.map((good) => ({ ...good }));
  const auto = goods.filter((good) => toCount(good.qty) === 0);
  if (auto.length > 1) throw new Error("每次只能有一个货物数量留空或填 0");
  for (const good of goods) {
    clearDerivedHandlingMarks(good);
    applyHandlingMarks(good);
  }
  const fixed = goods.filter((good) => toCount(good.qty) > 0);
  const groupOrder = factoryOrder(goods, job.spec.groupOrder);
  const options = job.fleet.map((option) => ({
    ...option,
    spec: {
      ...packingSpec(job, option.spec),
      keepSkuTogether: job.spec.keepSkuTogether ?? option.spec.keepSkuTogether,
      strictGroups: job.spec.strictGroups ?? option.spec.strictGroups,
      ...((job.spec.strictGroups ?? option.spec.strictGroups) && { groupOrder, zonePacking: false }),
      ...(job.spec.manualGroupOrder && { manualGroupOrder: true }),
      sameSkuStackOnly: job.sameSkuStackOnly,
      uniformOrientation: job.uniformOrientation,
      singleContainer: true,
    },
  }));
  for (const option of options) {
    if (
      !Number.isInteger(option.maxCount) || option.maxCount < 0 ||
      (option.cost !== undefined && (!Number.isFinite(option.cost) || option.cost < 0))
    ) {
      throw new Error("柜队数量上限或成本无效");
    }
  }
  if (job.fleetMaxTotal !== undefined && (!Number.isSafeInteger(job.fleetMaxTotal) || job.fleetMaxTotal < 0)) {
    throw new Error("柜队总数上限无效");
  }
  const engine = { buildItems, pack, calculateAutoQuantity };
  if (job.loadPlan) return solveAssignedFleet(job, job.loadPlan, options, goods, engine, onProgress);
  const result = solveFleet(job, options, fixed, auto[0], engine, progress);
  if (!result.containers.length && goods.length === 1 && options.length === 1 && result.unplaced[0]?.reasonCode === "exceeds_door") {
    const preview = interiorPreview(options[0].spec, job.gap, goods[0]);
    if (preview) {
      result.interiorPreview = preview;
      const reason = recoveryMessage(job.lang, preview.clearance);
      for (const item of result.unplaced) item.reason = reason;
    }
  }
  return result;
}

export function runPackingJob(
  job: PackingJob,
  onProgress?: PackingProgressObserver,
): PackingJobOutput {
  if (job.loadPlan && !job.fleet) {
    job = { ...job, fleet: [{ type: job.spec.name, spec: job.spec, maxCount: job.spec.singleContainer ? 1 : job.loadPlan.loads.length }] };
  }
  if (!job.fleet && job.goods.length > 1 && (job.spec.keepSkuTogether || job.spec.strictGroups)) {
    const maxCount = job.spec.singleContainer ? 1 : job.fleetMaxTotal ?? Number.MAX_SAFE_INTEGER;
    job = { ...job, fleet: [{ type: job.spec.name, spec: job.spec, maxCount }] };
  }
  if (job.fleet) {
    const result = packFleet(job, onProgress);
    const goods = job.goods.map((good) => {
      const updated = { ...good, ...(result.autoFilled && toCount(good.qty) === 0 ? { qty: result.autoFilled.qty } : {}) };
      clearDerivedHandlingMarks(updated);
      return applyHandlingMarks(updated);
    });
    return { result, goods };
  }
  setPackingLang(job.lang);
  const spec = packingSpec(job, job.spec);
  const legacyCartonLayout = !job.palletCartonRules;
  const selectedPlan = job.explicitPlanSelection ? "explicit" : legacyCartonLayout ? undefined : "default";
  const gap = job.gap;
  if (job.sameSkuStackOnly !== undefined) spec.sameSkuStackOnly = !!job.sameSkuStackOnly;
  if (job.uniformOrientation !== undefined) spec.uniformOrientation = !!job.uniformOrientation;
  const primaryOrder: PackOrder = PACK_ORDERS.includes(job.order) ? job.order : "bottom";
  const orderList = [primaryOrder, ...PACK_ORDERS.filter((order) => order !== primaryOrder)];
  const hasAuto = onProgress && Array.isArray(job.goods) && job.goods.some((good) => good && toCount(good.qty) === 0);
  const progress = onProgress && createPackingProgress(job.lang, "single",
    hasAuto ? ["prepare", "auto", "search", "validate"] : ["prepare", "search", "validate"], orderList.length, onProgress);
  const previousDeadline = getPackingDeadline();
  const budget = Math.max(100, Math.min(25e3, Number(job.timeBudgetMs) || 2e4));
  setPackingDeadline(Date.now() + budget);
  try {
    progress?.start("prepare", progress.text("checkingCargo"));
    validateGoodsInput(job.goods, job.lang);
    const goodsList: Goods[] = job.goods.map((good) => ({ ...good }));
    setPlanIndex(Math.max(0, Number(job.planIndex) || 0));
    if (!goodsList.length || goodsList.some((good) => !isValidGoodSize(good))) {
      throw new Error("请为全部货物填写有效的长、宽、高");
    }
    for (const good of goodsList) {
      if (!legacyCartonLayout) clearDerivedHandlingMarks(good);
      applyHandlingMarks(good);
      if (good.isPallet && !(syncPalletQuantity(good, { ...spec, legacyCartonLayout }) > 0)) {
        throw new Error(
          "货物「" + good.name + "」托盘配置无效：" + (good.palletLayerNote || "请核对尺寸、门高和承重")
        );
      }
    }
    if (!legacyCartonLayout && goodsList.length === 1) {
      const good = goodsList[0];
      const preview = interiorPreview(spec, gap, good);
      if (preview) {
        const reason = recoveryMessage(job.lang, preview.clearance);
        const units = buildItems([{ ...good, qty: toCount(good.qty) || 1 }], spec);
        const unplaced: UnplacedItem[] = units.map(item => ({ ...item, reason, reasonCode: "exceeds_door" }));
        return { goods: goodsList, result: { containers: [], unplaced, warnings: [reason], spec, gap,
          interiorVol: spec.l * spec.w * spec.h, maxLoad: spec.maxLoad, interiorPreview: preview } };
      }
    }
    if (legacyCartonLayout) {
      for (const good of goodsList) {
        if (good.isPallet || isWedgeGood(good)) continue;
        const locked = resolveOrientationLock({ ...good, doNotRoll: false }, spec, gap);
        if (locked) good.lockedOrientation = locked;
      }
    }
    const autoGoods = goodsList.filter((good) => toCount(good.qty) === 0);
    if (autoGoods.length > 1) throw new Error("每次只能有一个货物数量留空或填 0");
    if (autoGoods.length && selectedPlan === "default") setPlanIndex(0);
    let autoFilled: { name: string; qty: number } | null = null;
    if (autoGoods.length) {
      progress?.finish("prepare", progress.text("cargoSummary", {
        skus: goodsList.length, units: goodsList.reduce((sum, good) => sum + toCount(good.qty), 0),
      }));
      progress?.start("auto", autoGoods[0].name, null);
      const estimate = calculateAutoQuantity(autoGoods[0], spec, gap, primaryOrder, goodsList, legacyCartonLayout, selectedPlan);
      if (estimate.error) throw new Error(estimate.error);
      autoGoods[0].qty = estimate.qty;
      autoFilled = { name: autoGoods[0].name, qty: estimate.qty };
    }
    const units = buildItems(goodsList, { ...spec, gap, legacyCartonLayout });
    if (!units.length) throw new Error("请先录入有效货物");
    const selection = autoFilled && selectedPlan !== "explicit" && (selectedPlan || units[0].allowedOrientations)
      ? "autoQuantity" : selectedPlan;
    if (autoFilled) {
      progress?.finish("auto", progress.text("unitCount", { units: autoFilled.qty }));
    } else {
      progress?.finish("prepare", progress.text("cargoSummary", {
        skus: goodsList.length, units: units.reduce((sum, item) => sum + item.count, 0),
      }));
    }

    let best: PackingResult | null = null;
    let bestAccess: boolean | undefined;
    let bestLoadRate = 0;
    let exhausted = false;
    const compared: NonNullable<PackingResult["orderComparison"]> = [];
    const rejected: PackOrder[] = [];
    // Only the door order reverses columns in a shaped grid. Share the identical
    // placement across the other orders within this job, including its path check.
    let insideGrid: PackingResult | undefined;
    for (let index = 0; index < orderList.length; index++) {
      if (progress) {
        const detail = progress.text("orderTrial", {
          current: index + 1, total: orderList.length, order: progress.text(`order.${orderList[index]}`),
        });
        const metrics = { trials: index, bestContainers: best?.containers.length };
        const label = best ? `${detail} · ${progress.text("bestLoadRate", { rate: Math.round(bestLoadRate * 1000) / 10 })}` : detail;
        if (index === 0) progress.start("search", label, 0, 0, metrics);
        else progress.update("search", label, index / orderList.length, index, metrics);
      }
      try {
        checkPackingTime();
        const fromInside = orderList[index] !== "door" && !!wedgeUnit(units[0]);
        const candidate: PackingResult = (fromInside && insideGrid) || pack(units, spec, gap, orderList[index], false, selection);
        if (fromInside && candidate._plans) insideGrid = candidate;
        const plan = candidate._plans?.[candidate._planSel ?? 0];
        const access = selection || units[0].allowedOrientations
          ? plan?.orderLoadable ?? plan?.loadable ?? hasLoadingSequence(candidate) : undefined;
        compared.push({
          order: orderList[index],
          ...(access !== undefined && { loadable: access }),
          containers: candidate.containers.length,
          unplaced: countUnplaced(candidate),
          loadRate: candidate.containers.length
            ? candidate.containers.reduce((sum, container) => sum + container.loadRate, 0) /
              candidate.containers.length
            : 0,
          balance: worstBalance(candidate),
        });
        if (selection === "autoQuantity" && !planIndex && (candidate.unplaced.length || candidate.containers.length !== 1 || !access)) continue;
        if (!best || betterThan(candidate, best, access, bestAccess)) {
          best = candidate;
          bestAccess = access;
          bestLoadRate = compared.at(-1)!.loadRate;
          best.wonOrder = orderList[index];
        }
        if (selection === "autoQuantity" && !planIndex && units.length >= DENSE_AUTO_TRIAL_UNITS) break;
      } catch (err) {
        const code = (err as { code?: string }).code;
        if (code === "INVALID_PACKING_LAYOUT") {
          rejected.push(orderList[index]);
          continue;
        }
        if (code !== "PACKING_TIMEOUT") throw err;
        exhausted = true;
        break;
      }
    }
    if (!best) {
      const err = new Error(
        exhausted
          ? "本次时间预算内未得到完整且通过校验的方案，请减少货物数量或改用托盘"
          : "当前策略未生成通过安全校验的装载方案，请调整参数后重试"
      ) as Error & { code?: string };
      err.code = exhausted ? "PACKING_TIMEOUT" : "INVALID_PACKING_LAYOUT";
      throw err;
    }
    const winner = best as PackingResult;
    const metrics = progress && { trials: compared.length + rejected.length, bestContainers: winner.containers.length };
    progress?.finish("search", progress.text("orderSummary", {
      count: compared.length, rate: Math.round(bestLoadRate * 1000) / 10,
    }), compared.length, metrics);
    progress?.start("validate", progress.text("checkingResult"), null, compared.length, metrics);
    winner.orderComparison = compared;
    winner.autoFilled = autoFilled;
    winner.budgetExhausted = exhausted;
    if (spec.singleContainer && countUnplaced(winner)) {
      winner.warnings.push(
        "限定单柜：当前方案剩余 " +
          countUnplaced(winner) +
          " 件未装入。可尝试更大柜型，或在实际允许的情况下调整朝向、分区与间隙；未找到全装方案不代表一定装不下。"
      );
    }
    winner.rejectedOrders = rejected;
    if (rejected.length) {
      winner.warnings.push("已跳过 " + rejected.length + " 种未通过安全校验的顺序；仅展示完整且通过校验的方案");
    }
    if (exhausted) {
      winner.warnings.push(
        "已达到计算时间预算，仅比较完成的 " + compared.length + " 种顺序；当前展示的是已通过校验的方案"
      );
    }
    if (autoFilled) {
      winner.warnings.push(AUTO_QUANTITY_NOTICE);
    }
    const unitCount = units.reduce((sum, item) => sum + item.count, 0);
    const placedCount =
      winner.containers.reduce(
        (sum, container) => sum + container.items.reduce((itemSum, item) => itemSum + item.count, 0),
        0
      ) + countUnplaced(winner);
    if (unitCount !== placedCount) throw new Error("装载数量校验失败，请重试");
    progress?.finish("validate", progress.text("containerCount", { count: winner.containers.length }), compared.length, {
      ...metrics, totalUnits: unitCount, placedUnits: unitCount - countUnplaced(winner),
    });
    return { result: winner, goods: goodsList };
  } finally {
    setPackingDeadline(previousDeadline);
  }
}
