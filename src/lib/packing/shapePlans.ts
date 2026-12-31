import { MAX_PACKING_ITEMS, PACKING_EPS } from "./constants";
import { doorColumn, floorPlan, layerCombinations, layerOrders, unitWeightLimit } from "./layerPlans";
import { fillCandidates } from "./spaceFilling";
import type { ContainerSpec, Goods } from "./types";
import { fitCount, toGrams, usableHeight } from "./units";
import { checkPackingTime } from "./validate";
import { pairStackDepth, type WedgeGridCell as Cell, type WedgeGridPlan as Plan } from "./wedgePacking";

// A cell represents a rectangular array of identical vertical columns. Each
// layer starts at z, so adjacent strips can have different stack heights.
function count(cell: Cell) {
  return cell.nx * cell.ny * (cell.pairs * 2 + cell.singles);
}

function describe(cells: Cell[], limit: number, single: Plan["single"], doorAdjusted = false): Plan {
  const byHeight = new Map<number, number>();
  let remaining = limit;
  for (const cell of cells) {
    for (let level = 0; level < cell.pairs + cell.singles && remaining; level++) {
      const z = (cell.z ?? 0) + level * cell.orientation.dims[2];
      const n = Math.min(remaining, cell.nx * cell.ny * (level < cell.pairs ? 2 : 1));
      byHeight.set(z, (byHeight.get(z) ?? 0) + n);
      remaining -= n;
    }
  }
  const layerCounts = [...byHeight].sort(([a], [b]) => a - b).map(([, n]) => n);
  return { cells, single, total: limit - remaining, paired: cells.some(c => c.pairs > 0),
    code: cells[0].orientation.code, perLayer: layerCounts[0], layers: layerCounts.length, layerCounts, doorAdjusted };
}

/** Repeat verified columns in the two disjoint remainders of a corner grid.
 * The caller owns wall clearance. Only subtract the gap between regions here. */
function fillColumns(columns: Cell[], gap: number, x: number, y: number, length: number, width: number, depth: number): Cell[] {
  if (depth === 0 || length <= 0 || width <= 0) return [];
  let best: Cell | undefined;
  for (const cell of columns) {
    const [l, w] = cell.orientation.dims;
    const nx = fitCount(length + gap, l, gap), ny = fitCount(width + gap, w, gap);
    const trial = { ...cell, nx, ny, x, y };
    if (count(trial) > (best ? count(best) : 0)) best = trial;
  }
  if (!best) return [];
  return [best, ...remainders(best, columns, gap, length, width, depth - 1)];
}

function remainders(cell: Cell, columns: Cell[], gap: number, length: number, width: number, depth: number): Cell[] {
  const usedL = cell.nx * (cell.orientation.dims[0] + gap);
  const usedW = cell.ny * (cell.orientation.dims[1] + gap);
  return [
    ...fillColumns(columns, gap, cell.x + usedL, cell.y, length - usedL, width, depth),
    ...fillColumns(columns, gap, cell.x, cell.y + usedW, usedL - gap, width - usedW, depth),
  ];
}

/** Keep the same pairing, physical stack depth and top-only rules within each strip layout. */
function stripFloors(base: Plan[], spec: ContainerSpec, gap: number, good: Goods) {
  const groups = new Map<string, Cell[]>();
  for (const plan of base) {
    const cell = plan.cells[0];
    const { code, dims, pairOffset } = cell.orientation;
    const key = [code[2], dims[2], pairOffset?.du, pairOffset?.dv, cell.pairs, cell.singles].join("/");
    const group = groups.get(key) ?? [];
    group.push(cell);
    groups.set(key, group);
  }
  return [...groups.values()].map(group => {
    const first = group[0];
    const paired = first.pairs > 0;
    const top = first.orientation.sideTop || (!paired && first.orientation.code[2] === "H" && good.shape !== "l_shaped");
    const floor = floorPlan(spec, gap, group.map(cell => cell.orientation.dims), top);
    const cells = floor.regions.map(region => {
      const template = group.find(c => c.orientation.dims[0] === region.uL && c.orientation.dims[1] === region.uW)!;
      return { ...template, x: region.ox, y: region.oy, nx: region.nx, ny: region.ny };
    });
    return { cells, top, height: floor.height, total: floor.total * (paired ? 2 : 1),
      depth: paired ? pairStackDepth(good.h, good.h2 ?? 0, first.orientation) : 1,
      limit: first.pairs || first.singles };
  }).filter(floor => floor.total > 0);
}

/** Rank strips by the space missing for one carton to clear the header.
 * The final balance shift and the actual swept path are checked by the engine. */
function doorRegions(plan: Plan, singles: Cell[], spec: ContainerSpec, gap: number) {
  const high = plan.cells.filter(cell => {
    const height = cell.orientation.dims[2];
    const single = singles.find(c => c.orientation.code === cell.orientation.code);
    const top = (cell.z ?? 0) + cell.pairs * height + cell.singles * (single?.orientation.dims[2] ?? height);
    return top > spec.doorH + PACKING_EPS;
  });
  const shortfall = (cell: Cell) => {
    const carton = singles.find(c => c.orientation.code === cell.orientation.code) ?? cell;
    const end = cell.x + cell.nx * (cell.orientation.dims[0] + gap) - gap;
    return carton.orientation.dims[0] - (spec.l - end);
  };
  return high.sort((a, b) => shortfall(b) - shortfall(a));
}

/** Shorten the most constrained strips first. Restoring each strip in turn
 * also covers an obstruction away from the nearest end without a power set. */
function endRepairs(plan: Plan, singles: Cell[], spec: ContainerSpec, gap: number, limit: number) {
  const high = doorRegions(plan, singles, spec, gap);
  const trials: Plan[] = [];
  for (let size = 1; size <= high.length; size++) {
    repair(high.slice(0, size));
  }
  for (let i = 0; i < high.length - 1; i++) {
    repair(high.filter(cell => cell !== high[i]));
  }
  if (high.length || !plan.paired) return trials;
  // A mixed upper floor can overhang its supports even below the header.
  // Also release a short end pocket if turning cartons could add a column.
  // Keep these trials independent of the original door-clearance repairs.
  const local = plan.cells.filter(cell => {
    if ((cell.z ?? 0) > 0) return true;
    const [l, w] = cell.orientation.dims;
    const slack = spec.l - cell.x - cell.nx * (l + gap);
    if (slack <= PACKING_EPS) return false;
    const removed = Math.min(2, cell.nx);
    return singles.some(({ orientation }) => {
      const [length, width] = orientation.dims;
      return orientation.code !== cell.orientation.code && width + gap <= cell.ny * (w + gap) &&
        (removed + 1) * (length + gap) <= slack + removed * (l + gap);
    });
  });
  for (const cell of local) repair([cell]);
  if (local.length > 1) repair(local);
  return trials;

  function repair(regions: Cell[]) {
    checkPackingTime();
    for (const columns of [1, 2]) {
      if (regions.every(cell => cell.nx < columns)) break;
      replaceEnds(regions, columns);
    }
  }

  function replaceEnds(regions: Cell[], columns: number) {
    const kept: Cell[] = [], ends: Cell[] = [], turned: Cell[] = [];
    for (const cell of plan.cells) {
      if (!regions.includes(cell)) {
        kept.push(cell);
        continue;
      }
      const [l, w, h] = cell.orientation.dims;
      const { remaining, removed, x } = doorColumn(cell.nx, cell.x, l, gap, columns);
      const paired = !cell.singles;
      const layersBelow = cell.pairs + cell.singles - 1;
      const z = (cell.z ?? 0) + layersBelow * h;
      if (layersBelow) kept.push({ ...cell, pairs: cell.pairs - Number(paired), singles: Math.max(0, cell.singles - 1) });
      if (remaining) kept.push({ ...cell, z, nx: remaining, pairs: Number(paired), singles: Number(!paired) });
      const single = singles.find(c => c.orientation.code === cell.orientation.code);
      if (paired && single) ends.push({ ...single, x, y: cell.y, z, nx: removed, ny: cell.ny, singles: 1 });
      const availableL = spec.l - gap - x;
      const availableW = cell.ny * (w + gap) - gap;
      turned.push(...fillColumns(singles.filter(c => c.orientation.code !== cell.orientation.code &&
        z + c.orientation.dims[2] <= usableHeight(spec) + PACKING_EPS).map(c => ({ ...c, singles: 1, z })),
        gap, x, cell.y, availableL, availableW, 1));
    }
    for (const tail of high.length ? [ends, turned, []] : [turned, []]) {
      const cells = [...kept, ...tail];
      if (cells.length && cells.some(cell => cell.pairs)) trials.push(describe(cells, limit, plan.single, high.length > 0));
    }
  }
}

/** The first plan is the verified leader. Compare up to five distinct layouts,
 * with a bounded number of additional full-container validations for seeds. */
export function* improvedShapePlans(pool: Plan[], base: Plan[], good: Goods, spec: ContainerSpec, gap: number,
  verify: (candidate: Plan) => boolean) {
  const limit = Math.min(MAX_PACKING_ITEMS, unitWeightLimit(toGrams(good.weight), spec.maxLoad));
  const layouts = new Set<string>();
  let extraChecks = 0;
  let incumbent = pool[0].total;
  for (const plan of pool) {
    if (layouts.size >= 5 || incumbent >= limit) break;
    if (plan.loadable === false) continue;
    const unchecked = plan.loadable === undefined;
    if (unchecked && extraChecks >= 12) continue;
    // Ignore variations in the number of trimmed columns of the same strip.
    const structure = JSON.stringify(plan.cells.map(c => [c.orientation.code, c.orientation.dims,
      c.x, c.y, c.z ?? 0, c.ny, c.pairs, c.singles]));
    if (layouts.has(structure)) continue;
    const filled = fillShapePlan(plan, base, spec, gap, verify, incumbent, limit);
    if (unchecked && plan.loadable !== undefined) extraChecks++;
    if (plan.loadable) layouts.add(structure);
    if (filled.total > incumbent) {
      incumbent = filled.total;
      yield filled;
    }
  }
}

/** Keep the verified prefix intact for partial orders. */
function fillShapePlan(plan: Plan, base: Plan[], spec: ContainerSpec, gap: number,
  verify: (candidate: Plan) => boolean, incumbent: number, limit: number): Plan {
  let best = plan;
  let attempts = 0;
  for (let rounds = 4; rounds > 0 && best.total < limit; rounds--) {
    // Maximal spaces only shrink. Even repeating the largest unconstrained
    // block every remaining round must have a chance to beat the incumbent.
    const placements = fillCandidates(best, base, spec, gap);
    placements.sort((a, b) => count(b) - count(a) || b.pairs - a.pairs);
    if (!placements.length || best.total + rounds * count(placements[0]) <= incumbent) break;
    if (best.loadable === undefined && (!verify(best) || !best.loadable)) break;
    const previous = best;
    for (const placement of placements) {
      if (best.total + count(placement) > limit) continue;
      if (++attempts > 12) return best;
      const candidate = describe([...best.cells, placement], limit, best.single, best.doorAdjusted);
      if (verify(candidate) && candidate.loadable) {
        best = candidate;
        break;
      }
    }
    if (best === previous) break;
  }
  return best;
}

/** Generate compact candidates first. The engine expands pairs and validates every retained layout. */
export function shapeCandidates(base: Plan[], good: Goods, spec: ContainerSpec, gap: number) {
  if (!base.length) return [];
  const limit = Math.min(MAX_PACKING_ITEMS, unitWeightLimit(toGrams(good.weight), spec.maxLoad));
  const columns = base.map(p => p.cells[0]);
  const singles = columns.filter(c => !c.pairs);
  const candidates = new Map<string, Plan>();
  function add(plan: Plan) {
    const key = JSON.stringify(plan.cells.map(c => [c.orientation.code, c.orientation.dims, c.x, c.y, c.z ?? 0,
      c.nx, c.ny, c.pairs, c.singles]));
    if (!candidates.has(key)) candidates.set(key, plan);
  }
  for (const plan of base) {
    add(plan);
    const main = plan.cells[0];
    const rest = remainders(main, columns, gap, spec.l - 2 * gap, spec.w - 2 * gap, 3);
    if (rest.length) add(describe([main, ...rest], limit, plan.single));
  }
  const floors = stripFloors(base, spec, gap, good);
  for (const floor of floors) {
    if (floor.cells.length > 1) add(describe(floor.cells, limit, base[0].single));
  }
  // At most three different floor types per stack bounds the permutation cost.
  const combinations = layerCombinations(floors, usableHeight(spec), Math.min(good.maxLayers || 64, 64), 3);
  let trials = 0;
  for (const combo of combinations) {
    checkPackingTime();
    const used = combo.counts.flatMap((n, i) => n ? [i] : []);
    for (const order of layerOrders(used)) {
      if (order.slice(0, -1).some(i => floors[i].top)) continue;
      const cells: Cell[] = [];
      let z = 0;
      for (const i of order) {
        const n = combo.counts[i];
        for (const cell of floors[i].cells) {
          cells.push({ ...cell, z, pairs: cell.pairs ? n : 0, singles: cell.pairs ? 0 : n });
        }
        z += n * floors[i].height;
      }
      add(describe(cells, limit, base[0].single));
      if (++trials >= 32) break;
    }
    if (trials >= 32) break;
  }
  const rank = (a: Plan, b: Plan) => b.total - a.total || Number(b.paired) - Number(a.paired);
  for (const plan of [...candidates.values()].sort(rank).slice(0, 12)) {
    for (const repair of endRepairs(plan, singles, spec, gap, limit)) add(repair);
  }
  return [...candidates.values()].sort(rank);
}
