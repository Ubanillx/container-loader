import { count, formatKgText, kgToGrams, num } from "../format";
import { manualRemovalReason, ResultEditError } from "../resultEdit";
import { manualSlipSheets, matchesManualSlipSheets } from "./slipSheets";
import {
  applyHandlingMarks,
  effectiveOrientationCodes,
  ORIENTATION_CODES,
  orientationDims,
  orientations,
  selectedSideTopDims,
  type Dims,
  type OrientationCode,
} from "./orientation";
import type {
  ContainerSpec,
  ContainerResult,
  Goods,
  ManualBox,
  ManualRowError,
  PackedItem,
  PackingResult,
} from "./types";
import {
  checkPackingTime,
  clearanceNeighbors,
  clearanceOverlap,
  commitPackingSupport,
  exceedsStrictStackLayers,
  computeWeightBalance,
  packingLoadDeltas,
  packingSupport,
  sideTopDims,
  SpatialHash,
  supportIsSafe,
  hasSteepSlopePair,
  slopePairWarning,
  validateShapeLayout,
  validationCellSize,
  syncSideTop,
  validateGoodsInput,
  validPlacedShape,
} from "./validate";
import type { ContainerFormState } from "../store";
import { canPairWedge, isWedgeGood, isWedgeItem, itemVolume, matchingWedgeMate, validWedgeHeight, wedgeAxes, wedgeH2, wedgeOrientationCode } from "./wedge";
import { wedgeOrientations } from "./wedgePacking";
import { usableHeight } from "./units";

/** 已装单元尺寸 → 朝向编码（原 Se，app.deobf.js:1770-1782） */
export function orientationFromItem(
  good: Goods,
  item: PackedItem
): OrientationCode {
  if (item.orient) return item.orient;
  if (isWedgeItem(item)) return wedgeOrientationCode(item);
  const compatible = ORIENTATION_CODES.filter((code) => {
    const [l, w, h] = orientationDims(code, num(good.l), num(good.w), num(good.h));
    return Math.abs(l - item.L) <= 0.01 && Math.abs(w - item.W) <= 0.01 && Math.abs(h - item.H) <= 0.01;
  });
  const allowed = effectiveOrientationCodes(good);
  return compatible.find((code) => allowed.includes(code)) ?? compatible[0] ?? "LWH";
}

/** 坐标解析（原 $e 内 toCoord）：空/负/非数字 → null，否则四舍五入 */
function parseCoord(value: string, precise = false): number | null {
  if (value === "" || value == null) return null;
  const parsed = Number(value);
  if (Number.isFinite(parsed) && parsed >= 0) return precise ? parsed : Math.round(parsed);
  return null;
}

export interface ManualBuildResult {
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
    const code = row.orient as OrientationCode;
    if (!effectiveOrientationCodes(normalized).includes(code)) {
      fail("该朝向不符合货物的摆放方向设置或运输标志限制");
      return;
    }
    const dims = orientationDims(code, ...base);
    const selected = normalized.doNotRoll || normalized.allowedOrientations?.length || (normalized.orientation && normalized.orientation !== "auto")
      ? effectiveOrientationCodes(normalized) : undefined;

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
      orient: code,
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
    hash: new SpatialHash(validationCellSize(parsed, gap)),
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
      const layersError = "下方货物或当前堆码已超出严格层数限制";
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
            spec.strictStackLayers && exceedsStrictStackLayers(state, item, support) ? layersError : offender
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
        if (spec.strictStackLayers && exceedsStrictStackLayers(state, item, support)) {
          fail(layersError);
        } else if (unstackable && unstackable.box.sideTop) {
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

  const sheets = manualSlipSheets(rows, parsed);
  if (sheets.length) container.slipSheets = sheets;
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
  const unplaced: PackingResult["unplaced"] = [];
  for (const good of goods) {
    if (good.isPallet) continue;
    const qty = count(good.qty);
    const placed = byRef.get(good.id) ?? 0;
    if (placed < qty) unplaced.push({ refId: good.id, name: good.name, count: qty - placed,
      weight: kgToGrams(good.weight) * (qty - placed), reason: "未列入手动摆放方案" });
    if (qty > 0 && placed !== qty) {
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
      unplaced,
      manual: true,
    },
    rowErrors,
  };
}

export function sameManualPlacements(left: PackedItem[], right: PackedItem[]): boolean {
  const fields = ["refId", "name", "group", "stackable", "baseStackable", "weight", "maxTopWeight", "maxLayers", "allowRotate", "sideTop", "isPallet",
    "x", "y", "z", "L", "W", "H", "count", "shape", "h1", "h2", "l1", "l2", "wedgeAxis", "wedgeHeightAxis", "wedgeFlip",
    "wedgeSlopeReversed", "wedgeHeightReversed"] as const;
  return left.length === right.length && left.every((item, index) => fields.every((key) => item[key] === right[index][key]));
}

type ManualResultState = Parameters<typeof manualPlanSignature>[0] & { result: PackingResult | null; manualValidation?: ManualValidation | null };

export function isCurrentManualPreview(state: ManualResultState): boolean {
  return Boolean(state.result?.manual && state.manualValidation?.valid === true && state.manualValidation.signature === manualPlanSignature(state));
}

export function retainManualRemovals(state: ManualResultState, built: ManualBuildResult): ManualBuildResult {
  if (isCurrentManualPreview(state)) {
    built.result.unplaced.push(...state.result!.unplaced.filter((item) => item.reason === manualRemovalReason));
  }
  return built;
}

export function matchesRebuiltManualResult(state: ManualResultState): boolean {
  const { result, manual, goods, container } = state;
  if (!result?.manual || result.containers.length !== 1 || (!manual.length && !isCurrentManualPreview(state))) return false;
  const spec = buildManualContainerSpec(container, goods);
  if (!validateManualContainerSpec(spec, container.cgap)) return false;
  try {
    validateGoodsInput(goods);
  } catch {
    return false;
  }
  const rebuilt = retainManualRemovals(state, buildManualResult(spec, num(container.cgap), manual, goods));
  const [current] = result.containers;
  const [expected] = rebuilt.result.containers;
  const specFields = ({ spec, gap }: ContainerResult) => {
    const { name, l, w, h, maxLoad, doorW, doorH, topGap, strictStackLayers, sameSkuStackOnly, noLooseOnPallet } = spec;
    return [name, l, w, h, maxLoad, doorW, doorH, topGap ?? 0, !!strictStackLayers, !!sameSkuStackOnly, !!noLooseOnPallet, gap ?? 0];
  };
  const unplacedFields = ["refId", "name", "count", "weight", "reason"] as const;
  const unplaced = rebuilt.result.unplaced;
  return !rebuilt.rowErrors.length && JSON.stringify(specFields(current)) === JSON.stringify(specFields(expected)) &&
    current.usedWeight === expected.usedWeight && current.usedVol === expected.usedVol && current.loadRate === expected.loadRate &&
    JSON.stringify(current.weightBalance) === JSON.stringify(expected.weightBalance) &&
    JSON.stringify(result.warnings) === JSON.stringify(rebuilt.result.warnings) &&
    result.unplaced.length === unplaced.length && result.unplaced.every((item, index) =>
      unplacedFields.every((field) => item[field] === unplaced[index][field])) &&
    JSON.stringify(current.warnings) === JSON.stringify(expected.warnings) && sameManualPlacements(current.items, expected.items) &&
    matchesManualSlipSheets(manual, current) &&
    current.items.every((item, index) => item.orient === undefined || item.orient === expected.items[index].orient);
}

export function applyResultEditToManual(
  state: ManualResultState,
  next: PackingResult,
  rotatedRow?: number,
) {
  const stale = () => new ResultEditError(["手动摆放结果无效或已过期，请先重新校验当前摆放"]);
  const spec = buildManualContainerSpec(state.container, state.goods);
  const gap = num(state.container.cgap);
  const previous = state.result?.containers[0]?.items;
  if (!previous || !validateManualContainerSpec(spec, gap)) throw stale();
  if (state.manualValidation === undefined) {
    const prior = buildManualResult(spec, gap, state.manual, state.goods);
    if (prior.rowErrors.length || !sameManualPlacements(previous, prior.result.containers[0].items)) throw stale();
  } else if (!isCurrentManualPreview(state)) throw stale();
  const previousRows = new Set(previous.map((item) => item._row));
  if (previousRows.size !== previous.length || previous.some(({ _row, refId }) => state.manual[Number(_row) - 1]?.goodId !== refId)) throw stale();
  const items = next.containers[0].items;
  const remaining = new Map(items.map((item) => [Number(item._row), item]));
  const manual = state.manual.flatMap((row, index) => {
    const item = remaining.get(index + 1);
    if (!item) return previousRows.has(index + 1) ? [] : [row];
    const wedge = isWedgeItem(item);
    const orient = wedge ? wedgeOrientationCode(item) : rotatedRow === index + 1
      ? `${row.orient[1]}${row.orient[0]}${row.orient[2]}` as OrientationCode : row.orient;
    return [{ ...row, x: String(item.x), y: String(item.y), z: String(item.z), orient,
      ...(wedge ? { wedgeFlip: item.wedgeFlip, wedgeSlopeReversed: item.wedgeSlopeReversed, wedgeHeightReversed: item.wedgeHeightReversed } : {}) }];
  });
  const built = buildManualResult(spec, gap, manual, state.goods);
  if (built.rowErrors.length) throw new ResultEditError(built.rowErrors.map(({ message }) => message));
  if (!sameManualPlacements(items, built.result.containers[0].items)) throw stale();
  // Declared quantities already account for most removals. Retain the excess for
  // unbounded quantities and manual plans that originally placed extra cartons.
  const missing = new Map(built.result.unplaced.map(({ refId, count }) => [refId, count]));
  const editedCounts = new Map<number, number>();
  for (const item of next.unplaced) editedCounts.set(item.refId, (editedCounts.get(item.refId) ?? 0) + item.count);
  for (const good of state.goods) {
    const count = (editedCounts.get(good.id) ?? 0) - (missing.get(good.id) ?? 0);
    if (count > 0) built.result.unplaced.push({ refId: good.id, name: good.name, count, weight: kgToGrams(good.weight) * count, reason: manualRemovalReason });
  }
  return { manual, manualValidation: manualValidationFor({ ...state, manual }, built), result: built.result };
}

export function buildManualContainerSpec(form: ContainerFormState, goods: Goods[]): ContainerSpec {
  return {
    name: form.ctype,
    l: num(form.cl),
    w: num(form.cw),
    h: num(form.ch),
    maxLoad: kgToGrams(form.cm),
    doorW: num(form.cdw),
    doorH: num(form.cdh),
    sameSkuStackOnly: !!form.sameSkuStackOnly,
    noLooseOnPallet: !!form.noLooseOnPallet,
    ...(form.topGap > 0 || form.strictStackLayers || goods.some(isWedgeGood)
      ? { topGap: form.topGap ?? 0, strictStackLayers: !!form.strictStackLayers } : {}),
  };
}

export function validateManualContainerSpec(spec: ContainerSpec, gap: number): boolean {
  const { l, w, h, maxLoad, doorW, doorH, topGap = 0 } = spec;
  return [l, w, h, maxLoad, doorW, doorH].every((value) => Number.isFinite(value) && value > 0) &&
    doorW <= w && doorH <= h && Number.isFinite(gap) && gap >= 0 && gap * 2 < Math.min(l, w) &&
    Number.isFinite(topGap) && topGap >= 0 && topGap < h;
}

export function manualErrorKeys(rows: ManualBox[], errors: ManualRowError[]): number[] {
  return [...new Set(errors.flatMap(({ row }) => rows[row - 1] ? [rows[row - 1].key] : []))];
}

export interface ManualValidation {
  signature: string;
  valid: boolean;
  okCount: number;
  previewItemCount: number;
  errors: ManualRowError[];
  errorKeys: number[];
}

export function manualPlanSignature({ manual, goods, container }: { manual: ManualBox[]; goods: Goods[]; container: ContainerFormState }): string {
  return JSON.stringify([
    buildManualContainerSpec(container, goods), num(container.cgap),
    manual.map((row) => [row.key, row.goodId, row.x, row.y, row.z, row.orient,
      !!row.wedgeFlip, !!row.wedgeSlopeReversed, !!row.wedgeHeightReversed]),
    goods.map((good) => {
      const g = applyHandlingMarks({ ...good });
      return [g.id, g.name, g.l, g.w, g.h, g.weight, g.qty, g.isPallet, g.shape, g.l2, g.h2, g.allowWedgePair,
        g.thisWayUp, g.doNotRoll, g.doNotStack, g.allowRotate, g.noSideLay, g.noStand, g.sideTopOnly,
        g.maxLayers, g.maxTopWeight, g.priority, g.group, g.orientation, g.allowedOrientations];
    }),
  ]);
}

export function manualValidationFor(state: Parameters<typeof manualPlanSignature>[0], { result, rowErrors }: ManualBuildResult): ManualValidation {
  const failedRows = new Set(rowErrors.map(({ row }) => row)).size;
  return {
    signature: manualPlanSignature(state), valid: rowErrors.length === 0,
    okCount: Math.max(0, state.manual.length - failedRows), previewItemCount: result.containers[0].items.length,
    errors: rowErrors, errorKeys: manualErrorKeys(state.manual, rowErrors),
  };
}
