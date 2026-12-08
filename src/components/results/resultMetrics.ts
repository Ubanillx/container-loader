import { gramsToKg, kgToGrams } from "@/lib/format";
import { isValidGoodSize } from "@/lib/goods";
import { isOrderComparisonRow } from "@/lib/mcp/snapshot";
import type { ContainerSpec, Goods, PackedItem, PackingResult, WeightBalance } from "@/lib/packing/types";

export const percent = (rate: number) => `${(rate * 100).toFixed(1)}%`;
export const barPercent = (rate: number) => `${Math.min(100, Math.max(0, rate * 100))}%`;
export const displayKg = (grams: number) => gramsToKg(grams).toLocaleString(undefined, { maximumFractionDigits: 3 });
export const BALANCE_LIMIT = 0.600001;

export function describeCg(balance: WeightBalance, spec: ContainerSpec, locale: string) {
  const x = balance.cg.x / spec.l;
  const y = balance.cg.y / spec.w;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;

  const dx = Math.abs(x - 0.5);
  const dy = Math.abs(y - 0.5);
  const lengthRisk = balance.lengthRatio > BALANCE_LIMIT || dx > 0.100001;
  const widthRisk = balance.widthRatio > BALANCE_LIMIT || dy > 0.100001;
  const useWidth = widthRisk && (!lengthRisk || Math.max(dy + 0.5, balance.widthRatio) >= Math.max(dx + 0.5, balance.lengthRatio));
  const offset = Math.round(useWidth ? dy * spec.w : dx * spec.l);
  const direction = useWidth ? (y < 0.5 ? "Left" : "Right") : (x < 0.5 ? "Inside" : "Door");
  let note: { key: string; params: Record<string, string> } | null = null;
  if (lengthRisk || widthRisk) {
    note = offset > 0
      ? { key: `results.cgToward${direction}`, params: { n: offset.toLocaleString(locale) } }
      : { key: "results.cgUneven", params: { pct: percent(useWidth ? balance.widthRatio : balance.lengthRatio) } };
  }
  return { x, y, note };
}

export function deriveResultMetrics(result: PackingResult | null, goods: Goods[], activeIndex = 0) {
  const missingWeightGoods = goods.filter((good) => isValidGoodSize(good) && !(good.weight > 0));
  const incompleteIds = new Set(missingWeightGoods.map((good) => good.id));
  const goodsById = new Map(goods.map((good) => [good.id, good]));
  let knownWeight = 0;
  let maxWeight = 0;
  let usedVolume = 0;
  let capacity = 0;
  let loadedBoxes = 0;
  let loadedUnits = 0;
  let resultWeightOutdated = false;
  let activeWeightOutdated = false;
  const activeIncompleteIds = new Set<number>();
  const active = result?.containers[activeIndex];

  const checkPackedWeight = (item: Partial<PackedItem>, inActive = false) => {
    const good = goodsById.get(item.refId ?? 0);
    const tare = item.isPallet && good ? kgToGrams(good.palletWeight) : 0;
    // The saved plan retains the original weights when the input is edited.
    if (!(Number(item.weight) > tare) || (item.isPallet && !good)) {
      const id = item.refId ?? 0;
      incompleteIds.add(id);
      if (inActive) activeIncompleteIds.add(id);
    }
    if (good && Number(item.weight) !== (Number(item.count) || 1) * kgToGrams(good.weight) + tare) {
      resultWeightOutdated = true;
      if (inActive) activeWeightOutdated = true;
    }
  };

  for (const container of result?.containers ?? []) {
    knownWeight += container.usedWeight;
    maxWeight += container.maxLoad ?? container.spec.maxLoad;
    usedVolume += container.usedVol;
    capacity += container.interiorVol ?? container.spec.l * container.spec.w * container.spec.h;
    loadedUnits += container.items.length;
    for (const item of container.items) {
      loadedBoxes += item.count;
      checkPackedWeight(item, container === active);
    }
  }
  let unplacedBoxes = 0;
  for (const item of result?.unplaced ?? []) {
    unplacedBoxes += Number(item.count) || 1;
    if (item.isPallet !== undefined) checkPackedWeight(item);
  }

  const missingCount = incompleteIds.size;
  const balance = active?.weightBalance;
  const cgOffsetText = balance && active.usedWeight > 0
    ? [Math.round(balance.cg.x - active.spec.l / 2), Math.round(balance.cg.y - active.spec.w / 2)]
        .map((offset) => `${offset > 0 ? "+" : ""}${offset.toLocaleString()}`).join(" / ") + " mm"
    : null;
  const orders = Array.isArray(result?.orderComparison) ? result.orderComparison.filter(isOrderComparisonRow) : [];
  const adopted = orders.find((row) => row.order === result?.wonOrder);
  const orderTieSummary = adopted ? {
    order: adopted.order,
    count: orders.length,
    tied: orders.filter((row) => row.containers === adopted.containers && row.unplaced === adopted.unplaced &&
      Math.abs(row.loadRate - adopted.loadRate) < 1e-9).length,
    balanceLength: Boolean(result?.spec.balanceLength),
  } : null;

  return {
    missingWeightGoods, missingCount, resultWeightOutdated, knownWeight, maxWeight, loadedBoxes, loadedUnits, unplacedBoxes,
    spaceRate: capacity > 0 ? usedVolume / capacity : 0,
    weightRate: !missingCount && !resultWeightOutdated && maxWeight > 0 ? knownWeight / maxWeight : null,
    remainingWeight: !missingCount && !resultWeightOutdated && maxWeight > 0 ? Math.max(0, maxWeight - knownWeight) : null,
    activeWeight: active?.usedWeight ?? 0,
    activeMissingCount: activeIncompleteIds.size,
    activeWeightOutdated,
    activeSpaceRate: active?.loadRate ?? 0,
    activeLoadedBoxes: active?.items.reduce((sum, item) => sum + item.count, 0) ?? 0,
    cgOffsetText, orderTieSummary,
  };
}
