import { MAX_PACKING_ITEMS, PACKING_EPS } from "./constants";
import { loaderSequence } from "./loadingGuideRoute";
import type { Dims } from "./orientation";
import type { ContainerSpec, PackedItem } from "./types";
import { usableHeight } from "./units";
import { checkPackingTime, recomputeContainer, revalidateContainer, syncSideTop } from "./validate";

/** Compact grids use wall clearance once and inter-box clearance at each step. */
export interface LayerRegion {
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

export interface LayerPlan {
  regions: LayerRegion[];
  total: number;
  perLayer: number;
  layers: number;
  layerCounts: number[];
  doorAdjusted?: boolean;
}

interface FloorPlan {
  height: number;
  regions: LayerRegion[];
  total: number;
  top: boolean;
}

const MAX_LAYERS = 64;
const MAX_COMBINATIONS = 20000;
const MAX_TRIALS = 24;
const cache = new Map<string, LayerPlan[]>();
const loadingAccess = new WeakMap<LayerPlan, boolean>();

/** Load limit expressed in whole units, with the same tolerance as final validation. */
export function unitWeightLimit(weight: number, maxLoad: number): number {
  return weight > 0 ? Math.max(0, Math.floor((maxLoad + 1e-6) / weight)) : Infinity;
}

function trimRegions(regions: LayerRegion[], remove: number, gap: number): LayerRegion[] {
  if (remove <= 0) return regions;
  const kept: LayerRegion[] = [];
  for (let end = regions.length; end > 0;) {
    checkPackingTime();
    let start = end - 1;
    while (start > 0 && regions[start - 1].oz === regions[end - 1].oz) start--;
    const layer = regions.slice(start, end);
    const total = layer.reduce((sum, region) => sum + region.n, 0);
    if (remove >= total) {
      remove -= total;
      end = start;
      continue;
    }

    // Only the final retained layer can be partial. Remove its columns from
    // the inner end, using row position to break ties across regions.
    const columns = layer.flatMap((region) => Array.from({ length: region.nx }, (_, col) => {
      if (!(col & 255)) checkPackingTime();
      return { region, x: region.ox + col * (region.uL + gap) };
    })).sort((a, b) => a.x - b.x || a.region.oy - b.region.oy);
    for (const [index, { region, x }] of columns.entries()) {
      if (!(index & 255)) checkPackingTime();
      const rowsRemoved = Math.min(remove, region.ny);
      remove -= rowsRemoved;
      if (rowsRemoved === region.ny) continue;
      const ny = region.ny - rowsRemoved;
      const oy = region.oy + rowsRemoved * (region.uW + gap);
      const previous = kept.at(-1);
      if (previous && previous.uL === region.uL && previous.uW === region.uW && previous.oy === oy && previous.ny === ny &&
        Math.abs(previous.ox + previous.nx * (region.uL + gap) - x) < 1e-6) {
        previous.nx++;
        previous.n += ny;
      } else kept.push({ ...region, ox: x, oy, nx: 1, ny, n: ny });
    }
    return [...regions.slice(0, start), ...kept];
  }
  return kept;
}

export function floorPlan(spec: Pick<ContainerSpec, "l" | "w">, gap: number, poses: Dims[], top: boolean): FloorPlan {
  const length = spec.l - 2 * gap;
  const width = spec.w - 2 * gap;
  const fit = (space: number, unit: number) => Math.max(0, Math.floor((space + gap + 1e-9) / (unit + gap)));
  let best: LayerRegion[] = [];
  let bestCount = 0;
  for (const [uL, uW, uH] of poses) {
    checkPackingTime();
    const nx = fit(length, uL), ny = fit(width, uW);
    for (const axis of ["x", "y"] as const) {
      const limit = Math.min(axis === "x" ? nx : ny, MAX_PACKING_ITEMS);
      for (let strips = 0; strips <= limit; strips++) {
        if (!(strips & 255)) checkPackingTime();
        const mainX = axis === "x" ? strips : nx;
        const mainY = axis === "y" ? strips : ny;
        const mainCount = mainX * mainY;
        const offset = strips * ((axis === "x" ? uL : uW) + gap);
        for (const [tailL, tailW] of poses) {
          const tailX = fit(length - (axis === "x" ? offset : 0), tailL);
          const tailY = fit(width - (axis === "y" ? offset : 0), tailW);
          const count = mainCount + tailX * tailY;
          if (count <= bestCount || count > MAX_PACKING_ITEMS) continue;
          const regions: LayerRegion[] = [];
          if (mainCount) regions.push({ ox: gap, oy: gap, oz: 0, uL, uW, uH, nx: mainX, ny: mainY, nz: 1, n: mainCount, top });
          if (tailX * tailY) regions.push({ ox: gap + (axis === "x" ? offset : 0), oy: gap + (axis === "y" ? offset : 0),
            oz: 0, uL: tailL, uW: tailW, uH, nx: tailX, ny: tailY, nz: 1, n: tailX * tailY, top });
          best = regions;
          bestCount = count;
        }
      }
    }
  }
  return { height: poses[0][2], regions: best, total: bestCount, top };
}

export function layerOrders(indices: number[]): number[][] {
  if (indices.length <= 1) return [indices];
  return indices.flatMap((index) => layerOrders(indices.filter((other) => other !== index)).map((rest) => [index, ...rest]));
}

function layerItems(regions: LayerRegion[], gap: number, sample: PackedItem, candidates: Dims[]): PackedItem[] {
  const items: PackedItem[] = [];
  for (const region of regions) {
    for (let row = 0; row < region.ny; row++) {
      for (let col = 0; col < region.nx; col++) {
        if (!(items.length & 255)) checkPackingTime();
        items.push(syncSideTop({ ...sample, allowedOrientations: candidates, x: region.ox + col * (region.uL + gap),
          y: region.oy + row * (region.uW + gap), z: region.oz, L: region.uL, W: region.uW, H: region.uH }));
      }
    }
  }
  return items;
}

/** Verify a menu candidate after the same longitudinal balancing used for its final placement. */
export function canLoadLayerPlan(plan: LayerPlan, spec: ContainerSpec, gap: number, sample: PackedItem, candidates: Dims[]): boolean {
  checkPackingTime();
  const cached = loadingAccess.get(plan);
  if (cached !== undefined) return cached;
  const container = { index: 0, items: layerItems(plan.regions, gap, sample, candidates), spec,
    loadRate: 0, usedVol: 0, usedWeight: 0, warnings: [] };
  recomputeContainer(container, spec, gap, spec.l * spec.w * spec.h, spec.maxLoad, true, true);
  const loadable = loaderSequence(container.items, spec) !== null;
  loadingAccess.set(plan, loadable);
  return loadable;
}

function describeLayers(regions: LayerRegion[]): LayerPlan {
  const counts = new Map<number, number>();
  for (const region of regions) counts.set(region.oz, (counts.get(region.oz) ?? 0) + region.n);
  const layerCounts = [...counts.values()];
  return { regions, total: layerCounts.reduce((sum, n) => sum + n, 0), perLayer: layerCounts[0], layers: counts.size, layerCounts };
}

export function doorColumn(nx: number, start: number, length: number, gap: number, columns = 1) {
  const remaining = Math.max(0, nx - columns);
  return { remaining, removed: nx - remaining, x: start + remaining * (length + gap) };
}

/** Free a lift lane at the threshold. Try turning the last column against either
 * wall before dropping it. Always start with the untrimmed layer so a payload
 * limit doesn't remove cartons from the far end as well. */
function repairDoorEnd(regions: LayerRegion[], spec: ContainerSpec, gap: number, sample: PackedItem,
  candidates: Dims[], minimum: number, limit: number): LayerPlan | undefined {
  const top = regions.at(-1)!;
  const end = (r: LayerRegion) => r.ox + r.nx * (r.uL + gap) - gap;
  const last = regions.filter((r) => r.oz === top.oz).sort((a, b) => end(b) - end(a))[0];
  const shortened = regions.filter((r) => r !== last);
  const { remaining, x } = doorColumn(last.nx, last.ox, last.uL, gap);
  if (remaining) shortened.push({ ...last, nx: remaining, n: remaining * last.ny });
  const trials: LayerRegion[][] = [];
  if (last.uW < last.uL && candidates.some(([l, w, h]) => l === last.uW && w === last.uL && h === last.uH)) {
    const rows = Math.min(last.ny, Math.floor((spec.w - gap) / (last.uL + gap)));
    const right = spec.w - rows * (last.uL + gap);
    if (rows > 0) {
      for (const oy of new Set([right, gap])) {
        trials.push([...shortened, { ...last, ox: x, oy, nx: 1, ny: rows, n: rows, uL: last.uW, uW: last.uL }]);
      }
    }
  }
  trials.push(shortened);
  for (const trial of trials) {
    checkPackingTime();
    const excess = trial.reduce((sum, region) => sum + region.n, 0) - limit;
    const plan = describeLayers(trimRegions(trial, excess, gap));
    if (plan.total <= minimum) continue;
    const items = layerItems(plan.regions, gap, sample, candidates);
    if (!revalidateContainer({ items }, spec, gap).ok) continue;
    if (canLoadLayerPlan(plan, spec, gap, sample, candidates)) {
      plan.doorAdjusted = true;
      return plan;
    }
  }
}

/** Enumerate height allocations using carton counts and physical stack depths. */
export function layerCombinations(floors: { height: number; total: number; top: boolean; depth?: number; limit?: number }[],
  available: number, maxLayers: number, maxKinds = floors.length) {
  const combinations: { counts: number[]; total: number; height: number }[] = [];
  let visited = 0;
  function enumerate(index: number, counts: number[], height: number, layers: number, total: number, kinds: number): void {
    if (++visited > MAX_COMBINATIONS) return;
    if (!(visited & 255)) checkPackingTime();
    if (index === floors.length) {
      if (kinds > 1) combinations.push({ counts, total, height });
      return;
    }
    const floor = floors[index];
    const depth = floor.depth ?? 1;
    const limit = kinds === maxKinds ? 0 : Math.min(Math.floor((available - height + 1e-9) / floor.height),
      Math.floor((maxLayers - layers) / depth),
      Math.floor((MAX_PACKING_ITEMS - total) / floor.total), floor.top ? 1 : floor.limit ?? MAX_LAYERS);
    for (let count = limit; count >= 0 && visited <= MAX_COMBINATIONS; count--) {
      enumerate(index + 1, [...counts, count], height + count * floor.height, layers + count * depth,
        total + count * floor.total, kinds + Number(count > 0));
    }
  }
  enumerate(0, [], 0, 0, 0, 0);
  return combinations.sort((a, b) => b.total - a.total || a.height - b.height);
}

/**
 * Bounded, deterministic mixed-height search shared by the capacity display and
 * the grid packer. Counts describe feasible candidates, with no optimality claim.
 * Complete layouts pass the same support/load/door validator used by the engine.
 */
export function layerCombinationPlans(sample: PackedItem, spec: ContainerSpec, gap: number, candidates: Dims[], repair = true): LayerPlan[] {
  checkPackingTime();
  if (sample.isPallet || (sample.shape && sample.shape !== "box") || sample.stackable === false) return [];
  const loadLimit = unitWeightLimit(sample.weight, spec.maxLoad);
  if (loadLimit === 0) return [];
  const heights = [...new Set(candidates.map((pose) => pose[2]))].sort((a, b) => b - a);
  if (heights.length < 2) return [];
  const sideTop = new Set((sample.sideTopDims ?? []).map((pose) => pose.join("|")));
  const key = JSON.stringify([spec.l, spec.w, spec.h, usableHeight(spec), spec.doorW, spec.doorH, spec.maxLoad, gap,
    !!spec.balanceLength, !!spec.zonePacking, repair,
    !!spec.strictStackLayers, !!spec.sameSkuStackOnly, !!spec.noLooseOnPallet, candidates,
    sample.weight, sample.maxLayers || 0, sample.maxTopWeight || 0, [...sideTop]]);
  const cached = cache.get(key);
  if (cached) return cached;
  const floors = heights.flatMap((height) => [false, true].flatMap((top) => {
    const poses = candidates.filter((pose) => pose[2] === height && sideTop.has(pose.join("|")) === top);
    if (!poses.length) return [];
    const floor = floorPlan(spec, gap, poses, top);
    return floor.total ? [floor] : [];
  }));
  // Each physical height has at most one ordinary and one top-only floor.
  // The six orientations therefore yield at most three distinct heights.
  const maxLayers = Math.min(MAX_LAYERS, Number(sample.maxLayers) || MAX_LAYERS);
  const combinations = layerCombinations(floors, usableHeight(spec), maxLayers);
  const plans: LayerPlan[] = [];
  const original = new Map<LayerPlan, LayerRegion[]>();
  let trials = 0;
  for (const combination of combinations) {
    const used = combination.counts.flatMap((count, index) => count ? [index] : []);
    for (const order of layerOrders(used)) {
      checkPackingTime();
      if (++trials > MAX_TRIALS) break;
      if (order.slice(0, -1).some((index) => floors[index].top)) continue;
      const regions: LayerRegion[] = [];
      let z = 0;
      for (const index of order) {
        for (let layer = 0; layer < combination.counts[index]; layer++) {
          checkPackingTime();
          regions.push(...floors[index].regions.map((region) => ({ ...region, oz: z })));
          z += floors[index].height;
        }
      }
      const plan = describeLayers(trimRegions(regions, combination.total - loadLimit, gap));
      const items = layerItems(plan.regions, gap, sample, candidates);
      const validation = revalidateContainer({ items }, spec, gap);
      if (!validation.ok) continue;
      plans.push(plan);
      original.set(plan, regions);
      // One validated order suffices for this combination. Keep a few alternatives.
      break;
    }
    if (trials >= MAX_TRIALS || plans.length >= 3) break;
  }
  plans.sort((a, b) => b.total - a.total || a.regions.length - b.regions.length);
  const largest = plans[0];
  const top = largest?.regions.at(-1);
  if (repair && top && top.oz + top.uH > (spec.doorH || spec.h) + PACKING_EPS &&
    !canLoadLayerPlan(largest, spec, gap, sample, candidates)) {
    const verified = plans.find((plan) => canLoadLayerPlan(plan, spec, gap, sample, candidates));
    const adjusted = repairDoorEnd(original.get(largest)!, spec, gap, sample, candidates, verified?.total ?? 0, largest.total);
    if (adjusted) {
      // Keep the original capacity reference and the simpler verified alternative.
      if (adjusted.total === largest.total) plans[0] = adjusted;
      else {
        const alternative = verified ?? plans[1];
        plans.splice(1, plans.length - 1, adjusted);
        if (alternative) plans.push(alternative);
      }
    }
  }
  if (cache.size >= 128) cache.delete(cache.keys().next().value!);
  cache.set(key, plans);
  return plans;
}
