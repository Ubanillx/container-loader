import { translate } from "../i18n/translate";
import { DEFAULT_FLEET_TIME_BUDGET_MS, MAX_PACKING_ITEMS } from "./constants";
import { sectionFleet } from "./sectionFleet";
import { manualOrientationLock, orientations, resolveOrientationLock } from "./orientation";
import type { createPackingProgress } from "./progress";
import { diagnoseFleetUnplaced } from "./unplacedReason";
import { toCount, toGrams, usableHeight } from "./units";
import { canEnter } from "./tiltLoading";
import { getPackingDeadline, setPackingDeadline } from "./validate";
import type { buildItems, calculateAutoQuantity, pack } from "./engine";
import { loaderSequence } from "./loadingGuideRoute";
import { factoryKey, hasMultipleFactories } from "./factoryZones";
import type { ContainerResult, FleetOption, Goods, PackedItem, PackOrder, PackingJob, PackingProgress, PackingResult, UnplacedItem } from "./types";
import { goodVolume, isWedgeGood, itemVolume } from "./wedge";
import { unpackUnplacedWedge, wedgeUnit } from "./wedgePacking";

const TRIAL_BUDGET_MS = 2500;
const COST_EPS = 1e-9;
const TRIAL_ORDERS: PackOrder[] = ["inside", "door", "bottom", "side"];

interface Demand {
  weight: number;
  volume: number;
}

interface State {
  skuLoads?: number;
  groupLoads?: number;
  remaining: number[];
  counts: number[];
  loads: { container: ContainerResult; optionIndex: number }[];
  cost: number;
  autoQty: number;
}

type Trial = (optionIndex: number, goods: Goods[], fillAuto?: boolean, recovery?: boolean, searchDeadline?: number) => ContainerResult | undefined;

const optionCost = (option: FleetOption) => option.cost ?? 1;
const unitVolume = goodVolume;
const unitWeight = (good: Goods) => toGrams(good.weight);
const capacityVolume = ({ spec }: FleetOption) => spec.l * spec.w * usableHeight(spec);
const cargoCount = (goods: Goods[]) => goods.reduce((sum, good) => sum + toCount(good.qty), 0);
const placedCount = (container?: ContainerResult) => container?.items.reduce((sum, item) => sum + item.count, 0) ?? 0;
const priorityOf = (good: Goods) => good.priority === 1 || good.priority === 3 ? good.priority : 2;

function sumDemand(goods: Goods[]): Demand {
  // Bare cartons are a lower bound even when the actual pallet layout changes by container type.
  return goods.reduce((sum, good) => {
    const count = toCount(good.qty);
    sum.weight += unitWeight(good) * count;
    sum.volume += unitVolume(good) * count;
    return sum;
  }, { weight: 0, volume: 0 });
}

type Stock = { count: number; weight: number; volume: number; cost: number };

function canGoodFitOption(good: Goods, option: FleetOption, gap: number, buildItemsFn: typeof buildItems): boolean {
  const spec = option.spec;
  const candidate = { ...good, qty: 1 };
  if (!candidate.isPallet && !isWedgeGood(candidate)) {
    try {
      candidate.lockedOrientation = resolveOrientationLock(candidate, spec, gap);
    } catch {
      return false;
    }
  }
  const units = buildItemsFn([candidate], { ...spec, gap });
  if (!units.length) return false;
  const unit = units[0];
  if ((Number(unit.weight) || 0) > spec.maxLoad + 0.01) return false;
  const gapSpan = Math.max(0, Number(gap) || 0) * 2;
  const usableL = Math.max(0, spec.l - gapSpan);
  const usableW = Math.max(0, spec.w - gapSpan);
  const usableH = Math.max(0, usableHeight(spec));
  return (wedgeUnit(unit)?.orientations.map((o) => o.dims) ?? orientations(unit)).some(
    ([l, w, h]) => l <= usableL + 0.01 && w <= usableW + 0.01 && h <= usableH + 0.01 && canEnter(spec, l, w, h, unit.isPallet)
  );
}

function remainingStock(options: FleetOption[], usedCounts: number[], allowed?: boolean[]): Stock[] {
  return options.flatMap((option, index) => {
    if (allowed && !allowed[index]) return [];
    const count = option.maxCount - (usedCounts[index] ?? 0);
    return count > 0 ? [{ count, cost: optionCost(option), weight: option.spec.maxLoad, volume: capacityVolume(option) }] : [];
  });
}

function minimumContainers(demand: Demand, stock: Stock[]): number {
  return Math.max(...(["weight", "volume"] as const).map((key) => {
    let remaining = demand[key];
    let containers = 0;
    for (const entry of [...stock].sort((a, b) => b[key] - a[key])) {
      if (remaining <= 0) break;
      if (!(entry[key] > 0)) continue;
      const count = Math.min(entry.count, Math.ceil(remaining / entry[key]));
      remaining -= count * entry[key];
      containers += count;
    }
    return remaining <= 0 ? containers : Infinity;
  }));
}

function estimateRemainingCostLB(
  remainingFixed: Goods[], options: FleetOption[], usedCounts: number[], fleetMaxTotal?: number, fitMap?: Map<number, boolean[]>,
): number {
  const demand = sumDemand(remainingFixed);
  if (!demand.weight && !demand.volume) return 0;
  let allowed: boolean[] | undefined;
  let mandatorySkuCost = 0;
  if (fitMap) {
    allowed = options.map((_, index) => remainingFixed.some((good) => fitMap.get(good.id)?.[index] !== false));
    for (const good of remainingFixed) {
      const fits = fitMap.get(good.id);
      if (!fits) continue;
      let cheapest = Infinity;
      for (let index = 0; index < options.length; index++) {
        if (fits[index] && options[index].maxCount - (usedCounts[index] ?? 0) > 0) {
          cheapest = Math.min(cheapest, optionCost(options[index]));
        }
      }
      if (!Number.isFinite(cheapest)) return Infinity;
      mandatorySkuCost = Math.max(mandatorySkuCost, cheapest);
    }
  }
  const stock = remainingStock(options, usedCounts, allowed);
  const slots = fleetMaxTotal === undefined ? Infinity : fleetMaxTotal - usedCounts.reduce((sum, n) => sum + n, 0);
  const minContainers = minimumContainers(demand, stock);
  if (!Number.isFinite(minContainers) || minContainers > slots) return Infinity;
  const dimensionCost = (key: keyof Demand) => {
    const eligible = stock.filter((entry) => entry[key] > 0);
    // Relax the integer counts. Price a fractional cabinet slot separately so
    // a greedy fill cannot incorrectly prune a larger cabinet within the cap.
    const fill = (slotPrice: number) => {
      let required = demand[key];
      let used = 0;
      let pricedCost = 0;
      const ranked = [...eligible].sort((a, b) => (a.cost + slotPrice) / a[key] - (b.cost + slotPrice) / b[key]);
      for (const entry of ranked) {
        if (required <= 0) break;
        const fraction = Math.min(entry.count, required / entry[key]);
        required -= fraction * entry[key];
        used += fraction;
        pricedCost += fraction * (entry.cost + slotPrice);
      }
      return { used, cost: slotPrice ? pricedCost - slotPrice * slots : pricedCost };
    };
    const baseline = fill(0);
    if (baseline.used <= slots) return baseline.cost;
    let cost = baseline.cost;
    let low = 0;
    let high = Math.max(1, ...eligible.map((entry) => entry.cost));
    for (let step = 0; step < 16; step++, high *= 2) {
      const estimate = fill(high);
      cost = Math.max(cost, estimate.cost);
      if (estimate.used <= slots) break;
      low = high;
    }
    for (let step = 0; step < 16; step++) {
      const mid = (low + high) / 2;
      const estimate = fill(mid);
      cost = Math.max(cost, estimate.cost);
      if (estimate.used > slots) low = mid;
      else high = mid;
    }
    return cost;
  };
  let remainingSlots = minContainers;
  let countCost = 0;
  for (const entry of [...stock].sort((a, b) => a.cost - b.cost)) {
    if (!remainingSlots) break;
    const count = Math.min(entry.count, remainingSlots);
    remainingSlots -= count;
    countCost += count * entry.cost;
  }
  return Math.max(dimensionCost("weight"), dimensionCost("volume"), countCost, mandatorySkuCost);
}

function compareComplete(a: State, b: State): number {
  return a.cost - b.cost || a.loads.length - b.loads.length ||
    (a.skuLoads ?? 0) - (b.skuLoads ?? 0) || (a.groupLoads ?? 0) - (b.groupLoads ?? 0) ||
    (b.loads.at(-1)?.container.loadRate ?? 0) - (a.loads.at(-1)?.container.loadRate ?? 0);
}

function compareProgress(a: State, b: State, fixed: Goods[]): number {
  const differences = [0, 0, 0];
  fixed.forEach((good, index) => { differences[priorityOf(good) - 1] += a.remaining[index] - b.remaining[index]; });
  return differences[0] || differences[1] || differences[2] || Number(b.autoQty > 0) - Number(a.autoQty > 0) || compareComplete(a, b);
}

function remainingGoods(fixed: Goods[], state: State): Goods[] {
  return fixed.flatMap((good, index) => state.remaining[index] ? [{ ...good, qty: state.remaining[index] }] : []);
}

function selectBeam(candidates: { state: State; projectedCost: number }[], fixed: Goods[], width: number): State[] {
  candidates.sort((a, b) => a.projectedCost === b.projectedCost ? compareProgress(a.state, b.state, fixed) : a.projectedCost - b.projectedCost);
  const distinct = new Map<string, State>();
  for (const { state } of candidates) {
    const key = `${state.remaining.join(",")}|${state.counts.join(",")}|${state.autoQty}`;
    if (!distinct.has(key)) distinct.set(key, state);
  }
  const ranked = [...distinct.values()];
  if (ranked.length <= width) return ranked;
  const selected = new Set([ranked[0], ranked.reduce((best, state) => compareProgress(state, best, fixed) < 0 ? state : best)]);
  const starts = new Set([...selected].map((state) => state.loads[0].optionIndex));
  for (const state of ranked) {
    if (selected.size >= width) break;
    const first = state.loads[0].optionIndex;
    if (starts.has(first)) continue;
    starts.add(first);
    selected.add(state);
  }
  for (const state of ranked) {
    if (selected.size >= width) break;
    selected.add(state);
  }
  return [...selected];
}

const byVolume = (a: Goods, b: Goods) => unitVolume(b) - unitVolume(a);
const byDensity = (a: Goods, b: Goods) => unitWeight(b) / unitVolume(b) - unitWeight(a) / unitVolume(a);

function cargoVariants(goods: Goods[], option: FleetOption, large: boolean): Goods[][] {
  if (large || goods.length < 2) return [goods];
  const ranked = [...goods].sort((a, b) => priorityOf(a) - priorityOf(b) || toCount(b.qty) - toCount(a.qty) || -byVolume(a, b));
  const volumes = [...goods].sort(byVolume);
  const primary = new Set([ranked[0], volumes.at(-1)!, volumes[0], ...ranked]);
  const variants = [goods, ...[...primary].slice(0, 3).map((good) => [good])];
  const dense = [...goods].sort(byDensity);
  const heavy = dense[0];
  const light = dense.filter((good) => good !== heavy && byDensity(heavy, good) < 0 &&
    unitWeight(heavy) / unitVolume(heavy) >= 2 * unitWeight(good) / unitVolume(good)).sort(byVolume)[0];
  if (!light || !unitWeight(heavy)) return variants;
  const heavyCounts = new Set([0.75, 0.55].map((fraction) =>
    Math.min(toCount(heavy.qty), Math.max(1, Math.floor(option.spec.maxLoad * fraction / unitWeight(heavy))))));
  for (const qty of heavyCounts) variants.push([{ ...heavy, qty }, light]);
  return variants;
}

function addLoad(state: State, index: number, container: ContainerResult, options: FleetOption[], fixed: Goods[], auto?: Goods): State {
  const placed = new Map<number, number>();
  for (const item of container.items) placed.set(item.refId, (placed.get(item.refId) ?? 0) + item.count);
  const counts = [...state.counts];
  counts[index]++;
  return {
    remaining: fixed.map((good, i) => state.remaining[i] - (placed.get(good.id) ?? 0)),
    counts,
    loads: [...state.loads, { container, optionIndex: index }],
    ...(container.spec.keepSkuTogether && { skuLoads: (state.skuLoads ?? 0) + placed.size }),
    ...(container.spec.strictGroups && { groupLoads: (state.groupLoads ?? 0) + new Set(container.items.map(factoryKey)).size }),
    cost: state.cost + optionCost(options[index]),
    autoQty: auto ? placed.get(auto.id) ?? state.autoQty : 0,
  };
}

function partitionCargo(
  units: PackedItem[], combination: number[], options: FleetOption[], order: number, hasTime: () => boolean, autoId?: number,
  whole?: ReadonlySet<number>,
): Map<number, number>[] {
  const bins = combination.map((index) => ({ option: options[index], weight: 0, volume: 0, quantities: new Map<number, number>() }));
  // Construct groups in descending unit weight, density or volume, and choose the
  // bin with the lowest projected joint weight/volume utilization for each unit.
  type Batch = Pick<PackedItem, "refId" | "count" | "weight"> & { volume: number };
  const batches = new Map<number, Batch>();
  const separate: Batch[] = [];
  for (const item of units) {
    const { refId, count, weight } = item;
    const volume = itemVolume(item);
    if (!whole?.has(item.refId)) {
      separate.push({ refId, count, weight, volume });
      continue;
    }
    const batch = batches.get(item.refId);
    if (batch) {
      batch.count += item.count;
      batch.weight += item.weight;
      batch.volume += volume;
    } else {
      batches.set(refId, { refId, count, weight, volume });
    }
  }
  const sorted = [...batches.values(), ...separate].sort([
    (a: Batch, b: Batch) => b.weight - a.weight,
    (a: Batch, b: Batch) => b.weight / b.volume - a.weight / a.volume,
    (a: Batch, b: Batch) => b.volume - a.volume,
  ][order]);
  for (let index = 0; index < sorted.length; index++) {
    if (!(index & 255) && !hasTime()) return [];
    const item = sorted[index];
    const { weight, volume } = item;
    const score = (bin: (typeof bins)[number]) => {
      const load = (bin.weight + weight) / bin.option.spec.maxLoad;
      const space = (bin.volume + volume) / capacityVolume(bin.option);
      return Math.max(load, space) + 0.25 * (load + space);
    };
    const bin = item.refId === autoId ? bins.at(-1)! : bins.reduce((best, candidate) => score(candidate) < score(best) ? candidate : best);
    bin.weight += weight;
    bin.volume += volume;
    bin.quantities.set(item.refId, (bin.quantities.get(item.refId) ?? 0) + item.count);
  }
  return bins.map((bin) => bin.quantities);
}

function consolidateFleet(
  complete: State, options: FleetOption[], goods: Goods[], tryLoad: Trial, hasTime: () => boolean, auto?: Goods,
  whole?: ReadonlySet<number>,
  onTail?: (tailSize: number, best: State) => void,
): State {
  let best = complete;
  const ranked = options.map((_, index) => index).sort((a, b) => optionCost(options[a]) - optionCost(options[b]));
  const tailSizes = [1, 2, 3, 4];
  if (complete.loads.length > 4 && complete.loads.length <= 6) tailSizes.push(complete.loads.length);
  for (let pass = 0; pass < complete.loads.length && best.loads.length >= 2 && hasTime(); pass++) {
    const before = best;
    for (const tailSize of tailSizes) {
      if (tailSize > best.loads.length || !hasTime()) continue;
      onTail?.(tailSize, best);
      const prefix = best.loads.slice(0, best.loads.length - tailSize);
      const removed = best.loads.slice(prefix.length);
      const prefixCounts = options.map(() => 0);
      for (const load of prefix) prefixCounts[load.optionIndex]++;
      const oldCost = removed.reduce((total, load) => total + optionCost(options[load.optionIndex]), 0);
      const units = removed.flatMap(({ container }) => container.items);
      const quantities = new Map<number, number>();
      for (const item of units) quantities.set(item.refId, (quantities.get(item.refId) ?? 0) + item.count);
      const cargoFor = (counts: Map<number, number>) => goods.flatMap((good) => {
        const qty = counts.get(good.id);
        return qty ? [{ ...good, qty }] : [];
      });
      const cargo = cargoFor(quantities);
      const demand = sumDemand(cargo);
      const maxSize = tailSize <= 4 ? Math.max(1, tailSize - 1) : 3;
      const replace = (combination: number[], counts: number[], cost: number): boolean => {
        if (!hasTime()) return false;
        if (combination.reduce((sum, index) => sum + options[index].spec.maxLoad, 0) < demand.weight ||
          combination.reduce((sum, index) => sum + capacityVolume(options[index]), 0) < demand.volume) return false;
        for (let order = 0; order < (combination.length === 1 ? 1 : 3) && hasTime(); order++) {
          const groups = combination.length === 1 ? [cargo] : partitionCargo(units, combination, options, order, hasTime, auto?.id, whole).map(cargoFor);
          const loads = [...prefix];
          for (const [i, group] of groups.entries()) {
            if (!group.length) break;
            const container = tryLoad(combination[i], group);
            if (!container || placedCount(container) !== cargoCount(group)) break;
            loads.push({ container, optionIndex: combination[i] });
          }
          if (loads.length !== prefix.length + combination.length) continue;
          const candidate = { ...best, loads, counts: [...counts], cost: best.cost - oldCost + cost };
          if (whole) candidate.skuLoads = loads.reduce((n, l) => n + new Set(l.container.items.map(i => i.refId)).size, 0);
          if (best.groupLoads) candidate.groupLoads = loads.reduce((n, l) => n + new Set(l.container.items.map(factoryKey)).size, 0);
          if (compareComplete(candidate, best) < 0) {
            best = candidate;
            return true;
          }
        }
        return false;
      };
      const enumerate = (target: number, combination: number[], counts: number[], cost: number, start: number): boolean => {
        if (!hasTime() || cost > oldCost + COST_EPS) return false;
        if (combination.length === target) return replace(combination, counts, cost);
        for (let i = start; i < ranked.length; i++) {
          const index = ranked[i];
          const option = options[index];
          if (counts[index] >= option.maxCount || (tailSize === 1 && optionCost(option) >= oldCost - COST_EPS)) continue;
          counts[index]++;
          combination.push(index);
          const improved = enumerate(target, combination, counts, cost + optionCost(option), i);
          combination.pop();
          counts[index]--;
          if (improved) return true;
        }
        return false;
      };
      for (let size = 1; size <= maxSize; size++) {
        if (enumerate(size, [], [...prefixCounts], 0, 0)) break;
      }
    }
    if (before === best) break;
  }
  return best;
}

/** An unsuccessful trial is not proof of overflow. Only upper bounds may
 * authorize a split. For a fixed box pose the axis grid bound is exact. */
function singleSkuBound(good: Goods, option: FleetOption, gap: number, build: typeof buildItems) {
  const { spec } = option;
  const length = spec.l - 2 * gap;
  const width = spec.w - 2 * gap;
  const height = usableHeight(spec);
  const weight = unitWeight(good);
  const bound = Math.min(weight ? Math.floor(spec.maxLoad / weight) : Infinity,
    Math.floor(length * width * height / unitVolume(good) + 1e-8));
  if (!bound || isWedgeGood(good) || good.isPallet) return bound;
  if (!canGoodFitOption(good, option, gap, build)) return 0;
  const sample = build([{ ...good, qty: 1 }], { ...spec, gap })[0];
  const poses = orientations(sample).filter(([l, w, h]) => l <= length && w <= width && h <= height && canEnter(spec, l, w, h));
  if (!poses.length) return 0;
  // Expand every footprint by the clearance on one side. At a fixed
  // height all such rectangles are disjoint. Integrate over the height.
  const area = (length + gap) * (width + gap);
  const minArea = Math.min(...poses.map(([l, w]) => (l + gap) * (w + gap)));
  const minH = Math.min(...poses.map(p => p[2]));
  let layers = Math.floor(height / minH);
  if (good.doNotStack) layers = 1;
  if (good.maxLayers) layers = Math.min(layers, good.maxLayers);
  const floor = poses.length === 1
    ? Math.floor((length + gap) / (poses[0][0] + gap)) * Math.floor((width + gap) / (poses[0][1] + gap))
    : Math.floor(area / minArea + 1e-8);
  return Math.min(bound, floor * layers);
}

/** Generate alternative whole-SKU combinations for one cabinet. The next
 * beam round reallocates the complement, including one-for-many swaps. */
function batchVariants(goods: Goods[], option: FleetOption, whole: ReadonlySet<number>, strict: boolean): Goods[][] {
  const bySize = [...goods].sort((a, b) => unitVolume(b) * toCount(b.qty) - unitVolume(a) * toCount(a.qty));
  const variants = [goods];
  const seen = new Set([goods.map(g => g.id).join(",")]);
  const add = (batch: Goods[]) => {
    const key = batch.map(g => g.id).join(",");
    if (!batch.length || seen.has(key)) return;
    seen.add(key);
    variants.push(batch);
  };
  const size = capacityVolume(option);
  const fits = (weight: number, volume: number) => weight <= option.spec.maxLoad && volume <= size;
  for (const first of bySize.slice(0, 12)) {
    const rest = bySize.filter(g => g !== first);
    if (strict && first.group) rest.sort((a, b) => Number(b.group === first.group) - Number(a.group === first.group));
    const batch: Goods[] = [];
    let volume = 0, weight = 0;
    for (const good of [first, ...rest]) {
      const qty = toCount(good.qty);
      const v = qty * unitVolume(good), w = qty * unitWeight(good);
      if (whole.has(good.id) && !fits(weight + w, volume + v)) continue;
      batch.push(good);
      volume += v;
      weight += w;
    }
    add(batch);
    if (strict && first.group) add(goods.filter(g => g.group === first.group));
    add([first]);
    if (goods.length <= 8) add(rest);
  }
  if (goods.length <= 7) {
    for (let mask = (1 << goods.length) - 2; mask > 0; mask--) {
      const set = goods.filter((_, i) => mask & (1 << i));
      const { weight, volume } = sumDemand(set);
      if (fits(weight, volume)) add(set);
    }
  }
  return variants;
}

export function solveFleet(
  job: PackingJob, options: FleetOption[], fixed: Goods[], auto: Goods | undefined,
  engine: { buildItems: typeof buildItems; pack: typeof pack; calculateAutoQuantity: typeof calculateAutoQuantity },
  progress?: ReturnType<typeof createPackingProgress>,
): PackingResult {
  const previousDeadline = getPackingDeadline();
  const startedAt = Date.now();
  const budget = Math.min(20000, Math.max(100, Number(job.timeBudgetMs) || DEFAULT_FLEET_TIME_BUDGET_MS));
  const deadline = startedAt + budget;
  // Reserve time for a constructive recovery before the client worker watchdog.
  const recoveryDeadline = startedAt + 28_000;
  let exhausted = false;
  const hasTime = (until = deadline) => {
    const now = Date.now();
    if (now >= deadline) exhausted = true;
    return now < until;
  };
  const totalUnits = cargoCount(fixed);
  const large = totalUnits > 600;
  const mixedShapes = fixed.length > 1 && fixed.some(isWedgeGood);
  const keepWhole = options.some(option => option.spec.keepSkuTogether);
  const strict = options.some(option => option.spec.strictGroups);
  const whole = new Set<number>();
  const confirmed = new Set<number>();
  const initial: State = { remaining: fixed.map((good) => toCount(good.qty)), counts: options.map(() => 0), loads: [], cost: 0, autoQty: 0 };
  const types = options.map((_, index) => index).filter((index) => options[index].maxCount > 0);
  const minimumLoads = keepWhole || strict ? minimumContainers(sumDemand(fixed), remainingStock(options, [])) : 0;
  const factories = new Map<string, Goods[]>();
  if (strict) {
    for (const good of fixed) {
      const key = factoryKey({ refId: good.id, group: good.group });
      const batch = factories.get(key) ?? [];
      batch.push(good);
      factories.set(key, batch);
    }
  }
  let bestComplete: State | undefined;
  let bestPartial = initial;
  let trials = 0;
  let round = 0;
  let reportingSearch = false;
  const hasExplicitCosts = options.some((option) => option.cost !== undefined);
  const costComplete = options.every((option) => option.cost !== undefined);
  const metrics = (best = bestComplete): NonNullable<PackingProgress["metrics"]> => {
    const state = best ?? bestPartial;
    return {
      trials, hasExplicitCosts, bestContainers: best?.loads.length, bestCost: costComplete ? best?.cost : undefined,
      // Automatic cargo has no target quantity until a feasible load is found.
      totalUnits: totalUnits + state.autoQty,
      placedUnits: totalUnits - state.remaining.reduce((sum, qty) => sum + qty, 0) + state.autoQty,
    };
  };
  const resultDetail = (best: State) => costComplete
    ? progress!.text("fleetCost", { count: best.loads.length, cost: best.cost })
    : progress!.text("containerCount", { count: best.loads.length });
  const reportSearch = () => {
    if (progress?.shouldUpdate()) {
      progress.update("search", progress.text("searchRound", { round, trials }), null, 0, metrics());
    }
  };
  const isComplete = (state: State) => !state.remaining.some(Boolean) && (!auto || state.autoQty > 0);
  // With equal rates a minimum-count fleet also meets the cost lower bound.
  const equalRates = types.every(i => optionCost(options[i]) === optionCost(options[types[0]]));
  const reachedMinimum = () => (keepWhole || strict) && !auto && equalRates && bestComplete &&
    bestComplete.loads.length === minimumLoads && (!keepWhole || bestComplete.skuLoads === fixed.length) &&
    (!strict || bestComplete.groupLoads === factories.size);
  const canOpen = (state: State, index: number) => state.counts[index] < options[index].maxCount &&
    (job.fleetMaxTotal === undefined || state.loads.length < job.fleetMaxTotal);
  const consider = (state: State) => {
    if (isComplete(state)) {
      if (!bestComplete || compareComplete(state, bestComplete) < 0) bestComplete = state;
    } else if (compareProgress(state, bestPartial, fixed) < 0) bestPartial = state;
  };
  const orders = [job.order, ...TRIAL_ORDERS.filter((order) => order !== job.order)];
  const trialMemo = new Map<string, ContainerResult | null>();
  const uniformPlans = new WeakMap<ContainerResult, Pick<PackingResult, "_plans" | "_planSel">>();
  const compatible = (goods: Goods[], option: FleetOption) => goods.flatMap((good) => {
    if (good.isPallet || isWedgeGood(good)) return [{ ...good }];
    try {
      return [{ ...good, lockedOrientation: resolveOrientationLock(good, option.spec, job.gap) }];
    } catch (error) {
      // The explicit lock is valid for the SKU but this cabinet's door can reject it.
      const locked = manualOrientationLock(good);
      if (!locked || canEnter(option.spec, ...locked)) throw error;
      return [];
    }
  });
  const trial: Trial = (index, goods, fillAuto = false, recovery = false, searchDeadline = deadline) => {
    const option = options[index];
    const key = `${index}|${fillAuto}|${goods.map((good) => `${good.id}:${good.qty}`).join(",")}`;
    const cached = trialMemo.get(key);
    if (cached !== undefined && (!recovery || cached)) return cached ?? undefined;
    if (progress) {
      trials++;
      if (reportingSearch) reportSearch();
    }
    const trialDeadline = recovery ? recoveryDeadline : Math.min(searchDeadline, Date.now() + TRIAL_BUDGET_MS);
    setPackingDeadline(trialDeadline);
    let timedOut = false;
    const attempt = <T,>(run: () => T): T | undefined => {
      try {
        return run();
      } catch (error) {
        const code = (error as { code?: string }).code;
        if (code === "INVALID_PACKING_LAYOUT") return undefined;
        if (code !== "PACKING_TIMEOUT") throw error;
        timedOut = exhausted = true;
        return undefined;
      }
    };
    const selection = job.explicitPlanSelection ? "explicit" : job.palletCartonRules ? "default" : undefined;
    const packBest = (selected: Goods[], autoQuantity = false) => {
      const units = attempt(() => engine.buildItems(selected, { ...option.spec, gap: job.gap }));
      if (!units?.length) return undefined;
      let best: ContainerResult | undefined;
      let bestAccess = false;
      // A tempting rooftop slot can disconnect the rest of a factory's load.
      // Retry with separate floor zones before changing the packing direction.
      const strategies = orders.map(order => ({ order, separateFloors: false }));
      if (strict && !option.spec.sameSkuStackOnly && hasMultipleFactories(selected)) {
        strategies.splice(1, 0, { order: job.order, separateFloors: true });
      }
      for (const [i, { order, separateFloors }] of strategies.entries()) {
        // In recovery a failed first door path must not discard an unused cabinet.
        if (i > 0 && ((recovery && best) || timedOut || Date.now() >= trialDeadline)) break;
        if (i > 0 && units.length > 400 && !separateFloors && !recovery) break;
        // pack finalizes every nonempty container through the independent physical validator.
        const trialSelection = autoQuantity && selection === "default" ? "autoQuantity" : selection;
        const result = attempt(() => engine.pack(units, option.spec, job.gap, order, true, trialSelection, separateFloors));
        if (result?.budgetExhausted) timedOut = exhausted = true;
        if (!result || (autoQuantity && result.unplaced.length)) continue;
        const candidate = result.containers[0];
        if (!candidate?.items.length) continue;
        const plan = result._plans?.[result._planSel ?? 0];
        const verified = strict || keepWhole ? Boolean(attempt(() => loaderSequence(candidate.items, candidate.spec))) :
          !trialSelection || (plan?.orderLoadable ?? plan?.loadable ?? Boolean(attempt(() => loaderSequence(candidate.items, candidate.spec))));
        if ((strict || keepWhole || trialSelection === "autoQuantity") && !verified) continue;
        if (placedCount(candidate) > placedCount(best) || (placedCount(candidate) === placedCount(best) &&
          (verified !== bestAccess ? verified : candidate.loadRate > (best?.loadRate ?? 0)))) {
          best = candidate;
          bestAccess = verified;
          if (options.length === 1 && result?._plans?.length && (!(keepWhole || strict) || job.goods.length === 1)) {
            uniformPlans.set(candidate, { _plans: result._plans, _planSel: result._planSel });
          }
        }
        if (!result.unplaced.length && verified) break;
      }
      return best;
    };
    const selected = compatible(goods, option);
    let best = packBest(selected);
    if (fillAuto && auto && !timedOut && (!best || placedCount(best) === cargoCount(goods))) {
      const autoGood = compatible([auto], option)[0];
      if (autoGood) {
        const withAuto = [...(best ? selected : []), autoGood];
        const estimate = attempt(() => engine.calculateAutoQuantity(autoGood, option.spec, job.gap, job.order, withAuto, false, selection));
        if (estimate && estimate.qty > 0) {
          autoGood.qty = estimate.qty;
          const loaded = packBest(withAuto, true);
          if (loaded && placedCount(loaded) === cargoCount(withAuto)) best = loaded;
        }
      }
    }
    if (!timedOut && !recovery) {
      if (trialMemo.size >= 128) trialMemo.delete(trialMemo.keys().next().value!);
      trialMemo.set(key, best ?? null);
    }
    return best;
  };

  // Retry from scratch after rejecting partial batches. Removing them from
  // a placed layout could leave unsupported cartons or invalidate a route.
  const requested = new Map(fixed.map(g => [g.id, toCount(g.qty)]));
  const tryLoad: Trial = (index, goods, fillAuto, recovery, until) => {
    if (!keepWhole) return trial(index, goods, fillAuto, recovery, until);
    let selected = goods.filter(g => !whole.has(g.id) || g.qty === requested.get(g.id));
    while (selected.length || (fillAuto && !goods.length)) {
      const load = trial(index, selected, fillAuto, recovery, until);
      if (!load) return;
      const counts = new Map<number, number>();
      for (const item of load.items) counts.set(item.refId, (counts.get(item.refId) ?? 0) + item.count);
      const retry = selected.filter(g => !whole.has(g.id) || !counts.has(g.id) || counts.get(g.id) === requested.get(g.id));
      if (retry.length === selected.length) return load;
      selected = retry;
    }
  };

  try {
    // For grouped cartons, first try a full allocation across the actual fleet.
    // This trial never splits a SKU or a factory. Other searches remain available
    // if the geometry, rate, handling rules or time limit rule it out.
    if (strict && !auto && minimumLoads >= (job.loadPlan ? 1 : 2) && minimumLoads <= factories.size &&
      minimumLoads <= (job.fleetMaxTotal ?? Infinity) && totalUnits <= MAX_PACKING_ITEMS &&
      !job.uniformOrientation && fixed.every(g => !g.isPallet && !isWedgeGood(g) && !manualOrientationLock(g))) {
      setPackingDeadline(Math.min(deadline, startedAt + (job.spec.manualGroupOrder ? 1200 : 500)));
      try {
        const units = engine.buildItems(fixed, { ...options[types[0]].spec, gap: job.gap });
        const plan = sectionFleet(options, minimumLoads, job.gap, units, options[types[0]].spec.groupOrder ?? [...factories.keys()]);
        if (plan) {
          let state = initial;
          for (const { index, container } of plan) state = addLoad(state, index, container, options, fixed);
          if (isComplete(state)) consider(state);
        }
      } catch (error) {
        if ((error as { code?: string }).code !== "PACKING_TIMEOUT") throw error;
      } finally {
        setPackingDeadline(previousDeadline);
      }
    }
    if (keepWhole && !reachedMinimum() && types.length && job.fleetMaxTotal !== 0) {
      for (const good of fixed) {
        setPackingDeadline(previousDeadline);
        const possible = types.filter(i => singleSkuBound(good, options[i], job.gap, engine.buildItems) >= toCount(good.qty));
        if (!possible.length) continue;
        whole.add(good.id);
        for (const index of possible) {
          if (!hasTime()) break;
          if (placedCount(trial(index, [good])) === good.qty) {
            confirmed.add(good.id);
            break;
          }
        }
      }
    }
    progress?.finish("prepare", progress.text("cargoSummary", { skus: job.goods.length, units: totalUnits }), 0, metrics());

    // Try all remaining SKUs first, advancing the incumbent after each validated cabinet.
    const baselineTypes = large ? [...types].sort((a, b) => capacityVolume(options[b]) - capacityVolume(options[a])) : types;
    let checkedTypes = 0;
    if (baselineTypes.length && job.fleetMaxTotal !== 0) {
      progress?.start("baseline", progress.text("baselineTrial", {
        type: options[baselineTypes[0]].spec.name, current: 1, total: baselineTypes.length,
      }), 0, 0, metrics());
    } else {
      progress?.skip("baseline", progress.text("noAvailableTypes"), metrics());
    }
    for (const [position, index] of baselineTypes.entries()) {
      if (reachedMinimum()) break;
      let state = initial;
      let attempted = false;
      const remainingTypes = baselineTypes.length - position - 1;
      const baselineDeadline = deadline - Math.min(500, budget / (baselineTypes.length + 1)) * remainingTypes;
      // When every factory can have its own cabinet at the volume/weight
      // lower bound, try that allocation before an expensive mixed trial.
      if (!auto && factories.size > 1 && factories.size === minimumLoads &&
        minimumLoads <= Math.min(options[index].maxCount, job.fleetMaxTotal ?? Infinity)) {
        let grouped = initial;
        for (const batch of factories.values()) {
          if (!hasTime(baselineDeadline)) break;
          attempted = true;
          const load = tryLoad(index, batch, false, false, baselineDeadline);
          if (!load || placedCount(load) !== cargoCount(batch)) break;
          grouped = addLoad(grouped, index, load, options, fixed);
          consider(grouped);
        }
        if (isComplete(grouped)) state = grouped;
      }
      while (!isComplete(state) && canOpen(state, index) && hasTime(baselineDeadline)) {
        if (progress && !attempted && position > 0) {
          progress.update("baseline", progress.text("baselineTrial", {
            type: options[index].spec.name, current: position + 1, total: baselineTypes.length,
          }), checkedTypes / baselineTypes.length, 0, metrics());
        }
        attempted = true;
        const goods = remainingGoods(fixed, state);
        const availableCabinets = Math.min(options[index].maxCount - state.counts[index], (job.fleetMaxTotal ?? Infinity) - state.loads.length);
        let load: ContainerResult | undefined;
        if (mixedShapes && !keepWhole && !strict && goods.length > 1 && availableCabinets > 1) {
          const share = Math.min(availableCabinets, Math.max(2, Math.ceil(sumDemand(goods).volume / capacityVolume(options[index]))));
          const portion = goods.map((good) => ({ ...good, qty: Math.ceil(toCount(good.qty) / share) }));
          load = tryLoad(index, portion, false, false, baselineDeadline);
        }
        if (!load) load = tryLoad(index, goods, Boolean(auto && !state.autoQty && !goods.length), false, baselineDeadline);
        if (!load) break;
        if (auto && !state.autoQty && goods.length && placedCount(load) === cargoCount(goods) && hasTime()) {
          const withAuto = tryLoad(index, goods, true, false, baselineDeadline);
          if (withAuto && placedCount(withAuto) > placedCount(load)) load = withAuto;
        }
        state = addLoad(state, index, load, options, fixed, auto);
        consider(state);
      }
      // A same-type baseline can stop with stock of another type still unused.
      // Extend it before spending the remaining time on first-cabinet variants.
      if (strict && !auto && state.loads.length && !isComplete(state)) {
        for (const other of baselineTypes) {
          if (other === index) continue;
          while (!isComplete(state) && canOpen(state, other) && hasTime(baselineDeadline)) {
            const load = tryLoad(other, remainingGoods(fixed, state), false, false, baselineDeadline);
            if (!load) break;
            state = addLoad(state, other, load, options, fixed);
            consider(state);
          }
        }
      }
      if (progress && attempted) {
        checkedTypes++;
        progress.update("baseline", progress.text("baselineTrial", {
          type: options[index].spec.name, current: position + 1, total: baselineTypes.length,
        }), checkedTypes / baselineTypes.length, 0, metrics());
      }
    }
    if (progress && baselineTypes.length && job.fleetMaxTotal !== 0) {
      progress.finish("baseline", bestComplete ? resultDetail(bestComplete) : progress.text(checkedTypes ? "noCompletePlan" : "budgetReached"), 0, metrics());
    }

    progress?.start("search", progress.text("checkingFit"), null, 0, metrics());
    setPackingDeadline(previousDeadline);
    const fitMap = new Map<number, boolean[]>(
      fixed.map((good) => [good.id, options.map((option) => canGoodFitOption(good, option, job.gap, engine.buildItems))])
    );
    reportingSearch = !!progress;
    let beam = [initial];
    while (beam.length && !reachedMinimum() && hasTime()) {
      if (progress) {
        round++;
        if (round === 1) {
          progress.update("search", progress.text("searchRound", { round, trials }), null, 0, metrics());
        } else reportSearch();
      }
      const next: { state: State; projectedCost: number }[] = [];
      for (const state of beam) {
        const goods = remainingGoods(fixed, state);
        const bound = estimateRemainingCostLB(goods, options, state.counts, job.fleetMaxTotal, fitMap);
        if (bestComplete && state.cost + bound > bestComplete.cost + COST_EPS) continue;
        const candidates: State[] = [];
        const available = types.filter((index) => canOpen(state, index));
        for (const index of available) {
          const option = options[index];
          if (!hasTime()) break;
          if (bestComplete && state.cost + optionCost(option) > bestComplete.cost + COST_EPS) continue;
          if (mixedShapes && !keepWhole && !strict && bestComplete && state.cost + optionCost(option) >= bestComplete.cost - COST_EPS &&
            state.loads.length + 1 >= bestComplete.loads.length) continue;
          const variants = keepWhole || strict ? batchVariants(goods, option, whole, strict) : cargoVariants(goods, option, large);
          for (const variant of variants) {
            if (!hasTime()) break;
            const load = tryLoad(index, variant);
            if (load) candidates.push(addLoad(state, index, load, options, fixed, auto));
            if ((keepWhole || strict) && load && placedCount(load) === cargoCount(goods)) break;
          }
        }
        // Reserve automatic cargo for the last cabinet and open an auto-only cabinet
        // only after every available type has failed to make fixed-cargo progress.
        if (auto && !state.autoQty) {
          if (!candidates.length) {
            for (const index of available) {
              if (!hasTime()) break;
              const load = tryLoad(index, [], true);
              if (load) candidates.push(addLoad(state, index, load, options, fixed, auto));
            }
          } else {
            const count = cargoCount(goods);
            for (const candidate of [...candidates]) {
              if (candidate.remaining.some(Boolean) || !hasTime()) continue;
              const index = candidate.loads.at(-1)!.optionIndex;
              const load = tryLoad(index, goods, true);
              if (load && placedCount(load) > count) candidates.push(addLoad(state, index, load, options, fixed, auto));
            }
          }
        }
        for (const candidate of candidates) {
          consider(candidate);
          if (isComplete(candidate)) continue;
          const projectedCost = candidate.cost + estimateRemainingCostLB(remainingGoods(fixed, candidate), options, candidate.counts, job.fleetMaxTotal, fitMap);
          if (!bestComplete || projectedCost <= bestComplete.cost + COST_EPS) next.push({ state: candidate, projectedCost });
        }
      }
      beam = selectBeam(next, fixed, keepWhole ? 12 : large ? 2 : 6);
    }
    reportingSearch = false;
    if (progress) {
      if (reachedMinimum()) progress.finish("search", progress.text("lowerBound"), 0, metrics());
      else if (round) progress.finish("search", progress.text("searchSummary", { round, trials }), 0, metrics());
      else progress.finish("search", progress.text("budgetReached"), 0, metrics());
    }

    if (exhausted && !bestComplete) {
      let state = bestPartial;
      const initialLoads = state.loads.length;
      let recovering = false;
      const recoveryDetail = () => progress!.text("recoveryUnits", {
        count: state.loads.length - initialLoads, units: state.remaining.reduce((sum, qty) => sum + qty, 0),
      });
      while (!isComplete(state) && Date.now() < recoveryDeadline) {
        if (progress && !recovering) {
          recovering = true;
          progress.start("recovery", recoveryDetail(), null, 0, metrics());
        } else if (progress?.shouldUpdate()) {
          progress.update("recovery", recoveryDetail(), null, 0, metrics());
        }
        const goods = remainingGoods(fixed, state);
        const demand = sumDemand(goods);
        const efficiency = (index: number) => {
          const option = options[index];
          return Math.min(demand.weight > 0 ? option.spec.maxLoad / demand.weight : Infinity,
            demand.volume > 0 ? capacityVolume(option) / demand.volume : Infinity) / Math.max(COST_EPS, optionCost(option));
        };
        const available = types.filter((index) => canOpen(state, index)).sort((a, b) => efficiency(b) - efficiency(a) || optionCost(options[a]) - optionCost(options[b]));
        let next: State | undefined;
        for (const index of available) {
          const load = tryLoad(index, goods, Boolean(auto && !state.autoQty && !goods.length), true);
          if (!load) continue;
          next = addLoad(state, index, load, options, fixed, auto);
          if (auto && !state.autoQty && !next.remaining.some(Boolean)) {
            const withAuto = tryLoad(index, goods, true, true);
            if (withAuto && placedCount(withAuto) > placedCount(load)) next = addLoad(state, index, withAuto, options, fixed, auto);
          }
          break;
        }
        if (!next && auto && !state.autoQty && goods.length) {
          for (const index of available) {
            const load = tryLoad(index, [], true, true);
            if (load) {
              next = addLoad(state, index, load, options, fixed, auto);
              break;
            }
          }
        }
        if (!next) break;
        state = next;
        consider(state);
      }
      if (recovering) progress?.finish("recovery", recoveryDetail(), 0, metrics());
    }

    const placeableFixed = fixed.filter((good) => options.some((_, index) => options[index].maxCount > 0 && fitMap.get(good.id)?.[index]));
    const demand = sumDemand(placeableFixed);
    const allowedAll = options.map((_, index) => placeableFixed.some((good) => fitMap.get(good.id)?.[index]));
    const stock = remainingStock(options, [], allowedAll);
    const referenceTypes = types.length ? types : options.map((_, index) => index);
    const minCost = estimateRemainingCostLB(placeableFixed, options, [], job.fleetMaxTotal, fitMap);
    const relaxed = referenceTypes.map((index) => ({ ...options[index], maxCount: Number.MAX_SAFE_INTEGER }));
    const relaxedFitMap = new Map<number, boolean[]>(
      placeableFixed.map((good) => [good.id, referenceTypes.map((index) => Boolean(fitMap.get(good.id)?.[index]))])
    );
    const relaxedAllowed = referenceTypes.map((index) => allowedAll[index]);
    const relaxedMinContainers = minimumContainers(demand, remainingStock(relaxed, [], relaxedAllowed));
    const minContainers = minimumContainers(demand, stock);
    const referenceCost = Number.isFinite(minCost) ? minCost : estimateRemainingCostLB(placeableFixed, relaxed, [], undefined, relaxedFitMap);
    const benchmark = {
      minContainers: Number.isFinite(minContainers) ? minContainers : Number.isFinite(relaxedMinContainers) ? relaxedMinContainers : 0,
      minCost: Number.isFinite(referenceCost) ? referenceCost : 0,
      hasExplicitCosts, costComplete,
    };
    const canImprove = bestComplete && !reachedMinimum() &&
      (bestComplete.cost > benchmark.minCost + COST_EPS || bestComplete.loads.length > benchmark.minContainers);
    if (bestComplete && bestComplete.loads.length >= 2 && canImprove && hasTime()) {
      const before = bestComplete;
      let consolidating = false;
      bestComplete = consolidateFleet(bestComplete, options, auto ? [...fixed, auto] : fixed, tryLoad, hasTime, auto,
        keepWhole ? whole : undefined,
        progress && ((count, best) => {
          if (!consolidating) {
            consolidating = true;
            progress.start("consolidate", progress.text("tailTrial", { count }), null, 0, metrics(best));
          } else if (progress.shouldUpdate()) {
            progress.update("consolidate", progress.text("tailTrial", { count }), null, 0, metrics(best));
          }
        }));
      if (consolidating) {
        progress?.finish("consolidate", bestComplete === before ? progress.text("noCompression") : resultDetail(bestComplete), 0, metrics());
      } else {
        progress?.skip("consolidate", progress.text("budgetReached"), metrics());
      }
    } else if (progress) {
      const reason = !bestComplete ? "noCompletePlan" : bestComplete.loads.length < 2 ? "noCompressionNeeded" :
        canImprove ? "budgetReached" : "lowerBound";
      progress.skip("consolidate", progress.text(reason), metrics());
    }
    const winner = bestComplete ?? bestPartial;
    // Convert the chosen residual quantities outside trial deadlines.
    setPackingDeadline(previousDeadline);
    progress?.start("validate", progress.text("checkingResult"), null, 0, metrics());
    const unplaced: UnplacedItem[] = [];
    const leftovers = remainingGoods(fixed, winner);
    if (auto && !winner.autoQty) leftovers.push({ ...auto, qty: 1 });
    for (const good of leftovers) {
      const fallback = { ...good, lockedOrientation: manualOrientationLock(good) };
      const specs = good.isPallet ? [...types.map((index) => options[index].spec), job.spec] : [job.spec];
      let units: ReturnType<typeof buildItems> = [];
      for (const spec of specs) {
        units = engine.buildItems([{ ...fallback }], spec);
        if (units.length) break;
      }
      units = units.flatMap(unpackUnplacedWedge);
      const diagnosis = diagnoseFleetUnplaced({ item: units[0] ?? null, good, options, counts: winner.counts,
        fleetMaxTotal: job.fleetMaxTotal, assigned: !!job.loadPlan, gap: job.gap, exhausted, lang: job.lang });
      if (whole.has(good.id)) {
        diagnosis.reason += " " + translate(job.lang, confirmed.has(good.id) ? "results.wholeBatch" : "results.unknownBatch");
      } else if (strict) diagnosis.reason += " " + translate(job.lang, "results.groupLimit");
      if (units.length) unplaced.push(...units.map((item) => ({ ...item, ...diagnosis })));
      else unplaced.push({ refId: good.id, name: good.name, count: toCount(good.qty), weight: unitWeight(good) * toCount(good.qty), ...diagnosis });
    }
    const loads = [...winner.loads];
    if (job.spec.manualGroupOrder) {
      const stages = new Map(job.spec.groupOrder?.map((key, i) => [key, i]));
      const firstStage = (load: State["loads"][number]) => stages.get(factoryKey(load.container.items[0])) ?? Infinity;
      loads.sort((a, b) => firstStage(a) - firstStage(b));
    }
    const containers = loads.map(({ container, optionIndex }, index) => {
      const cost = options[optionIndex].cost;
      return { ...container, index, ...(cost === undefined ? {} : { fleetUnitCost: cost }) };
    });
    const warnings = containers.flatMap((container) => container.warnings);
    const t = (key: string, vars?: Record<string, string | number>) => translate(job.lang, key, vars);
    const groupContainers = new Map<string, number[]>();
    for (const container of containers) {
      const groups = new Set(container.items.map((item) => item.group.trim()).filter(Boolean));
      for (const group of groups) {
        const indices = groupContainers.get(group) ?? [];
        indices.push(container.index + 1);
        groupContainers.set(group, indices);
      }
    }
    for (const [group, indices] of groupContainers) {
      if (indices.length > 1) {
        warnings.push(t("results.fleetGroupSplit", { group, containers: indices.map((n) => t("results.containerNumber", { n })).join(job.lang === "en" ? ", " : "、") }));
      }
    }
    if (benchmark.hasExplicitCosts && !benchmark.costComplete) warnings.push(t("setup.fleetCostPartialWarn"));
    if (unplaced.length) warnings.push(t("results.fleetCargoUnplaced"));
    if (exhausted) warnings.push(t("results.fleetBudgetLimit"));
    const result: PackingResult = {
      containers, unplaced, warnings, spec: job.spec, gap: job.gap,
      ...(options.length === 1 && winner.loads.length > 0 && winner.loads.every(({ container }) => uniformPlans.has(container))
        ? uniformPlans.get(winner.loads[0].container) : undefined),
      interiorVol: job.spec.l * job.spec.w * job.spec.h, maxLoad: job.spec.maxLoad,
      fleetPlan: options.flatMap((option, i) => winner.counts[i] ? [{ type: option.spec.name, count: winner.counts[i] }] : []),
      fleetCost: winner.cost, fleetBudgetExhausted: exhausted, fleetBenchmark: benchmark,
      autoFilled: auto && winner.autoQty ? { name: auto.name, qty: winner.autoQty } : null,
    };
    progress?.finish("validate", progress.text("containerCount", { count: containers.length }), 1, metrics());
    return result;
  } finally {
    setPackingDeadline(previousDeadline);
  }
}
