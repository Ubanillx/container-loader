/**
 * 主线程校验 / 重算全套 + Worker 共用的空间索引与支撑检查。
 * 逐函数对应旧版：
 *   - validateGoodsInput        Z(709)
 *   - SpatialHash               ae(900)
 *   - overlapArea2D             oe(957)
 *   - computeWeightBalance      le(960)
 *   - recomputeContainer        se(1004)
 *   - revalidateContainer       K(632)
 *   - 支撑/间隙 q/U/G/V/Y/X(503-617)
 *   - sideTopDims / syncSideTop J/Q(618-631)
 *
 * 方箱保持旧版的判断顺序与容差。斜面箱用实体截面校验碰撞与支撑。
 * 时间预算：旧版主线程 `_ = Infinity`，Worker 在 runPackingJob 内设置 deadline；
 * 这里以模块级 deadline 共享，主线程默认 Infinity 与旧版一致。
 */
import { MIN_SUPPORT_RATIO, MAX_PACKING_ITEMS, PACKING_EPS } from "./constants";
import { factoryOrder, validFactoryZones } from "./factoryZones";
import { ORIENTATION_CODES, type ContainerResult, type ContainerSpec, type Goods, type Lang, type PackedItem, type WeightBalance } from "./types";
import { kgText, usableHeight } from "./units";
import { canEnter, fitsStraight, tiltEntries } from "./tiltLoading";
import { translate } from "../i18n/translate";
import { allowsWedgeMirrors, AXIS_DIM, boxClearanceOverlap, canPairWedge, clipPolygon, contactFaces, fractionBefore, isSlopeUpWedge, isWedgeItem, isWedgeShape,
  itemCenterOfGravity, itemVolume, matchingWedgeMate, pointInPolygon, polygonArea,
  prismsOverlap, validWedgeHeight, wedgeOrientationCode, wedgePalletMassParts, wedgePalletTurned, wedgeTopSlope, type ItemGeometry, type Point2 } from "./wedge";

// ---------------------------------------------------------------------------
// 时间预算（旧 j() / checkPackingTime）
// ---------------------------------------------------------------------------

let packingDeadline = Infinity;

export function getPackingDeadline(): number {
  return packingDeadline;
}

export function setPackingDeadline(deadline: number): void {
  packingDeadline = deadline;
}

export function withPackingBudget<T>(ms: number, run: () => T): T {
  const previous = packingDeadline;
  packingDeadline = Math.min(previous, Date.now() + ms);
  try {
    checkPackingTime();
    const result = run();
    checkPackingTime();
    return result;
  } finally {
    packingDeadline = previous;
  }
}

export function checkPackingTime(): void {
  if (Date.now() > packingDeadline) {
    const err = new Error("计算达到时间预算，请减少货物数量或改用托盘模式") as Error & { code?: string };
    err.code = "PACKING_TIMEOUT";
    throw err;
  }
}

// ---------------------------------------------------------------------------
// 空间索引（ae）
// ---------------------------------------------------------------------------

export interface HashBox {
  x: number;
  y: number;
  z: number;
  L: number;
  W: number;
  H: number;
}

export class SpatialHash {
  cell: number;
  map: Map<string, PackedItem[]>;
  private tag = 0;
  private readonly visited = new WeakMap<PackedItem, number>();

  constructor(cell: number) {
    this.cell = cell;
    this.map = new Map();
  }

  private _k(x: number, y: number, z: number): string {
    return x + "," + y + "," + z;
  }

  insert(item: PackedItem): void {
    const cell = this.cell;
    const x0 = Math.floor(item.x / cell);
    const x1 = Math.floor((item.x + item.L) / cell);
    const y0 = Math.floor(item.y / cell);
    const y1 = Math.floor((item.y + item.W) / cell);
    const z0 = Math.floor(item.z / cell);
    const z1 = Math.floor((item.z + item.H) / cell);
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++)
        for (let z = z0; z <= z1; z++) {
          const key = this._k(x, y, z);
          const bucket = this.map.get(key);
          if (bucket) bucket.push(item);
          else this.map.set(key, [item]);
        }
  }

  query(box: HashBox): PackedItem[] {
    const cell = this.cell;
    const tag = ++this.tag;
    const result: PackedItem[] = [];
    const x0 = Math.floor(box.x / cell);
    const x1 = Math.floor((box.x + box.L) / cell);
    const y0 = Math.floor(box.y / cell);
    const y1 = Math.floor((box.y + box.W) / cell);
    const z0 = Math.floor(box.z / cell);
    const z1 = Math.floor((box.z + box.H) / cell);
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++)
        for (let z = z0; z <= z1; z++) {
          const bucket = this.map.get(this._k(x, y, z));
          if (!bucket) continue;
          for (const item of bucket) {
            if (this.visited.get(item) !== tag) {
              this.visited.set(item, tag);
              result.push(item);
            }
          }
        }
    return result;
  }

  /** Narrow a pure-box support lookup to actual bearing boxes before deduplicating. */
  boxSupports(box: HashBox): PackedItem[] {
    const cell = this.cell, tag = ++this.tag;
    const result: PackedItem[] = [];
    const x0 = Math.floor(box.x / cell), x1 = Math.floor((box.x + box.L) / cell);
    const y0 = Math.floor(box.y / cell), y1 = Math.floor((box.y + box.W) / cell);
    const bottom = box.z - PACKING_EPS;
    const z0 = Math.floor(bottom / cell), z1 = Math.floor((bottom + 2 * PACKING_EPS) / cell);
    const right = box.x + box.L, back = box.y + box.W;
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
      const bucket = this.map.get(this._k(x, y, z));
      if (!bucket) continue;
      for (const other of bucket) {
        if (Math.abs(other.z + other.H - box.z) <= PACKING_EPS && other.x < right && other.x + other.L > box.x &&
          other.y < back && other.y + other.W > box.y && this.visited.get(other) !== tag) {
          this.visited.set(other, tag);
          result.push(other);
        }
      }
    }
    return result;
  }

  /** Collision queries can stop at the first hit, without collecting or tagging the bucket. */
  intersects(box: HashBox, test: (item: PackedItem) => boolean): boolean {
    const cell = this.cell;
    const x0 = Math.floor(box.x / cell), x1 = Math.floor((box.x + box.L) / cell);
    const y0 = Math.floor(box.y / cell), y1 = Math.floor((box.y + box.W) / cell);
    const z0 = Math.floor(box.z / cell), z1 = Math.floor((box.z + box.H) / cell);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
      const bucket = this.map.get(this._k(x, y, z));
      if (bucket) for (const item of bucket) if (test(item)) return true;
    }
    return false;
  }

  hasBoxCollision(box: HashBox, gap: number): boolean {
    const cell = this.cell;
    const x0 = Math.floor((box.x - gap) / cell), x1 = Math.floor(((box.x - gap) + (box.L + 2 * gap)) / cell);
    const y0 = Math.floor((box.y - gap) / cell), y1 = Math.floor(((box.y - gap) + (box.W + 2 * gap)) / cell);
    const z0 = Math.floor(box.z / cell), z1 = Math.floor((box.z + box.H) / cell);
    const margin = gap - PACKING_EPS;
    const right = box.x + box.L, back = box.y + box.W, top = box.z + box.H;
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
      const bucket = this.map.get(this._k(x, y, z));
      if (!bucket) continue;
      for (const item of bucket) {
        if (Math.min(top, item.z + item.H) - Math.max(box.z, item.z) > PACKING_EPS &&
          Math.max(box.x, item.x) - Math.min(right, item.x + item.L) < margin &&
          Math.max(box.y, item.y) - Math.min(back, item.y + item.W) < margin) return true;
      }
    }
    return false;
  }

  hasBoxAbove(box: HashBox): boolean {
    const cell = this.cell;
    const right = box.x + box.L, back = box.y + box.W, top = box.z + box.H;
    const x0 = Math.floor(box.x / cell), x1 = Math.floor(right / cell);
    const y0 = Math.floor(box.y / cell), y1 = Math.floor(back / cell);
    const bottom = top - PACKING_EPS;
    const z0 = Math.floor(bottom / cell), z1 = Math.floor((bottom + 2 * PACKING_EPS) / cell);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
      const bucket = this.map.get(this._k(x, y, z));
      if (!bucket) continue;
      for (const item of bucket) {
        if (Math.abs(item.z - top) <= PACKING_EPS && item.x < right && item.x + item.L > box.x &&
          item.y < back && item.y + item.W > box.y) return true;
      }
    }
    return false;
  }

}

// ---------------------------------------------------------------------------
// 几何（q / oe / inside / overlaps）
// ---------------------------------------------------------------------------

/** 水平间隙不足判定（q）：z 向存在重叠时才检查 x/y 间距 */
export function clearanceOverlap(a: ItemGeometry & { refId?: number }, b: PackedItem, gap: number): boolean {
  return isWedgeShape(a.shape) || isWedgeShape(b.shape) ? prismsOverlap(a, b, gap) : boxClearanceOverlap(a, b, gap);
}

export function clearanceNeighbors(state: SupportState, box: HashBox, gap: number): PackedItem[] {
  return state.hash.query({
    x: box.x - gap,
    y: box.y - gap,
    z: box.z,
    L: box.L + 2 * gap,
    W: box.W + 2 * gap,
    H: box.H,
  });
}

export function overlaps(a: PackedItem, b: PackedItem): boolean {
  return (
    a.x < b.x + b.L &&
    a.x + a.L > b.x &&
    a.y < b.y + b.W &&
    a.y + a.W > b.y &&
    a.z < b.z + b.H &&
    a.z + a.H > b.z
  );
}

export function inside(x: number, y: number, z: number, box: HashBox): boolean {
  return x > box.x && x < box.x + box.L && y > box.y && y < box.y + box.W && z > box.z && z < box.z + box.H;
}

export function overlapArea2D(a: HashBox, b: HashBox): number {
  return (
    Math.max(0, Math.min(a.x + a.L, b.x + b.L) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.W, b.y + b.W) - Math.max(a.y, b.y))
  );
}

// ---------------------------------------------------------------------------
// 支撑（G / V / Y / X）
// ---------------------------------------------------------------------------

export interface SupportLink {
  box: PackedItem;
  area: number;
  contact?: Point2[];
}

export interface SupportResult {
  ratio: number;
  centerSupported: boolean;
  supporters: SupportLink[];
  depth: number;
  floorArea?: number;
  floorContacts?: Point2[][];
  hull?: Point2[];
}

interface Load {
  weight: number;
  mx: number;
  my: number;
}

export interface SupportState {
  items: PackedItem[];
  hash: SpatialHash;
  supportLinks: Map<PackedItem, SupportLink[]>;
  hasWedge: boolean;
  supports?: Map<PackedItem, SupportResult>;
  loads?: Map<PackedItem, Load>;
  floor?: Point2[];
}

export function exceedsStrictStackLayers(state: SupportState, item: PackedItem, support: SupportResult): boolean {
  if (item.maxLayers && support.depth > item.maxLayers) return true;
  const depths = new Map<PackedItem, number>();
  const pending = support.supporters.map(({ box }) => ({ box, depth: 2 }));
  while (pending.length) {
    checkPackingTime();
    const { box, depth } = pending.pop()!;
    if (depth <= (depths.get(box) ?? 0)) continue;
    if (box.maxLayers && depth > box.maxLayers) return true;
    depths.set(box, depth);
    for (const link of state.supportLinks.get(box) ?? []) pending.push({ box: link.box, depth: depth + 1 });
  }
  return false;
}

function contactHull(vertices: Point2[]): Point2[] {
  const points = [...vertices].sort(([ax, ay], [bx, by]) => ax - bx || ay - by);
  const chain = (ordered: Point2[]) => {
    const hull: Point2[] = [];
    for (const p of ordered) {
      while (hull.length >= 2) {
        const a = hull[hull.length - 2];
        const b = hull[hull.length - 1];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        hull.pop();
      }
      hull.push(p);
    }
    return hull.slice(0, -1);
  };
  return [...chain(points), ...chain(points.reverse())];
}

const topFaces = new WeakMap<PackedItem, ReturnType<typeof contactFaces>>();

function supportSurfaces(item: PackedItem) {
  let faces = topFaces.get(item);
  if (!faces) {
    faces = contactFaces(item, true);
    topFaces.set(item, faces);
  }
  return faces;
}

function depthFromSupport({ supporters }: SupportResult): number {
  let depth = 1;
  for (const { box } of supporters) depth = Math.max(depth, (Number(box.stackDepth) || 1) + 1);
  return depth;
}

/** Include exposed undersides at every elevation, including an L carton's recess. */
function shapeSupport(state: SupportState, box: PackedItem, mate?: PackedItem): SupportResult {
  if (box.shape !== "l_shaped" && box.z <= PACKING_EPS && !state.floor && !isWedgeShape(box.shape)) {
    const { polygon } = contactFaces(box, false)[0];
    return { ratio: 1, centerSupported: true, floorArea: box.L * box.W, supporters: [], depth: 1, hull: polygon };
  }
  if (isWedgeItem(box) && box.shape !== "l_shaped" && box.wedgeHeightAxis === "z" && !isSlopeUpWedge(box)) {
    const base = mate && matchingWedgeMate(box, mate) ? mate : state.hash.query(box).find((other) => matchingWedgeMate(box, other));
    const contact: Point2[] = [[box.x, box.y], [box.x + box.L, box.y], [box.x + box.L, box.y + box.W], [box.x, box.y + box.W]];
    return base
      ? { ratio: 1, centerSupported: true, supporters: [{ box: base, area: box.L * box.W, contact }], depth: (base.stackDepth || 1) + 1, hull: contact }
      : { ratio: 0, centerSupported: false, supporters: [], depth: 1, hull: [] };
  }
  const supporters: SupportLink[] = [];
  const vertices: Point2[] = [];
  const floorContacts: Point2[][] = [];
  let floorArea = 0;
  let requiredArea = 0;
  let supportedArea = 0;
  for (const face of contactFaces(box, false)) {
    const area = polygonArea(face.polygon);
    if (face.z <= PACKING_EPS) {
      const contact = state.floor ? clipPolygon(face.polygon, state.floor) : face.polygon;
      const areaOnFloor = polygonArea(contact);
      if (areaOnFloor > 0) {
        floorArea += areaOnFloor;
        floorContacts.push(contact);
        vertices.push(...contact);
      }
      requiredArea += area;
      continue;
    }
    const nearby = state.hash.query({ x: box.x, y: box.y, z: face.z - PACKING_EPS, L: box.L, W: box.W, H: 2 * PACKING_EPS });
    if (mate && !nearby.includes(mate)) nearby.push(mate);
    let faceArea = 0;
    for (const below of nearby) {
      if (below === box || below.z > face.z + PACKING_EPS || below.z + below.H < face.z - PACKING_EPS ||
        (below.shape !== "l_shaped" && Math.abs(below.z + below.H - face.z) > PACKING_EPS) || overlapArea2D(box, below) <= 0) continue;
      for (const top of supportSurfaces(below)) {
        if (Math.abs(top.z - face.z) > PACKING_EPS) continue;
        const contact = clipPolygon(face.polygon, top.polygon);
        const area = polygonArea(contact);
        if (!(area > 0)) continue;
        supporters.push({ box: below, area, contact });
        vertices.push(...contact);
        faceArea += area;
      }
    }
    if (Math.abs(face.z - box.z) <= PACKING_EPS || faceArea > 0) requiredArea += area;
    supportedArea += faceArea;
  }
  const hull = vertices.length <= 4 && polygonArea(vertices) > 0 ? vertices : contactHull(vertices);
  const { x, y } = itemCenterOfGravity(box);
  const support = { ratio: Math.min(1, (floorArea + supportedArea) / (requiredArea || Infinity)),
    centerSupported: pointInPolygon([x, y], hull), floorArea, floorContacts, supporters, depth: 1, hull };
  support.depth = depthFromSupport(support);
  return support;
}

/** The pure-box path preserves the original center, area and layer rules. */
export function packingSupport(state: SupportState, box: PackedItem, mate?: PackedItem): SupportResult {
  return state.hasWedge || isWedgeShape(box.shape) ? shapeSupport(state, box, mate) : boxSupport(state, box);
}

function boxSupport(state: SupportState, box: PackedItem): SupportResult {
  if (box.z <= PACKING_EPS) return { ratio: 1, centerSupported: true, supporters: [], depth: 1 };
  const supporters: SupportLink[] = [];
  let areaSum = 0;
  let centerSupported = false;
  let depth = 1;
  const cx = box.x + box.L / 2;
  const cy = box.y + box.W / 2;
  for (const below of state.hash.boxSupports(box)) {
    const area = overlapArea2D(box, below);
    if (!(area > 0)) continue;
    supporters.push({ box: below, area });
    areaSum += area;
    depth = Math.max(depth, (Number(below.stackDepth) || 1) + 1);
    if (cx >= below.x - PACKING_EPS && cx <= below.x + below.L + PACKING_EPS &&
      cy >= below.y - PACKING_EPS && cy <= below.y + below.W + PACKING_EPS) centerSupported = true;
  }
  return { ratio: Math.min(1, areaSum / (box.L * box.W)), centerSupported, supporters, depth };
}

function canSupport(below: PackedItem, above: PackedItem): boolean {
  if (below.stackable === false && isSlopeUpWedge(below)) return below.baseStackable !== false && matchingWedgeMate(below, above);
  return below.stackable !== false;
}

/** 支撑安全判定（V / supportIsSafe） */
export function supportIsSafe(
  support: SupportResult,
  box: PackedItem,
  sameSkuStackOnly = false,
  noLooseOnPallet = false
): boolean {
  return (
    support.ratio + 1e-6 >= MIN_SUPPORT_RATIO &&
    support.centerSupported &&
    support.supporters.every((s) => canSupport(s.box, box)) &&
    (!sameSkuStackOnly || support.supporters.every((s) => s.box.refId === box.refId)) &&
    (!noLooseOnPallet || !!box.isPallet || support.supporters.every((s) => !s.box.isPallet)) &&
    (!(Number(box.maxLayers) > 0) || support.depth <= Number(box.maxLayers))
  );
}

function boxSupportIsSafe(support: SupportResult, box: PackedItem, sameSku: boolean, noLoose: boolean): boolean {
  return support.ratio + 1e-6 >= MIN_SUPPORT_RATIO && support.centerSupported &&
    support.supporters.every(({ box }) => box.stackable !== false) &&
    (!sameSku || support.supporters.every((link) => link.box.refId === box.refId)) &&
    (!noLoose || !!box.isPallet || support.supporters.every((link) => !link.box.isPallet)) &&
    (!(Number(box.maxLayers) > 0) || support.depth <= Number(box.maxLayers));
}

function addLoad(loads: Map<PackedItem, Load>, item: PackedItem, weight: number, mx: number, my: number) {
  const prior = loads.get(item);
  loads.set(item, { weight: (prior?.weight ?? 0) + weight, mx: (prior?.mx ?? 0) + mx, my: (prior?.my ?? 0) + my });
}

function cross([ax, ay]: Point2, [bx, by]: Point2, [cx, cy]: Point2): number {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

function contactCenter(polygon: Point2[]): Point2 {
  const origin = polygon[0];
  let area = 0, x = 0, y = 0;
  for (let i = 1; i + 1 < polygon.length; i++) {
    const a = polygon[i], b = polygon[i + 1];
    const weight = cross(origin, a, b);
    area += weight;
    x += weight * (a[0] + b[0] - 2 * origin[0]);
    y += weight * (a[1] + b[1] - 2 * origin[1]);
  }
  return [origin[0] + x / (3 * area), origin[1] + y / (3 * area)];
}

function segmentFraction([x, y]: Point2, [ax, ay]: Point2, [bx, by]: Point2): number {
  const dx = bx - ax, dy = by - ay;
  return Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
}

function closestContactPoint(center: Point2, polygon: Point2[]): Point2 {
  const [x, y] = center;
  if (polygon.every((a, i) => cross(a, polygon[(i + 1) % polygon.length], center) >= 0)) return center;
  let point = polygon[0];
  let nearest = Infinity;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i], b = polygon[(i + 1) % polygon.length];
    const t = segmentFraction(center, a, b);
    const px = a[0] + t * (b[0] - a[0]), py = a[1] + t * (b[1] - a[1]);
    const distance = (px - x) ** 2 + (py - y) ** 2;
    if (distance < nearest) { nearest = distance; point = [px, py]; }
  }
  return point;
}

const REACTION_EPS = 1e-8;

function triangleReactions(center: Point2, a: Point2, b: Point2, c: Point2): number[] | undefined {
  const area = cross(a, b, c);
  if (Math.abs(area) < REACTION_EPS) return;
  const weights = [cross(center, b, c) / area, cross(center, c, a) / area, cross(center, a, b) / area];
  if (weights.some((weight) => weight < -1e-12)) return;
  const nonnegative = weights.map((weight) => Math.max(0, weight));
  const sum = nonnegative[0] + nonnegative[1] + nonnegative[2];
  return nonnegative.map((weight) => weight / sum);
}

function segmentReactions(center: Point2, a: Point2, b: Point2): number[] | undefined {
  const t = segmentFraction(center, a, b);
  if (Math.hypot(a[0] + t * (b[0] - a[0]) - center[0], a[1] + t * (b[1] - a[1]) - center[1]) <= REACTION_EPS) return [1 - t, t];
}

/** Solve in both horizontal axes. Use a hull fan when the search reaches all contact vertices. */
function pointReactions(center: Point2, points: Point2[], useHullFan = false): number[] | undefined {
  const reactions = new Array<number>(points.length).fill(0);
  if (points.length > 2) {
    const hull = contactHull(points);
    if (hull.length === 2) {
      const [a, b] = hull;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const length = Math.hypot(dx, dy);
      if (length <= REACTION_EPS) return;
      const ux = dx / length;
      const uy = dy / length;
      const crossDist = Math.abs((center[0] - a[0]) * uy - (center[1] - a[1]) * ux);
      const sc = (center[0] - a[0]) * ux + (center[1] - a[1]) * uy;
      if (crossDist > REACTION_EPS || sc < -REACTION_EPS || sc > length + REACTION_EPS) return;
      const coords = points.map((p) => (p[0] - a[0]) * ux + (p[1] - a[1]) * uy);
      let active = points.map((_, idx) => idx);
      while (active.length >= 2) {
        const mean = active.reduce((sum, idx) => sum + coords[idx], 0) / active.length;
        const variance = active.reduce((sum, idx) => sum + (coords[idx] - mean) ** 2, 0);
        if (variance <= REACTION_EPS * REACTION_EPS) {
          if (Math.abs(sc - mean) > REACTION_EPS) return;
          for (const idx of active) reactions[idx] = 1 / active.length;
          return reactions;
        }
        const weights = active.map((idx) => 1 / active.length + ((sc - mean) * (coords[idx] - mean)) / variance);
        const minWeight = Math.min(...weights);
        if (minWeight >= -REACTION_EPS) {
          const clamped = weights.map((w) => Math.max(0, w));
          const sum = clamped.reduce((acc, w) => acc + w, 0);
          for (let i = 0; i < active.length; i++) reactions[active[i]] = clamped[i] / sum;
          return reactions;
        }
        const dropPos = weights.indexOf(minWeight);
        active = active.filter((_, i) => i !== dropPos);
      }
      if (active.length === 1 && Math.abs(coords[active[0]] - sc) <= REACTION_EPS) {
        reactions[active[0]] = 1;
        return reactions;
      }
      return;
    }
    if (!pointInPolygon(center, hull)) return;
    if (useHullFan) {
      for (let i = 1; i + 1 < hull.length; i++) {
        const weights = triangleReactions(center, hull[0], hull[i], hull[i + 1]);
        if (!weights) continue;
        for (const [j, point] of [hull[0], hull[i], hull[i + 1]].entries()) reactions[points.indexOf(point)] = weights[j];
        return reactions;
      }
      return;
    }
  }
  let triangles = 0;
  for (let i = 0; i < points.length; i++) for (let j = i + 1; j < points.length; j++) for (let k = j + 1; k < points.length; k++) {
    const weights = triangleReactions(center, points[i], points[j], points[k]);
    if (!weights) continue;
    reactions[i] += weights[0];
    reactions[j] += weights[1];
    reactions[k] += weights[2];
    triangles++;
  }
  if (triangles) return reactions.map((weight) => weight / triangles);
  for (let i = 0; i < points.length; i++) for (let j = i + 1; j < points.length; j++) {
    const weights = segmentReactions(center, points[i], points[j]);
    if (!weights) continue;
    reactions[i] = weights[0];
    reactions[j] = weights[1];
    return reactions;
  }
}

function resultant(box: PackedItem, load?: Load, additional?: Load): Load {
  const { x, y } = itemCenterOfGravity(box);
  return { weight: box.weight + (load?.weight ?? 0) + (additional?.weight ?? 0),
    mx: box.weight * x + (load?.mx ?? 0) + (additional?.mx ?? 0), my: box.weight * y + (load?.my ?? 0) + (additional?.my ?? 0) };
}

function loadIsStable({ hull }: SupportResult, force: Load): boolean {
  return !hull || force.weight <= 0 || pointInPolygon([force.mx / force.weight, force.my / force.weight], hull);
}

function transferLoad(support: SupportResult, force: Load, loads: Map<PackedItem, Load>, sign = 1): boolean {
  const { supporters, floorContacts } = support;
  if (!supporters.length || force.weight <= 0) return true;
  if (supporters.every(({ box }) => box === supporters[0].box) && !floorContacts?.length) {
    addLoad(loads, supporters[0].box, sign * force.weight, sign * force.mx, sign * force.my);
    return true;
  }
  const center: Point2 = [force.mx / force.weight, force.my / force.weight];
  const polygons = [...supporters.map(({ contact }) => contact!), ...(floorContacts ?? [])];
  let points = polygons.map(contactCenter);
  let owners: (PackedItem | undefined)[] = supporters.map(({ box }) => box);
  let reactions = pointReactions(center, points);
  if (!reactions) {
    points = polygons.map((polygon) => closestContactPoint(center, polygon));
    const exact = points.reduce<number[]>((list, point, index) => {
      if (point === center || Math.hypot(point[0] - center[0], point[1] - center[1]) <= REACTION_EPS) list.push(index);
      return list;
    }, []);
    if (exact.length) {
      const shares = exact.map((index) => polygonArea(polygons[index]) || 1);
      const total = shares.reduce((sum, area) => sum + area, 0);
      for (let i = 0; i < exact.length; i++) {
        const box = owners[exact[i]];
        if (!box) continue;
        const ratio = shares[i] / total;
        addLoad(loads, box, sign * force.weight * ratio, sign * force.mx * ratio, sign * force.my * ratio);
      }
      return true;
    }
    reactions = pointReactions(center, points);
  }
  if (!reactions) {
    // Projections can miss a supporting edge. The original vertices span the full feasible hull.
    const supportByVertex = new Map<Point2, PackedItem | undefined>();
    for (const [i, polygon] of polygons.entries()) for (const point of polygon) supportByVertex.set(point, owners[i]);
    points = [...supportByVertex.keys()];
    reactions = pointReactions(center, points, true);
    if (!reactions) return false;
    owners = points.map((point) => supportByVertex.get(point));
  }
  for (const [i, box] of owners.entries()) {
    if (!box || !reactions[i]) continue;
    const weight = sign * force.weight * reactions[i];
    addLoad(loads, box, weight, weight * points[i][0], weight * points[i][1]);
  }
  return true;
}

/** Kahn order from cargo to its supporters. A repeated contact between two cartons counts twice. */
function supportTopology(supports: Map<PackedItem, SupportResult>): PackedItem[] | null {
  const incoming = new Map<PackedItem, number>();
  for (const box of supports.keys()) incoming.set(box, 0);
  for (const support of supports.values()) for (const { box } of support.supporters) {
    incoming.set(box, (incoming.get(box) ?? 0) + 1);
  }
  const ordered = [...supports.keys()].filter((box) => incoming.get(box) === 0);
  for (let i = 0; i < ordered.length; i++) {
    for (const { box } of supports.get(ordered[i])!.supporters) {
      const count = incoming.get(box)! - 1;
      incoming.set(box, count);
      if (!count) ordered.push(box);
    }
  }
  return ordered.length === supports.size ? ordered : null;
}

const momentDeltas = new WeakMap<Map<PackedItem, number>, Map<PackedItem, Load>>();

function shapeLoadDeltas(state: SupportState, box: PackedItem, support: SupportResult, strict: boolean, pending?: Map<PackedItem, number>) {
  const deltas = new Map<PackedItem, number>();
  const loads = new Map<PackedItem, Load>();
  if (!support.supporters.length) return loadIsStable(support, resultant(box)) ? deltas : null;
  const supports = new Map([[box, support]]);
  const affected = [box];
  for (let i = 0; i < affected.length; i++) for (const link of supports.get(affected[i])!.supporters) {
    if (supports.has(link.box)) continue;
    const below = state.supports?.get(link.box);
    if (!below) return null;
    supports.set(link.box, below);
    affected.push(link.box);
  }
  const ordered = supportTopology(supports);
  if (!ordered) return null;
  const depths = strict ? new Map<PackedItem, number>([[box, 1]]) : undefined;
  const pendingLoads = pending && momentDeltas.get(pending);
  for (const item of ordered) {
    const contact = supports.get(item)!;
    const force = resultant(item, state.loads?.get(item), pendingLoads?.get(item));
    const delta = loads.get(item);
    const next = delta ? { weight: force.weight + delta.weight, mx: force.mx + delta.mx, my: force.my + delta.my } : force;
    const depth = depths?.get(item) ?? 0;
    if (!loadIsStable(contact, next) || (strict && item.maxLayers && depth > item.maxLayers)) return null;
    if (item !== box) {
      const above = (item.loadAbove ?? 0) + (pending?.get(item) ?? 0) + (delta?.weight ?? 0);
      if (item.maxTopWeight && above > item.maxTopWeight + 1e-6) return null;
      if (!transferLoad(contact, force, loads, -1)) return null;
      if (delta) deltas.set(item, delta.weight);
    }
    if (!transferLoad(contact, next, loads)) return null;
    for (const link of contact.supporters) depths?.set(link.box, Math.max(depths.get(link.box) ?? 0, depth + 1));
  }
  momentDeltas.set(deltas, loads);
  return deltas;
}

/** 支承载荷向下传递并校验上层承重（Y / packingLoadDeltas） */
export function packingLoadDeltas(
  state: SupportState,
  box: PackedItem,
  support: SupportResult,
  sameSkuStackOnly = false,
  noLooseOnPallet = false,
  strictStackLayers = false,
  pending?: Map<PackedItem, number>,
): Map<PackedItem, number> | null {
  if (!support.hull) return boxLoadDeltas(state, box, support, sameSkuStackOnly, noLooseOnPallet, strictStackLayers);
  if (!supportIsSafe(support, box, sameSkuStackOnly, noLooseOnPallet)) return null;
  return shapeLoadDeltas(state, box, support, strictStackLayers, pending);
}

function boxLoadDeltas(state: SupportState, box: PackedItem, support: SupportResult, sameSku: boolean, noLoose: boolean, strictStackLayers = false) {
  if (!boxSupportIsSafe(support, box, sameSku, noLoose)) return null;
  return supportedBoxLoadDeltas(state, box, support, strictStackLayers);
}

function supportedBoxLoadDeltas(state: SupportState, box: PackedItem, support: SupportResult, strictStackLayers = false) {
  const deltas = new Map<PackedItem, number>();
  if (!support.supporters.length || (!strictStackLayers && !(box.weight > 0))) return deltas;
  // Most uniform-grid cartons bear on a single column. The branch-aware
  // traversal is only needed once a load actually splits across supporters.
  let links = support.supporters;
  let depth = 2;
  let load = box.weight;
  while (links.length === 1) {
    const { box: below, area } = links[0];
    load = (load * area) / area;
    if ((strictStackLayers && Number(below.maxLayers) > 0 && depth > Number(below.maxLayers)) || below.stackable === false ||
      (Number(below.maxTopWeight) > 0 && (Number(below.loadAbove) || 0) + load > Number(below.maxTopWeight) + 1e-6)) return null;
    deltas.set(below, load);
    links = state.supportLinks.get(below) ?? [];
    depth++;
  }
  if (!links.length) return deltas;
  deltas.clear();
  const supportingArea = support.supporters.reduce((sum, s) => sum + s.area, 0);
  const layers = strictStackLayers ? new Map<PackedItem, number>() : undefined;
  for (const s of support.supporters) {
    deltas.set(s.box, (deltas.get(s.box) || 0) + (box.weight * s.area) / supportingArea);
    layers?.set(s.box, 2);
  }
  const chain = new Set<PackedItem>();
  const stack = support.supporters.map((s) => s.box);
  while (stack.length) {
    const below = stack.pop() as PackedItem;
    if (!chain.has(below)) {
      chain.add(below);
      for (const link of state.supportLinks.get(below) || []) stack.push(link.box);
    }
  }
  const ordered = [...chain].sort((a, b) => b.z - a.z);
  for (const below of ordered) {
    const load = deltas.get(below) || 0;
    const depth = layers?.get(below) ?? 0;
    if (strictStackLayers && Number(below.maxLayers) > 0 && depth > Number(below.maxLayers)) return null;
    if (below.stackable === false) return null;
    if (Number(below.maxTopWeight) > 0 && (Number(below.loadAbove) || 0) + load > Number(below.maxTopWeight) + 1e-6) {
      return null;
    }
    const links = state.supportLinks.get(below) || [];
    const linkArea = links.reduce((sum, l) => sum + l.area, 0);
    for (const link of links) {
      deltas.set(link.box, (deltas.get(link.box) || 0) + (load * link.area) / linkArea);
      layers?.set(link.box, Math.max(layers.get(link.box) ?? 0, depth + 1));
    }
  }
  return deltas;
}

/** 落位后提交支撑关系（X / commitPackingSupport） */
export function commitPackingSupport(
  state: SupportState,
  box: PackedItem,
  support: SupportResult,
  deltas: Map<PackedItem, number>
): void {
  commitBoxSupport(state, box, support, deltas);
  if (support.hull) {
    (state.supports ??= new Map()).set(box, support);
    const loads = state.loads ??= new Map();
    for (const [target, load] of momentDeltas.get(deltas) ?? []) addLoad(loads, target, load.weight, load.mx, load.my);
  }
}

function commitBoxSupport(state: SupportState, box: PackedItem, support: SupportResult, deltas: Map<PackedItem, number>): void {
  for (const [target, load] of deltas) {
    target.loadAbove = (Number(target.loadAbove) || 0) + load;
  }
  box.loadAbove = 0;
  box.stackDepth = support.depth;
  state.supportLinks.set(box, support.supporters);
}

// ---------------------------------------------------------------------------
// 侧放（J / Q）
// ---------------------------------------------------------------------------

/** 允许侧放时的尺寸组合（J） */
export function sideTopDims(l: number, w: number, h: number): [number, number, number][] {
  return Math.abs(w - h) > PACKING_EPS
    ? [
        [l, h, w],
        [h, l, w],
      ]
    : [];
}

/** 落位后回写 sideTop / stackable（Q / syncSideTop） */
export function syncSideTop(item: PackedItem): PackedItem {
  syncBoxSideTop(item);
  if (isWedgeShape(item.shape) && isSlopeUpWedge(item)) item.stackable = false;
  return item;
}

function syncBoxSideTop(item: PackedItem): PackedItem {
  const dims = item.sideTopDims;
  if (item && dims && dims.length) {
    item.sideTop = dims.some(
      (d) =>
        Math.abs(d[0] - item.L) <= PACKING_EPS &&
        Math.abs(d[1] - item.W) <= PACKING_EPS &&
        Math.abs(d[2] - item.H) <= PACKING_EPS
    );
    item.stackable = item.baseStackable !== false && !item.sideTop;
  }
  return item;
}

// ---------------------------------------------------------------------------
// 重量分布（le）
// ---------------------------------------------------------------------------

export function computeWeightBalance(
  container: { items: PackedItem[] },
  spec: { l: number; w: number },
  offset = 0
): WeightBalance | null {
  let total = 0;
  let mx = 0;
  let my = 0;
  let mz = 0;
  let innerWeight = 0;
  let doorWeight = 0;
  let leftWeight = 0;
  let rightWeight = 0;
  function accumulateWedge(cargo: ItemGeometry, weight: number) {
    const center = itemCenterOfGravity(cargo);
    mx += weight * (center.x + offset);
    my += weight * center.y;
    mz += weight * center.z;
    const innerRatio = isWedgeItem(cargo) ? fractionBefore(cargo, "x", spec.l / 2 - offset) :
      Math.max(0, Math.min(cargo.L, spec.l / 2 - offset - cargo.x)) / cargo.L;
    const leftRatio = isWedgeItem(cargo) ? fractionBefore(cargo, "y", spec.w / 2) :
      Math.max(0, Math.min(cargo.W, spec.w / 2 - cargo.y)) / cargo.W;
    innerWeight += weight * innerRatio;
    doorWeight += weight * (1 - innerRatio);
    leftWeight += weight * leftRatio;
    rightWeight += weight * (1 - leftRatio);
  }
  for (const item of container.items) {
    const weight = Number(item.weight) || 0;
    if (!(weight > 0)) continue;
    const x = item.x + offset;
    total += weight;
    if (isWedgeItem(item)) {
      accumulateWedge(item, weight);
      continue;
    }
    if (item.wedgePallet?.cartons.length) {
      for (const part of wedgePalletMassParts(item)) if (part.weight > 0) accumulateWedge(part, part.weight);
      continue;
    }
    mx += weight * (x + item.L / 2);
    my += weight * (item.y + item.W / 2);
    mz += weight * (item.z + item.H / 2);
    const innerRatio =
      Math.max(0, Math.min(x + item.L, spec.l / 2) - Math.max(x, 0)) / item.L;
    const leftRatio =
      Math.max(0, Math.min(item.y + item.W, spec.w / 2) - Math.max(item.y, 0)) / item.W;
    innerWeight += weight * innerRatio;
    doorWeight += weight * (1 - innerRatio);
    leftWeight += weight * leftRatio;
    rightWeight += weight * (1 - leftRatio);
  }
  if (!total) return null;
  return {
    lengthRatio: Math.max(innerWeight, doorWeight) / total,
    widthRatio: Math.max(leftWeight, rightWeight) / total,
    innerWeight,
    doorWeight,
    leftWeight,
    rightWeight,
    cg: { x: mx / total, y: my / total, z: mz / total },
  };
}

// ---------------------------------------------------------------------------
// 校验与最终化（K / se）
// ---------------------------------------------------------------------------

export interface ValidationResult {
  ok: boolean;
  errors: string[];
  items: PackedItem[];
  usedWeight: number;
  usedVol: number;
}

export function validationCellSize(items: PackedItem[], gap: number, preferred = 500): number {
  // Keep an extreme but valid dimension from allocating billions of hash cells.
  const maxSpan = items.reduce((largest, { L, W, H }) => Math.max(largest, L, W, H), 0);
  return Math.max(preferred, (maxSpan + 2 * gap) / 4);
}

type LayoutIssue = (box: PackedItem, error: string) => void;

/** Build all contacts before calculating layer depths, cumulative load and moments. */
export function validateShapeLayout(items: PackedItem[], spec: Pick<ContainerSpec, "strictStackLayers" | "sameSkuStackOnly" | "noLooseOnPallet">,
  gap: number, fail: LayoutIssue, floor?: Point2[]): void {
  const sample = items[Math.floor(items.length / 2)];
  const preferred = sample ? Math.max(50, Math.min(500, Math.max(sample.L, sample.W, sample.H))) : 500;
  const state: SupportState = { items, hash: new SpatialHash(validationCellSize(items, gap, preferred)), supportLinks: new Map(), hasWedge: true, floor };
  const indices = new Map<PackedItem, number>();
  for (const [index, item] of items.entries()) {
    if (!(index & 255)) checkPackingTime();
    indices.set(item, index);
    state.hash.insert(item);
  }
  const colliding = new Set<PackedItem>();
  for (const [index, item] of items.entries()) {
    if (!(index & 255)) checkPackingTime();
    for (const other of clearanceNeighbors(state, item, gap)) {
      if (colliding.has(item) && colliding.has(other)) continue;
      if (indices.get(other)! < index && clearanceOverlap(item, other, gap)) {
        if (!colliding.has(item)) fail(item, `与其他货物「${other.name}」重叠或水平间隙不足`);
        if (!colliding.has(other)) fail(other, `与其他货物「${item.name}」重叠或水平间隙不足`);
        colliding.add(item);
        colliding.add(other);
      }
    }
  }
  state.items = items.filter((item) => !colliding.has(item));
  if (colliding.size) {
    state.hash = new SpatialHash(validationCellSize(state.items, gap, preferred));
    for (const item of state.items) state.hash.insert(item);
  }
  const supports = new Map<PackedItem, SupportResult>();
  for (const [index, item] of state.items.entries()) {
    if (!(index & 255)) checkPackingTime();
    supports.set(item, shapeSupport(state, item));
  }
  const ordered = supportTopology(supports);
  if (!ordered) {
    fail(state.items[0], "支撑图存在循环，无法确定安全载荷路径");
    return;
  }
  for (let i = ordered.length - 1; i >= 0; i--) {
    const item = ordered[i];
    const contact = supports.get(item)!;
    item.stackDepth = contact.depth = depthFromSupport(contact);
    if (!supportIsSafe(contact, item, spec.sameSkuStackOnly, spec.noLooseOnPallet)) {
      fail(item, "支撑不足、违反禁止堆叠或堆码层数限制");
    }
  }
  const loads = new Map<PackedItem, Load>();
  const depths = spec.strictStackLayers ? new Map<PackedItem, number>() : undefined;
  for (const item of ordered) {
    const contact = supports.get(item)!;
    const load = loads.get(item);
    const force = resultant(item, load);
    const depth = depths?.get(item) ?? 1;
    item.loadAbove = load?.weight ?? 0;
    if (contact.centerSupported && (!loadIsStable(contact, force) || !transferLoad(contact, force, loads))) {
      fail(item, "累计载荷的合重心超出底面支撑范围");
    }
    if (item.maxTopWeight && item.loadAbove > item.maxTopWeight + 1e-6) fail(item, "累计上层承重超过限制");
    if (depths && item.maxLayers && depth > item.maxLayers) fail(item, "累计堆码层数超过下层货物限制");
    for (const link of contact.supporters) depths?.set(link.box, Math.max(depths.get(link.box) ?? 1, depth + 1));
  }
}

export const slopePairWarning = "斜面反扣配对的坡度较陡，请在现场用绑带或缠绕膜固定，防止运输中沿斜面滑移";

function restorePalletPairIds(cartons: (NonNullable<PackedItem["wedgePallet"]>["cartons"][number] & { refId?: number })[]): void {
  for (let i = 1; i < cartons.length; i++) {
    const flipped = cartons[i], base = cartons[i - 1];
    if (flipped.wedgeFlip && !flipped.pairId && !base.pairId && matchingWedgeMate(flipped, base, false)) {
      flipped.pairId = base.pairId = `pallet:${i}`;
    }
  }
}

export function hasSteepSlopePair(items: PackedItem[]): boolean {
  const pairs = new Map<string, PackedItem>();
  for (const item of items) {
    if (item.wedgePallet) {
      const cartons = item.wedgePallet.cartons.map((carton) => ({ ...item, ...carton, wedgePallet: undefined }));
      if (item.wedgePallet.cartonAllowFlip !== false) restorePalletPairIds(cartons);
      if (hasSteepSlopePair(cartons)) return true;
    }
    if (!item.pairId || item.shape === "l_shaped" || !isWedgeItem(item) || item.wedgeHeightAxis !== "z" || Math.abs(wedgeTopSlope(item)) <= 0.35) continue;
    const prior = pairs.get(item.pairId);
    if (prior && matchingWedgeMate(item, prior)) return true;
    pairs.set(item.pairId, item);
  }
  return false;
}

export function validPlacedShape(item: PackedItem): boolean {
  return !isWedgeShape(item.shape) || (isWedgeItem(item) && validWedgeHeight({ shape: item.shape, h: item.h1, h2: item.h2,
    l: item[AXIS_DIM[item.wedgeAxis]], l2: item.l2 }) &&
    Math.abs(item[AXIS_DIM[item.wedgeHeightAxis]] - item.h1) <= PACKING_EPS &&
    (item.shape !== "l_shaped" || item.l1 === undefined || Math.abs(item[AXIS_DIM[item.wedgeAxis]] - item.l1) <= PACKING_EPS));
}

export function validatePalletCartons(item: PackedItem, spec: Pick<ContainerSpec, "strictStackLayers">, fail?: (error: string) => void): boolean {
  const cargo = item.wedgePallet;
  if (!cargo) return true;
  const { length, width, cartons } = cargo;
  const palletH = item.palletH ?? 0;
  const palletL = item.palletL ?? length;
  const palletW = item.palletW ?? width;
  const payload = item.weight - cargo.tareWeight;
  if (!cartons.length || cartons.length !== item.count || !(payload >= 0) || cargo.tareWeight < 0 ||
    !(palletL > 0 && palletW > 0 && palletH > 0) || (wedgePalletTurned(item)
      ? Math.abs(item.L - width) > PACKING_EPS || Math.abs(item.W - length) > PACKING_EPS
      : Math.abs(item.L - length) > PACKING_EPS || Math.abs(item.W - width) > PACKING_EPS)) {
    fail?.("异形托盘规格、重量或件数无效");
    return false;
  }
  const items: PackedItem[] = [];
  const allowRotation = cargo.cartonAllowRotate ?? item.allowRotate;
  const stackable = cargo.cartonStackable ?? item.stackable;
  for (const [index, carton] of cartons.entries()) {
    const part = syncSideTop({ ...carton, name: String(index + 1), refId: item.refId, z: carton.z - palletH,
      weight: payload / cartons.length, count: 1, priority: item.priority, group: item.group, isPallet: false,
      baseStackable: stackable, stackable, maxTopWeight: item.maxTopWeight, maxLayers: item.maxLayers });
    if (![part.x, part.y, part.z, part.L, part.W, part.H].every(Number.isFinite) || part.x < -PACKING_EPS || part.y < -PACKING_EPS ||
      part.z < -PACKING_EPS || Math.min(part.L, part.W, part.H) <= 0 || part.x + part.L > length + PACKING_EPS ||
      part.y + part.W > width + PACKING_EPS || carton.z + part.H > item.H + PACKING_EPS ||
      !isWedgeItem(part) || !validPlacedShape(part) || part.shape !== cargo.shape || part.wedgeHeightAxis !== "z" ||
      (allowRotation === false && part.wedgeAxis !== "x") || (cargo.cartonAllowFlip === false && part.wedgeFlip) ||
      part.wedgeSlopeReversed || part.wedgeHeightReversed || Math.abs(part.h1 - cargo.h1) > PACKING_EPS ||
      Math.abs(part.h2 - cargo.h2) > PACKING_EPS || Math.abs((part.l2 ?? 0) - (cargo.l2 ?? 0)) > PACKING_EPS ||
      Math.abs((part.wedgeAxis === "x" ? part.L : part.W) - cargo.l) > PACKING_EPS ||
      Math.abs((part.wedgeAxis === "x" ? part.W : part.L) - cargo.w) > PACKING_EPS) {
      fail?.(`托内第 ${index + 1} 件尺寸、位置或朝向无效`);
      return false;
    }
    items.push(part);
  }
  // Older slope pallets stored flips without seam IDs. Reconstruct only exact mates in the original carton order.
  if (cargo.cartonAllowFlip !== false) restorePalletPairIds(items);
  const x = (length - palletL) / 2, y = (width - palletW) / 2;
  let valid = true;
  validateShapeLayout(items, spec, 0, (part, error) => {
    fail?.(`托内第 ${part.name} 件${error}`);
    valid = false;
  }, [[x, y], [x + palletL, y], [x + palletL, y + palletW], [x, y + palletW]]);
  return valid;
}

function finitePlacement({ x, y, z, L, W, H, weight }: PackedItem): boolean {
  return Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z) && Number.isFinite(L) &&
    Number.isFinite(W) && Number.isFinite(H) && Number.isFinite(weight);
}

/** 已装清单安全校验（K / revalidateContainer） */
function revalidateBoxes(
  container: { items: PackedItem[] },
  spec: ContainerSpec,
  gap: number
): ValidationResult {
  const errors: string[] = [];
  const sameSku = !!spec.sameSkuStackOnly;
  const noLoose = !!spec.noLooseOnPallet;
  const height = usableHeight(spec);
  const state: SupportState = {
    hasWedge: false,
    items: [],
    hash: new SpatialHash(validationCellSize(container.items, gap)),
    supportLinks: new Map(),
  };
  const ordered = container.items
    .map((item, index) => ({ item: syncBoxSideTop({ ...item, loadAbove: 0 }), index }))
    .sort((a, b) => a.item.z - b.item.z);
  const out = new Array<PackedItem>(ordered.length);
  let usedWeight = 0;
  let usedVol = 0;

  for (const { item, index } of ordered) {
    // 保留旧版的 256 件采样节流
    if (!(index & 255)) checkPackingTime();
    const fail = (msg: string) => {
      errors.push("货物「" + item.name + "」：" + msg);
    };
    if (
      !finitePlacement(item) ||
      item.L <= 0 ||
      item.W <= 0 ||
      item.H <= 0 ||
      item.weight < 0
    ) {
      fail("尺寸、位置或重量无效");
      break;
    }
    if (
      item.x < gap - PACKING_EPS ||
      item.y < gap - PACKING_EPS ||
      item.z < -PACKING_EPS ||
      item.x + item.L > spec.l - gap + PACKING_EPS ||
      item.y + item.W > spec.w - gap + PACKING_EPS ||
      item.z + item.H > height + PACKING_EPS
    ) {
      fail("超出柜内空间或墙边间隙");
      break;
    }
    if (!canEnter(spec, item.L, item.W, item.H, item.isPallet)) {
      fail("当前朝向无法通过柜门");
      break;
    }
    if (
      item.allowedOrientations &&
      !item.allowedOrientations.some(
        (d) =>
          Math.abs(d[0] - item.L) <= PACKING_EPS &&
          Math.abs(d[1] - item.W) <= PACKING_EPS &&
          Math.abs(d[2] - item.H) <= PACKING_EPS
      )
    ) {
      fail("不符合允许朝向或进叉方向");
      break;
    }
    if (state.hash.hasBoxCollision(item, gap)) {
      fail("与其他货物重叠或水平间隙不足");
      break;
    }
    const support = boxSupport(state, item);
    if (!boxSupportIsSafe(support, item, sameSku, noLoose)) {
      fail("支撑不足、违反禁止堆叠或堆码层数限制");
      break;
    }
    const deltas = supportedBoxLoadDeltas(state, item, support, spec.strictStackLayers);
    if (!deltas) {
      fail(spec.strictStackLayers ? "累计上层承重或下层堆码层数超过限制" : "累计上层承重超过限制");
      break;
    }
    commitBoxSupport(state, item, support, deltas);
    state.items.push(item);
    state.hash.insert(item);
    out[index] = item;
    usedWeight += item.weight;
    usedVol += item.L * item.W * item.H;
  }
  if (usedWeight > spec.maxLoad + 1e-6) errors.push("本柜总重量超过限重");
  return { ok: errors.length === 0, errors, items: out, usedWeight, usedVol };
}

/** Revalidate an existing layout, preserving the single-pass ordinary-box contract. */
export function revalidateContainer(container: { items: PackedItem[] }, spec: ContainerSpec, gap: number): ValidationResult {
  const input = container.items;
  if (spec.strictGroups && !validFactoryZones(input, spec.groupOrder ?? factoryOrder(input), gap,
    spec.sameSkuStackOnly, spec.manualGroupOrder)) {
    const reason = spec.manualGroupOrder ? "请按工厂顺序连续分区，后装组的落地货物须整体位于先装组靠柜门的一侧" : !spec.sameSkuStackOnly
      ? "同组货物须连续，仅允许后装组叠在紧邻前组上方，同一竖列最多两组"
      : "同组货物须连成一区，不同组不能穿插或上下堆叠";
    return { ok: false, errors: [reason], items: [], usedWeight: 0, usedVol: 0 };
  }
  for (let i = 0; i < input.length; i++) {
    const item = input[i];
    if (item.wedgePallet || (item.shape && item.shape !== "box")) return revalidateShapes(container, spec, gap);
  }
  return revalidateBoxes(container, spec, gap);
}

function revalidateShapes(container: { items: PackedItem[] }, spec: ContainerSpec, gap: number): ValidationResult {
  const items = container.items.map((item) => syncSideTop({ ...item, loadAbove: 0 }));
  const errors: string[] = [];
  const height = usableHeight(spec);
  let usedWeight = 0;
  let usedVol = 0;
  for (const [index, item] of items.entries()) {
    if (!(index & 255)) checkPackingTime();
    const fail = (error: string) => errors.push(`货物「${item.name}」：${error}`);
    if (!finitePlacement(item) ||
      Math.min(item.L, item.W, item.H) <= 0 || item.weight < 0 || !validPlacedShape(item)) {
      fail("尺寸、位置或重量无效");
    } else if (item.x < gap - PACKING_EPS || item.y < gap - PACKING_EPS || item.z < -PACKING_EPS ||
      item.x + item.L > spec.l - gap + PACKING_EPS || item.y + item.W > spec.w - gap + PACKING_EPS || item.z + item.H > height + PACKING_EPS) {
      fail("超出柜内空间或墙边间隙");
    } else if (!canEnter(spec, item.L, item.W, item.H, item.isPallet)) {
      fail("当前朝向无法通过柜门");
    } else if ((isWedgeItem(item) && ((!item.isPallet && (!allowsWedgeMirrors(item, item) || (item.wedgeFlip && !canPairWedge(item)))) ||
      (item.allowedWedgeOrientations && !item.allowedWedgeOrientations.includes(wedgeOrientationCode(item))))) ||
      (item.allowedOrientations && !item.allowedOrientations.some(([l, w, h]) => Math.abs(l - item.L) <= PACKING_EPS &&
        Math.abs(w - item.W) <= PACKING_EPS && Math.abs(h - item.H) <= PACKING_EPS))) {
      fail("不符合允许朝向或进叉方向");
    } else if (validatePalletCartons(item, spec, fail)) {
      usedWeight += item.weight;
      usedVol += itemVolume(item);
    }
  }
  if (!errors.length) validateShapeLayout(items, spec, gap, (item, error) => errors.push(`货物「${item.name}」：${error}`));
  if (usedWeight > spec.maxLoad + 1e-6) errors.push("本柜总重量超过限重");
  return { ok: errors.length === 0, errors, items, usedWeight, usedVol };
}

/** 校验失败异常（packingValidationError） */
export function packingValidationError(errors: string[]): Error & { code: string } {
  const err = new Error(errors.slice(0, 3).join("；")) as Error & { code: string };
  err.code = "INVALID_PACKING_LAYOUT";
  return err;
}

/**
 * 最终化单柜：重心微调 → 安全校验 → 统计/告警（se / finalizeContainer）。
 * balance=true 时按 balanceLength 做纵向配平平移。
 */
export function recomputeContainer(
  container: ContainerResult,
  spec: ContainerSpec,
  gap: number,
  interiorVol: number,
  maxLoad: number,
  balance = false,
  allowBalanceWithoutZones = false,
): void {
  if (
    balance &&
    spec.balanceLength &&
    (!spec.zonePacking || allowBalanceWithoutZones) &&
    container.items.length &&
    container.items.every((item) => item.weight > 0)
  ) {
    let lo = Math.ceil(gap - Math.min(...container.items.map((item) => item.x)));
    let hi = Math.floor(spec.l - gap - Math.max(...container.items.map((item) => item.x + item.L)));
    // Keep the clear turning area when moving a load toward the door.
    for (const item of container.items) {
      if (fitsStraight(spec, item.W, item.H)) continue;
      for (const tilt of tiltEntries(spec, item.L, item.W, item.H)) {
        const slack = spec.l - tilt.L - item.x;
        if (slack >= -PACKING_EPS) hi = Math.min(hi, Math.floor(slack + PACKING_EPS));
      }
    }
    let best = 0;
    let bestRatio = computeWeightBalance(container, spec)?.lengthRatio ?? 0;
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      const balanceAtMid = computeWeightBalance(container, spec, mid);
      if (balanceAtMid && balanceAtMid.lengthRatio < bestRatio) {
        bestRatio = balanceAtMid.lengthRatio;
        best = mid;
      }
      if (balanceAtMid && balanceAtMid.innerWeight === balanceAtMid.doorWeight) break;
      if (balanceAtMid && balanceAtMid.innerWeight > balanceAtMid.doorWeight) lo = mid + 1;
      else hi = mid - 1;
    }
    if (best) {
      for (const item of container.items) item.x += best;
    }
  }
  const validation = revalidateContainer(container, spec, gap);
  if (!validation.ok) throw packingValidationError(validation.errors);
  container.items = validation.items;
  container.usedWeight = validation.usedWeight;
  container.usedVol = validation.usedVol;
  for (const item of container.items) delete (item as unknown as Record<string, unknown>)._tag;
  if (container.items.some((item) => !(item.weight > 0))) {
    container.warnings.push("部分货物未填写单重，重量与累计承重校验不完整，请装柜前补齐实测重量");
  }
  container.loadRate = container.usedVol / interiorVol;
  container.interiorVol = interiorVol;
  container.spec = spec;
  container.gap = gap;
  if (container.usedWeight > maxLoad) {
    container.warnings.push("超重: 本柜 " + kgText(container.usedWeight) + "kg / 限重 " + kgText(maxLoad) + "kg");
  }
  container.weightBalance = computeWeightBalance(container, spec);
  if (container.items.some((item) => item.pairId || item.wedgePallet) && hasSteepSlopePair(container.items) && !container.warnings.includes(slopePairWarning)) container.warnings.push(slopePairWarning);
  const wb = container.weightBalance;
  if (wb) {
    if (wb.lengthRatio > 0.600001) {
      container.warnings.push(
        "纵向重量分布不均: 最重半柜 " + (wb.lengthRatio * 100).toFixed(1) + "%（建议≤60%）"
      );
    }
    if (wb.widthRatio > 0.600001) {
      container.warnings.push(
        "左右重量分布不均: 较重一侧 " + (wb.widthRatio * 100).toFixed(1) + "%（建议≤60%）"
      );
    }
  }
  const pallets = container.items.filter(
    (item) => item.isPallet && Math.abs((Number(item.L) || 0) - (Number(item.W) || 0)) > 0.5
  );
  if (pallets.length > 1) {
    const turned = pallets.filter((item) => Number(item.W) > Number(item.L)).length;
    const other = pallets.length - turned;
    const mixed = Math.min(turned, other);
    if (mixed > 0) {
      container.warnings.push(
        "托盘混向: 有 " +
          mixed +
          " 托需 90° 转向摆放（叉车无法在柜内转向，需柜外预先转好或改用四向进叉托盘；可在托盘设置里指定「进叉方向」统一朝向）"
      );
    }
  }
}

// ---------------------------------------------------------------------------
// 输入校验（Z / validateGoodsInput）
// ---------------------------------------------------------------------------

export function validateGoodsInput(goods: Goods[], lang: Lang = "zh-CN"): void {
  if (!Array.isArray(goods) || goods.length > 200) {
    throw new Error("每次最多计算 200 种货物，请分批计算");
  }
  for (const good of goods) {
    if (good.allowedOrientations !== undefined && (!Array.isArray(good.allowedOrientations) ||
      good.allowedOrientations.length < 1 || good.allowedOrientations.length > ORIENTATION_CODES.length ||
      !good.allowedOrientations.every((code) => ORIENTATION_CODES.includes(code)))) {
      throw new Error(translate(lang, "goods.orientationInvalid", { name: good.name }));
    }
    if (!validWedgeHeight(good)) throw new Error(translate(lang, good.shape === "l_shaped" ? "goods.lShapeInvalid" : "goods.wedgeHeightInvalid", { name: good.name }));
    const fields = ["l", "w", "h", "weight", "qty", "maxTopWeight", "maxLayers"];
    if (good.isPallet) {
      fields.push(
        "palletL",
        "palletW",
        "palletH",
        "palletWeight",
        "palletMaxLoad",
        "palletPerLayer",
        "palletLayers",
        "perPalletManual"
      );
    }
    const record = good as unknown as Record<string, unknown>;
    if (
      fields.some(
        (field) =>
          record[field] !== undefined &&
          record[field] !== "" &&
          (!Number.isFinite(Number(record[field])) || Number(record[field]) < 0)
      )
    ) {
      throw new Error("货物「" + good.name + "」含无效或负数输入");
    }
    if (good.qty !== "" && good.qty !== undefined && !Number.isSafeInteger(Number(good.qty))) {
      throw new Error("货物数量必须为非负整数");
    }
    if (!good.isPallet && Number(good.qty) > MAX_PACKING_ITEMS) {
      throw new Error("单次最多计算 " + MAX_PACKING_ITEMS + " 件，请改用托盘或分批计算");
    }
  }
}
