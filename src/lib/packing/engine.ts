/**
 * 装箱引擎：旧版 container-loader-worker.js（.reference/worker.beauty.js）的完整移植。
 * 行为唯一准绳是旧代码；判断顺序、循环结构、数值常量、舍入、文案保持逐字一致。
 *
 * 与旧版的唯一结构性差异（均为契约要求）：
 *   1. currentPalletSpec()（读 document）→ 显式 PalletSpec 参数，缺省不提供默认值。
 *   2. window.__clPlanIdx → 模块级 planIndex（setPlanIndex）；packUniformGrid 读取该值。
 *   3. isEn/isJa 由 runPackingJob 根据 job.lang 设置（旧版在 worker onmessage 设置）。
 *   4. buildItems/calculateAutoQuantity 的 goods 默认参数移除，改为显式传入。
 */
import { MAX_AUTO_QUANTITY, MAX_PACKING_ITEMS, PACK_ORDERS, PACKING_EPS } from "./constants";
import type {
  ContainerResult,
  ContainerSpec,
  Goods,
  PackOrder,
  PackedItem,
  PackingJob,
  PackingProgress,
  PackingResult,
  PlanOption,
  UnplacedItem,
} from "./types";
import { applyHandlingMarks, orientations, resolveOrientationLock } from "./orientation";
import { diagnoseFleetUnplaced } from "./unplacedReason";
import {
  SpatialHash,
  type SupportLink,
  type SupportResult,
  type SupportState,
  checkPackingTime,
  commitPackingSupport,
  getPackingDeadline,
  packingLoadDeltas,
  packingSupport,
  recomputeContainer,
  setPackingDeadline,
  sideTopDims,
  supportIsSafe,
  syncSideTop,
  validateGoodsInput,
} from "./validate";
import { palletLevelLayout, syncPalletQuantity, type PalletSpec } from "./pallet";
import { fitCount, toCount, toGrams, toMm } from "./units";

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

interface WorkContainer extends ContainerResult {
  points: Point[];
  pointSet: Set<string>;
  hash: SpatialHash;
  supportLinks: Map<PackedItem, SupportLink[]>;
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
export function buildItems(goodsList: Goods[], palletSpec: PalletSpec): PackedItem[] {
  validateGoodsInput(goodsList);
  const out: PackedItem[] = [];
  for (const good of goodsList) {
    applyHandlingMarks(good);
    const dimL = toMm(good.l);
    const dimW = toMm(good.w);
    const dimH = toMm(good.h);
    const unitWeight = toGrams(good.weight);
    const qty = toCount(good.qty);
    if (!(dimL > 0 && dimW > 0 && dimH > 0 && qty > 0)) continue;

    if (good.isPallet) {
      const palletL = toMm(good.palletL);
      const palletW = toMm(good.palletW);
      const palletH = Math.max(1, toMm(good.palletH) || 150);
      const perLayer = syncPalletQuantity(good, palletSpec);
      const layout = palletLevelLayout(palletL, palletW, dimL, dimW, Number(good.palletPerLayer));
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
        const goodsHeight = Math.max(1, Math.ceil(count / perLayer)) * dimH;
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
          stackable: good.stackable !== false,
          maxTopWeight: toGrams(good.maxTopWeight),
          maxLayers: toCount(good.maxLayers),
        } as unknown as PackedItem);
      }
    } else {
      if (out.length + qty > MAX_PACKING_ITEMS) {
        throw new Error("装载单元超过 " + MAX_PACKING_ITEMS + " 件，请分批计算");
      }
      for (let k = 0; k < qty; k++) {
        out.push({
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
        } as unknown as PackedItem);
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// 落位辅助（placedItem / overlap / inside）
// ---------------------------------------------------------------------------

function insideBox(x: number, y: number, z: number, box: PackedItem): boolean {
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
    zone.vol += item.L * item.W * item.H;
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
  order: PackOrder
): PackingResult | null {
  const contL = +spec.l;
  const contW = +spec.w;
  const contH = +spec.h;
  const maxLoad = +spec.maxLoad;
  const doorW = +spec.doorW || contW;
  const doorH = +spec.doorH || contH;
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

  const interiorVol = contL * contW * contH;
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
            if (below.stackable === false) {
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
    recomputeContainer(container, spec, gap, interiorVol, maxLoad, true);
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
  order: PackOrder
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
  const startedAt = Date.now();
  const contL = +spec.l;
  const contW = +spec.w;
  const contH = +spec.h;
  const maxLoad = +spec.maxLoad;
  const doorW = +spec.doorW || contW;
  const doorH = +spec.doorH || contH;
  const gapL = +gap;
  const gapW = +gap;
  const bounds: Bounds = { x0: gapL, x1: contL - gapL, y0: gapW, y1: contW - gapW, z0: 0, z1: contH - 0 };
  const sameSku = !!spec.sameSkuStackOnly;
  const noLoose = !!spec.noLooseOnPallet;
  const zones = spec.zonePacking ? planZones(items, bounds.x0, bounds.x1, spec.zoneOverlap) : null;
  const packOrder: PackOrder = order || "bottom";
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
      (zones ? (a._zoneIdx ?? 0) - (b._zoneIdx ?? 0) : 0) ||
      (priorityRank[a.priority] ?? 1) - (priorityRank[b.priority] ?? 1) ||
      (a.group < b.group ? -1 : a.group > b.group ? 1 : 0) ||
      b.L * b.W * b.H - a.L * a.W * a.H
  );

  // 同规格整托：优先砖式排布
  if (!zones && items.length > 0 && items.every((item) => item.isPallet && item.allowRotate && !item.faceLock)) {
    const first = items[0];
    if (
      items.every(
        (item) => +item.L === +first.L && +item.W === +first.W && Number(item.palletH) === Number(first.palletH)
      ) &&
      +first.L !== +first.W
    ) {
      try {
        const brick = packBrick(items, spec, gap, packOrder);
        if (brick && brick.containers.length > 0) return brick;
      } catch (err) {
        if ((err as { code?: string }).code !== "INVALID_PACKING_LAYOUT") throw err;
      }
    }
  }
  // 同规格散货：优先统一网格
  if (!zones && items.length > 0 && items.every((item) => !item.isPallet)) {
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
          (Number(item.weight) || 0) === (Number(first.weight) || 0) &&
          (Number(item.maxTopWeight) || 0) === (Number(first.maxTopWeight) || 0) &&
          (Number(item.maxLayers) || 0) === (Number(first.maxLayers) || 0) &&
          (item.stackable !== false) === (first.stackable !== false) &&
          item.priority === first.priority &&
          item.group === first.group &&
          !!item.allowSideTop === !!first.allowSideTop
      )
    ) {
      try {
        const grid = packUniformGrid(items, spec, gap, packOrder, first);
        if (grid && grid.containers.length > 0) return grid;
      } catch (err) {
        if ((err as { code?: string }).code !== "INVALID_PACKING_LAYOUT") throw err;
      }
    }
  }

  const containers: WorkContainer[] = [];
  const warnings: string[] = [];

  function addPoint(container: WorkContainer, x: number, y: number, z: number): void {
    if (x < bounds.x0 - 1e-6 || y < bounds.y0 - 1e-6 || z < bounds.z0 - 1e-6) return;
    if (x > bounds.x1 + 1e-6 || y > bounds.y1 + 1e-6 || z > bounds.z1 + 1e-6) return;
    const key = x.toFixed(0) + "," + y.toFixed(0) + "," + z.toFixed(0);
    if (container.pointSet.has(key)) return;
    const occupied = container.hash
      .query({ x, y, z, L: 1, W: 1, H: 1 })
      .some((box) => insideBox(x, y, z, box));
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
      hash: new SpatialHash(500),
      supportLinks: new Map(),
    };
    containers.push(container);
    addPoint(container, bounds.x0, bounds.y0, bounds.z0);
    if (zones) for (const zone of zones) addPoint(container, zone.x0, bounds.y0, bounds.z0);
    return container;
  }

  function canPassDoor(width: number, height: number): boolean {
    return width <= doorW + 0.01 && height <= doorH + 0.01;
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
      container.points.map((point) => point.x.toFixed(0) + "," + point.y.toFixed(0) + "," + point.z.toFixed(0))
    );
  }

  function placementScore(placement: { x: number; y: number; z: number; L: number; W: number }, item: PackedItem): number {
    if (item.priority === 3) return 1e6 * placement.z + 1e3 * (bounds.x1 - (placement.x + placement.L)) + placement.y;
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
  }

  const gridCache = new Map<string, { ors: [number, number, number][]; gridOf: Map<string, number> }>();

  function findPlacement(item: PackedItem, container: WorkContainer): Placement | null {
    if (container.usedWeight + (Number(item.weight) || 0) > maxLoad + 1e-6) return null;
    let bestPlacement: Placement | null = null;
    let bestScore = Infinity;
    let foundZ: number | null = null;
    checkPackingTime();
    const cacheKey = [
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
    ].join("|");
    let cached = gridCache.get(cacheKey);
    if (!cached) {
      const orientationList = orientations(item);
      const gridOf = new Map<string, number>();
      for (const orientation of orientationList) {
        let layers = fitCount(contH, orientation[2], 0);
        if (Number(item.maxLayers) > 0) layers = Math.min(layers, Number(item.maxLayers));
        if (item.stackable === false) layers = Math.min(layers, 1);
        if (Number(item.maxTopWeight) > 0 && item.weight > 0) {
          layers = Math.min(layers, 1 + Math.floor(Number(item.maxTopWeight) / item.weight));
        }
        if (item.sideTopDims && item.sideTopDims.some((d) => d.join("|") === orientation.join("|"))) {
          layers = Math.min(layers, 1);
        }
        gridOf.set(
          orientation.join("|"),
          canPassDoor(orientation[1], orientation[2])
            ? fitCount(contL, orientation[0], gapL) * fitCount(contW, orientation[1], gapW) * layers
            : 0
        );
      }
      cached = { ors: orientationList, gridOf };
      gridCache.set(cacheKey, cached);
    }
    const { ors, gridOf } = cached;

    for (const point of container.points) {
      checkPackingTime();
      if (packOrder === "bottom" && foundZ !== null && point.z > foundZ + 1e-6) break;
      for (const orientation of ors) {
        const dimL = orientation[0];
        const dimW = orientation[1];
        const dimH = orientation[2];
        if (!canPassDoor(dimW, dimH)) continue;
        const candidate: Placement = {
          x: point.x,
          y: point.y,
          z: point.z,
          L: dimL,
          W: dimW,
          H: dimH,
          weight: item.weight,
          maxLayers: item.maxLayers,
          refId: item.refId,
          support: { ratio: 0, centerSupported: false, supporters: [], depth: 1 },
          deltas: new Map(),
        };
        if (candidate.x + dimL > bounds.x1 + 0.01 || candidate.y + dimW > bounds.y1 + 0.01 || candidate.z + dimH > bounds.z1 + 0.01) {
          continue;
        }
        if (candidate.x < bounds.x0 - 0.01 || candidate.y < bounds.y0 - 0.01 || candidate.z < bounds.z0 - 0.01) continue;
        const zone = zoneOf(item);
        if (zone && (candidate.x < zone.x0 - 0.01 || candidate.x + dimL > zone.x1 + 0.01)) continue;
        if (
          clearanceNeighborsSafe(container, candidate, gap).some((other) =>
            clearanceOverlapSafe(candidate, other, gap)
          )
        ) {
          continue;
        }
        const topEdge = candidate.z + dimH;
        if (
          container.hash
            .query({ x: candidate.x, y: candidate.y, z: topEdge - PACKING_EPS, L: dimL, W: dimW, H: 2 * PACKING_EPS })
            .some((other) => Math.abs(other.z - topEdge) <= PACKING_EPS && overlapArea2DSafe(candidate, other) > 0)
        ) {
          continue;
        }
        const support = packingSupport(container, candidate as unknown as PackedItem);
        if (!supportIsSafe(support, candidate as unknown as PackedItem, sameSku, noLoose)) continue;
        const deltas = packingLoadDeltas(container, candidate as unknown as PackedItem, support, sameSku, noLoose);
        if (!deltas) continue;
        if (foundZ === null) foundZ = point.z;
        const score = 1e12 * -(gridOf.get(orientation.join("|")) || 0) + placementScore(candidate, item);
        if (score < bestScore) {
          bestScore = score;
          bestPlacement = { ...candidate, support, deltas };
        }
      }
    }
    return bestPlacement;
  }

  function placeItem(item: PackedItem, container: WorkContainer, placement: Placement): void {
    const { support, deltas, ...geometry } = placement;
    const placed = placedItem(item, geometry);
    commitPackingSupport(container, placed, support, deltas);
    container.items.push(placed);
    container.usedVol += placement.L * placement.W * placement.H;
    container.usedWeight += item.weight;
    container.hash.insert(placed);
    const neighborOrigins = [
      { x: placed.x + placed.L + gapL, y: placed.y, z: placed.z },
      { x: placed.x, y: placed.y + placed.W + gapW, z: placed.z },
      { x: placed.x, y: placed.y, z: placed.z + placed.H },
    ];
    for (const origin of neighborOrigins) {
      const top = supportTopAt(container, origin.x, origin.y, origin.z);
      addPoint(container, top.x, top.y, top.z);
    }
    container.points = container.points.filter((point) => !insideBox(point.x, point.y, point.z, placed));
    const originKey = bounds.x0.toFixed(0) + "," + bounds.y0.toFixed(0) + "," + bounds.z0.toFixed(0);
    if (!container.pointSet.has(originKey)) {
      container.points.push({ x: bounds.x0, y: bounds.y0, z: bounds.z0 });
      container.pointSet.add(originKey);
    }
    container.pointSet = new Set(
      container.points.map((point) => point.x.toFixed(0) + "," + point.y.toFixed(0) + "," + point.z.toFixed(0))
    );
    prunePoints(container);
  }

  function unplacedReason(item: PackedItem): string {
    if ((Number(item.weight) || 0) > maxLoad) return "单件重量超过柜型限重";
    const fits = orientations(item).filter(
      (o) => o[0] <= bounds.x1 - bounds.x0 + 0.01 && o[1] <= bounds.y1 - bounds.y0 + 0.01 && o[2] <= bounds.z1 - bounds.z0 + 0.01
    );
    if (fits.length === 0) return "单件尺寸超过柜内可用空间";
    if (fits.some((o) => canPassDoor(o[1], o[2]))) return "当前约束下无法生成安全放置位置";
    return "单件可放入柜内，但无法通过当前柜门";
  }

  const groupHome: Record<string, number> = {};
  const completedGroups: Record<string, boolean> = {};
  const unplaced: (PackedItem & { reason: string })[] = [];

  const noteGroup = (group: string, container: WorkContainer): void => {
    if (groupHome[group] == null) groupHome[group] = container.index;
    else if (groupHome[group] !== container.index && !completedGroups[group]) {
      completedGroups[group] = true;
      warnings.push("分组「" + group + "」无法完全同柜，已拆分到多个柜");
    }
  };

  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    checkPackingTime();
    if (Date.now() - startedAt > 25e3) {
      for (let rest = index; rest < items.length; rest++) {
        unplaced.push({ ...items[rest], reason: "计算超时，未继续装载" });
      }
      warnings.push("计算超时(25s)，剩余 " + (items.length - index) + " 件未装入");
      break;
    }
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
        break;
      }
    }
    if (!placed) {
      if (spec.singleContainer && containers.length) {
        unplaced.push({ ...item, reason: "限定单柜：当前方案未找到满足尺寸、承重及堆叠条件的位置" });
        continue;
      }
      const container = newContainer();
      const placement = findPlacement(item, container);
      if (placement) {
        placeItem(item, container, placement);
        if (item.group) noteGroup(item.group, container);
      } else {
        containers.pop();
        unplaced.push({ ...item, reason: unplacedReason(item) });
      }
    }
  }

  const interiorVol = contL * contW * contH;
  for (const container of containers) {
    recomputeContainer(container, spec, gap, interiorVol, maxLoad, true);
    clearPackingInternals(container);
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
    warnings,
    spec,
    gap,
    interiorVol,
    maxLoad,
  };
}

// 支撑函数以小包装适配 Placement（运行时字段完全一致）
function clearanceNeighborsSafe(container: SupportState, box: PlacementLike, gap: number): PackedItem[] {
  return container.hash.query({
    x: box.x - gap,
    y: box.y - gap,
    z: box.z,
    L: box.L + 2 * gap,
    W: box.W + 2 * gap,
    H: box.H,
  });
}

function clearanceOverlapSafe(a: PlacementLike, b: PackedItem, gap: number): boolean {
  if (Math.min(a.z + a.H, b.z + b.H) - Math.max(a.z, b.z) <= PACKING_EPS) return false;
  const dx = Math.max(a.x, b.x) - Math.min(a.x + a.L, b.x + b.L);
  const dy = Math.max(a.y, b.y) - Math.min(a.y + a.W, b.y + b.W);
  return dx < gap - PACKING_EPS && dy < gap - PACKING_EPS;
}

function overlapArea2DSafe(a: PlacementLike, b: PackedItem): number {
  return (
    Math.max(0, Math.min(a.x + a.L, b.x + b.L) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.W, b.y + b.W) - Math.max(a.y, b.y))
  );
}

interface PlacementLike {
  x: number;
  y: number;
  z: number;
  L: number;
  W: number;
  H: number;
}

function clearPackingInternals(container: ContainerResult): void {
  const record = container as unknown as Record<string, unknown>;
  delete record.hash;
  delete record.points;
  delete record.pointSet;
  delete record.supportLinks;
  for (const item of container.items) delete (item as unknown as Record<string, unknown>)._tag;
}

// ---------------------------------------------------------------------------
// 同规格网格排布（packUniformGrid）
// ---------------------------------------------------------------------------

export function packUniformGrid(
  items: PackedItem[],
  spec: ContainerSpec,
  gap: number,
  order: PackOrder,
  sample: PackedItem
): PackingResult | null {
  const contL = +spec.l;
  const contW = +spec.w;
  const contH = +spec.h;
  const maxLoad = +spec.maxLoad;
  const doorW = +spec.doorW || contW;
  const doorH = +spec.doorH || contH;
  const gapL = +gap;
  const gapW = +gap;
  const candidates = orientations(sample).filter((o) => o[1] <= doorW + 0.01 && o[2] <= doorH + 0.01);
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

  interface Region {
    ox: number;
    oy: number;
    oz: number;
    uL: number;
    uW: number;
    uH: number;
    nx: number;
    ny: number;
    nz: number;
    n: number;
    top: boolean;
  }

  const fillRegion = (
    out: Region[],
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
    let choice: Region | null = null;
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
    const region = choice as Region;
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

  interface GridOption {
    uL: number;
    uW: number;
    uH: number;
    nX: number;
    nY: number;
    maxZ: number;
    main: number;
    regs: Region[];
    total: number;
    loadRate: number;
    desc: string;
  }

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
    const regs: Region[] = [];
    const gapFill =
      fillRegion(regs, mainL, gapW, 0, contL - gapL - mainL, contW - 2 * gapW, contH, 0, 1) +
      fillRegion(regs, gapL, mainW, 0, mainL - 2 * gapL, contW - gapW - mainW, contH, 0, 1) +
      (sideTop ? 0 : fillRegion(regs, gapL, gapW, mainH, mainL - 2 * gapL, mainW - 2 * gapW, contH - mainH, maxZ, 1));
    const topFill = regs.reduce((sum, region) => sum + (region.oz > 1e-9 ? region.n : 0), 0);
    const total = main + gapFill;
    const volume =
      main * uL * uW * uH + regs.reduce((sum, region) => sum + region.n * region.uL * region.uW * region.uH, 0);
    const prefix = isEn ? "Main: " : isJa ? "主配置: " : "主体 ";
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
      loadRate: volume / (contL * contW * contH),
      desc: prefix + uL + "×" + uW + "×" + uH + suffix,
    });
  }
  if (!options.length || (+sample.weight || 0) > maxLoad) return null;
  options.sort((a, b) => b.total - a.total || a.regs.length - b.regs.length);
  const planOptions: PlanOption[] = options.slice(0, 3).map((option) => ({
    desc: option.desc,
    total: option.total,
    loadRate: option.loadRate,
  }));
  const selectedIndex = Math.min(Math.max(0, planIndex | 0), planOptions.length - 1);
  const plan = options[selectedIndex];
  const routeScore = (x: number, y: number, z: number, l: number): number =>
    order === "door"
      ? 1e6 * (contL - (x + l)) + 1e3 * z + y
      : order === "side"
        ? 1e6 * y + 1e3 * z + x
        : order === "inside"
          ? 1e6 * x + 1e3 * z + y
          : 1e6 * z + 1e3 * x + y;
  const interiorVol = contL * contW * contH;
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
    recomputeContainer(container, spec, gap, interiorVol, maxLoad, true);
    containers.push(container);
  }
  return {
    containers,
    unplaced: items.slice(cursor).map((item) => ({ ...item, reason: "限定单柜：当前方案容量不足" })),
    warnings: [],
    spec,
    gap,
    interiorVol,
    maxLoad,
    _plans: planOptions,
    _planSel: selectedIndex,
  };
}

// ---------------------------------------------------------------------------
// 自动数量（calculateAutoQuantity）
// ---------------------------------------------------------------------------

export function autoQuantityUpperBound(good: Goods, spec: ContainerSpec, gap: number): number {
  const unitVolume = toMm(good.l) * toMm(good.w) * toMm(good.h);
  if (!(unitVolume > 0)) return 0;
  let bound = Math.floor(((spec.l - 2 * gap) * (spec.w - 2 * gap) * spec.h) / unitVolume);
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
  goodsList: Goods[]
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
  const originalQty = good.qty;
  const orderList = [order, ...PACK_ORDERS.filter((o) => o !== order)];
  try {
    while (lo < hi) {
      checkPackingTime();
      const mid = Math.ceil((lo + hi) / 2);
      good.qty = mid;
      const units = buildItems(goodsList, { h: spec.h, doorW: spec.doorW, doorH: spec.doorH });
      let fits = false;
      for (const candidateOrder of orderList) {
        const result = pack(units, spec, gap, candidateOrder);
        if (!result.unplaced.length && result.containers.length === 1) {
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

function betterThan(candidate: PackingResult, current: PackingResult): boolean {
  const candidateUnplaced = countUnplaced(candidate);
  const currentUnplaced = countUnplaced(current);
  if (candidateUnplaced !== currentUnplaced) return candidateUnplaced < currentUnplaced;
  if (candidate.containers.length !== current.containers.length) {
    return candidate.containers.length < current.containers.length;
  }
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

/** Search deterministic container sequences using the existing single-container packer. */
export function packFleet(job: PackingJob): PackingResult {
  if (!job.fleet) return runPackingJob(job).result;
  if (!job.fleet.length) throw new Error("请至少选择一种可用货柜");
  setPackingLang(job.lang);
  setPlanIndex(job.planIndex);
  validateGoodsInput(job.goods);
  if (!job.goods.length || job.goods.some((good) => !isValidGoodSize(good))) {
    throw new Error("请为全部货物填写有效的长、宽、高");
  }
  const goods = job.goods.map((good) => ({ ...good }));
  const auto = goods.filter((good) => toCount(good.qty) === 0);
  if (auto.length > 1) throw new Error("每次只能有一个货物数量留空或填 0");
  goods.forEach(applyHandlingMarks);
  const fixed = goods.filter((good) => toCount(good.qty) > 0);
  const options = job.fleet.map((option) => ({
    ...option,
    spec: {
      ...option.spec,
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
  const previousDeadline = getPackingDeadline();
  const deadline = Date.now() + Math.min(8000, Math.max(100, Number(job.timeBudgetMs) || 8000));
  type State = {
    remaining: number[];
    counts: number[];
    containers: ContainerResult[];
    cost: number;
    autoQty: number;
    warnings: string[];
  };
  const initial: State = {
    remaining: fixed.map((good) => toCount(good.qty)),
    counts: options.map(() => 0),
    containers: [],
    cost: 0,
    autoQty: 0,
    warnings: [],
  };
  const memo = new Map<string, { result: PackingResult; remaining: number[]; autoQty: number }>();
  let exhausted = false;
  let deadlineReached = false;
  let bestComplete: State | undefined;
  let bestPartial = initial;
  const remainingCount = (state: State) =>
    state.remaining.reduce((sum, count) => sum + count, 0) + (auto.length && !state.autoQty ? 1 : 0);
  const compare = (a: State, b: State) => a.cost - b.cost || a.containers.length - b.containers.length ||
    (b.containers.at(-1)?.loadRate ?? 0) - (a.containers.at(-1)?.loadRate ?? 0);
  const comparePartial = (a: State, b: State) => {
    for (const priority of [1, 2, 3]) {
      const countAtPriority = (state: State) => fixed.reduce((sum, good, i) =>
        sum + ((good.priority === 1 || good.priority === 3 ? good.priority : 2) === priority
          ? toCount(good.qty) - state.remaining[i] : 0), 0);
      const difference = countAtPriority(b) - countAtPriority(a);
      if (difference) return difference;
    }
    return remainingCount(a) - remainingCount(b) || compare(a, b);
  };
  let beam = [initial];
  try {
    while (beam.length) {
      const next: State[] = [];
      for (const state of beam) {
        const candidates: State[] = [];
        for (let index = 0; index < options.length; index++) {
          const option = options[index];
          if (state.counts[index] >= option.maxCount ||
            (job.fleetMaxTotal !== undefined && state.containers.length >= job.fleetMaxTotal) ||
            (bestComplete && state.cost + (option.cost ?? 1) > bestComplete.cost)) continue;
          if (Date.now() >= deadline) {
            exhausted = true;
            deadlineReached = true;
            break;
          }
          const remainingGoods: Goods[] = fixed.flatMap((good, i) =>
            state.remaining[i] ? [{ ...good, qty: state.remaining[i] }] : []);
          const priorityOf = (good: Goods) => good.priority === 1 || good.priority === 3 ? good.priority : 2;
          const rankedGoods = [...remainingGoods].sort((a, b) =>
            priorityOf(a) - priorityOf(b) ||
            toCount(b.qty) - toCount(a.qty) ||
            a.l * a.w * a.h - b.l * b.w * b.h || a.id - b.id);
          const byVolume = [...remainingGoods].sort((a, b) =>
            priorityOf(a) - priorityOf(b) || a.l * a.w * a.h - b.l * b.w * b.h || a.id - b.id);
          const concentrated = [rankedGoods[0], byVolume[0], byVolume.at(-1), ...rankedGoods]
            .filter((good): good is Goods => !!good);
          // Bound the alternatives to the mixed attempt and three single-SKU
          // attempts covering quantity, compactness and a large constrained item.
          const selectedIds = new Set<number>();
          const singleSkuVariants = concentrated.filter((good) => {
            if (selectedIds.has(good.id)) return false;
            selectedIds.add(good.id);
            return true;
          }).slice(0, 3);
          const variants = remainingGoods.length > 1
            ? [remainingGoods, ...singleSkuVariants.map((good) => [good])]
            : [remainingGoods];
          for (let variant = 0; variant < variants.length; variant++) {
            const key = `${index}|${state.remaining.join(",")}|${state.autoQty}|${variant}`;
            let trial = memo.get(key);
            if (!trial) {
              setPackingDeadline(Math.min(deadline, Date.now() + 2500));
              try {
                const selectedGoods = variants[variant].map((good) => ({ ...good }));
                for (const good of selectedGoods) {
                  if (!good.isPallet) good.lockedOrientation = resolveOrientationLock(good, option.spec, job.gap);
                }
                let autoQty = 0;
                let result = selectedGoods.length
                  ? pack(buildItems(selectedGoods, option.spec), option.spec, job.gap, job.order)
                  : undefined;
                const fixedCompleteHere = !result?.unplaced.length &&
                  (result?.containers[0]?.items.reduce((n, item) => n + item.count, 0) ?? 0) ===
                  state.remaining.reduce((n, count) => n + count, 0);
                if (auto.length && !state.autoQty && (fixedCompleteHere || (variant === 0 && !result?.containers.length))) {
                  const autoGood = { ...auto[0] };
                  const goodsForLastContainer = result?.containers.length ? selectedGoods : [];
                  const estimate = calculateAutoQuantity(
                    autoGood, option.spec, job.gap, job.order, [...goodsForLastContainer, autoGood]
                  );
                  if (estimate.qty > 0) {
                    autoGood.qty = estimate.qty;
                    const withAuto = pack(
                      buildItems([...goodsForLastContainer, autoGood], option.spec), option.spec, job.gap, job.order
                    );
                    const placedAuto = withAuto.containers.flatMap((container) => container.items)
                      .filter((item) => item.refId === autoGood.id)
                      .reduce((sum, item) => sum + item.count, 0);
                    if (placedAuto === estimate.qty && !withAuto.unplaced.length) {
                      autoQty = placedAuto;
                      result = withAuto;
                    }
                  }
                }
                if (!result) continue;
                const placed = new Map<number, number>();
                for (const item of result.containers.flatMap((container) => container.items)) {
                  placed.set(item.refId, (placed.get(item.refId) ?? 0) + item.count);
                }
                const remaining = fixed.map((good, i) => Math.max(0, state.remaining[i] - (placed.get(good.id) ?? 0)));
                trial = { result, remaining, autoQty };
                memo.set(key, trial);
              } catch (error) {
                if ((error as { code?: string }).code !== "PACKING_TIMEOUT") throw error;
                exhausted = true;
                if (Date.now() >= deadline) deadlineReached = true;
                if (deadlineReached) break;
                continue;
              }
            }
            const container = trial.result.containers[0];
            if (!container || !container.items.length) continue;
            const counts = [...state.counts];
            counts[index]++;
            candidates.push({
              remaining: trial.remaining,
              counts,
              containers: [...state.containers, { ...container, index: state.containers.length }],
              cost: state.cost + (option.cost ?? 1),
              autoQty: trial.autoQty || state.autoQty,
              warnings: [...state.warnings, ...container.warnings],
            });
          }
          if (deadlineReached) break;
        }
        // Auto cargo goes last. Only use an auto-only container if no available
        // container can make progress on fixed cargo in this search state.
        const hasFixedProgress = candidates.some((candidate) =>
          candidate.remaining.some((count, i) => count < state.remaining[i]));
        for (const candidate of candidates) {
          if (hasFixedProgress && candidate.remaining.every((count, i) => count === state.remaining[i])) continue;
          if (comparePartial(candidate, bestPartial) < 0) bestPartial = candidate;
          if (!remainingCount(candidate)) {
            if (!bestComplete || compare(candidate, bestComplete) < 0) bestComplete = candidate;
          } else next.push(candidate);
        }
        if (deadlineReached) break;
      }
      if (deadlineReached) break;
      next.sort(comparePartial);
      const seen = new Set<string>();
      beam = next.filter((state) => {
        const key = `${state.remaining.join(",")}|${state.counts.join(",")}|${state.autoQty}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }).slice(0, 3);
    }
    const winner = bestComplete ?? bestPartial;
    const leftovers = fixed.flatMap((good, i) => winner.remaining[i] ? [{ ...good, qty: winner.remaining[i] }] : []);
    const unplaced: UnplacedItem[] = leftovers.flatMap((good) => {
      const items = buildItems([{ ...good }], job.spec);
      if (items.length) {
        const diag = diagnoseFleetUnplaced({
          item: items[0],
          good,
          options,
          counts: winner.counts,
          fleetMaxTotal: job.fleetMaxTotal,
          gap: job.gap,
          exhausted,
          lang: job.lang,
        });
        return items.map((item) => ({ ...item, reason: diag.reason, reasonCode: diag.reasonCode }));
      }
      const diag = diagnoseFleetUnplaced({
        item: null,
        good,
        options,
        counts: winner.counts,
        fleetMaxTotal: job.fleetMaxTotal,
        gap: job.gap,
        exhausted,
        lang: job.lang,
      });
      return [{
        refId: good.id,
        name: good.name,
        count: toCount(good.qty),
        weight: toGrams(good.weight) * toCount(good.qty),
        reason: diag.reason,
        reasonCode: diag.reasonCode,
      }];
    });
    if (auto.length && !winner.autoQty) {
      const item = buildItems([{ ...auto[0], qty: 1 }], job.spec)[0] ?? null;
      const diag = diagnoseFleetUnplaced({
        item,
        good: auto[0],
        options,
        counts: winner.counts,
        fleetMaxTotal: job.fleetMaxTotal,
        gap: job.gap,
        exhausted,
        lang: job.lang,
      });
      unplaced.push(item
        ? { ...item, reason: diag.reason, reasonCode: diag.reasonCode }
        : {
          refId: auto[0].id,
          name: auto[0].name,
          count: 1,
          weight: toGrams(auto[0].weight),
          reason: diag.reason,
          reasonCode: diag.reasonCode,
        });
    }
    const warnings = [...winner.warnings];
    if (unplaced.length) {
      warnings.push(job.lang === "en" ? "Some cargo could not be loaded."
        : job.lang === "ja" ? "積載できなかった貨物があります。" : "部分货物未能装入货柜。");
    }
    if (exhausted) {
      warnings.push(job.lang === "en" ? "Fleet search reached its time limit."
        : job.lang === "ja" ? "コンテナ検索が時間制限に達しました。" : "柜队搜索已达到时间预算。");
    }
    return {
      containers: winner.containers,
      unplaced,
      warnings,
      spec: job.spec,
      gap: job.gap,
      interiorVol: job.spec.l * job.spec.w * job.spec.h,
      maxLoad: job.spec.maxLoad,
      fleetPlan: options.flatMap((option, i) =>
        winner.counts[i] ? [{ type: option.spec.name, count: winner.counts[i] }] : []),
      fleetCost: winner.cost,
      fleetBudgetExhausted: exhausted,
      autoFilled: auto.length && winner.autoQty ? { name: auto[0].name, qty: winner.autoQty } : null,
    };
  } finally {
    setPackingDeadline(previousDeadline);
  }
}

export function runPackingJob(
  job: PackingJob,
  onProgress: (progress: PackingProgress) => void = () => {}
): PackingJobOutput {
  if (job.fleet) {
    onProgress({ phase: "packing", completed: 0, total: 1 });
    const result = packFleet(job);
    const goods = job.goods.map((good) => ({ ...good, ...(result.autoFilled && toCount(good.qty) === 0 ? { qty: result.autoFilled.qty } : {}) }));
    onProgress({ phase: "done", completed: 1, total: 1 });
    return { result, goods };
  }
  setPackingLang(job.lang);
  const spec: ContainerSpec = { ...job.spec };
  const gap = job.gap;
  if (job.sameSkuStackOnly !== undefined) spec.sameSkuStackOnly = !!job.sameSkuStackOnly;
  if (job.uniformOrientation !== undefined) spec.uniformOrientation = !!job.uniformOrientation;
  const primaryOrder: PackOrder = PACK_ORDERS.includes(job.order) ? job.order : "bottom";
  const orderList = [primaryOrder, ...PACK_ORDERS.filter((order) => order !== primaryOrder)];
  const previousDeadline = getPackingDeadline();
  const budget = Math.max(100, Math.min(25e3, Number(job.timeBudgetMs) || 2e4));
  setPackingDeadline(Date.now() + budget);
  try {
    validateGoodsInput(job.goods);
    const goodsList: Goods[] = job.goods.map((good) => ({ ...good }));
    setPlanIndex(Math.max(0, Number(job.planIndex) || 0));
    if (!goodsList.length || goodsList.some((good) => !isValidGoodSize(good))) {
      throw new Error("请为全部货物填写有效的长、宽、高");
    }
    for (const good of goodsList) {
      applyHandlingMarks(good);
      if (good.isPallet && !(syncPalletQuantity(good, spec) > 0)) {
        throw new Error(
          "货物「" + good.name + "」托盘配置无效：" + (good.palletLayerNote || "请核对尺寸、门高和承重")
        );
      }
    }
    for (const good of goodsList) {
      if (good.isPallet) continue;
      const locked = resolveOrientationLock(good, spec, gap);
      if (locked) (good as unknown as Record<string, unknown>).lockedOrientation = locked;
    }
    const autoGoods = goodsList.filter((good) => toCount(good.qty) === 0);
    if (autoGoods.length > 1) throw new Error("每次只能有一个货物数量留空或填 0");
    let autoFilled: { name: string; qty: number } | null = null;
    if (autoGoods.length) {
      onProgress({ phase: "auto", completed: 0, total: orderList.length });
      const estimate = calculateAutoQuantity(autoGoods[0], spec, gap, primaryOrder, goodsList);
      if (estimate.error) throw new Error(estimate.error);
      autoGoods[0].qty = estimate.qty;
      autoFilled = { name: autoGoods[0].name, qty: estimate.qty };
    }
    const units = buildItems(goodsList, spec);
    if (!units.length) throw new Error("请先录入有效货物");

    let best: PackingResult | null = null;
    let exhausted = false;
    const compared: NonNullable<PackingResult["orderComparison"]> = [];
    const rejected: PackOrder[] = [];
    for (let index = 0; index < orderList.length; index++) {
      onProgress({ phase: "packing", completed: index, total: orderList.length });
      try {
        checkPackingTime();
        const candidate = pack(units, spec, gap, orderList[index]);
        compared.push({
          order: orderList[index],
          containers: candidate.containers.length,
          unplaced: countUnplaced(candidate),
          loadRate: candidate.containers.length
            ? candidate.containers.reduce((sum, container) => sum + container.loadRate, 0) /
              candidate.containers.length
            : 0,
          balance: worstBalance(candidate),
        });
        if (!(best && !betterThan(candidate, best))) {
          best = candidate;
          best.wonOrder = orderList[index];
        }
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
      winner.warnings.push("自动数量为当前启发式策略找到的单柜可行数量，不是全局最优证明；实际装柜仍需现场复核");
    }
    const unitCount = units.reduce((sum, item) => sum + item.count, 0);
    const placedCount =
      winner.containers.reduce(
        (sum, container) => sum + container.items.reduce((itemSum, item) => itemSum + item.count, 0),
        0
      ) + countUnplaced(winner);
    if (unitCount !== placedCount) throw new Error("装载数量校验失败，请重试");
    onProgress({ phase: "done", completed: compared.length, total: orderList.length });
    return { result: winner, goods: goodsList };
  } finally {
    setPackingDeadline(previousDeadline);
  }
}
