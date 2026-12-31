import { PACKING_EPS as EPS } from "./constants";
import type { Goods, PackedItem, PackingResult } from "./types";

type Footprint = Pick<PackedItem, "x" | "y" | "L" | "W">;
type Bounds = Footprint & Pick<PackedItem, "z" | "H">;
type Edge = { y: number; x: number }[];
type Cargo = Pick<PackedItem, "refId" | "group"> | Pick<Goods, "id" | "group">;

export function factoryKey(item: Cargo) {
  const group = item.group?.trim();
  return group ? "group:" + group : "sku:" + ("refId" in item ? item.refId : item.id);
}

export function hasMultipleFactories(goods: readonly Goods[]) {
  const names = new Set<string>();
  for (const good of goods) {
    const name = good.group?.trim();
    if (name) names.add(name);
    if (names.size > 1) return true;
  }
  return false;
}

// Fleet trials can change both the subset of goods and their iteration order.
// Keep the original order, skipping only groups absent from this trial.
export function factoryOrder(items: readonly Cargo[], requested?: readonly string[]) {
  const present = new Set(items.map(factoryKey));
  if (!Array.isArray(requested)) return [...present];
  const order = requested.filter(key => present.delete(key));
  return [...order, ...present];
}

/** Keep the other containers' precedence constraints, including chains through split factories. */
export function mergeContainerOrder(result: PackingResult, goods: Goods[], index: number, order: string[]) {
  const current = factoryOrder(result.containers[index].items);
  const changed = new Set(order);
  if (changed.size !== order.length || current.length !== order.length || current.some(key => !changed.has(key))) return;

  const global = factoryOrder(goods, result.spec.groupOrder ?? result.containers[index].spec.groupOrder);
  let cursor = 0;
  const preferred = global.map(key => changed.has(key) ? order[cursor++] : key);
  const pending = new Map(preferred.map(key => [key, new Set<string>()]));
  for (const [i, container] of result.containers.entries()) {
    const sequence = i === index ? order : factoryOrder(container.items);
    for (let j = 1; j < sequence.length; j++) pending.get(sequence[j])?.add(sequence[j - 1]);
  }
  const merged: string[] = [];
  while (pending.size) {
    const next = preferred.find(key => pending.get(key)?.size === 0);
    if (!next) return;
    merged.push(next);
    pending.delete(next);
    for (const dependencies of pending.values()) dependencies.delete(next);
  }
  return merged;
}

export function followsFactoryOrder(items: readonly PackedItem[], order: readonly string[]) {
  const stages = new Map(order.map((key, i) => [key, i]));
  let last = -1;
  for (const item of items) {
    const stage = stages.get(factoryKey(item));
    if (stage === undefined || stage < last) return false;
    last = stage;
  }
  return true;
}

export function adjacentFactories(order: readonly string[], lower: string, upper: string) {
  const index = order.indexOf(lower);
  return index >= 0 && order[index + 1] === upper && lower.startsWith("group:") && upper.startsWith("group:");
}

// In plan view, stacked boxes overlap. Neighbours must share an edge of
// positive length, with at most the configured clearance between them.
function touches(a: Footprint, b: Footprint, gap: number) {
  const x = Math.min(a.x + a.L, b.x + b.L) - Math.max(a.x, b.x);
  const y = Math.min(a.y + a.W, b.y + b.W) - Math.max(a.y, b.y);
  return (x > EPS && y >= -gap - EPS) || (y > EPS && x >= -gap - EPS);
}

function behindEdge(box: Footprint, edge: Edge) {
  for (let i = 0; i < edge.length; i++) {
    const p = edge[i];
    if (p.y >= box.y + box.W - EPS) break;
    if (p.x > box.x + EPS && (edge[i + 1]?.y ?? Infinity) > box.y + EPS) return true;
  }
  return false;
}

/** Floor space stays partitioned. Only the last group's roof may be used,
 * and the boundary from all older groups still extends up to the ceiling. */
export class FactoryFront {
  private edge: Edge = [];
  private olderEdge: Edge = [];
  private previous: Bounds[] = [];
  private active: Bounds[] = [];
  private key?: string;

  private readonly gap: number;
  private readonly stackingOrder?: readonly string[];
  private readonly fullWidth: boolean;

  constructor(gap: number, stackingOrder?: readonly string[], fullWidth = false) {
    this.gap = gap;
    this.stackingOrder = stackingOrder;
    this.fullWidth = fullWidth;
  }

  begin(key: string) {
    if (key === this.key) return [];
    const order = this.stackingOrder;
    const adjacent = order && this.key !== undefined && adjacentFactories(order, this.key, key);
    this.previous = adjacent ? this.active : [];
    this.olderEdge = this.edge;
    this.key = key;
    // A manual sequence reserves the entire floor behind the outermost
    // carton. Only the preceding factory's roof remains accessible there.
    if (this.fullWidth) {
      const end = this.active.reduce((x, box) => Math.max(x, box.x + box.L + this.gap), this.edge[0]?.x ?? 0);
      this.edge = end ? [{ x: end, y: 0 }] : [];
      this.active = [];
      return this.edge;
    }
    const points = new Set(this.edge.map(p => p.y));
    for (const box of this.active) {
      points.add(Math.max(0, box.y - this.gap));
      points.add(box.y + box.W + this.gap);
    }
    const next: typeof this.edge = [];
    let i = 0;
    let x = 0;
    for (const y of [...points].sort((a, b) => a - b)) {
      while (i < this.edge.length && this.edge[i].y <= y) x = this.edge[i++].x;
      let depth = x;
      for (const box of this.active) {
        if (box.y - this.gap <= y && box.y + box.W + this.gap > y) {
          depth = Math.max(depth, box.x + box.L + this.gap);
        }
      }
      if (depth !== (next.at(-1)?.x ?? 0)) next.push({ y, x: depth });
    }
    this.edge = next;
    this.active = [];
    return next;
  }

  allows(box: Bounds) {
    if (behindEdge(box, this.edge)) {
      if (!this.previous.length || box.z <= EPS || behindEdge(box, this.olderEdge)) return false;
      // Previous cargo in the approach lane must be entirely below this box.
      // Actual contact, bearing loads and the door sweep are checked separately.
      for (const prior of this.previous) {
        if (prior.z + prior.H <= box.z + EPS || prior.x + prior.L + this.gap <= box.x + EPS) continue;
        if (prior.y < box.y + box.W + this.gap - EPS && prior.y + prior.W + this.gap > box.y + EPS) return false;
      }
    }
    return !this.active.length || this.active.some(other => touches(box, other, this.gap));
  }

  add(box: Bounds) {
    this.active.push(box);
  }
}

// Recheck the final geometry independently of insertion order, including edits.
export function validFactoryZones(items: readonly PackedItem[], order: readonly string[], gap: number, sameSkuOnly = false,
  fullWidth = false) {
  const groups = new Map(order.map(key => [key, [] as Bounds[]]));
  for (const item of items) {
    const group = groups.get(factoryKey(item));
    if (!group) return false;
    group.push(item);
  }
  const front = new FactoryFront(gap, sameSkuOnly ? undefined : order, fullWidth);
  for (const [key, boxes] of groups) {
    if (!boxes.length) continue;
    front.begin(key);
    if (!boxes.every(box => front.allows(box))) return false;
    // Multiple layers of a full-height column have identical footprints.
    const columns = new Map<string, Bounds>();
    for (const box of boxes) {
      const id = [box.x, box.y, box.L, box.W].join("/");
      const prior = columns.get(id);
      if (!prior || prior.z + prior.H < box.z + box.H) columns.set(id, box);
    }
    const pending = new Set(columns.values());
    const queue = [pending.values().next().value!];
    pending.delete(queue[0]);
    for (const box of queue) {
      front.add(box);
      for (const other of pending) {
        if (!touches(box, other, gap)) continue;
        pending.delete(other);
        queue.push(other);
      }
    }
    if (pending.size) return false;
  }
  return true;
}
