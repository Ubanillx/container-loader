"use client";

/**
 * 手动摆放：客户端逐箱校验与结果生成（原 Le/ve/Me/$e，app.deobf.js:1355-1768）。
 * 逻辑逐条对照旧版；逐行错误文案为旧版中文-only（见 docs/i18n-scope.md §3.2）。
 */
import { count, formatKgText, kgToGrams, num } from "./format";
import { translate } from "./i18n/useT";
import {
  applyHandlingMarks,
  effectiveOrientationCodes,
  ORIENTATION_CODES,
  orientationDims,
  orientations,
  selectedSideTopDims,
  type Dims,
  type OrientationCode,
} from "./packing/orientation";
import type {
  ContainerSpec,
  ContainerResult,
  Goods,
  ManualBox,
  ManualRowError,
  PackedItem,
  PackingResult,
} from "./packing/types";
import {
  checkPackingTime,
  clearanceNeighbors,
  clearanceOverlap,
  commitPackingSupport,
  computeWeightBalance,
  packingLoadDeltas,
  packingSupport,
  sideTopDims,
  SpatialHash,
  supportIsSafe,
  hasSteepSlopePair,
  slopePairWarning,
  validateShapeLayout,
  syncSideTop,
  validateGoodsInput,
  validPlacedShape,
} from "./packing/validate";
import { useAppStore } from "./store";
import { canPairWedge, isWedgeGood, isWedgeItem, itemVolume, matchingWedgeMate, validWedgeHeight, wedgeAxes, wedgeH2, wedgeOrientationCode } from "./packing/wedge";
import { wedgeOrientations } from "./packing/wedgePacking";
import { usableHeight } from "./packing/units";

/** 手动校验展示状态（旧版 manualErrors 区域；错误行 key 另行写入 store） */
export interface ManualValidationSnapshot {
  seq: number;
  visible: boolean;
  errors: ManualRowError[];
  okCount: number;
}

const initialSnapshot: ManualValidationSnapshot = {
  seq: 0,
  visible: false,
  errors: [],
  okCount: 0,
};

let snapshot: ManualValidationSnapshot = initialSnapshot;
const listeners = new Set<() => void>();

export function getManualValidationSnapshot(): ManualValidationSnapshot {
  return snapshot;
}

export function subscribeManualValidation(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function publish(patch: Omit<ManualValidationSnapshot, "seq">): void {
  snapshot = { ...patch, seq: snapshot.seq + 1 };
  for (const listener of listeners) listener();
}

/** 清空手动行后隐藏校验区（旧版 btnMClear 的 ve([],0)+hidden） */
export function hideManualValidation(): void {
  publish({ visible: false, errors: [], okCount: 0 });
}

let validationTimer: ReturnType<typeof setTimeout> | null = null;

/** 500ms 防抖自动校验（原 Me） */
export function scheduleManualCompute(): void {
  if (validationTimer) clearTimeout(validationTimer);
  validationTimer = setTimeout(() => {
    validationTimer = null;
    runManualCompute();
  }, 500);
}

function cancelScheduled(): void {
  if (validationTimer) {
    clearTimeout(validationTimer);
    validationTimer = null;
  }
}

/** 已装单元尺寸 → 朝向编码（原 Se，app.deobf.js:1770-1782） */
export function orientationFromItem(
  good: Goods,
  item: PackedItem
): OrientationCode {
  if (isWedgeItem(item)) return wedgeOrientationCode(item);
  const source: Record<string, number> = {
    L: num(good.l),
    W: num(good.w),
    H: num(good.h),
  };
  for (const code of ORIENTATION_CODES) {
    if (
      Math.abs(source[code[0]] - item.L) <= 0.01 &&
      Math.abs(source[code[1]] - item.W) <= 0.01 &&
      Math.abs(source[code[2]] - item.H) <= 0.01
    ) {
      return code;
    }
  }
  return "LWH";
}

/** 坐标解析（原 $e 内 toCoord）：空/负/非数字 → null，否则四舍五入 */
function parseCoord(value: string, precise = false): number | null {
  if (value === "" || value == null) return null;
  const parsed = Number(value);
  if (Number.isFinite(parsed) && parsed >= 0) return precise ? parsed : Math.round(parsed);
  return null;
}

interface ManualBuildResult {
  result: PackingResult;
  rowErrors: ManualRowError[];
}

export function buildManualResult(
  spec: ContainerSpec,
  gap: number,
  rows: ManualBox[],
  goods: Goods[]
): ManualBuildResult {
  const sameSku = !!spec.sameSkuStackOnly;
  const noLoose = !!spec.noLooseOnPallet;
  const interiorVol = spec.l * spec.w * spec.h;
  const rowErrors: ManualRowError[] = [];
  const parsed: PackedItem[] = [];
  const goodsById = new Map(goods.map((good) => [good.id, good]));

  const pushRowError = (row: number, name: string, message: string) => {
    rowErrors.push({ row, name, message });
  };

  rows.forEach((row, idx) => {
    const rowNumber = idx + 1;
    const current = goodsById.get(row.goodId);
    const rowName = current ? current.name : "";
    const fail = (message: string) => pushRowError(rowNumber, rowName, message);

    if (!current) {
      fail("货物无效（可能已被删除），请重新选择");
      return;
    }
    if (current.isPallet) {
      fail("手动模式暂只支持散货，托盘请用自动装载");
      return;
    }
    // S() 归一化（副本，不回写 store）
    const normalized = applyHandlingMarks({ ...current });
    const wedge = isWedgeGood(normalized);
    const base: Dims = normalized.shape === "l_shaped" ? [normalized.l, normalized.w, normalized.h] :
      [num(normalized.l), num(normalized.w), num(normalized.h)];
    if (!base.every((dim) => Number.isFinite(dim) && dim > 0) || !validWedgeHeight(normalized)) {
      fail("货物「" + normalized.name + "」尺寸无效");
      return;
    }
    const code: OrientationCode = (ORIENTATION_CODES as readonly string[]).includes(row.orient)
      ? (row.orient as OrientationCode)
      : "LWH";
    const dims = orientationDims(code, ...base);
    const selected = normalized.doNotRoll || normalized.allowedOrientations?.length || (normalized.orientation && normalized.orientation !== "auto")
      ? effectiveOrientationCodes(normalized) : undefined;
    if (selected && !selected.includes(code)) {
      fail("该朝向不符合货物的摆放方向设置");
      return;
    }

    const x = parseCoord(row.x, wedge);
    const y = parseCoord(row.y, wedge);
    const z = parseCoord(row.z, wedge);
    if (x == null) {
      fail("X 坐标未填写或无效");
      return;
    }
    if (y == null) {
      fail("Y 坐标未填写或无效");
      return;
    }
    if (z == null) {
      fail("Z 坐标未填写或无效");
      return;
    }

    const item: PackedItem = {
      refId: normalized.id,
      name: normalized.name,
      x,
      y,
      z,
      L: dims[0],
      W: dims[1],
      H: dims[2],
      weight: kgToGrams(normalized.weight),
      allowRotate: !!normalized.allowRotate,
      allowSide: !!normalized.allowSide,
      priority: +normalized.priority || 2,
      group: normalized.group || "",
      isPallet: false,
      count: 1,
      colorKey: normalized.id,
      stackable: false !== normalized.stackable,
      maxTopWeight: kgToGrams(normalized.maxTopWeight),
      maxLayers: count(normalized.maxLayers),
      loadAbove: 0,
      _row: rowNumber,
      baseStackable: false !== normalized.stackable,
      sideTopDims: normalized.allowSideTop ? normalized.allowedOrientations?.length && selected
        ? selectedSideTopDims(...base, selected) : sideTopDims(...base) : null,
    };
    if (wedge) {
      const choices = wedgeOrientations(normalized, false);
      const choice = choices.find((o) => o.code === code);
      const mirrored = row.wedgeSlopeReversed || row.wedgeHeightReversed;
      if (!choice || (mirrored && (normalized.allowRotate === false || normalized.doNotRoll)) ||
        (row.wedgeHeightReversed && normalized.thisWayUp) || (row.wedgeFlip && !canPairWedge(normalized))) {
        fail("该朝向不符合运输标志或反扣设置");
        return;
      }
      Object.assign(item, wedgeAxes(code), { shape: normalized.shape, h1: normalized.h, h2: wedgeH2(normalized),
        doNotRoll: normalized.doNotRoll, allowWedgePair: normalized.allowWedgePair,
        allowSideW: normalized.allowSideW, allowStandL: normalized.allowStandL,
        ...(normalized.shape === "l_shaped" ? { l1: normalized.l, l2: normalized.l2 } : {}),
        wedgeFlip: !!row.wedgeFlip, wedgeSlopeReversed: !!row.wedgeSlopeReversed, wedgeHeightReversed: !!row.wedgeHeightReversed,
        sideTop: choice.sideTop, stackable: normalized.stackable !== false && !choice.sideTop,
        allowedOrientations: choices.map((o) => o.dims), allowedWedgeOrientations: choices.map((o) => o.code) });
      delete item.sideTopDims;
      parsed.push(syncSideTop(item));
      return;
    }
    syncSideTop(item);

    const allowed = orientations({
      L: base[0],
      W: base[1],
      H: base[2],
      allowRotate: item.allowRotate,
      allowSide: !!normalized.allowSide,
      allowSideW: !!normalized.allowSideW,
      allowStandL: !!normalized.allowStandL,
      thisWayUp: !!normalized.thisWayUp,
      doNotRoll: !!normalized.doNotRoll,
      noSideLay: !!normalized.noSideLay,
      noStand: !!normalized.noStand,
      allowSideTop: !!normalized.allowSideTop,
    }, selected);
    if (
      allowed.some(
        (o) =>
          Math.abs(o[0] - item.L) <= 0.01 &&
          Math.abs(o[1] - item.W) <= 0.01 &&
          Math.abs(o[2] - item.H) <= 0.01
      )
    ) {
      item.allowedOrientations = allowed;
      parsed.push(item);
    } else {
      fail("该朝向不符合运输标志限制（向上/禁止翻滚/禁止侧放/禁止竖放），请选择允许的朝向");
    }
  });

  const state = {
    hasWedge: false,
    items: [] as PackedItem[],
    hash: new SpatialHash(500),
    supportLinks: new Map<PackedItem, { box: PackedItem; area: number }[]>(),
  };
  const wedgeRows = parsed.filter(isWedgeItem);
  for (const item of wedgeRows) {
    if (!item.wedgeFlip) continue;
    const mate = wedgeRows.find((other) => !other.pairId && matchingWedgeMate(item, other, false));
    if (mate) item.pairId = mate.pairId = `manual:${item._row}`;
  }
  const hasSpecialShape = wedgeRows.length > 0;
  const ordered = parsed.map((item, index) => ({ item, index }));
  if (!hasSpecialShape) ordered.sort((a, b) => a.item.z - b.item.z);
  let usedWeight = 0;
  let usedVol = 0;

  for (const { item, index } of ordered) {
    if (!(index & 255)) checkPackingTime();
    const fail = (message: string) => pushRowError(Number(item._row) || 0, item.name, message);
    let failed = false;

    if (!(item.weight >= 0) || !Number.isFinite(item.weight)) {
      fail("重量无效");
      failed = true;
    }
    if (!failed) {
      const outAxes: string[] = [];
      if (item.x < gap - 0.01 || item.x + item.L > spec.l - gap + 0.01) outAxes.push("X");
      if (item.y < gap - 0.01 || item.y + item.W > spec.w - gap + 0.01) outAxes.push("Y");
      if (item.z < -0.01 || item.z + item.H > usableHeight(spec) + 0.01) outAxes.push("Z");
      if (outAxes.length) {
        fail("超界：" + outAxes.join("/") + "方向超出柜内空间（或墙边间隙不足）");
        failed = true;
      }
    }
    if (
      !failed &&
      (item.W > (spec.doorW || spec.w) + 0.01 || item.H > (spec.doorH || spec.h) + 0.01)
    ) {
      fail("当前朝向无法通过柜门");
      failed = true;
    }
    if (hasSpecialShape) {
      if (!failed && validPlacedShape(item)) state.items.push(item);
      else if (!failed) fail("异形箱尺寸无效");
      usedWeight += item.weight;
      usedVol += itemVolume(item);
      continue;
    }
    if (!failed) {
      const neighbor = clearanceNeighbors(state, item, gap).find((other) =>
        clearanceOverlap(item, other, gap)
      );
      if (neighbor) {
        fail(
          "与其他货物重叠或间隙不足（第" +
            Number(neighbor._row) +
            "行「" +
            neighbor.name +
            "」）"
        );
        failed = true;
      }
    }
    if (!failed) {
      const support = packingSupport(state, item);
      if (supportIsSafe(support, item, sameSku, noLoose)) {
        const deltas = packingLoadDeltas(state, item, support, sameSku, noLoose, spec.strictStackLayers);
        if (deltas) {
          commitPackingSupport(state, item, support, deltas);
        } else {
          const supportArea = support.supporters.reduce((sum, link) => sum + link.area, support.floorArea ?? 0);
          const offender = support.supporters.find(
            (link) =>
              Number(link.box.maxTopWeight) > 0 &&
              supportArea > 0 &&
              (Number(link.box.loadAbove) || 0) +
                (item.weight * link.area) / supportArea >
                Number(link.box.maxTopWeight) + 0.000001
          );
          fail(
            offender
              ? "累计压货重量超过下方第" +
                  Number(offender.box._row) +
                  "行「" +
                  offender.box.name +
                  "」的承重限制（上限" +
                  formatKgText(offender.box.maxTopWeight) +
                  "kg）"
              : "累计上层承重超过下方货物承重限制"
          );
          failed = true;
        }
      } else {
        const unstackable = support.supporters.find((link) => false === link.box.stackable);
        const crossSku = sameSku
          ? support.supporters.find((link) => link.box.refId !== item.refId)
          : null;
        const onPallet =
          noLoose && !item.isPallet
            ? support.supporters.find((link) => link.box.isPallet)
            : null;
        if (unstackable && unstackable.box.sideTop) {
          fail(
            "下方第" +
              Number(unstackable.box._row) +
              "行「" +
              unstackable.box.name +
              "」为侧放（仅限顶层），其上不能再压货"
          );
        } else if (unstackable) {
          fail(
            "下方第" +
              Number(unstackable.box._row) +
              "行「" +
              unstackable.box.name +
              "」禁止堆叠，不能在其上压货"
          );
        } else if (crossSku) {
          fail(
            "下方第" +
              Number(crossSku.box._row) +
              "行是「" +
              crossSku.box.name +
              "」，当前设置仅允许同类型货物上下堆叠"
          );
        } else if (onPallet) {
          fail(
            "下方第" +
              Number(onPallet.box._row) +
              "行是托盘货，当前设置禁止散货放在托货上"
          );
        } else if (Number(item.maxLayers) > 0 && support.depth > Number(item.maxLayers)) {
          fail(
            "堆码层数超过该货物限制（最多" +
              Number(item.maxLayers) +
              "层，当前第" +
              support.depth +
              "层）"
          );
        } else if (support.ratio + 0.000001 < 0.8) {
          fail(
            "支撑不足：悬空或底部支撑面积仅" +
              (support.ratio * 100).toFixed(0) +
              "%（要求≥" +
              (80).toFixed(0) +
              "%）"
          );
        } else if (support.centerSupported) {
          fail("支撑不足");
        } else {
          fail("支撑不足：箱体中心下方无支撑");
        }
        failed = true;
      }
    }
    if (!failed) {
      state.items.push(item);
      state.hash.insert(item);
    }
    // 旧版：无论该行是否通过落位检查，均计入总重/体积（用于汇总与告警）
    usedWeight += item.weight;
    usedVol += itemVolume(item);
  }

  if (hasSpecialShape) {
    validateShapeLayout(state.items, spec, gap, (item, error) => pushRowError(Number(item._row), item.name, error));
    for (const item of state.items) delete item._tag;
  }
  const container: ContainerResult = {
    index: 0,
    items: parsed,
    usedWeight,
    usedVol,
    loadRate: interiorVol > 0 ? usedVol / interiorVol : 0,
    warnings: [],
    weightBalance: null,
    spec,
    gap,
  };

  if (parsed.some((item) => !(item.weight > 0))) {
    container.warnings.push(
      "部分货物未填写单重，重量与累计承重校验不完整，请装柜前补齐实测重量"
    );
  }
  if (usedWeight > spec.maxLoad + 0.000001) {
    container.warnings.push(
      "超重：本柜 " + formatKgText(usedWeight) + "kg / 限重 " + formatKgText(spec.maxLoad) + "kg"
    );
  }
  if (hasSpecialShape && hasSteepSlopePair(parsed)) container.warnings.push(slopePairWarning);
  container.weightBalance = computeWeightBalance(container, spec);
  const balance = container.weightBalance;
  if (balance && parsed.length > 1) {
    if (balance.lengthRatio > 0.600001) {
      container.warnings.push(
        "纵向重量分布不均：最重半柜 " + (balance.lengthRatio * 100).toFixed(1) + "%（建议≤60%）"
      );
    }
    if (balance.widthRatio > 0.600001) {
      container.warnings.push(
        "左右重量分布不均：较重一侧 " + (balance.widthRatio * 100).toFixed(1) + "%（建议≤60%）"
      );
    }
  }

  const byRef = new Map<number, number>();
  for (const item of parsed) {
    byRef.set(item.refId, (byRef.get(item.refId) || 0) + 1);
  }
  for (const good of goods) {
    if (good.isPallet) continue;
    const qty = count(good.qty);
    if (qty > 0 && (byRef.get(good.id) || 0) !== qty) {
      container.warnings.push(
        "「" +
          good.name +
          "」手动摆放 " +
          (byRef.get(good.id) || 0) +
          " 件，与录入数量 " +
          qty +
          " 件不一致"
      );
    }
  }

  rowErrors.sort((a, b) => a.row - b.row);

  return {
    result: {
      containers: [container],
      spec,
      interiorVol,
      maxLoad: spec.maxLoad,
      warnings: [],
      unplaced: [],
      manual: true,
    },
    rowErrors,
  };
}

/** 手动校验并生成结果（原 $e） */
export function runManualCompute(): void {
  cancelScheduled();
  const store = useAppStore.getState();
  const lang = store.lang;
  const t = (key: string, vars?: Record<string, string | number>) => translate(lang, key, vars);

  const form = store.container;
  const spec: ContainerSpec = {
    name: form.ctype,
    l: num(form.cl),
    w: num(form.cw),
    h: num(form.ch),
    maxLoad: kgToGrams(form.cm),
    doorW: num(form.cdw),
    doorH: num(form.cdh),
    sameSkuStackOnly: !!form.sameSkuStackOnly,
    // 旧版 $e 的 spec 未携带该字段（手动模式隐藏该开关）；计划 §3.1(9) 要求
    // 手动校验包含「禁散货上托」，故按当前选项透传。
    noLooseOnPallet: !!form.noLooseOnPallet,
    ...(store.goods.some(isWedgeGood) ? { topGap: form.topGap, strictStackLayers: form.strictStackLayers } : {}),
  };
  const gap = num(form.cgap);

  const values = [spec.l, spec.w, spec.h, spec.maxLoad, spec.doorW, spec.doorH, gap];
  if (
    !values.every(Number.isFinite) ||
    Math.min(spec.l, spec.w, spec.h, spec.maxLoad, spec.doorW, spec.doorH) <= 0 ||
    gap * 2 >= Math.min(spec.l, spec.w)
  ) {
    alert(t("alert.containerInvalid"));
    return;
  }

  try {
    validateGoodsInput(store.goods, lang);
  } catch (e) {
    alert((e as Error).message);
    return;
  }

  const rows = store.manual;
  if (!rows.length) {
    alert(t("errors.addBoxesFirst"));
    return;
  }

  let built: ManualBuildResult;
  try {
    built = buildManualResult(spec, gap, rows, store.goods);
  } catch (e) {
    alert((e as Error).message);
    return;
  }

  const { result, rowErrors } = built;
  const container = result.containers[0];
  const errorKeys = [
    ...new Set(
      rowErrors
        .map((error) => rows[error.row - 1]?.key ?? -1)
        .filter((key) => key >= 0)
    ),
  ];

  store.resetAfterResult(result);
  store.setDetailCollapsed(container.items.length > 20);
  store.setManualErrorKeys(errorKeys);
  store.setCalcState(
    rowErrors.length
      ? t("manual.validationFailed", { n: rowErrors.length })
      : t("manual.validationPassed")
  );
  if (store.isMobile) {
    store.setMobilePanel("result");
  }
  publish({ visible: true, errors: rowErrors, okCount: container.items.length });
}
