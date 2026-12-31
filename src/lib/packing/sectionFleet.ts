import { MAX_PACKING_ITEMS } from "./constants";
import { adjacentFactories, factoryKey } from "./factoryZones";
import { loaderSequence } from "./loadingGuideRoute";
import { orientations } from "./orientation";
import { canEnter } from "./tiltLoading";
import type { ContainerResult, ContainerSpec, FleetOption, PackedItem } from "./types";
import { fitCount, usableHeight } from "./units";
import { checkPackingTime, recomputeContainer, revalidateContainer, syncSideTop } from "./validate";

interface Row {
  width: number;
  height: number;
  count: number;
}

interface Section {
  length: number;
  capacity: number;
  rows: Row[];
}

function layerLimit(unit: PackedItem, count: number) {
  if (unit.stackable === false) return 1;
  const byWeight = unit.maxTopWeight && unit.weight ? 1 + Math.floor(unit.maxTopWeight / unit.weight) : count;
  return Math.min(count, unit.maxLayers || count, byWeight);
}

// Keep the longitudinal dimension fixed across a section. The two transverse
// poses can share a stack, with the wider supporting row underneath.
function sections(unit: PackedItem, count: number, spec: ContainerSpec, gap: number, height = usableHeight(spec)) {
  const byLength = new Map<number, Row[]>();
  for (const [l, w, h] of orientations(unit)) {
    const across = fitCount(spec.w, w, gap);
    if (!across || l > spec.l - 2 * gap || h > height || !canEnter(spec, l, w, h)) continue;
    const rows = byLength.get(l) ?? [];
    rows.push({ width: w, height: h, count: across });
    byLength.set(l, rows);
  }
  const choices: Section[] = [];
  const limit = layerLimit(unit, count);
  for (const [length, poses] of byLength) {
    const [base, top] = poses.sort((a, b) => b.width * b.count - a.width * a.count);
    const layers = Math.min(limit, Math.floor(height / base.height));
    let best = { lower: layers, upper: 0, capacity: layers * base.count };
    if (top) {
      for (let lower = 0; lower <= layers; lower++) {
        const upper = Math.min(limit - lower, Math.floor((height - lower * base.height) / top.height));
        const capacity = lower * base.count + upper * top.count;
        if (capacity > best.capacity) best = { lower, upper, capacity };
      }
    }
    choices.push({ length, capacity: best.capacity, rows: [...Array(best.lower).fill(base), ...Array(best.upper).fill(top)] });
  }
  return choices;
}

// Minimize the length for the ordered quantity, not the number of identical
// cartons that would fit if this SKU occupied the entire container.
function shortestRun(unit: PackedItem, count: number, spec: ContainerSpec, gap: number) {
  const choices = sections(unit, count, spec, gap);
  if (!choices.length) return;
  const length = new Array<number>(count + 1).fill(Infinity);
  const last: Section[] = [];
  length[0] = 0;
  for (let n = 1; n <= count; n++) {
    for (const section of choices) {
      const cost = section.length + gap + length[Math.max(0, n - section.capacity)];
      if (cost < length[n]) {
        length[n] = cost;
        last[n] = section;
      }
    }
  }
  if (length[count] + gap > spec.l) return;
  const run: Section[] = [];
  for (let n = count; n > 0; n -= last[n].capacity) run.push(last[n]);
  return arrangeSections(unit, count, run, spec, gap);
}

function arrangeSections(unit: PackedItem, count: number, run: Section[], spec: ContainerSpec, gap: number) {
  const allowedOrientations = orientations(unit);
  const items: PackedItem[] = [];
  let x = 0;
  for (const section of run) {
    let z = 0;
    for (const row of section.rows) {
      for (let k = 0; k < row.count && items.length < count; k++) {
        items.push(syncSideTop({ ...unit, allowedOrientations, x, y: gap + k * (row.width + gap), z,
          L: section.length, W: row.width, H: row.height, loadAbove: 0 }));
      }
      z += row.height;
    }
    x += section.length + gap;
  }
  return { unit, items, length: x,
    high: items.some(i => i.z + i.H > spec.doorH), priority: unit.priority };
}

type Run = NonNullable<ReturnType<typeof shortestRun>>;

// A section is filled from y=gap, bottom up. Its last row may leave a
// second, lower shelf exposed. Join matching faces on consecutive sections.
function shelves(run: Run, gap: number, boundaryOnly: boolean) {
  const faces: { end: number; depth: number; y: number; width: number; z: number }[] = [];
  const byProfile = new Map<string, typeof faces[number]>();
  let end = -1, covered = gap;
  for (let i = run.items.length - 1; i >= 0; i--) {
    const item = run.items[i];
    if (item.x + item.L !== end) {
      end = item.x + item.L;
      covered = gap;
    }
    const z = item.z + item.H;
    const right = item.y + item.W;
    if (right <= covered) continue;
    if (item.stackable !== false) {
      const key = [covered, right, z].join("/");
      const next = byProfile.get(key);
      if (next && next.end - next.depth === end + gap) {
        next.depth += item.L + gap;
      } else if (!boundaryOnly || end === run.length - gap) {
        const face = { end, depth: item.L, y: covered, width: right - covered, z };
        faces.push(face);
        byProfile.set(key, face);
      }
    }
    covered = right + gap;
  }
  return faces;
}

// Try complete layers first, spreading the load over the supporting face.
// On a factory boundary the upper row must touch the next floor section.
function stackOn(base: Run, source: Run, spec: ContainerSpec, gap: number, boundary: boolean) {
  if (source.items.some(item => item.refId !== source.unit.refId) ||
      base.items.some(item => item.refId !== base.unit.refId)) return;
  const faces = shelves(base, gap, boundary);
  const choices = [];
  for (const [L, W, H] of orientations(source.unit)) {
    if (!canEnter(spec, L, W, H)) continue;
    const box = syncSideTop({ ...source.items[0], L, W, H });
    for (const face of faces) {
      const across = Math.floor((face.width + gap) / (W + gap));
      const deep = Math.floor((face.depth + gap) / (L + gap));
      const layers = Math.min(Math.floor((usableHeight(spec) - face.z) / H),
        box.stackable === false ? 1 : box.maxLayers || Infinity);
      const capacity = Math.min(source.items.length, across * deep * layers);
      if (capacity > 0) choices.push({ box, face, across, deep, capacity });
    }
  }
  choices.sort((a, b) => b.capacity - a.capacity || b.across * b.deep - a.across * a.deep);
  for (const { box, face, across, deep, capacity } of choices.slice(0, 16)) {
    checkPackingTime();
    const remaining = source.items.length - capacity;
    const tail = remaining ? shortestRun(source.unit, remaining, spec, gap) : undefined;
    if (remaining && (!tail || tail.length >= source.length)) return;
    const upper = Array.from({ length: capacity }, (_, i) => ({ ...box,
      x: face.end - box.L - (Math.floor(i / across) % deep) * (box.L + gap),
      y: face.y + (i % across) * (box.W + gap),
      z: face.z + Math.floor(i / (across * deep)) * box.H,
    }));
    const items = [...base.items, ...upper];
    const shifted = items.map(item => ({ ...item, x: item.x + gap }));
    if (!revalidateContainer({ items: shifted }, spec, gap).ok) continue;
    return { base: { ...base, items }, tail };
  }
}

// A narrow SKU can occupy the strip beside several consecutive sections,
// including sections whose roof already carries a different SKU.
function fillSideLane(runs: Run[], spec: ContainerSpec, gap: number) {
  const result = [...runs];
  for (const source of runs) {
    const index = result.indexOf(source);
    if (index < 0 || source.items.some(i => i.refId !== source.unit.refId)) continue;
    let saved = 0;
    let best: { at: number; base: Run; tail?: Run } | undefined;
    for (const [at, base] of result.entries()) {
      checkPackingTime();
      if (base === source || base.priority !== source.priority) continue;
      const y = base.items.reduce((edge, i) => Math.max(edge, i.y + i.W + gap), gap);
      const width = spec.w - y - gap;
      for (const [L, W, H] of orientations(source.unit)) {
        if (W > width || L + gap > base.length || !canEnter(spec, L, W, H)) continue;
        const box = syncSideTop({ ...source.items[0], L, W, H });
        const deep = Math.floor(base.length / (L + gap));
        const across = Math.floor((width + gap) / (W + gap));
        const layers = Math.min(Math.floor(usableHeight(spec) / H), layerLimit(box, source.items.length));
        const count = Math.min(source.items.length, deep * across * layers);
        if (!count) continue;
        const remaining = source.items.length - count;
        const tail = remaining ? shortestRun(source.unit, remaining, spec, gap) : undefined;
        const saving = source.length - (tail?.length ?? 0);
        if ((remaining && !tail) || saving <= saved) continue;
        const side = Array.from({ length: count }, (_, i) => ({ ...box,
          x: (i % deep) * (L + gap), y: y + (Math.floor(i / deep) % across) * (W + gap),
          z: Math.floor(i / (deep * across)) * H,
        }));
        const items = [...base.items, ...side];
        if (!revalidateContainer({ items: items.map(i => ({ ...i, x: i.x + gap })) }, spec, gap).ok) continue;
        best = { at, base: { ...base, items }, tail };
        saved = saving;
      }
    }
    if (!best) continue;
    result[best.at] = best.base;
    if (best.tail) result[index] = best.tail;
    else result.splice(index, 1);
  }
  return result;
}

function compactFactory(runs: Run[], spec: ContainerSpec, gap: number) {
  const result = [...runs];
  for (const source of [...runs].sort((a, b) => a.length - b.length)) {
    checkPackingTime();
    const index = result.indexOf(source);
    if (index < 0) continue;
    for (const base of result) {
      if (base === source || base.priority > source.priority) continue;
      const move = stackOn(base, source, spec, gap, false);
      if (!move) continue;
      result[result.indexOf(base)] = move.base;
      if (move.tail) result[index] = move.tail;
      else result.splice(index, 1);
      break;
    }
  }
  return result;
}

function joinFactories(groups: Map<number, Run[]>, spec: ContainerSpec, gap: number, order: string[], stack: boolean) {
  const runs: Run[] = [];
  let previous = -1;
  for (const [position, batch] of [...groups].sort(([a], [b]) => a - b)) {
    const base = runs.at(-1);
    let next = batch;
    if (stack && base && adjacentFactories(order, order[previous], order[position])) {
      let saved = 0;
      for (const [i, source] of batch.entries()) {
        if (source.priority !== batch[0].priority) break;
        if (source.length <= saved) continue;
        const move = stackOn(base, source, spec, gap, true);
        if (!move) continue;
        const saving = source.length - (move.tail?.length ?? 0);
        if (saving <= saved) continue;
        saved = saving;
        runs[runs.length - 1] = move.base;
        next = [...batch];
        if (move.tail) next[i] = move.tail;
        else next.splice(i, 1);
      }
    }
    runs.push(...next);
    previous = position;
  }
  return runs;
}

interface Slot {
  index: number;
  weight: number;
  groups: Map<number, Run[]>;
  runs: Run[];
}

function validateRuns(runs: Run[], spec: ContainerSpec, gap: number) {
  let x = gap;
  const items: PackedItem[] = [];
  for (const run of runs) {
    for (const item of run.items) items.push({ ...item, x: item.x + x });
    x += run.length;
  }
  const container: ContainerResult = { index: 0, spec, items, usedVol: 0, usedWeight: 0, loadRate: 0, warnings: [] };
  try {
    recomputeContainer(container, spec, gap, spec.l * spec.w * spec.h, spec.maxLoad, true);
  } catch (err) {
    if ((err as { code?: string }).code === "INVALID_PACKING_LAYOUT") return;
    throw err;
  }
  if (loaderSequence(container.items, spec)) return container;
}

// A prescribed final factory can put a tall stack right at the door. Try
// shorter sections at the end of that SKU to leave a low final row for lifting.
function materialize(slot: Slot, spec: ContainerSpec, gap: number) {
  const result = validateRuns(slot.runs, spec, gap);
  const last = slot.runs.at(-1)!;
  if (result || !spec.manualGroupOrder || !last.high || last.items.some(i => i.refId !== last.unit.refId)) return result;
  const prefix = slot.runs.slice(0, -1);
  const available = spec.l - gap - runLength(prefix);
  const choices = sections(last.unit, last.items.length, spec, gap);
  const doorRows = sections(last.unit, last.items.length, spec, gap, Math.min(spec.doorH, usableHeight(spec)));
  const starts = [...new Set(last.items.map(i => i.x))].reverse().slice(0, 8);
  const alternatives: Run[] = [];
  for (const start of starts) {
    const fixed = last.items.filter(i => i.x < start);
    const count = last.items.length - fixed.length;
    // A low door row can have a different depth from the dense rows ahead of it.
    // Reserve its capacity first so the inner rows can still be filled completely.
    for (const section of choices) {
      for (const end of [section, ...doorRows]) {
        if (end !== section && count <= end.capacity) continue;
        const inner = Math.max(0, Math.ceil((count - end.capacity) / section.capacity));
        if (inner * section.capacity >= count) continue;
        const length = start + inner * (section.length + gap) + end.length + gap;
        if (length > available) continue;
        checkPackingTime();
        const run = [...Array<Section>(inner).fill(section), end];
        const tail = arrangeSections(last.unit, count, run, spec, gap);
        if (tail.items.some(i => i.z + i.H > spec.doorH && start + i.x + 2 * i.L > available + gap)) continue;
        alternatives.push({ ...last, length, items: [...fixed, ...tail.items.map(i => ({ ...i, x: start + i.x }))] });
      }
    }
  }
  for (const run of alternatives.sort((a, b) => a.length - b.length)) {
    checkPackingTime();
    const candidate = validateRuns([...prefix, run], spec, gap);
    if (candidate) return candidate;
  }
}

/** A bounded constructive trial for mixed fleets. Assign whole factories to
 * the largest available slots before spending the search budget on SKU swaps. */
export function sectionFleet(options: FleetOption[], count: number, gap: number, units: PackedItem[],
  groupOrder: string[]) {
  if (count < 1 || count > groupOrder.length || groupOrder.length > 64 || units.length > MAX_PACKING_ITEMS) return;
  const slots: Slot[] = [];
  const ranked = options.map((option, index) => ({ ...option, index }))
    .sort((a, b) => b.spec.l * b.spec.w * usableHeight(b.spec) - a.spec.l * a.spec.w * usableHeight(a.spec));
  for (const option of ranked) {
    for (let i = 0; i < option.maxCount && slots.length < count; i++) {
      slots.push({ index: option.index, weight: 0, groups: new Map(), runs: [] });
    }
  }
  if (slots.length !== count) return;
  const bySku = new Map<number, PackedItem[]>();
  for (const unit of units) {
    const batch = bySku.get(unit.refId) ?? [];
    batch.push(unit);
    bySku.set(unit.refId, batch);
  }
  const batches = [...bySku.values()];
  const types = new Set(slots.map(slot => slot.index));
  // A shared route includes stops belonging to other containers. Preserve stage
  // numbers for stacking checks when skipping those stops in a single load.
  const present = new Set(batches.map(batch => factoryKey(batch[0])));
  const groups = groupOrder.map((key, position) => {
    const batch = batches.filter(items => factoryKey(items[0]) === key);
    const layouts = new Map<number, Run[]>();
    const weight = batch.reduce((sum, items) => sum + items.length * items[0].weight, 0);
    for (const index of types) {
      checkPackingTime();
      const spec = options[index].spec;
      const runs: Run[] = [];
      for (const items of batch) {
        const run = shortestRun(items[0], items.length, spec, gap);
        if (!run) break;
        runs.push(run);
      }
      if (!runs.length || runs.length !== batch.length || weight > spec.maxLoad) continue;
      runs.sort((a, b) => a.priority - b.priority || Number(b.high) - Number(a.high));
      layouts.set(index, runs);
    }
    return { position, layouts, weight, size: Math.max(...[...layouts.values()].map(runLength)) };
  }).filter(group => count > 1 || present.has(groupOrder[group.position]));
  if (!groups.length || groups.some(group => !group.layouts.size)) return;
  groups.sort((a, b) => a.layouts.size - b.layouts.size || b.size - a.size);
  let best: { index: number; container: ContainerResult }[] | undefined;
  let bestLength = Infinity;
  let nodes = 0;
  const joined = new Map<string, Run[]>();
  function assign(depth: number, stack: boolean): void {
    if (++nodes > 3000 || groups.length - depth < slots.filter(s => !s.groups.size).length) return;
    checkPackingTime();
    if (depth === groups.length) {
      const total = slots.reduce((sum, slot) => sum + runLength(slot.runs), 0);
      if (total >= bestLength) return;
      const result = [];
      for (const slot of slots) {
        const container = materialize(slot, options[slot.index].spec, gap);
        if (!container) return;
        result.push({ index: slot.index, container });
      }
      const actual = result.reduce((sum, { container }) => sum + gap + Math.max(...container.items.map(i => i.x + i.L))
        - Math.min(...container.items.map(i => i.x)), 0);
      if (actual < bestLength) {
        best = result;
        bestLength = actual;
      }
      return;
    }
    const group = groups[depth];
    const empty = new Set<number>();
    for (const slot of slots) {
      const { index } = slot;
      if (!slot.groups.size) {
        if (empty.has(index)) continue;
        empty.add(index);
      }
      const layout = group.layouts.get(index);
      const spec = options[index].spec;
      if (!layout || slot.weight + group.weight > spec.maxLoad) continue;
      slot.groups.set(group.position, layout);
      const previous = slot.runs;
      const key = [index, ...slot.groups.keys()].join("/");
      let runs = joined.get(key);
      if (!runs) {
        runs = joinFactories(slot.groups, spec, gap, groupOrder, stack && !spec.sameSkuStackOnly);
        if (joined.size < 512) joined.set(key, runs);
      }
      if (runLength(runs) + gap <= spec.l) {
        slot.runs = runs;
        slot.weight += group.weight;
        assign(depth + 1, stack);
        slot.weight -= group.weight;
        slot.runs = previous;
      }
      slot.groups.delete(group.position);
      if ((!stack && best) || nodes >= 3000) return;
    }
  }
  // Save a complete fallback before trying shared roofs. Reassign whole
  // factories with their actual compacted lengths, even if the first pass failed.
  assign(0, false);
  if (best && slots.every(slot => options[slot.index].spec.sameSkuStackOnly)) return best;
  try {
    for (const group of groups) {
      for (const [index, layout] of group.layouts) {
        const spec = options[index].spec;
        if (!spec.sameSkuStackOnly) group.layouts.set(index, compactFactory(layout, spec, gap));
      }
    }
    nodes = 0;
    joined.clear();
    assign(0, true);
    // Only fall back to side lanes when complete rows and shared roofs fail.
    // Side-by-side placement is also legal under same-SKU stacking rules.
    if (!best) {
      for (const group of groups) {
        for (const [index, layout] of group.layouts) {
          group.layouts.set(index, fillSideLane(layout, options[index].spec, gap));
        }
      }
      nodes = 0;
      joined.clear();
      assign(0, true);
    }
  } catch (error) {
    if ((error as { code?: string }).code !== "PACKING_TIMEOUT") throw error;
  }
  return best;
}

function runLength(runs: Run[]) {
  return runs.reduce((sum, run) => sum + run.length, 0);
}
