import { checkPackingTime, packingSupport, SpatialHash, type HashBox, type SupportState } from "./validate";
import { PACKING_EPS } from "./constants";
import type { ContainerSpec, PackedItem, PackingAxis } from "./types";
import { isWedgeItem, sweptPrismsOverlap } from "./wedge";

const EPS = PACKING_EPS;
export interface EntryPath {
  front: number;
  doorY: number;
  doorZ: number;
}
const intersects = (a: HashBox, b: HashBox) =>
  Math.min(a.x + a.L, b.x + b.L) - Math.max(a.x, b.x) > EPS &&
  Math.min(a.y + a.W, b.y + b.W) - Math.max(a.y, b.y) > EPS &&
  Math.min(a.z + a.H, b.z + b.H) - Math.max(a.z, b.z) > EPS;

/**
 * Aligns and lifts at the given front position, then travels to the final spot.
 * The lift is only legal fully inside the door: the door header limits the
 * height of anything that still crosses the opening.
 */
interface InsertionSweep {
  volume: HashBox;
  start: Pick<HashBox, "x" | "y" | "z">;
  axis: PackingAxis;
  from: number;
  to: number;
}

function insertionVolumesAt(item: PackedItem, spec: ContainerSpec, front: number, doorY: number, doorZ: number): InsertionSweep[] {
  return [
    { volume: { x: front, y: doorY, z: doorZ, L: spec.l - front, W: item.W, H: item.H }, start: { x: spec.l, y: doorY, z: doorZ }, axis: "x", from: 0, to: front - spec.l },
    { volume: { x: front, y: doorY, z: doorZ, L: item.L, W: item.W, H: item.H + item.z - doorZ }, start: { x: front, y: doorY, z: doorZ }, axis: "z", from: 0, to: item.z - doorZ },
    { volume: { x: front, y: Math.min(doorY, item.y), z: item.z, L: item.L, W: item.W + Math.abs(doorY - item.y), H: item.H }, start: { x: front, y: doorY, z: item.z }, axis: "y", from: 0, to: item.y - doorY },
    { volume: { x: item.x, y: item.y, z: item.z, L: front + item.L - item.x, W: item.W, H: item.H }, start: { x: front, y: item.y, z: item.z }, axis: "x", from: 0, to: item.x - front },
  ];
}

/**
 * Candidate lift fronts, all fully inside the door: the fully-inside front,
 * plus just inside the far edge of each occupant of the item's lane. The
 * original model lifted only at `spec.l - item.L`, which can sit right above a
 * row that has already been placed and create a false deadlock.
 */
function insertionCandidates(item: PackedItem, spec: ContainerSpec, laneY: number, laneW: number, doorZ: number, hash: SpatialHash): number[] {
  const limit = spec.l - item.L;
  const fronts = new Set<number>([limit, item.x]);
  // Occupants of the lane anywhere between the door height and the lifted top.
  for (const other of hash.query({ ...item, x: 0, L: spec.l, y: laneY, W: laneW, z: doorZ, H: item.z + item.H - doorZ })) fronts.add(other.x + other.L + EPS);
  return [...fronts].filter((front) => front <= limit + EPS && front >= item.x - EPS).sort((a, b) => b - a);
}

/** Picks the lift front with the fewest blockers that can enter later. */
function insertionBlockers(item: PackedItem, spec: ContainerSpec, doorY: number, doorZ: number, hash: SpatialHash,
  next: PackedItem | undefined, supports: Set<PackedItem>, paths?: Map<PackedItem, EntryPath>): Set<PackedItem> | null {
  const query = (sweep: InsertionSweep) => {
    const moving = { ...item, ...sweep.start };
    const shaped = isWedgeItem(item);
    return hash.query(sweep.volume).filter((other) => other !== item && intersects(sweep.volume, other) &&
      (!(shaped || isWedgeItem(other)) || sweptPrismsOverlap(moving, other, sweep.axis, sweep.from, sweep.to)));
  };
  const aligned = Math.abs(doorY - item.y) <= EPS && Math.abs(doorZ - item.z) <= EPS;
  if (aligned) {
    paths?.set(item, { front: spec.l - item.L, doorY, doorZ });
    const blockers = new Set(query({ volume: { ...item, L: (next?.x ?? spec.l) - item.x }, start: item,
      axis: "x", from: 0, to: (next?.x ?? spec.l) - item.x }));
    if (next) blockers.add(next);
    return blockers;
  }
  if (next) {
    // The next carton has the same door pose and can reach the same lane.
    // Follow its approach, then continue straight along the lane from its spot.
    const blockers = new Set(query({ volume: { ...item, L: next.x + next.L - item.x }, start: item,
      axis: "x", from: 0, to: next.x + next.L - item.x }));
    if (![...blockers].some((other) => supports.has(other))) {
      const shared = paths?.get(next);
      if (shared) paths?.set(item, shared);
      return blockers;
    }
  }
  let best: Set<PackedItem> | null = null;
  const laneY = Math.min(doorY, item.y), laneW = item.W + Math.abs(doorY - item.y);
  for (const front of insertionCandidates(item, spec, laneY, laneW, doorZ, hash)) {
    checkPackingTime();
    const volumes = insertionVolumesAt(item, spec, front, doorY, doorZ);
    const blocks = new Set<PackedItem>();
    let blockedByPrerequisite = false;
    for (const sweep of volumes) {
      for (const other of query(sweep)) {
        if (supports.has(other)) {
          blockedByPrerequisite = true;
          break;
        }
        blocks.add(other);
      }
      if (blockedByPrerequisite || (best && blocks.size >= best.size)) break;
    }
    if (!blockedByPrerequisite && (!best || blocks.size < best.size)) {
      best = blocks;
      paths?.set(item, { front, doorY, doorZ });
    }
    if (best?.size === 0) break;
  }
  return best;
}

/** Keep the preferred guide order unless a support or an insertion sweep forces an earlier step. */
export function loaderSequence(items: PackedItem[], spec: ContainerSpec, paths?: Map<PackedItem, EntryPath>): PackedItem[] | null {
  const hash = new SpatialHash(Math.max(250, spec.l / 48, spec.w / 12, spec.h / 12));
  const ranks = new Map(items.map((item, index) => [item, index]));
  const prerequisites = items.map(() => new Set<number>());
  const straightRows = new Map<string, PackedItem[]>();
  const nextInRow = new Map<PackedItem, PackedItem>();
  const doorW = spec.doorW || spec.w, doorH = spec.doorH || spec.h;
  const doorLeft = (spec.w - doorW) / 2;
  const supportState: SupportState = { items, hash, supportLinks: new Map(), hasWedge: items.some(isWedgeItem) };
  for (const [index, item] of items.entries()) {
    if (!(index & 255)) checkPackingTime();
    if (item.W > doorW + EPS || item.H > doorH + EPS) return null;
    hash.insert(item);
    if (!isWedgeItem(item)) {
      const key = `${item.y}/${item.z}/${item.L}/${item.W}/${item.H}`;
      const row = straightRows.get(key);
      if (row) row.push(item);
      else straightRows.set(key, [item]);
    }
  }
  // A sweep can share its door-side section with the next carton in its row.
  // Reusing that carton's dependencies keeps the graph small for dense grids.
  for (const row of straightRows.values()) {
    row.sort((a, b) => a.x - b.x);
    for (let i = 1; i < row.length; i++) {
      if (row[i - 1].x + row[i - 1].L <= row[i].x) nextInRow.set(row[i - 1], row[i]);
    }
  }
  let checks = 0;
  // Check the most constrained positions first. A deadlock at the door can
  // reject a dense load without expanding every corridor deeper in the box.
  const byAccess = [...items].sort((a, b) => b.z + b.H - a.z - a.H || b.x - a.x);
  for (const [i, item] of byAccess.entries()) {
    if (!(i & 255)) checkPackingTime();
    const index = ranks.get(item)!;
    const doorY = Math.max(doorLeft, Math.min(item.y, doorLeft + doorW - item.W));
    const doorZ = Math.min(item.z, Math.max(0, doorH - item.H));
    const supports = new Set(supportState.hasWedge ? packingSupport(supportState, item).supporters.map(({ box }) => box) :
      item.z > EPS ? hash.boxSupports(item) : []);
    for (const support of supports) prerequisites[index].add(ranks.get(support)!);
    const blockers = insertionBlockers(item, spec, doorY, doorZ, hash, nextInRow.get(item), supports, paths);
    if (!blockers) return null;
    for (const other of blockers) {
      if (supports.has(other) || ++checks > 1_000_000) return null;
      const otherIndex = ranks.get(other)!;
      // The cargo that will occupy the swept space must enter later.
      prerequisites[otherIndex].add(index);
    }
  }

  const sequence: PackedItem[] = [];
  const state = new Uint8Array(items.length);
  for (let index = 0; index < items.length; index++) {
    if (state[index]) continue;
    const pending = [{ index, dependencies: [...prerequisites[index]].sort((a, b) => a - b), next: 0 }];
    state[index] = 1;
    while (pending.length) {
      if (!(++checks & 255)) checkPackingTime();
      const frame = pending.at(-1)!;
      const dependency = frame.dependencies[frame.next++];
      if (dependency === undefined) {
        sequence.push(items[frame.index]);
        state[frame.index] = 2;
        pending.pop();
      } else if (state[dependency] === 1) return null;
      else if (state[dependency] === 0) {
        state[dependency] = 1;
        pending.push({ index: dependency, dependencies: [...prerequisites[dependency]].sort((a, b) => a - b), next: 0 });
      }
    }
  }
  return sequence;
}
