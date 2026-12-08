/**
 * 托盘层数 / 每托反算 / 排布（行排 + 田字） / 俯视 SVG / 描述文案。
 *
 * 对应旧版：
 *   - resolvePalletLayers      T(219)   （Worker:34）
 *   - syncPalletQuantity       R(289)   （Worker:97 syncPalletQuantity）
 *   - palletLevelLayout        bt(3193) （Worker:1826）
 *   - palletPlanSvg            Lt(3314)
 *   - palletPlanText           vt(3380)
 *
 */
import { MAX_PACKING_ITEMS, MIN_SUPPORT_RATIO, PACKING_EPS, PALLET_OVERHANG_PER_SIDE } from "./constants";
import { checkPackingTime, validatePalletCartons } from "./validate";
import { toCount, toGrams, usableHeight } from "./units";
import type { Goods, PackedItem } from "./types";
import { canStackWedgePair, goodVolume, isWedgeGood, validWedgeHeight, wedgeH2 } from "./wedge";
import { lShapePairModes, pairStackDepth } from "./wedgePacking";

/** 托盘层数计算所需的容器内高 / 门宽 / 门高（mm） */
export interface PalletSpec {
  h: number;
  topGap?: number;
  doorW: number;
  doorH: number;
  maxLoad?: number;
  strictStackLayers?: boolean;
  /** Preserve the legacy rectangular-carton rules for older single-container jobs. */
  legacyCartonLayout?: boolean;
}

/** T/R 读写的货物子集（Goods 可直接传入） */
export interface PalletItemInput {
  shape?: Goods["shape"];
  h2?: number;
  l2?: number;
  allowWedgePair?: boolean;
  doNotRoll?: boolean;
  doNotStack?: boolean;
  stackable?: boolean;
  maxTopWeight?: number;
  h?: number;
  l?: number;
  w?: number;
  palletL?: number;
  palletW?: number;
  palletH?: number;
  palletPerLayer?: number;
  palletLayers?: number;
  palletResolvedLayers?: number;
  perPallet?: number;
  perPalletManual?: number;
  palletWeight?: number;
  palletMaxLoad?: number;
  palletFace?: Goods["palletFace"];
  palletLayerNote?: string;
  allowRotate?: boolean;
  weight?: number;
  maxLayers?: number;
}

export interface PalletLayersResult {
  layers: number;
  maxSafe: number;
  requested: number;
  auto: boolean;
  clamped: boolean;
  reason: string;
}

/**
 * 旧版 currentPalletSpec() 读取 document 的默认值已移除：所有入口必须显式传 spec，
 * 缺失时立即抛错（而不是静默按 0 计算）。
 */
function requirePalletSpec(spec: PalletSpec): PalletSpec {
  if (!spec || typeof spec !== "object") {
    throw new Error("缺少托盘/柜体参数：currentPalletSpec 已移除，请显式传入 {h,doorW,doorH}");
  }
  return spec;
}

/** 层数安全上限 / 每托反算（T / resolvePalletLayers） */
export function resolvePalletLayers(
  item: PalletItemInput,
  perLayerCount: number,
  layout: PalletLayout | null,
  palletSpec: PalletSpec
): PalletLayersResult {
  const spec = requirePalletSpec(palletSpec);
  const requested = Math.max(0, Math.floor(Number(item.palletLayers) || 0));
  const goodsH = Math.max(0, Number(item.h) || 0);
  const palletH = Math.max(0, Number(item.palletH) || 0);
  if (!(perLayerCount > 0 && goodsH > 0)) {
    return {
      layers: 0,
      maxSafe: 0,
      requested,
      auto: requested === 0,
      clamped: false,
      reason: "请填写货物高度",
    };
  }
  const usedL = Math.max(Number(item.palletL) || 0, layout?.usedL || 0);
  const usedW = Math.max(Number(item.palletW) || 0, layout?.usedW || 0);
  const doorW = Math.max(0, Number(spec?.doorW) || 0);
  const face = spec.legacyCartonLayout ? "" : item.palletFace;
  const requiredDoorWidth = face === "long" ? Math.max(usedL, usedW) : face === "short" || item.allowRotate
    ? Math.min(usedL, usedW) : usedW;
  if (doorW > 0 && requiredDoorWidth > doorW + 0.01) {
    return {
      layers: 0,
      maxSafe: 0,
      requested,
      auto: requested === 0,
      clamped: false,
      reason: "整托宽度无法通过柜门",
    };
  }
  const heights = [Number(spec?.h) || 0, Number(spec?.doorH) || 0].filter((v) => v > 0);
  if ((spec.topGap ?? 0) > 0) heights.push(usableHeight(spec));
  const maxHeight = heights.length ? Math.min(...heights) : 0;
  const limits: { label: string; value: number }[] = [
    { label: "柜门/柜内高度", value: maxHeight > palletH ? Math.floor((maxHeight - palletH) / goodsH) : 0 },
  ];
  if (!spec.legacyCartonLayout) {
    const maxLayers = toCount(item.maxLayers);
    if (item.doNotStack || item.stackable === false) limits.push({ label: "禁止堆叠", value: 1 });
    else if (maxLayers > 0) limits.push({ label: "最大堆码层数", value: maxLayers });
  }
  const weight = Math.max(0, Number(item.weight) || 0);
  const palletMaxLoad = Math.max(0, Number(item.palletMaxLoad) || 0);
  if (palletMaxLoad > 0 && weight > 0) {
    limits.push({ label: "托盘最大承重", value: Math.floor(palletMaxLoad / (perLayerCount * weight)) });
  }
  const maxSafe = Math.max(0, Math.min(...limits.map((limit) => limit.value)));
  if (maxSafe < 1) {
    const labels = limits
      .filter((limit) => limit.value === maxSafe)
      .map((limit) => limit.label)
      .join("、");
    return {
      layers: 0,
      maxSafe,
      requested,
      auto: requested === 0,
      clamped: requested > 0,
      reason: labels + "不足以放置 1 层",
    };
  }
  const isAuto = requested < 1;
  const layers = isAuto ? maxSafe : Math.min(requested, maxSafe);
  const clamped = requested > maxSafe;
  const limitingLabels = limits
    .filter((limit) => limit.value === maxSafe)
    .map((limit) => limit.label)
    .join("、");
  let reason = isAuto
    ? "自动计算 " + layers + " 层（受" + limitingLabels + "限制）"
    : clamped
      ? "输入 " + requested + " 层超过安全上限，已调整为 " + layers + " 层（受" + limitingLabels + "限制）"
      : "按输入使用 " + layers + " 层";
  if (palletMaxLoad > 0 && weight <= 0) {
    reason += "；单重未填，托盘承重暂未参与";
  }
  return { layers, maxSafe, requested, auto: isAuto, clamped, reason };
}

/** 排布结果（bt 返回值；字段随 pattern 变化） */
export interface PalletLayout {
  rA: number;
  rB: number;
  oA: [number, number];
  oB: [number, number] | null;
  n: number;
  usedL: number;
  usedW: number;
  depth: number;
  pattern: "row" | "pinwheel" | "single" | string;
  overhangScore?: number;
  perRowA?: number;
  perRowB?: number;
  blocksL?: number;
  blocksW?: number;
  blockL?: number;
  blockW?: number;
  capacity?: number;
  requested?: number;
  clamped?: boolean;
  limitL?: number;
  limitW?: number;
  offsetL?: number;
  offsetW?: number;
  overhangL?: number;
  overhangW?: number;
}

/** 托盘每层排布（bt / palletLevelLayout）：行排 + 田字 + 单朝向兜底 */
export function palletLevelLayout(
  palletL: number,
  palletW: number,
  boxL: number,
  boxW: number,
  request: number,
  allowRotate = true
): PalletLayout | null {
  const pL = +palletL;
  const pW = +palletW;
  const bL = +boxL;
  const bW = +boxW;
  const requested = Math.max(0, Math.floor(Number(request) || 0));
  if (![pL, pW, bL, bW, requested].every(Number.isFinite) || !(pL > 0) || !(pW > 0) || !(bL > 0) || !(bW > 0)) {
    return null;
  }
  const minSide = Math.min(bL, bW);
  if (minSide <= 0) return null;
  const limitL = pL + PALLET_OVERHANG_PER_SIDE * 2;
  const limitW = pW + PALLET_OVERHANG_PER_SIDE * 2;
  const sides: [number, number][] = [
    [bL, bW],
    [bW, bL],
  ];
  if (!allowRotate) sides.pop();
  const maxRows = Math.max(1, Math.floor(limitW / minSide));
  if (maxRows > 4096) return null;
  let best: PalletLayout | null = null;
  const consider = (layout: PalletLayout) => {
    layout.overhangScore = Math.max(0, layout.usedL - pL) + Math.max(0, layout.usedW - pW);
    if (!best || layout.n > best.n || (layout.n === best.n && (layout.overhangScore as number) < (best.overhangScore as number))) {
      best = layout;
    }
  };
  for (let rowsA = 0; rowsA <= maxRows; rowsA++) {
    checkPackingTime();
    for (let rowsB = 0; rowsB <= maxRows - rowsA; rowsB++) {
      for (const [aL, aW] of sides) {
        for (const [bL2, bW2] of sides) {
          const usedW = rowsA * aW + rowsB * bW2;
          if (usedW > limitW + 1e-6) continue;
          const perRowA = Math.floor(limitL / aL);
          const perRowB = Math.floor(limitL / bL2);
          consider({
            rA: rowsA,
            rB: rowsB,
            oA: [aL, aW],
            oB: [bL2, bW2],
            perRowA,
            perRowB,
            n: rowsA * perRowA + rowsB * perRowB,
            usedL: Math.max(rowsA > 0 ? perRowA * aL : 0, rowsB > 0 ? perRowB * bL2 : 0),
            usedW,
            depth: usedW,
            pattern: "row",
          });
        }
      }
    }
  }
  for (const [aL, aW] of allowRotate ? sides : []) {
    for (const [bL2, bW2] of sides) {
      if (aL + bL2 > limitL + 1e-6 || aW + bW2 > limitW + 1e-6) continue;
      const blockL = aL + bL2;
      const blockW = aW + bW2;
      const blocksL = Math.max(1, Math.floor((limitL + 1e-6) / blockL));
      const blocksW = Math.max(1, Math.floor((limitW + 1e-6) / blockW));
      consider({
        rA: 0,
        rB: 0,
        oA: [aL, aW],
        oB: [bL2, bW2],
        n: 4 * blocksL * blocksW,
        usedL: blocksL * blockL,
        usedW: blocksW * blockW,
        depth: blocksW * blockW,
        pattern: "pinwheel",
        blocksL,
        blocksW,
        blockL,
        blockW,
      });
    }
  }
  if (!best || (best as PalletLayout).n === 0) {
    for (const [aL, aW] of sides) {
      const perRow = Math.floor(limitL / aL);
      const rows = Math.floor(limitW / aW);
      const count = perRow * rows;
      if (count > 0) {
        consider({
          rA: rows,
          rB: 0,
          oA: [aL, aW],
          oB: null,
          perRowA: perRow,
          perRowB: 0,
          n: count,
          usedL: perRow * aL,
          usedW: rows * aW,
          depth: rows * aW,
          pattern: "single",
        });
      }
    }
  }
  const chosen = best as PalletLayout | null;
  if (chosen && chosen.n > 0) {
    chosen.capacity = chosen.n;
    chosen.requested = requested;
    chosen.clamped = requested > (chosen.capacity as number);
    if (requested > 0) chosen.n = Math.min(requested, chosen.capacity as number);
    chosen.limitL = limitL;
    chosen.limitW = limitW;
    chosen.offsetL = Math.min(0, (pL - chosen.usedL) / 2);
    chosen.offsetW = Math.min(0, (pW - chosen.usedW) / 2);
    chosen.overhangL = Math.max(0, (chosen.usedL - pL) / 2);
    chosen.overhangW = Math.max(0, (chosen.usedW - pW) / 2);
    return chosen;
  }
  return chosen;
}

/** 每托数量反算（R / syncPalletQuantity），原地回写货物字段，返回每层数量 */
export function syncPalletQuantity(item: PalletItemInput, palletSpec: PalletSpec): number {
  const spec = requirePalletSpec(palletSpec);
  if (isWedgeGood(item)) return syncWedgePalletQuantity(item, spec);
  const perLayerInput = Math.max(0, Math.floor(Number(item.palletPerLayer) || 0));
  const layout = palletLevelLayout(
    Number(item.palletL),
    Number(item.palletW),
    Number(item.l),
    Number(item.w),
    perLayerInput,
    spec.legacyCartonLayout || item.allowRotate !== false,
  );
  if (!layout || !(layout.n > 0)) {
    item.palletResolvedLayers = 0;
    item.perPallet = 0;
    item.palletLayerNote = "托盘或货物尺寸无法形成有效排布";
    return 0;
  }
  if (spec.legacyCartonLayout && layout.clamped) item.palletPerLayer = layout.n;
  const perPalletManual = Math.max(0, Math.floor(Number(item.perPalletManual) || 0));
  if (perPalletManual > 0) {
    const layers = resolvePalletLayers({ ...item, palletLayers: 0 }, layout.n, layout, spec);
    if (!(layers.layers > 0)) {
      item.palletResolvedLayers = 0;
      item.perPallet = 0;
      item.palletLayerNote = layers.reason;
      return 0;
    }
    const capacity = layout.n * layers.layers;
    const perPallet = Math.min(perPalletManual, capacity);
    const resolvedLayers = Math.max(1, Math.ceil(perPallet / layout.n));
    const lastLayer = perPallet - (resolvedLayers - 1) * layout.n;
    if (perPalletManual > capacity) {
      if (spec.legacyCartonLayout) item.perPalletManual = capacity;
      const limitLabel = (layers.reason.match(/受(.+)限制/) || [])[1] || "安全条件";
      item.palletLayerNote =
        "输入每托 " +
        perPalletManual +
        " 个超过安全上限，已调整为 " +
        capacity +
        " 个（" +
        layers.layers +
        " 层，受" +
        limitLabel +
        "限制）";
    } else {
      item.palletLayerNote =
        "按输入每托 " +
        perPallet +
        " 个，反算 " +
        resolvedLayers +
        " 层" +
        (lastLayer < layout.n ? "（末层 " + lastLayer + " 个）" : "");
    }
    if (spec.legacyCartonLayout) item.palletLayers = resolvedLayers;
    item.palletResolvedLayers = resolvedLayers;
    item.perPallet = perPallet;
    return layout.n;
  }
  const layers = resolvePalletLayers(item, layout.n, layout, spec);
  if (spec.legacyCartonLayout && layers.clamped && layers.layers > 0) item.palletLayers = layers.layers;
  item.palletResolvedLayers = layers.layers;
  item.perPallet = layout.n * layers.layers;
  item.palletLayerNote = layers.reason;
  return layers.layers > 0 ? layout.n : 0;
}

export function palletLayoutForGood(good: Pick<Goods, "palletL" | "palletW" | "l" | "w" | "palletPerLayer"> &
  Partial<Goods>, cartonsPerCell?: number): PalletLayout | null {
  if (good.shape === "l_shaped" && cartonsPerCell !== 1) {
    const offset = lShapePairModes({ ...good, h: good.h ?? 0, weight: good.weight ?? 0, doNotRoll: !!good.doNotRoll,
      doNotStack: !!good.doNotStack, maxLayers: good.maxLayers ?? 0, maxTopWeight: good.maxTopWeight ?? 0 }, "H");
    const candidates = offset.map(({ du }) => palletLevelLayout(good.palletL, good.palletW, good.l + du, good.w,
      good.palletPerLayer > 1 ? Math.floor(good.palletPerLayer / 2) : 0, good.allowRotate !== false && !good.doNotRoll));
    candidates.sort((a, b) => (b?.n ?? 0) - (a?.n ?? 0));
    if (candidates[0]) return candidates[0];
  }
  const cells = cartonsPerCell ?? (isWedgeGood(good) && palletCanPair(good) ? 2 : 1);
  return palletLevelLayout(good.palletL, good.palletW, good.l, good.w,
    cells === 2 && good.palletPerLayer > 0 ? Math.max(1, Math.floor(good.palletPerLayer / 2)) : good.palletPerLayer,
    good.allowRotate !== false && !good.doNotRoll);
}

function palletCanPair(item: PalletItemInput): boolean {
  return item.palletPerLayer !== 1 && canStackWedgePair({ shape: item.shape, allowWedgePair: item.allowWedgePair,
    doNotRoll: !!item.doNotRoll, doNotStack: !!item.doNotStack, maxLayers: item.maxLayers ?? 0,
    maxTopWeight: item.maxTopWeight ?? 0, weight: item.weight ?? 0 });
}

interface WedgePalletPlan {
  paired: boolean;
  layout: PalletLayout;
  perLayer: number;
  perPallet: number;
  layers: number;
  height: number;
  reason: string;
  pairOffset?: { du: number; dv: number };
  fullLayers: number;
}

export function wedgePalletPlan(item: PalletItemInput, spec: PalletSpec): WedgePalletPlan | null {
  const good = { ...item, h: Number(item.h), l: Number(item.l), w: Number(item.w), palletL: Number(item.palletL),
    palletW: Number(item.palletW), palletPerLayer: Number(item.palletPerLayer) || 0 };
  if (!validWedgeHeight(good)) return null;
  const lShape = good.shape === "l_shaped";
  const doNotStack = !!item.doNotStack || item.stackable === false;
  const allowRotate = item.allowRotate !== false && !item.doNotRoll;
  const pairs = lShape ? (good.palletPerLayer === 1 ? [] : lShapePairModes({ ...good, doNotStack,
    doNotRoll: !!item.doNotRoll, maxLayers: item.maxLayers ?? 0, maxTopWeight: item.maxTopWeight ?? 0, weight: item.weight ?? 0 }, "H")) : [];
  const options = lShape ? [...pairs.map((pairOffset) => ({ paired: true, pairOffset })), { paired: false, pairOffset: undefined }] :
    (palletCanPair({ ...item, doNotStack }) ? [true, false] : [false]).map((paired) => ({ paired, pairOffset: undefined }));
  const plans: WedgePalletPlan[] = [];
  for (const { paired, pairOffset } of options) {
    const cartonsPerCell = paired ? 2 : 1;
    const cellLength = good.l + (pairOffset?.du ?? 0);
    const requestedSlots = good.palletPerLayer > 0 ? Math.max(1, Math.floor(good.palletPerLayer / cartonsPerCell)) : 0;
    const layout = palletLevelLayout(good.palletL, good.palletW, cellLength, good.w, requestedSlots, allowRotate);
    if (!layout?.n) continue;
    const perLayer = layout.n * cartonsPerCell;
    const height = good.h + (pairOffset?.dv ?? (paired ? wedgeH2(good) : 0));
    const palletH = Math.max(1, Number(item.palletH) || 150);
    const requested = Number(item.perPalletManual) > 0 ? 0 : item.palletLayers;
    const resolved = resolvePalletLayers({ ...item, h: height, palletH, allowRotate, maxLayers: 0,
      palletLayers: requested, palletMaxLoad: 0 }, perLayer, layout, { ...spec, legacyCartonLayout: false });
    const weight = toGrams(item.weight);
    const vertical = paired && (!pairOffset || pairOffset.dv > PACKING_EPS);
    const depth = paired ? pairStackDepth(good.h, wedgeH2(good), { code: "LWH", dims: [cellLength, good.w, height], sideTop: false, pairOffset }) : 1;
    const fullLayers = Math.min(resolved.layers, Math.floor((toCount(item.maxLayers) || Infinity) / depth),
      doNotStack || (!paired && (!lShape || 1 - good.l2! / good.l < MIN_SUPPORT_RATIO)) ? 1 : Infinity);
    const extra = vertical && fullLayers > 0 && (!requested || fullLayers < requested) &&
      palletH + fullLayers * height + good.h <= Math.min(usableHeight(spec), spec.doorH || spec.h) + 1e-6 ? layout.n : 0;
    const containerPayload = spec.maxLoad === undefined ? Infinity : spec.maxLoad - toGrams(item.palletWeight);
    if (containerPayload < 0) return null;
    const maxByWeight = weight > 0 ? Math.floor(Math.min(item.palletMaxLoad ? toGrams(item.palletMaxLoad) : Infinity, containerPayload) / weight) : Infinity;
    const limit = Math.min(fullLayers * perLayer + extra, maxByWeight, Math.floor(Number(item.perPalletManual) || Infinity), MAX_PACKING_ITEMS);
    const plan = { paired, layout, perLayer, perPallet: limit, layers: 0, fullLayers, height, reason: resolved.reason,
      ...(pairOffset ? { pairOffset } : {}) };
    const fits = (count: number) => {
      const packed = makeWedgePallet(good, plan, count, good.palletL, good.palletW, palletH);
      return validatePalletCartons({ refId: 0, name: "", x: 0, y: 0, z: 0, L: packed.cargo.length, W: packed.cargo.width,
        H: palletH + packed.height, weight: count * weight + packed.cargo.tareWeight, count, isPallet: true, priority: 2, group: "",
        palletL: good.palletL, palletW: good.palletW, palletH, wedgePallet: packed.cargo,
        maxTopWeight: toGrams(item.maxTopWeight), maxLayers: toCount(item.maxLayers) }, spec);
    };
    let lo = limit > 0 && fits(limit) ? limit : 0;
    let hi = limit - 1;
    while (lo < hi) {
      const middle = Math.ceil((lo + hi) / 2);
      if (fits(middle)) lo = middle;
      else hi = middle - 1;
    }
    if (lo > 0) plans.push({ ...plan, perPallet: lo, layers: Math.ceil(lo / perLayer) });
  }
  return plans.sort((a, b) => b.perPallet - a.perPallet || a.height * a.layers - b.height * b.layers)[0] ?? null;
}

function syncWedgePalletQuantity(item: PalletItemInput, spec: PalletSpec): number {
  const plan = wedgePalletPlan(item, spec);
  item.perPallet = plan?.perPallet ?? 0;
  item.palletResolvedLayers = plan?.layers ?? 0;
  item.palletLayerNote = plan?.reason ?? "托盘或斜面箱尺寸、承重无法形成有效排布";
  return plan?.perLayer ?? 0;
}

export function makeWedgePallet(good: PalletItemInput & { l: number; w: number; h: number; id?: number }, plan: NonNullable<ReturnType<typeof wedgePalletPlan>>, count: number,
  palletL: number, palletW: number, palletH: number): { height: number; cargo: NonNullable<PackedItem["wedgePallet"]> } {
  if (!isWedgeGood(good)) throw new Error("异形箱托盘需要三角箱、梯形箱或 L 型箱");
  const h2 = wedgeH2(good);
  let height = 0;
  const { layout } = plan;
  const slots: [number, number, number, number][] = [];
  const slotCount = Math.min(layout.n, Math.ceil(count / (plan.paired ? 2 : 1)));
  const x0 = (Math.max(palletL, layout.usedL) - layout.usedL) / 2;
  const y0 = (Math.max(palletW, layout.usedW) - layout.usedW) / 2;
  const push = (x: number, y: number, [l, w]: [number, number]) => {
    if (slots.length < slotCount) slots.push([x + x0, y + y0, l, w]);
  };
  if (layout.pattern === "pinwheel" && layout.oB) {
    const [aL, aW] = layout.oA;
    const [bL, bW] = layout.oB;
    for (let i = 0; i < (layout.blocksL ?? 1) && slots.length < slotCount; i++) {
      for (let j = 0; j < (layout.blocksW ?? 1) && slots.length < slotCount; j++) {
        const x = i * (aL + bL);
        const y = j * (aW + bW);
        push(x, y, layout.oA);
        push(x + aL, y, layout.oB);
        push(x, y + aW, layout.oB);
        push(x + bL, y + bW, layout.oA);
      }
    }
  } else {
    let y = 0;
    for (const [rows, dims, perRow] of [[layout.rA, layout.oA, layout.perRowA], [layout.rB, layout.oB, layout.perRowB]] as const) {
      if (!dims) continue;
      for (let row = 0; row < rows && slots.length < slotCount; row++, y += dims[1]) {
        for (let col = 0; col < (perRow ?? Math.floor(layout.usedL / dims[0])) && slots.length < slotCount; col++) push(col * dims[0], y, dims);
      }
    }
  }
  const cartons: NonNullable<PackedItem["wedgePallet"]>["cartons"] = [];
  if (!slots.length) throw new Error("托盘或斜面箱尺寸无法形成有效排布");
  for (let layer = 0; cartons.length < count; layer++) {
    checkPackingTime();
    for (const [index, [x, y, L, W]] of slots.entries()) {
      if (!(index & 255)) checkPackingTime();
      if (cartons.length >= count) break;
      const wedgeAxis = L === good.l + (plan.pairOffset?.du ?? 0) ? "x" : "y";
      const pair = plan.paired && layer < plan.fullLayers && cartons.length + 1 < count;
      const z = palletH + layer * plan.height;
      const lShape = good.shape === "l_shaped";
      const carton = { x, y, z, L: lShape && wedgeAxis === "x" ? good.l : L, W: lShape && wedgeAxis === "y" ? good.l : W,
        H: good.h, h1: good.h, h2, shape: good.shape, wedgeAxis, wedgeHeightAxis: "z" as const, wedgeFlip: false,
        ...(lShape ? { l1: good.l, l2: good.l2, wedgeSlopeReversed: false, wedgeHeightReversed: false,
          } : {}), ...(pair ? { pairId: `${good.id ?? 0}:${layer}:${index}` } : {}) } as const;
      cartons.push(carton);
      const offset = pair ? (plan.pairOffset?.dv ?? h2) : 0;
      if (pair) cartons.push({ ...carton, [wedgeAxis]: carton[wedgeAxis] + (plan.pairOffset?.du ?? 0), z: z + offset, wedgeFlip: true });
      height = Math.max(height, z - palletH + good.h + offset);
    }
  }
  return { height, cargo: { shape: good.shape, l: good.l, w: good.w, h1: good.h, h2, ...(good.shape === "l_shaped" ? { l2: good.l2 } : {}),
    volume: palletL * palletW * palletH + count * goodVolume(good), cartons,
    length: Math.max(palletL, layout.usedL), width: Math.max(palletW, layout.usedW), tareWeight: toGrams(good.palletWeight),
    cartonStackable: !good.doNotStack && good.stackable !== false, cartonAllowRotate: good.allowRotate !== false && !good.doNotRoll,
    cartonAllowFlip: good.allowWedgePair !== false && !good.doNotRoll } };
}

/** 契约别名：UI 侧每托反算（R） */
export const resolvePerPallet = syncPalletQuantity;
/** 契约别名：UI 侧排布（bt） */
export const palletLevelLayoutUI = palletLevelLayout;

// ---------------------------------------------------------------------------
// 俯视 SVG（Lt）
// ---------------------------------------------------------------------------

export interface PalletPlanSvgOptions {
  /** 画布边长，旧版 H() 调用固定 220 */
  size?: number;
  cls?: string;
}

/**
 * 打托方案俯视图（Lt）。
 * 颜色与旧版一致：A 朝向 #fef3c7/#d97706，B 朝向 #dbeafe/#2563eb；
 * 托盘底 #fde68a/#a16207。
 */
export function palletPlanSvg(
  layout: PalletLayout | null,
  palletL: number,
  palletW: number,
  options?: PalletPlanSvgOptions
): string {
  if (!layout || layout.n === 0 || layout.n === undefined) {
    return '<div class="text-[11px] text-slate-400 italic px-2 py-1">打托方案：无法摆放（箱比托盘大）</div>';
  }
  const size = options?.size || 220;
  const scale = Math.min((size - 32) / palletL, (size - 32) / palletW);
  const palletPxW = palletL * scale;
  const palletPxH = palletW * scale;
  const originX = (size - palletPxW) / 2;
  const originY = (size - palletPxH) / 2;
  const startX = originX + (layout.offsetL || 0) * scale;
  const startY = originY + (layout.offsetW || 0) * scale;
  let svg =
    '<svg viewBox="0 0 ' + size + " " + size + '" xmlns="http://www.w3.org/2000/svg" class="' + (options?.cls || "w-full h-auto") + '">';
  svg +=
    '<rect x="' +
    originX +
    '" y="' +
    originY +
    '" width="' +
    palletPxW +
    '" height="' +
    palletPxH +
    '" fill="#fde68a" stroke="#a16207" stroke-width="1.2"/>';
  const fillA = "#fef3c7";
  const strokeA = "#d97706";
  const fillB = "#dbeafe";
  const strokeB = "#2563eb";
  let emitted = 0;
  const emit = (x: number, y: number, w: number, h: number, fill: string, stroke: string): string => {
    if (emitted >= layout.n) return "";
    emitted += 1;
    return (
      '<rect x="' +
      x.toFixed(2) +
      '" y="' +
      y.toFixed(2) +
      '" width="' +
      w.toFixed(2) +
      '" height="' +
      h.toFixed(2) +
      '" fill="' +
      fill +
      '" stroke="' +
      stroke +
      '" stroke-width="0.8"/>'
    );
  };
  if (layout.pattern === "pinwheel") {
    const aL = (layout.oA as [number, number])[0];
    const aW = (layout.oA as [number, number])[1];
    const bL = layout.oB ? layout.oB[0] : 0;
    const bW = layout.oB ? layout.oB[1] : 0;
    const blockL = layout.blockL || aL + bL;
    const blockW = layout.blockW || aW + bW;
    const blocksL = layout.blocksL || 1;
    const blocksW = layout.blocksW || 1;
    for (let i = 0; i < blocksL; i++) {
      for (let j = 0; j < blocksW; j++) {
        const x = startX + i * blockL * scale;
        const y = startY + j * blockW * scale;
        svg += emit(x, y, aL * scale, aW * scale, fillA, strokeA);
        svg += emit(x + aL * scale + 2, y, bL * scale, bW * scale, fillB, strokeB);
        svg += emit(x, y + aW * scale + 2, bL * scale, bW * scale, fillB, strokeB);
        svg += emit(x + bL * scale + 2, y + bW * scale + 2, aL * scale, aW * scale, fillA, strokeA);
      }
    }
  } else {
    let rowY = startY;
    for (let i = 0; i < (layout.rA || 0); i++) {
      const hPx = (layout.oA as [number, number])[1] * scale;
      const wPx = (layout.oA as [number, number])[0] * scale;
      const perRow = Math.floor(palletL / (layout.oA as [number, number])[0]);
      for (let k = 0; k < perRow; k++) {
        svg += emit(startX + k * (wPx + 2), rowY, wPx, hPx, fillA, strokeA);
      }
      rowY += hPx + 2;
    }
    for (let i = 0; i < (layout.rB || 0) && layout.oB; i++) {
      const hPx = (layout.oB as [number, number])[1] * scale;
      const wPx = (layout.oB as [number, number])[0] * scale;
      const perRow = Math.floor(palletL / (layout.oB as [number, number])[0]);
      for (let k = 0; k < perRow; k++) {
        svg += emit(startX + k * (wPx + 2), rowY, wPx, hPx, fillB, strokeB);
      }
      rowY += hPx + 2;
    }
  }
  svg +=
    '<text x="' +
    originX +
    '" y="' +
    (originY + palletPxH + 14) +
    '" font-size="11" fill="#57534e">' +
    palletL +
    "×" +
    palletW +
    "mm</text>";
  svg +=
    '<text x="' +
    (originX + palletPxW - 60) +
    '" y="' +
    (originY + palletPxH + 14) +
    '" font-size="11" fill="#57534e" text-anchor="end">' +
    layout.n +
    " 个/层</text>";
  svg += "</svg>";
  return svg;
}

// ---------------------------------------------------------------------------
// 描述文案（vt）
// ---------------------------------------------------------------------------

export interface PalletPlanTextInput extends PalletItemInput {
  isPallet?: boolean;
  l?: number;
  w?: number;
}

/** 打托方案描述（vt），中文文案与旧版逐字一致 */
export function palletPlanText(item: PalletPlanTextInput): string {
  if (!item.isPallet) return "";
  const layout = palletLevelLayout(
    Number(item.palletL),
    Number(item.palletW),
    Number(item.l),
    Number(item.w),
    Number(item.palletPerLayer),
    item.allowRotate !== false && !item.doNotRoll,
  );
  if (!layout) return "";
  const layers = Math.max(
    1,
    Math.floor(Number(item.palletResolvedLayers) || Number(item.palletLayers) || 1)
  );
  const perPallet = Math.max(1, Math.floor(Number(item.perPallet) || layout.n * layers));
  const lastLayer = perPallet - (layers - 1) * layout.n;
  const lastLayerText = lastLayer < layout.n ? " · 末层 " + lastLayer + " 个" : "";
  const aL = (layout.oA as [number, number])[0];
  const aW = (layout.oA as [number, number])[1];
  const bL = layout.oB ? layout.oB[0] : 0;
  const bW = layout.oB ? layout.oB[1] : 0;
  const palletL = +Number(item.palletL);
  const palletW = +Number(item.palletW);
  if (layout.pattern === "pinwheel") {
    const usedL = (layout.blockL || 0) * (layout.blocksL || 1);
    const usedW = (layout.blockW || 0) * (layout.blocksW || 1);
    const blocksText =
      (layout.blocksL || 1) === 1 && (layout.blocksW || 1) === 1
        ? "4 个"
        : (layout.blocksL as number) +
          "×" +
          (layout.blocksW as number) +
          " 块、每块 4 个、共 " +
          layout.n +
          " 个";
    return (
      "每托 " +
      layers +
      " 层 · 每层最多 " +
      layout.n +
      " 个" +
      lastLayerText +
      " · 共 " +
      perPallet +
      " 个（田字交错：" +
      blocksText +
      "；A 朝向 " +
      aL +
      "×" +
      aW +
      " 在 TL+BR，B 朝向 " +
      bL +
      "×" +
      bW +
      " 在 TR+BL），占用 " +
      usedL +
      "×" +
      usedW +
      " / " +
      palletL +
      "×" +
      palletW +
      "mm"
    );
  }
  const parts: string[] = [];
  if (layout.rA > 0) {
    parts.push(
      layout.rA +
        "行×" +
        (layout.perRowA || Math.floor((layout.limitL || palletL) / aL)) +
        "个（" +
        aL +
        "×" +
        aW +
        " 朝向）"
    );
  }
  if (layout.rB > 0) {
    parts.push(
      layout.rB +
        "行×" +
        (layout.perRowB || Math.floor((layout.limitL || palletL) / bL)) +
        "个（" +
        bL +
        "×" +
        bW +
        " 朝向）"
    );
  }
  const depth = (layout.rA || 0) * aW + (layout.rB || 0) * bW;
  return (
    "每托 " +
    layers +
    " 层 · 每层最多 " +
    layout.n +
    " 个" +
    lastLayerText +
    " · 共 " +
    perPallet +
    " 个（" +
    parts.join(" + ") +
    "），占用深度 " +
    depth +
    " / " +
    palletW +
    "mm"
  );
}
