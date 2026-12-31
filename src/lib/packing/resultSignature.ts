import { containerSourceSignature } from "../fleetConfig";
import { matchesLoadPlan } from "./loadPlan";
import { factoryOrder, followsFactoryOrder, hasMultipleFactories } from "./factoryZones";
import { isCurrentManualPreview, matchesRebuiltManualResult, type ManualValidation } from "./manual";
import { applyHandlingMarks, effectiveOrientationCodes, orientationDims, ORIENTATION_CODES } from "./orientation";
import type { Goods, ManualBox, PackedItem, PackingResult } from "./types";
import { toCount, toGrams, toMm } from "./units";
import { isWedgeGood, wedgeH2 } from "./wedge";

type ResultInputs = Parameters<typeof containerSourceSignature>[0] & { goods: Goods[] };

export function autoResultInputSignature(state: ResultInputs): string {
  return JSON.stringify([containerSourceSignature(state), state.goods.map((good) => {
    const g = applyHandlingMarks({ ...good });
    const allowed = g.allowedOrientations;
    return [g.id, g.name, g.l, g.w, g.h, g.shape ?? "box", g.l2, g.h2, g.allowWedgePair,
      g.weight, toCount(g.qty), g.isPallet, g.palletL, g.palletW, g.palletH, g.palletPerLayer, g.palletLayers,
      g.perPalletManual, g.palletWeight, g.palletMaxLoad, g.palletFace, g.allowRotate, g.thisWayUp, g.doNotStack,
      g.doNotRoll, g.noSideLay, g.noStand, g.sideTopOnly, g.priority, g.group, g.maxTopWeight, g.maxLayers,
      g.orientation, allowed && ORIENTATION_CODES.filter((code) => allowed.includes(code))];
  })]);
}

/** Legacy placements for loose cartons retain enough metadata to check their inputs. */
function matchesLegacyAutoPlacement(item: PackedItem, good: Goods | undefined): boolean {
  if (!good || good.isPallet || item.isPallet) return false;
  const g = applyHandlingMarks({ ...good });
  const doNotRoll = item.doNotRoll ?? (item.allowRotate || item.allowSide ? false : undefined);
  const thisWayUp = typeof item.allowSide === "boolean" ? !item.allowSide : undefined;
  if (item.name !== g.name || (item.group ?? "") !== (g.group ?? "") || item.weight !== toGrams(g.weight) * item.count ||
      (item.shape ?? "box") !== (g.shape ?? "box") || item.allowRotate !== g.allowRotate || doNotRoll !== g.doNotRoll ||
      thisWayUp !== g.thisWayUp || (item.baseStackable ?? item.stackable) !== !g.doNotStack ||
      (item.maxLayers ?? 0) !== toCount(g.maxLayers) || item.maxTopWeight !== toGrams(g.maxTopWeight)) return false;

  const wedge = isWedgeGood(g);
  if (wedge && (item.h1 !== g.h || item.h2 !== wedgeH2(g) || (g.shape === "l_shaped" && item.l2 !== g.l2))) return false;
  const base: [number, number, number] = g.shape === "l_shaped" ? [g.l, g.w, g.h] : [toMm(g.l), toMm(g.w), toMm(g.h)];
  return effectiveOrientationCodes(g).some((code) => {
    const [l, w, h] = orientationDims(code, ...base);
    return Math.abs(item.L - l) <= 0.01 && Math.abs(item.W - w) <= 0.01 && Math.abs(item.H - h) <= 0.01;
  });
}

export function matchesLegacyAutoResult(result: PackingResult, currentGoods: Goods[]): boolean {
  const goods = new Map(currentGoods.map((good) => [good.id, good]));
  const counts = new Map<number, number>();
  const countItem = ({ refId, count }: Pick<PackedItem, "refId" | "count">) => {
    if (!Number.isSafeInteger(count) || count <= 0) return false;
    counts.set(refId, (counts.get(refId) ?? 0) + count);
    return true;
  };
  if (!result.containers.length || !result.containers.every(({ items }) =>
    items.every((item) => matchesLegacyAutoPlacement(item, goods.get(item.refId)) && countItem(item)))) return false;
  for (const item of result.unplaced) {
    const good = goods.get(item.refId);
    if (!good || item.name !== good.name || !countItem(item) ||
      !(Math.abs(item.weight / item.count / 1000 - good.weight) <= 0.001)) return false;
    const base: [number, number, number] = isWedgeGood(good) ? [good.l, good.w, good.h] : [toMm(good.l), toMm(good.w), toMm(good.h)];
    // Unplaced units can retain their original dimensions even when a different pose was requested.
    const dimensions = [item.L, item.W, item.H];
    const codes = new Set(["LWH" as const, ...effectiveOrientationCodes(good)]);
    if (![...codes].some((code) => orientationDims(code, ...base).every((size, index) => {
      const actual = dimensions[index];
      return actual === undefined || Math.abs(actual - size) <= 0.01;
    }))) return false;
  }
  return currentGoods.every(({ id, name, qty }) => {
    const count = counts.get(id) ?? 0;
    if (Number(qty) > 0) return count === Number(qty);
    return result.autoFilled?.name === name && result.autoFilled.qty === count;
  });
}

type ExportState = ResultInputs & {
  result: PackingResult | null;
  manual: ManualBox[];
  manualValidation?: ManualValidation | null;
  resultInputSignature?: string | null;
  resultSourceSignature?: string | null;
};

export function isPackingResultExportable(state: ExportState): boolean {
  const { result, manualValidation, resultInputSignature, resultSourceSignature, goods } = state;
  if (!result) return false;
  if (result.manual) {
    if (manualValidation !== undefined && !isCurrentManualPreview(state)) return false;
    return matchesRebuiltManualResult(state);
  }
  const requested = state.container.groupOrder;
  if (state.container.loadPlan) {
    return resultInputSignature === autoResultInputSignature(state) && matchesLoadPlan(state.container.loadPlan, goods, result);
  }
  if (result.containerOrderEdited || requested?.length || state.container.strictGroups || hasMultipleFactories(goods)) {
    const order = factoryOrder(goods, result.containerOrderEdited ? result.spec.groupOrder : requested);
    const matches = (keys?: string[]) => keys?.length === order.length && order.every((key, i) => keys[i] === key);
    if (result.containerOrderEdited && (!result.spec.manualGroupOrder || !matches(result.spec.groupOrder))) return false;
    for (const { spec, items } of result.containers) {
      if (!spec.strictGroups || !followsFactoryOrder(items, order)) return false;
      if (requested?.length && !spec.manualGroupOrder) return false;
      if ((requested?.length || result.containerOrderEdited) && !matches(spec.groupOrder)) return false;
    }
  }
  return resultInputSignature === undefined
    ? resultSourceSignature === containerSourceSignature(state) && matchesLegacyAutoResult(result, goods)
    : resultInputSignature === autoResultInputSignature(state);
}
