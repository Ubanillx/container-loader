/**
 * 朝向逻辑：运输标志归一化、允许朝向集合、手动朝向锁、uniform 朝向选择、
 * 朝向下拉选项文案。
 *
 * 对应旧版：
 *   - applyHandlingMarks / S()         worker:16 / app:81
 *   - orientations te(743)             worker: orientations(458)
 *   - manualOrientationLock / ne 内联   worker:534 / app:814
 *   - resolveOrientationLock ne(810)   worker: resolveOrientationLock(550)
 *   - chooseUniformOrientation         worker:498 / app:844
 *   - buildOrientationOptions xe(1299)
 *   - defaultOrientation be(1343)
 *
 * 未指定姿态子集时保留旧版计算顺序。
 */
import { ORIENTATION_CODES, type Goods, type Lang, type OrientationCode } from "./types";
import { fitCount, toMm, usableHeight } from "./units";
import { isWedgeGood } from "./wedge";

export type Dims = [number, number, number];
export { ORIENTATION_CODES, type OrientationCode } from "./types";

export function orientationDims(code: OrientationCode, l: number, w: number, h: number): Dims {
  const dimensions = { L: l, W: w, H: h };
  return [...code].map((axis) => dimensions[axis as keyof typeof dimensions]) as Dims;
}

/** 旧版 S()/applyHandlingMarks 的入参形状（Goods 可直接传入） */
export interface HandlingMarks {
  thisWayUp?: boolean;
  doNotStack?: boolean;
  doNotRoll?: boolean;
  noSideLay?: boolean;
  noStand?: boolean;
  sideTopOnly?: boolean;
  allowRotate?: boolean;
  allowSide?: boolean;
  allowSideTop?: boolean;
  allowSideW?: boolean;
  allowStandL?: boolean;
  stackable?: boolean;
}

/** 运输标记归一化（S / applyHandlingMarks）。原地写回并返回同一对象。 */
export function applyHandlingMarks<T extends HandlingMarks | null | undefined>(good: T): T {
  if (!good) return good;
  if (good.thisWayUp == null) good.thisWayUp = !good.allowSide;
  if (good.doNotStack == null) good.doNotStack = good.stackable === false;
  if (good.doNotRoll == null) good.doNotRoll = false;
  if (good.noSideLay == null) good.noSideLay = false;
  if (good.noStand == null) good.noStand = false;
  if (good.sideTopOnly == null) good.sideTopOnly = false;
  if (good.doNotRoll) {
    good.thisWayUp = true;
    good.allowRotate = false;
    good.allowSide = false;
  } else {
    good.allowSide = !good.thisWayUp;
  }
  good.allowSideTop = !good.doNotRoll && !!good.sideTopOnly;
  good.allowSideW = !(good.doNotRoll || good.thisWayUp || good.noSideLay || good.allowSideTop);
  good.allowStandL = !good.doNotRoll && !good.thisWayUp && !good.noStand;
  good.stackable = !good.doNotStack;
  return good;
}

/** orientations 的入参（PackedItem / Goods 归一化后的子集） */
export interface OrientationSource {
  L: number;
  W: number;
  H: number;
  allowRotate?: boolean;
  allowSide?: boolean;
  allowSideW?: boolean;
  allowStandL?: boolean;
  thisWayUp?: boolean;
  noSideLay?: boolean;
  noStand?: boolean;
  doNotRoll?: boolean;
  sideTopOnly?: boolean;
  allowSideTop?: boolean;
  /** Worker 中实际存的是 [L,W,H] 数组（类型契约写作 string，运行时保持数组） */
  lockedOrientation?: unknown;
  faceLock?: "" | "long" | "short" | null;
  allowedOrientations?: Dims[];
}

/** 允许朝向集合（te / orientations），去重且保持插入顺序 */
export function orientations(t: OrientationSource, allowedOrientationCodes?: readonly OrientationCode[]): Dims[] {
  if (allowedOrientationCodes) {
    const locked = Array.isArray(t.lockedOrientation) ? t.lockedOrientation.join("|") : undefined;
    const seen = new Set<string>();
    return ORIENTATION_CODES.filter((code) => allowedOrientationCodes.includes(code))
      .map((code) => orientationDims(code, t.L, t.W, t.H))
      .filter((dims) => {
        const key = dims.join("|");
        if ((locked && key !== locked) || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  }
  if (t.allowedOrientations) return t.allowedOrientations;
  const sideTop = t.allowSideTop !== undefined ? !!t.allowSideTop : !t.doNotRoll && !!t.sideTopOnly;
  if (t.lockedOrientation) {
    const locked = t.lockedOrientation as number[];
    const list: number[][] = [locked.slice()];
    if (sideTop) {
      list.push([t.L, t.H, t.W]);
      if (t.allowRotate) list.push([t.H, t.L, t.W]);
    }
    const seen = new Set<string>();
    return list.filter((o) => {
      const key = o.join("|");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }) as Dims[];
  }
  const L = t.L;
  const W = t.W;
  const H = t.H;
  if (t.faceLock === "long" || t.faceLock === "short") {
    const shortSide = Math.min(L, W);
    const longSide = Math.max(L, W);
    return t.faceLock === "long" ? [[shortSide, longSide, H]] : [[longSide, shortSide, H]];
  }
  let allowSideW: boolean;
  let allowStandL: boolean;
  if (t.allowSideW !== undefined || t.allowStandL !== undefined) {
    allowSideW = !!t.allowSideW;
    allowStandL = !!t.allowStandL;
  } else if (
    t.thisWayUp !== undefined ||
    t.noSideLay !== undefined ||
    t.noStand !== undefined ||
    t.doNotRoll !== undefined
  ) {
    allowSideW = !(t.doNotRoll || t.thisWayUp || t.noSideLay || sideTop);
    allowStandL = !t.doNotRoll && !t.thisWayUp && !t.noStand;
  } else {
    allowSideW = allowStandL = !!t.allowSide;
  }
  const list: number[][] = [[L, W, H]];
  if (t.allowRotate) list.push([W, L, H]);
  if (allowSideW) {
    list.push([L, H, W]);
    if (t.allowRotate) list.push([H, L, W]);
  }
  if (allowStandL) {
    list.push([H, W, L]);
    if (t.allowRotate) list.push([W, H, L]);
  }
  if (sideTop) {
    list.push([L, H, W]);
    if (t.allowRotate) list.push([H, L, W]);
  }
  const seen = new Set<string>();
  return list.filter((o) => {
    const key = o.join("|");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }) as Dims[];
}

/** The legacy engine order also defines the preference when two poses pack equally well. */
export function handlingOrientationCodes(good: Goods): OrientationCode[] {
  const marks = applyHandlingMarks({ ...good });
  return orientations({ ...marks, L: 1, W: 2, H: 3, lockedOrientation: null, allowedOrientations: undefined })
    .map((dims) => dims.map((axis) => "LWH"[axis - 1]).join("") as OrientationCode);
}

function isHorizontalOrientation(code: OrientationCode): boolean {
  return code === "WLH" || code === "HLW" || code === "HWL";
}

function selectionFitsMarks(marks: Goods, code: OrientationCode): boolean {
  if (code === "LWH") return true;
  // Custom selections identify the two standing poses by their named axes.
  if (marks.doNotRoll || (!marks.allowRotate && isHorizontalOrientation(code))) return false;
  if (code[2] === "W") return !!(marks.allowSideW || marks.allowSideTop);
  if (code[2] === "L") return !!marks.allowStandL;
  return true;
}

export function effectiveOrientationCodes(good: Goods): OrientationCode[] {
  if (good.doNotRoll) return ["LWH"];
  const fixed = good.orientation;
  if (fixed && fixed !== "auto" && ORIENTATION_CODES.includes(fixed)) return [fixed];
  const selected = good.allowedOrientations;
  if (!selected?.length) {
    const defaults = handlingOrientationCodes(good);
    return ORIENTATION_CODES.filter((code) => defaults.includes(code));
  }
  const marks = applyHandlingMarks({ ...good });
  return ORIENTATION_CODES.filter((code) => selected.includes(code) && selectionFitsMarks(marks, code));
}

function writeOrientationSelection(good: Goods, codes: OrientationCode[]): void {
  delete good.allowedOrientations;
  if (codes.length === 1) {
    good.orientation = codes[0];
    // The legacy box lock also admits top-only poses. Preserve that mark only when it cannot add a pose.
    if (good.sideTopOnly && (codes[0] !== "LHW" || good.allowRotate)) {
      good.sideTopOnly = false;
      applyHandlingMarks(good);
    }
  } else {
    good.orientation = "auto";
    const defaults = handlingOrientationCodes(good);
    if (codes.length > 1 && (codes.length !== defaults.length || codes.some((code) => !defaults.includes(code)))) {
      good.allowedOrientations = codes;
    }
  }
}

export function applySelectedOrientations(good: Goods, codes: readonly OrientationCode[]): void {
  const selected = ORIENTATION_CODES.filter((code) => codes.includes(code));
  if (!selected.length) return;
  const side = selected.some((code) => code[2] === "W");
  const stand = selected.some((code) => code[2] === "L");
  const horizontal = selected.some(isHorizontalOrientation);
  if (selected.some((code) => code !== "LWH")) good.doNotRoll = false;
  if (horizontal) good.allowRotate = true;
  if (side) good.noSideLay = false;
  if (stand) good.noStand = false;
  good.thisWayUp = !side && !stand;
  if (good.thisWayUp || selected.length === 1) {
    good.noSideLay = !side;
    good.noStand = !stand;
    good.allowRotate = horizontal;
  }
  if (good.thisWayUp || selected.length === ORIENTATION_CODES.length) {
    good.sideTopOnly = false;
  }
  applyHandlingMarks(good);
  writeOrientationSelection(good, selected);
}

/** A shared box dimension is top-only only when every selected pose with that size is sideways. */
export function selectedSideTopDims(l: number, w: number, h: number, codes: readonly OrientationCode[]): Dims[] {
  const unrestricted = new Set(codes.filter((code) => code[2] !== "W").map((code) => orientationDims(code, l, w, h).join("|")));
  return orientations({ L: l, W: w, H: h }, codes.filter((code) => code[2] === "W"))
    .filter((dims) => !unrestricted.has(dims.join("|")));
}

/** Apply the new marks without reopening choices the user explicitly excluded. */
export function reconcileOrientationSelection(good: Goods): void {
  if (good.allowedOrientations?.length) {
    writeOrientationSelection(good, good.doNotRoll ? [] : effectiveOrientationCodes(good));
  } else if (good.orientation && good.orientation !== "auto" && !selectionFitsMarks(good, good.orientation)) {
    good.orientation = "auto";
  }
}

/** 手动朝向锁（worker manualOrientationLock），orientation 形如 "LWH" */
export function manualOrientationLock(good: Goods): Dims | null {
  const orient = good && good.orientation;
  if (good?.doNotRoll || !orient || orient === "auto") return null;
  if (!/^[LWH]{3}$/.test(orient) || new Set(orient).size !== 3) return null;
  const l = toMm(good.l);
  const w = toMm(good.w);
  const h = toMm(good.h);
  if (!(l > 0 && w > 0 && h > 0)) return null;
  const dim = { L: l, W: w, H: h } as const;
  return [dim[orient[0] as "L" | "W" | "H"], dim[orient[1] as "L" | "W" | "H"], dim[orient[2] as "L" | "W" | "H"]];
}

export function clearDerivedHandlingMarks(good: Goods): void {
  // Older snapshots can encode these two marks through their derived flags.
  good.thisWayUp ??= !good.allowSide;
  good.doNotStack ??= good.stackable === false;
  delete good.lockedOrientation;
  delete good.allowSide;
  delete good.allowSideW;
  delete good.allowStandL;
  delete good.allowSideTop;
  delete good.stackable;
}

/** uniformOrientation：在可过门朝向中选单柜估算数量最大者 */
export function chooseUniformOrientation(
  good: Goods,
  spec: { l?: number; w: number; h: number; topGap?: number; doorW?: number; doorH?: number },
  gap: number,
  allowedOrientationCodes: readonly OrientationCode[] | undefined = good.allowedOrientations?.length ? effectiveOrientationCodes(good) : undefined,
): Dims | null {
  const doorW = Number(spec.doorW) || Number(spec.w);
  const doorH = Number(spec.doorH) || Number(spec.h);
  const candidates = orientations({
    L: toMm(good.l),
    W: toMm(good.w),
    H: toMm(good.h),
    allowRotate: !!good.allowRotate,
    allowSide: !!good.allowSide,
    allowSideW: good.allowSideW,
    allowStandL: good.allowStandL,
    thisWayUp: good.thisWayUp,
    noSideLay: good.noSideLay,
    noStand: good.noStand,
    doNotRoll: good.doNotRoll,
  }, allowedOrientationCodes).filter((o) => o[1] <= doorW + 0.01 && o[2] <= doorH + 0.01 &&
    (!(Number(spec.topGap) > 0) || o[2] <= usableHeight(spec) + 0.01));
  if (!candidates.length) return null;
  const gapValue = Math.max(0, +gap || 0);
  const maxLayers = +good.maxLayers || 0;
  const maxTopWeight = +good.maxTopWeight || 0;
  const weight = +good.weight || 0;
  const stackable = good.stackable !== false;
  const topOnly = new Set((allowedOrientationCodes && good.sideTopOnly
    ? selectedSideTopDims(toMm(good.l), toMm(good.w), toMm(good.h), allowedOrientationCodes)
    : []).map((dims) => dims.join("|")));
  const stackLayers = (height: number) => {
    let layers = fitCount(usableHeight(spec), height, 0);
    if (maxLayers > 0) layers = Math.min(layers, maxLayers);
    if (!stackable) layers = Math.min(layers, 1);
    if (maxTopWeight > 0 && weight > 0) layers = Math.min(layers, 1 + Math.floor(maxTopWeight / weight));
    return layers;
  };
  let best = candidates[0];
  let bestCount = -1;
  for (const candidate of candidates) {
    const layers = stackLayers(candidate[2]);
    const count =
      fitCount(Number(spec.l), candidate[0], gapValue) *
      fitCount(Number(spec.w), candidate[1], gapValue) *
      (topOnly.has(candidate.join("|")) ? Math.min(1, layers) : layers);
    if (count > bestCount) {
      bestCount = count;
      best = candidate;
    }
  }
  return bestCount > 0 ? best : null;
}

/** 货物 → 锁定朝向（显式朝向优先，其次 uniform；非托盘） */
export function resolveOrientationLock(
  good: Goods,
  spec: Parameters<typeof chooseUniformOrientation>[1] & { uniformOrientation?: boolean },
  gap: number,
  allowedOrientationCodes?: readonly OrientationCode[],
): Dims | null {
  if (!good || good.isPallet || good.doNotRoll) return null;
  const codes = allowedOrientationCodes ?? (good.allowedOrientations?.length ? effectiveOrientationCodes(good) : undefined);
  const locked = manualOrientationLock(good);
  if (locked && (!codes || codes.some((code) => code === good.orientation))) {
    const doorW = Number(spec.doorW) || Number(spec.w);
    const doorH = Number(spec.doorH) || Number(spec.h);
    if (locked[1] > doorW + 0.01 || locked[2] > doorH + 0.01) {
      throw new Error(
        "货物「" +
          good.name +
          "」的指定朝向（" +
          locked.join("×") +
          "mm）无法通过柜门（" +
          Math.round(doorW) +
          "×" +
          Math.round(doorH) +
          "mm），请更换朝向或改回自动"
      );
    }
    return locked;
  }
  return spec.uniformOrientation ? chooseUniformOrientation(good, spec, gap, codes) : null;
}

export interface OrientationOption {
  /** "LWH" 等（与旧 option value 一致） */
  value: OrientationCode;
  /** 旧版 option 文本：`1000×800×600（长沿柜长、高朝上）` */
  label: string;
  /** 该朝向实际尺寸（mm） */
  dims: Dims;
}

/** 朝向选项（xe）。label 文案沿用旧版中/英/日三语。 */
export function buildOrientationOptions(
  good: Goods,
  lang: Lang = "zh-CN",
  allowedOrientationCodes: readonly OrientationCode[] = effectiveOrientationCodes(good),
): OrientationOption[] {
  const isEn = String(lang).toLowerCase().startsWith("en");
  const isJa = String(lang).toLowerCase().startsWith("ja");
  const dim: Dims = [Number(good.l) || 0, Number(good.w) || 0, Number(good.h) || 0];
  if (!(dim[0] > 0) || !(dim[1] > 0) || !(dim[2] > 0)) return [];
  const normalized = applyHandlingMarks({ ...good });
  const wedge = isWedgeGood(good);
  // 旧版把朝向编码（"LWH"）的字符直接传给方位名函数
  const axisName = (axis: string): string => {
    if (axis === "L") return isEn ? "L" : isJa ? "長" : "长";
    if (axis === "W") return isEn ? "W" : isJa ? "幅" : "宽";
    return isEn ? "H" : "高";
  };
  const orientationText = (code: string): string => {
    if (isEn) return axisName(code[0]) + " along length, " + axisName(code[2]) + " up";
    if (isJa) return axisName(code[0]) + "を長方向・" + axisName(code[2]) + "を上";
    return axisName(code[0]) + "沿柜长、" + axisName(code[2]) + "朝上";
  };
  const sideTopList = normalized.allowSideTop && !wedge ? selectedSideTopDims(...dim, allowedOrientationCodes) : [];
  const sideTopText = (code: OrientationCode, dims: Dims): string => {
    const topOnly = wedge ? normalized.allowSideTop && code[2] === "W" : sideTopList.some((o) => o.join("|") === dims.join("|"));
    if (!topOnly) return "";
    return isEn ? "; side lay, top layer only" : isJa ? "・横積み（最上段のみ）" : "·侧放，仅顶层";
  };
  const seen = new Set<string>();
  const options: OrientationOption[] = [];
  for (const code of ORIENTATION_CODES) {
    if (!allowedOrientationCodes.includes(code)) continue;
    const dims = orientationDims(code, ...dim);
    const key = dims.join("|");
    if (!wedge && seen.has(key)) continue;
    seen.add(key);
    const label =
      dims[0] +
      "×" +
      dims[1] +
      "×" +
      dims[2] +
      "（" +
      orientationText(code) +
      sideTopText(code, dims) +
      "）";
    options.push({ value: code, label, dims });
  }
  return options;
}

/** 默认朝向（be）：当前值合法则保留，否则第一个可选，最后兜底 LWH */
export function defaultOrientation(good: Goods, lang: Lang = "zh-CN"): OrientationCode {
  const options = buildOrientationOptions(good, lang);
  const current = good.orientation as string | undefined;
  if (current && (ORIENTATION_CODES as readonly string[]).includes(current) && options.some((o) => o.value === current)) {
    return current as OrientationCode;
  }
  return options.length ? options[0].value : "LWH";
}
