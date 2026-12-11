import { PACKING_EPS } from "./constants";
import type { CargoShape, Goods, Orientation, PackedItem, PackingAxis } from "./types";
import { toCount, toGrams, toMm } from "./units";
import type { HashBox } from "./validate";

export type WedgeShape = Exclude<CargoShape, "box">;
export type Point2 = [number, number];
type Point3 = Record<PackingAxis, number>;
export type ItemGeometry = HashBox & Pick<PackedItem, "shape" | "l1" | "l2" | "h1" | "h2" |
  "wedgeAxis" | "wedgeHeightAxis" | "wedgeFlip" | "wedgeSlopeReversed" | "wedgeHeightReversed" | "wedgePallet" | "pairId"> &
  Partial<Pick<PackedItem, "weight" | "palletH" | "palletL" | "palletW">>;
type WedgeItem = ItemGeometry & { shape: WedgeShape; h1: number; h2: number; wedgeAxis: PackingAxis; wedgeHeightAxis: PackingAxis };
type LShapeItem = WedgeItem & { shape: "l_shaped"; l2: number };
export const AXES = ["x", "y", "z"] as const;
export const AXIS_DIM = { x: "L", y: "W", z: "H" } as const;

export function isWedgeShape(shape: unknown): shape is WedgeShape {
  return shape === "triangle" || shape === "trapezoid" || shape === "l_shaped";
}

export function isWedgeGood<T extends { shape?: CargoShape }>(good: T): good is T & { shape: WedgeShape } {
  return isWedgeShape(good.shape);
}

function axisValid(axis: unknown): axis is PackingAxis {
  return axis === "x" || axis === "y" || axis === "z";
}

export function isWedgeItem<T extends ItemGeometry>(item: T): item is T & WedgeItem {
  return isWedgeShape(item.shape) && axisValid(item.wedgeAxis) && axisValid(item.wedgeHeightAxis) &&
    item.wedgeAxis !== item.wedgeHeightAxis && item.h1 !== undefined && item.h2 !== undefined &&
    (item.shape !== "l_shaped" || item.l2 !== undefined);
}

export function wedgeH2(good: Pick<Goods, "h2">): number {
  return good.h2 ?? 0;
}

export function validLShapeCutout(cutout: number | undefined, span: number): boolean {
  return cutout !== undefined && Number.isFinite(cutout) && Number.isFinite(span) && cutout > 0 && cutout < span;
}

export function validWedgeHeight(good: Pick<Goods, "shape" | "h" | "h2"> & Partial<Pick<Goods, "l" | "l2">>): boolean {
  if (!isWedgeGood(good)) return true;
  if (good.shape === "l_shaped") return validLShapeCutout(good.l2, good.l ?? 0) && validLShapeCutout(good.h2, good.h);
  const h2 = wedgeH2(good);
  return Number.isFinite(h2) && h2 >= 0 && h2 < good.h && (good.shape === "triangle" || h2 > 0);
}

export function canPairWedge(good: Partial<Pick<Goods, "shape" | "allowWedgePair" | "doNotRoll">>): boolean {
  return isWedgeGood(good) && good.allowWedgePair !== false && !good.doNotRoll;
}

export function allowsWedgeMirrors(item: Pick<PackedItem, "allowRotate" | "allowSide" | "allowSideW" | "allowStandL" | "doNotRoll">,
  { wedgeSlopeReversed, wedgeHeightReversed }: Pick<PackedItem, "wedgeSlopeReversed" | "wedgeHeightReversed">): boolean {
  if (!(wedgeSlopeReversed || wedgeHeightReversed)) return true;
  if (item.doNotRoll) return false;
  const uprightLocked = item.allowSide === false && item.allowSideW === false && item.allowStandL === false;
  if (wedgeHeightReversed && uprightLocked) return false;
  if (wedgeSlopeReversed && item.allowRotate === false && uprightLocked) return false;
  return true;
}

export function canStackWedgePair(good: Pick<Goods, "shape" | "allowWedgePair" | "doNotRoll" | "doNotStack" | "maxLayers" | "maxTopWeight" | "weight">): boolean {
  const maxTopWeight = toGrams(good.maxTopWeight);
  return canPairWedge(good) && !good.doNotStack && toCount(good.maxLayers) !== 1 &&
    !(maxTopWeight > 0 && maxTopWeight < toGrams(good.weight));
}

export function goodVolume(good: Pick<Goods, "l" | "w" | "h" | "shape" | "h2" | "l2">): number {
  if (good.shape === "l_shaped") return (good.l * good.h - (good.l2 ?? 0) * wedgeH2(good)) * good.w;
  return isWedgeGood(good) ? good.l * good.w * (good.h + wedgeH2(good)) / 2 : toMm(good.l) * toMm(good.w) * toMm(good.h);
}

export function parseCargoShape(value: unknown): CargoShape | undefined {
  const text = String(value ?? "").normalize("NFKC").toLowerCase().trim();
  if (/l\s*[型形字]箱|\bl[\s_-]*shaped\b|^38(?:\s|$)/.test(text)) return "l_shaped";
  if (/直角三角|三角箱|三角形|triangle|^36(?:\s|$)/.test(text)) return "triangle";
  if (/直角梯形|梯形箱|台形|trapezoid|^37(?:\s|$)/.test(text)) return "trapezoid";
  if (/^(?:box|方箱|角箱|長方形)$/.test(text)) return "box";
}

export function thirdAxis(a: PackingAxis, b: PackingAxis): PackingAxis {
  return AXES.find((axis) => axis !== a && axis !== b)!;
}

export function wedgeAxes(code: string) {
  return { wedgeAxis: AXES[code.indexOf("L")], wedgeHeightAxis: AXES[code.indexOf("H")] };
}

export function wedgeOrientationCode(item: WedgeItem): Exclude<Orientation, "auto"> {
  return AXES.map((axis) => axis === item.wedgeAxis ? "L" : axis === item.wedgeHeightAxis ? "H" : "W").join("") as Exclude<Orientation, "auto">;
}

export function isSlopeUpWedge(item: ItemGeometry): boolean {
  return item.shape !== "l_shaped" && isWedgeItem(item) && item.wedgeHeightAxis === "z" && Boolean(item.wedgeFlip) === Boolean(item.wedgeHeightReversed);
}

export function wedgeTopSlope(item: WedgeItem): number {
  const rising = Boolean(item.wedgeSlopeReversed) !== Boolean(item.wedgeFlip);
  return (item.h1 - item.h2) / item[AXIS_DIM[item.wedgeAxis]] * (rising ? 1 : -1);
}

export function wedgeLocalPolygon2D(item: WedgeItem): Point2[] {
  const U = item[AXIS_DIM[item.wedgeAxis]];
  const { h1, h2 } = item;
  const low = h2;
  const l2 = item.l2 ?? 0;
  const profile: Point2[] = item.shape === "l_shaped" ? (item.wedgeFlip
    ? [[l2, 0], [U, 0], [U, h1], [0, h1], [0, h2], [l2, h2]]
    : [[0, 0], [U, 0], [U, h1 - h2], [U - l2, h1 - h2], [U - l2, h1], [0, h1]]) : item.wedgeFlip
    ? [[0, h1 - low], [U, 0], [U, h1], ...(low ? [[0, h1] as Point2] : [])]
    : [[0, 0], [U, 0], ...(low ? [[U, low] as Point2] : []), [0, h1]];
  const vertices: Point2[] = profile.map(([u, v]) => [item.wedgeSlopeReversed ? U - u : u, item.wedgeHeightReversed ? h1 - v : v]);
  return Boolean(item.wedgeSlopeReversed) !== Boolean(item.wedgeHeightReversed) ? vertices.reverse() : vertices;
}

export function isLShapeItem(item: ItemGeometry): item is LShapeItem {
  return item.shape === "l_shaped" && isWedgeItem(item) && item.l2 !== undefined;
}

export function lShapeLocalRects2D(item: LShapeItem): [number, number, number, number][] {
  const U = item[AXIS_DIM[item.wedgeAxis]];
  const { h1, h2, l2 } = item;
  const rects: [number, number, number, number][] = item.wedgeFlip
    ? [[l2, 0, U - l2, h1], [0, h2, l2, h1 - h2]]
    : [[0, 0, U - l2, h1], [U - l2, 0, l2, h1 - h2]];
  return rects.map(([u, v, length, height]) => [
    item.wedgeSlopeReversed ? U - u - length : u, item.wedgeHeightReversed ? h1 - v - height : v, length, height,
  ]);
}

/** The two boxes share a face and have disjoint interiors. */
const subBoxCache = new WeakMap<ItemGeometry, { x: number; y: number; z: number; L: number; W: number; H: number;
  l2: number; h1: number; h2: number; u: PackingAxis; v: PackingAxis; flip: boolean; slope: boolean; height: boolean; boxes: HashBox[] }>();

export function itemSubBoxes(item: ItemGeometry): HashBox[] {
  if (item.shape !== "l_shaped" || !isWedgeItem(item) || item.l2 === undefined) return [item];
  const { wedgeAxis: u, wedgeHeightAxis: v, x, y, z, L, W, H, l2, h1, h2 } = item;
  const flip = !!item.wedgeFlip, slope = !!item.wedgeSlopeReversed, height = !!item.wedgeHeightReversed;
  const cached = subBoxCache.get(item);
  if (cached && cached.x === x && cached.y === y && cached.z === z && cached.L === L && cached.W === W && cached.H === H &&
    cached.l2 === l2 && cached.h1 === h1 && cached.h2 === h2 && cached.u === u && cached.v === v && cached.flip === flip &&
    cached.slope === slope && cached.height === height) return cached.boxes;
  const boxes = lShapeLocalRects2D(item as LShapeItem).map(([x, y, length, height]) => ({
    x: item.x, y: item.y, z: item.z, L: item.L, W: item.W, H: item.H,
    [u]: item[u] + x, [v]: item[v] + y, [AXIS_DIM[u]]: length, [AXIS_DIM[v]]: height,
  }));
  subBoxCache.set(item, { x, y, z, L, W, H, l2, h1, h2, u, v, flip, slope, height, boxes });
  return boxes;
}

export function wedgeWorldPolygon2D(item: WedgeItem): Point2[] {
  return wedgeLocalPolygon2D(item).map(([u, v]) => [u + item[item.wedgeAxis], v + item[item.wedgeHeightAxis]]);
}

export function itemVolume(item: ItemGeometry): number {
  if (item.wedgePallet) return item.wedgePallet.volume;
  if (isLShapeItem(item)) return itemSubBoxes(item).reduce((sum, box) => sum + box.L * box.W * box.H, 0);
  if (!isWedgeItem(item)) return item.L * item.W * item.H;
  return item[AXIS_DIM[item.wedgeAxis]] * item[AXIS_DIM[thirdAxis(item.wedgeAxis, item.wedgeHeightAxis)]] * (item.h1 + item.h2) / 2;
}

export function wedgeCentroidHeight(h1: number, h2: number): number {
  return (h1 * h1 + h1 * h2 + h2 * h2) / (3 * (h1 + h2));
}

export function itemCenterOfGravity(item: ItemGeometry): Point3 {
  const center = { x: item.x + item.L / 2, y: item.y + item.W / 2, z: item.z + item.H / 2 };
  if (item.wedgePallet && item.weight && item.wedgePallet.cartons.length) {
    const parts = wedgePalletMassParts({ ...item, weight: item.weight });
    for (const axis of AXES) center[axis] = 0;
    for (const part of parts) {
      const centroid = itemCenterOfGravity(part);
      for (const axis of AXES) center[axis] += centroid[axis] * part.weight;
    }
    for (const axis of AXES) center[axis] /= item.weight;
    return center;
  }
  if (isLShapeItem(item)) {
    const boxes = itemSubBoxes(item);
    const total = itemVolume(item);
    for (const axis of AXES) center[axis] = boxes.reduce((sum, box) =>
      sum + (box[axis] + box[AXIS_DIM[axis]] / 2) * box.L * box.W * box.H, 0) / total;
    return center;
  }
  if (!isWedgeItem(item)) return center;
  const span = item[AXIS_DIM[item.wedgeAxis]];
  const { h1, h2 } = item;
  const u = span * (h1 + 2 * h2) / (3 * (h1 + h2));
  const v = wedgeCentroidHeight(h1, h2);
  center[item.wedgeAxis] = item[item.wedgeAxis] + (Boolean(item.wedgeFlip) !== Boolean(item.wedgeSlopeReversed) ? span - u : u);
  center[item.wedgeHeightAxis] = item[item.wedgeHeightAxis] + (Boolean(item.wedgeFlip) !== Boolean(item.wedgeHeightReversed) ? h1 - v : v);
  return center;
}

export function wedgePalletTurned(item: Pick<PackedItem, "L" | "W" | "wedgePallet">): boolean {
  const cargo = item.wedgePallet;
  return !!cargo && cargo.length !== cargo.width && Math.abs(item.L - cargo.width) <= PACKING_EPS && Math.abs(item.W - cargo.length) <= PACKING_EPS;
}

export function wedgePalletCarton(item: Pick<PackedItem, "x" | "y" | "z" | "L" | "W" | "wedgePallet">,
  carton: NonNullable<PackedItem["wedgePallet"]>["cartons"][number]): ItemGeometry {
  const turned = (axis: PackingAxis | undefined) => axis === "x" ? "y" as const : axis === "y" ? "x" as const : axis;
  const oriented = wedgePalletTurned(item) ? { ...carton, L: carton.W, W: carton.L, x: carton.y, y: carton.x,
    wedgeAxis: turned(carton.wedgeAxis), wedgeHeightAxis: turned(carton.wedgeHeightAxis) } : carton;
  return { ...oriented, x: oriented.x + item.x, y: oriented.y + item.y, z: oriented.z + item.z };
}

export function wedgePalletMassParts(item: ItemGeometry & { weight: number }): (ItemGeometry & { weight: number })[] {
  const cargo = item.wedgePallet!;
  const tare = Math.max(0, Math.min(item.weight, cargo.tareWeight ?? 0));
  const cartonWeight = (item.weight - tare) / cargo.cartons.length;
  const parts = cargo.cartons.map((carton) => ({ ...wedgePalletCarton(item, carton), weight: cartonWeight }));
  if (tare > 0) {
    const turned = wedgePalletTurned(item);
    const L = (turned ? item.palletW : item.palletL) ?? item.L;
    const W = (turned ? item.palletL : item.palletW) ?? item.W;
    parts.push({ x: item.x + (item.L - L) / 2, y: item.y + (item.W - W) / 2, z: item.z, L, W, H: item.palletH ?? 0, weight: tare });
  }
  return parts;
}

const side = ([ax, ay]: Point2, [bx, by]: Point2, [px, py]: Point2) => (bx - ax) * (py - ay) - (by - ay) * (px - ax);
const edges = (polygon: Point2[]) => polygon.map((p, i) => [p, polygon[(i + 1) % polygon.length]] as const);

export function pointInsideItem(item: ItemGeometry, point: Point3): boolean {
  if (!AXES.every((axis) => point[axis] > item[axis] && point[axis] < item[axis] + item[AXIS_DIM[axis]])) return false;
  if (isLShapeItem(item)) {
    const boxes = itemSubBoxes(item);
    const u = item.wedgeAxis;
    return boxes.some((box) => AXES.every((axis) => point[axis] > box[axis] && point[axis] < box[axis] + box[AXIS_DIM[axis]])) ||
      boxes.every((box) => point[u] >= box[u] && point[u] <= box[u] + box[AXIS_DIM[u]] &&
        AXES.every((axis) => axis === u || (point[axis] > box[axis] && point[axis] < box[axis] + box[AXIS_DIM[axis]])));
  }
  if (!isWedgeItem(item)) return true;
  const sample: Point2 = [point[item.wedgeAxis], point[item.wedgeHeightAxis]];
  return edges(wedgeWorldPolygon2D(item)).every(([a, b]) => side(a, b, sample) > 0);
}

export function pointInPolygon(point: Point2, polygon: Point2[]): boolean {
  return polygon.length >= 3 && edges(polygon).every(([a, b]) => side(a, b, point) >= -PACKING_EPS * Math.hypot(b[0] - a[0], b[1] - a[1]));
}

export function polygonArea(polygon: Point2[]): number {
  return polygon.length < 3 ? 0 : Math.abs(edges(polygon).reduce((sum, [a, b]) => sum + side(polygon[0], a, b), 0)) / 2;
}

export function clipPolygon(subject: Point2[], clip: Point2[]): Point2[] {
  if (subject.length < 3 || clip.length < 3) return [];
  let points = subject;
  for (const [a, b] of edges(clip)) {
    const input = points;
    points = [];
    for (const [p, q] of edges(input)) {
      const dp = side(a, b, p);
      const dq = side(a, b, q);
      if (dp >= 0) points.push(p);
      if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) {
        const t = dp / (dp - dq);
        points.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    }
    if (points.length < 3) return [];
  }
  return points;
}

export function polygonIntersectionArea(a: Point2[], b: Point2[]): number {
  return polygonArea(clipPolygon(a, b));
}

function projection<T>(vertices: T[], dot: (vertex: T) => number): [number, number] {
  const values = vertices.map(dot);
  return [Math.min(...values), Math.max(...values)];
}

export function polygonsOverlap(a: Point2[], b: Point2[]): boolean {
  return [...edges(a), ...edges(b)].every(([p, q]) => {
    const dx = q[0] - p[0];
    const dy = q[1] - p[1];
    const length = Math.hypot(dx, dy);
    if (length === 0) return true;
    const dot = ([x, y]: Point2) => (dx * y - dy * x) / length;
    const [a0, a1] = projection(a, dot);
    const [b0, b1] = projection(b, dot);
    return Math.min(a1, b1) - Math.max(a0, b0) > PACKING_EPS;
  });
}

function rectangle(x: number, y: number, l: number, w: number): Point2[] {
  return [[x, y], [x + l, y], [x + l, y + w], [x, y + w]];
}

/** Horizontal clearance applies only when vertical spans overlap. */
export function boxClearanceOverlap(a: HashBox, b: HashBox, gap: number): boolean {
  const margin = gap - PACKING_EPS;
  return Math.min(a.z + a.H, b.z + b.H) - Math.max(a.z, b.z) > PACKING_EPS &&
    Math.max(a.x, b.x) - Math.min(a.x + a.L, b.x + b.L) < margin &&
    Math.max(a.y, b.y) - Math.min(a.y + a.W, b.y + b.W) < margin;
}

const cardinalAxes = [{ x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 1 }];
const prismProfiles = new Map<string, { polygon: Point2[]; edge: Point3; normal: Point3; extrusion: PackingAxis }>();

function prismProfile(item: WedgeItem) {
  const { wedgeAxis: u, wedgeHeightAxis: v, h1, h2 } = item;
  const span = item[AXIS_DIM[u]];
  const key = `${u}${v}:${span}:${h1}:${h2}:${+!!item.wedgeFlip}${+!!item.wedgeSlopeReversed}${+!!item.wedgeHeightReversed}`;
  let profile = prismProfiles.get(key);
  if (!profile) {
    const rise = (h1 - h2) * (item.wedgeSlopeReversed ? 1 : -1) * (item.wedgeHeightReversed ? -1 : 1);
    const length = Math.hypot(span, rise);
    const axis = { x: 0, y: 0, z: 0 };
    profile = { polygon: wedgeLocalPolygon2D(item), extrusion: thirdAxis(u, v),
      edge: { ...axis, [u]: span / length, [v]: rise / length }, normal: { ...axis, [u]: -rise / length, [v]: span / length } };
    if (prismProfiles.size >= 256) prismProfiles.clear();
    prismProfiles.set(key, profile);
  }
  return profile;
}

function prismProjection(item: ItemGeometry, axis: Point3, profile?: ReturnType<typeof prismProfile>): [number, number] {
  const origin = axis.x * item.x + axis.y * item.y + axis.z * item.z;
  if (!profile || !item.wedgeAxis || !item.wedgeHeightAxis) {
    const x = axis.x * item.L, y = axis.y * item.W, z = axis.z * item.H;
    return [origin + Math.min(0, x) + Math.min(0, y) + Math.min(0, z), origin + Math.max(0, x) + Math.max(0, y) + Math.max(0, z)];
  }
  const u = axis[item.wedgeAxis], v = axis[item.wedgeHeightAxis];
  const extrusion = axis[profile.extrusion] * item[AXIS_DIM[profile.extrusion]];
  let min = Infinity;
  let max = -Infinity;
  for (const [x, y] of profile.polygon) {
    const value = u * x + v * y;
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  return [origin + min + Math.min(0, extrusion), origin + max + Math.max(0, extrusion)];
}

const cross = (a: Point3, b: Point3): Point3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });

/** The cardinal axes are covered by the AABB test. Each prism adds one oblique edge. */
export function prismsOverlap(a: ItemGeometry & { refId?: number }, b: ItemGeometry & { refId?: number }, gap: number): boolean {
  const clearance = gap && a.pairId && a.pairId === b.pairId && matchingWedgeMate(a, b) ? 0 : gap;
  if (!boxClearanceOverlap(a, b, clearance)) return false;
  if (a.shape === "l_shaped" || b.shape === "l_shaped") {
    const rightBoxes = itemSubBoxes(b);
    const compare = a.shape === "triangle" || a.shape === "trapezoid" || b.shape === "triangle" || b.shape === "trapezoid"
      ? prismsOverlap : boxClearanceOverlap;
    for (const left of itemSubBoxes(a)) for (const right of rightBoxes) if (compare(left, right, clearance)) return true;
    return false;
  }
  const pa = isWedgeItem(a) ? prismProfile(a) : undefined;
  const pb = isWedgeItem(b) ? prismProfile(b) : undefined;
  const axes: Point3[] = [];
  const addAxis = (axis: Point3) => {
    const norm = Math.hypot(axis.x, axis.y, axis.z);
    if (norm < 1e-9) return;
    const unit = { x: axis.x / norm, y: axis.y / norm, z: axis.z / norm };
    if (Math.max(Math.abs(unit.x), Math.abs(unit.y), Math.abs(unit.z)) >= 1 - 1e-14 ||
      axes.some(({ x, y, z }) => Math.abs(x * unit.x + y * unit.y + z * unit.z) >= 1 - 1e-14)) return;
    axes.push(unit);
  };
  for (const profile of [pa, pb]) {
    if (!profile) continue;
    addAxis(profile.normal);
    for (const axis of cardinalAxes) addAxis(cross(profile.edge, axis));
  }
  if (pa && pb) addAxis(cross(pa.edge, pb.edge));
  return axes.every((axis) => {
    const [a0, a1] = prismProjection(a, axis, pa);
    const [b0, b1] = prismProjection(b, axis, pb);
    return Math.min(a1 - b0, b1 - a0) + clearance * (Math.abs(axis.x) + Math.abs(axis.y)) > PACKING_EPS;
  });
}

/** Checks whether a shaped item translated along one axis intersects another solid at any point in the sweep. */
export function sweptPrismsOverlap(
  moving: ItemGeometry & { refId?: number },
  obstacle: ItemGeometry & { refId?: number },
  axis: PackingAxis,
  from: number,
  to: number,
): boolean {
  if (from === to) return prismsOverlap({ ...moving, [axis]: moving[axis] + from }, obstacle, 0);
  if (isLShapeItem(moving)) {
    return itemSubBoxes(moving).some((part) => sweptPrismsOverlap(part, obstacle, axis, from, to));
  }
  if (isLShapeItem(obstacle)) {
    return itemSubBoxes(obstacle).some((part) => sweptPrismsOverlap(moving, part, axis, from, to));
  }

  if (!isWedgeItem(moving) && !isWedgeItem(obstacle)) {
    const otherAxes = AXES.filter((candidate) => candidate !== axis);
    if (otherAxes.some((candidate) =>
      Math.min(moving[candidate] + moving[AXIS_DIM[candidate]], obstacle[candidate] + obstacle[AXIS_DIM[candidate]]) -
        Math.max(moving[candidate], obstacle[candidate]) <= PACKING_EPS)) return false;
    const minOffset = Math.min(from, to);
    const maxOffset = Math.max(from, to);
    return Math.min(moving[axis] + moving[AXIS_DIM[axis]] + maxOffset, obstacle[axis] + obstacle[AXIS_DIM[axis]]) -
      Math.max(moving[axis] + minOffset, obstacle[axis]) > PACKING_EPS;
  }

  const movingProfile = isWedgeItem(moving) ? prismProfile(moving) : undefined;
  const obstacleProfile = isWedgeItem(obstacle) ? prismProfile(obstacle) : undefined;
  const axes: Point3[] = cardinalAxes.map((cardinal) => ({ ...cardinal }));
  const addAxis = (candidate: Point3) => {
    const norm = Math.hypot(candidate.x, candidate.y, candidate.z);
    if (norm < 1e-9) return;
    const unit = { x: candidate.x / norm, y: candidate.y / norm, z: candidate.z / norm };
    if (Math.max(Math.abs(unit.x), Math.abs(unit.y), Math.abs(unit.z)) >= 1 - 1e-14 ||
      axes.some((existing) => Math.abs(existing.x * unit.x + existing.y * unit.y + existing.z * unit.z) >= 1 - 1e-14)) return;
    axes.push(unit);
  };
  for (const profile of [movingProfile, obstacleProfile]) {
    if (!profile) continue;
    addAxis(profile.normal);
    for (const cardinal of cardinalAxes) addAxis(cross(profile.edge, cardinal));
  }
  if (movingProfile && obstacleProfile) addAxis(cross(movingProfile.edge, obstacleProfile.edge));

  let allowedFrom = Math.min(from, to);
  let allowedTo = Math.max(from, to);
  for (const separatingAxis of axes) {
    const [movingMin, movingMax] = prismProjection(moving, separatingAxis, movingProfile);
    const [obstacleMin, obstacleMax] = prismProjection(obstacle, separatingAxis, obstacleProfile);
    const rate = separatingAxis[axis];
    if (Math.abs(rate) < 1e-12) {
      if (Math.min(movingMax, obstacleMax) - Math.max(movingMin, obstacleMin) <= PACKING_EPS) return false;
      continue;
    }
    const first = (obstacleMin + PACKING_EPS - movingMax) / rate;
    const second = (obstacleMax - PACKING_EPS - movingMin) / rate;
    allowedFrom = Math.max(allowedFrom, Math.min(first, second));
    allowedTo = Math.min(allowedTo, Math.max(first, second));
    if (allowedTo <= allowedFrom) return false;
  }
  return true;
}

/** Horizontal face at the item's minimum or maximum z, in world coordinates. */
function convexContactPolygon(item: ItemGeometry, top: boolean): Point2[] {
  if (!top && item.wedgePallet) {
    const turned = wedgePalletTurned(item);
    const L = (turned ? item.palletW : item.palletL) ?? item.L;
    const W = (turned ? item.palletL : item.palletW) ?? item.W;
    return rectangle(item.x + (item.L - L) / 2, item.y + (item.W - W) / 2, L, W);
  }
  if (!isWedgeItem(item)) return rectangle(item.x, item.y, item.L, item.W);
  const { wedgeAxis: u, wedgeHeightAxis: v } = item;
  const polygon = wedgeWorldPolygon2D(item);
  if (u !== "z" && v !== "z") return u === "x" ? polygon : polygon.map(([y, x]): Point2 => [x, y]).reverse();
  const elevation = item.z + (top ? item.H : 0);
  const coords = polygon.filter((p) => Math.abs(p[u === "z" ? 0 : 1] - elevation) <= 1e-8).map((p) => p[u === "z" ? 1 : 0]);
  if (coords.length < 2) return [];
  const min = Math.min(...coords);
  const span = Math.max(...coords) - min;
  if (span <= 0) return [];
  return (u === "z" ? v : u) === "x" ? rectangle(min, item.y, span, item.W) : rectangle(item.x, min, item.L, span);
}

export interface ContactFace { z: number; polygon: Point2[] }

/** Include step faces at their own elevation and remove the shared internal face. */
export function contactFaces(item: ItemGeometry, top: boolean): ContactFace[] {
  if (!isLShapeItem(item)) {
    const polygon = convexContactPolygon(item, top);
    return polygon.length ? [{ z: item.z + (top ? item.H : 0), polygon }] : [];
  }
  const boxes = itemSubBoxes(item);
  return boxes.flatMap((box, index) => {
    const other = boxes[1 - index];
    const z = box.z + (top ? box.H : 0);
    const face = (x: number, y: number, l: number, w: number) => l > 0 && w > 0 ? [{ z, polygon: rectangle(x, y, l, w) }] : [];
    if (item.wedgeHeightAxis === "z" && Math.abs(z - other.z - (top ? other.H : 0)) <= PACKING_EPS) {
      return index === 0 ? face(item.x, item.y, item.L, item.W) : [];
    }
    if (item.wedgeAxis !== "z" || Math.abs(z - other.z - (top ? 0 : other.H)) > PACKING_EPS) return face(box.x, box.y, box.L, box.W);
    // When U is vertical, the shorter rectangle covers a strip of the taller one.
    const v = item.wedgeHeightAxis;
    const end = box[v] + box[AXIS_DIM[v]];
    const left = Math.max(0, other[v] - box[v]);
    const right = Math.max(0, end - other[v] - other[AXIS_DIM[v]]);
    return v === "x" ? [...face(box.x, box.y, left, box.W), ...face(end - right, box.y, right, box.W)] :
      [...face(box.x, box.y, box.L, left), ...face(box.x, end - right, box.L, right)];
  });
}

export function contactPolygons(item: ItemGeometry, top: boolean): Point2[][] {
  const elevation = item.z + (top ? item.H : 0);
  return contactFaces(item, top).filter(({ z }) => Math.abs(z - elevation) <= PACKING_EPS).map(({ polygon }) => polygon);
}

export function fractionBefore(item: WedgeItem, axis: PackingAxis, boundary: number): number {
  if (isLShapeItem(item)) {
    return itemSubBoxes(item).reduce((sum, box) => sum + box.L * box.W * box.H *
      Math.max(0, Math.min(1, (boundary - box[axis]) / box[AXIS_DIM[axis]])), 0) / itemVolume(item);
  }
  const start = item[axis];
  const span = item[AXIS_DIM[axis]];
  const before = Math.max(0, Math.min(span, boundary - start));
  if (before === 0 || before === span || thirdAxis(item.wedgeAxis, item.wedgeHeightAxis) === axis) return before / span;
  const polygon = wedgeLocalPolygon2D(item);
  const u = item[AXIS_DIM[item.wedgeAxis]];
  const clip = axis === item.wedgeAxis ? rectangle(0, 0, before, item.h1) : rectangle(0, 0, u, before);
  return polygonIntersectionArea(polygon, clip) / polygonArea(polygon);
}

export function wedgeDimsText(item: ItemGeometry): string {
  return wedgeDimensions(item).join(" × ");
}

export function wedgeDimensions(item: ItemGeometry): [number | string, number, number | string] {
  if (item.wedgePallet) {
    const { shape, l, l2, w, h1, h2 } = item.wedgePallet;
    return [shape === "l_shaped" ? `${l}/${l2}` : l, w, `${h1}/${h2}`];
  }
  if (!isWedgeItem(item)) return [item.L, item.W, item.H];
  const l = item[AXIS_DIM[item.wedgeAxis]];
  return [item.shape === "l_shaped" ? `${l}/${item.l2}` : l, item[AXIS_DIM[thirdAxis(item.wedgeAxis, item.wedgeHeightAxis)]], `${item.h1}/${item.h2}`];
}

export type LShapePairMode = "vertical" | "horizontal";

export function lShapePairOffsets(l: number, l2: number, h: number, h2: number) {
  return {
    vertical: { du: Math.max(0, l - 2 * l2), dv: h - h2 },
    horizontal: { du: l - l2, dv: Math.max(0, h - 2 * h2) },
  };
}

export function matchingLShapeMate(a: ItemGeometry & { refId?: number }, b: ItemGeometry & { refId?: number }, requirePairId = true): boolean {
  if (a.refId !== b.refId || !isLShapeItem(a) || !isLShapeItem(b) || (requirePairId && (!a.pairId || a.pairId !== b.pairId)) ||
    Boolean(a.wedgeFlip) === Boolean(b.wedgeFlip) || a.wedgeAxis !== b.wedgeAxis ||
    a.wedgeHeightAxis !== b.wedgeHeightAxis || Boolean(a.wedgeSlopeReversed) !== Boolean(b.wedgeSlopeReversed) ||
    Boolean(a.wedgeHeightReversed) !== Boolean(b.wedgeHeightReversed) || Math.abs(a.l2 - b.l2) > PACKING_EPS ||
    Math.abs(a.h2 - b.h2) > PACKING_EPS || AXES.some((axis) => Math.abs(a[AXIS_DIM[axis]] - b[AXIS_DIM[axis]]) > PACKING_EPS)) return false;
  const base = a.wedgeFlip ? b : a;
  const flip = a.wedgeFlip ? a : b;
  const { wedgeAxis: u, wedgeHeightAxis: v } = base;
  const t = thirdAxis(u, v);
  if (t !== "z" && v !== "z") return false;
  return Math.abs(flip[t] - base[t]) <= PACKING_EPS && Object.values(lShapePairOffsets(base[AXIS_DIM[u]], base.l2, base.h1, base.h2))
    .some(({ du, dv }) =>
      Math.abs(flip[u] - base[u] - (base.wedgeSlopeReversed ? -du : du)) <= PACKING_EPS &&
      Math.abs(flip[v] - base[v] - (base.wedgeHeightReversed ? -dv : dv)) <= PACKING_EPS);
}

/** Matching slope, extrusion and origin are required to transmit load across a wedge seam. */
export function matchingWedgeMate(a: ItemGeometry & { refId?: number }, b: ItemGeometry & { refId?: number }, requirePairId = true): boolean {
  if (a.shape === "l_shaped" || b.shape === "l_shaped") return matchingLShapeMate(a, b, requirePairId);
  if ((requirePairId && (!a.pairId || a.pairId !== b.pairId)) || a.refId !== b.refId || !isWedgeItem(a) || !isWedgeItem(b) ||
    a.shape !== b.shape || Boolean(a.wedgeFlip) === Boolean(b.wedgeFlip) ||
    a.wedgeAxis !== b.wedgeAxis || a.wedgeHeightAxis !== b.wedgeHeightAxis ||
    Boolean(a.wedgeSlopeReversed) !== Boolean(b.wedgeSlopeReversed) || Boolean(a.wedgeHeightReversed) !== Boolean(b.wedgeHeightReversed)) return false;
  const base = a.wedgeFlip ? b : a;
  const flip = a.wedgeFlip ? a : b;
  return Math.abs(a.h1 - b.h1) <= PACKING_EPS && Math.abs(a.h2 - b.h2) <= PACKING_EPS && AXES.every((axis) =>
    Math.abs(a[AXIS_DIM[axis]] - b[AXIS_DIM[axis]]) <= PACKING_EPS &&
    Math.abs(flip[axis] - base[axis] - (axis === a.wedgeHeightAxis ? (a.wedgeHeightReversed ? -a.h2 : a.h2) : 0)) <= PACKING_EPS);
}
