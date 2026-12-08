import type { PackedItem, PackingAxis } from "@/lib/packing/types";
import { AXIS_DIM, contactPolygons, isLShapeItem, isSlopeUpWedge, isWedgeItem, itemSubBoxes, pointInsideItem, polygonArea,
  thirdAxis, wedgePalletCarton, wedgeTopSlope, wedgeWorldPolygon2D, type ItemGeometry, type Point2 } from "@/lib/packing/wedge";

export const NAME_LABEL_LIMIT = 3000;
const FACE_GAP = 2;
const ASPECT = 512 / 144;

export const NAME_LABEL_FONT = '700 70px system-ui, "Microsoft YaHei", -apple-system, sans-serif';

export function measureNameLabel(name: string, measureText: (text: string) => number) {
  let text = name.trim() || "未命名货物";
  let width = measureText(text);
  if (width > 600) {
    let prefix = "";
    for (const character of text) {
      const next = prefix + character;
      if (measureText(next + "…") > 600) break;
      prefix = next;
    }
    text = prefix + "…";
    width = measureText(text);
  }
  return { text, width: Math.ceil(width) + 40, height: 120 };
}

type Point = Record<PackingAxis, number>;
type Face = PackingAxis;
interface LabelSurface {
  face: Face;
  center: Point;
  width: number;
  height: number;
  slope?: { axis: "x" | "y"; rise: number };
}

function rectangleInConvexFace(polygon: Point2[], aspect: number) {
  const minX = Math.min(...polygon.map(([x]) => x));
  const minY = Math.min(...polygon.map(([, y]) => y)), maxY = Math.max(...polygon.map(([, y]) => y));
  const levels = [...new Set([...polygon.map(([, y]) => y), (minY + maxY) / 2, minY + (maxY - minY) / 4,
    minY + (maxY - minY) * 0.75])].sort((a, b) => a - b);
  const rows = levels.map((level) => {
    const xs: number[] = [];
    for (const [index, [x, y]] of polygon.entries()) {
      const [nextX, nextY] = polygon[(index + 1) % polygon.length];
      if (y === level) xs.push(x);
      if ((y < level && level < nextY) || (nextY < level && level < y)) xs.push(x + (nextX - x) * (level - y) / (nextY - y));
    }
    return { left: Math.min(...xs), right: Math.max(...xs), level };
  });
  let best = { x: minX, y: minY, width: 0, height: 0 };
  for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) {
    const left = Math.max(rows[i].left, rows[j].left), right = Math.min(rows[i].right, rows[j].right);
    const width = right - left, height = rows[j].level - rows[i].level;
    if (Math.min(width, height * aspect) > Math.min(best.width, best.height * aspect)) {
      best = { x: (left + right) / 2, y: (rows[i].level + rows[j].level) / 2, width, height };
    }
  }
  return best;
}

function faceSurface(item: ItemGeometry, face: Face, aspect: number): LabelSurface | undefined {
  const horizontal = face === "x" ? "y" : "x";
  const vertical = face === "z" ? "y" : "z";
  const plane = item[face] + item[AXIS_DIM[face]];
  if (face === "z" && isSlopeUpWedge(item) && isWedgeItem(item) && item.wedgeAxis !== "z") {
    return { face, center: { x: item.x + item.L / 2, y: item.y + item.W / 2, z: item.z + (item.h1 + item.h2) / 2 },
      width: item.L, height: item.W, slope: { axis: item.wedgeAxis, rise: wedgeTopSlope(item) } };
  }
  if (isLShapeItem(item)) {
    const parts = itemSubBoxes(item).filter((part) => Math.abs(part[face] + part[AXIS_DIM[face]] - plane) < 1e-7);
    const part = parts.reduce<ItemGeometry | undefined>((best, part) =>
      !best || part[AXIS_DIM[horizontal]] * part[AXIS_DIM[vertical]] > best[AXIS_DIM[horizontal]] * best[AXIS_DIM[vertical]] ? part : best, undefined);
    if (!part) return;
    return { face, center: { x: part.x + part.L / 2, y: part.y + part.W / 2, z: part.z + part.H / 2, [face]: plane },
      width: part[AXIS_DIM[horizontal]], height: part[AXIS_DIM[vertical]] };
  }
  if (isWedgeItem(item)) {
    const extrusion = thirdAxis(item.wedgeAxis, item.wedgeHeightAxis);
    const points = face === "z" ? contactPolygons(item, true)[0] : face === extrusion
      ? wedgeWorldPolygon2D(item).map(([u, v]): Point2 => item.wedgeAxis === horizontal ? [u, v] : [v, u])
      : wedgeWorldPolygon2D(item).filter((point) => Math.abs(point[face === item.wedgeAxis ? 0 : 1] - plane) < 1e-7)
        .flatMap((point) => {
          const other = point[face === item.wedgeAxis ? 1 : 0];
          const start = item[extrusion], end = start + item[AXIS_DIM[extrusion]];
          return extrusion === horizontal ? [[start, other], [end, other]] as Point2[] : [[other, start], [other, end]] as Point2[];
        });
    if (!points || points.length < 3) return;
    const polygon = face !== "z" && face !== extrusion ? [points[0], points[1], points[3], points[2]] : points;
    if (!(polygonArea(polygon) > 0)) return;
    const rect = rectangleInConvexFace(polygon, aspect);
    if (!(rect.width > 0 && rect.height > 0)) return;
    return { face, center: { [face]: plane, [horizontal]: rect.x, [vertical]: rect.y } as Point, width: rect.width, height: rect.height };
  }
  return { face, center: { x: item.x + item.L / 2, y: item.y + item.W / 2, z: item.z + item.H / 2, [face]: plane },
    width: item[AXIS_DIM[horizontal]], height: item[AXIS_DIM[vertical]] };
}

export function cargoNameSurfaces(item: PackedItem, aspect = ASPECT): LabelSurface[] {
  const solids = item.wedgePallet?.cartons.map((carton) => wedgePalletCarton(item, carton)) ?? [item];
  return (["z", "y", "x"] as const).flatMap((face) => {
    const bound = item[face] + item[AXIS_DIM[face]];
    let largest: LabelSurface | undefined;
    for (const solid of solids) {
      if (solid[face] + solid[AXIS_DIM[face]] < bound - 1e-7) continue;
      const surface = faceSurface(solid, face, aspect);
      if (!surface) continue;
      const width = Math.min(surface.width * 0.88, surface.height * 0.72 * aspect, 1400);
      if (!largest || largest.width < width) largest = { ...surface, width, height: width / aspect };
    }
    return largest ? [largest] : [];
  });
}

/** Spatial buckets are local to a scene build and do not mutate the rendered result. */
export function createNameOcclusionIndex(items: PackedItem[]) {
  const cell = 500;
  const buckets = new Map<string, PackedItem[]>();
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  for (const item of items) {
    for (let x = Math.floor(item.x / cell); x <= Math.floor((item.x + item.L) / cell); x++)
      for (let y = Math.floor(item.y / cell); y <= Math.floor((item.y + item.W) / cell); y++)
        for (let z = Math.floor(item.z / cell); z <= Math.floor((item.z + item.H) / cell); z++) {
          const id = key(x, y, z);
          const bucket = buckets.get(id);
          if (bucket) bucket.push(item);
          else buckets.set(id, [item]);
        }
  }
  return (item: PackedItem, surface: LabelSurface) => {
    const { face, center, slope } = surface;
    const horizontal = face === "x" ? "y" : "x";
    const vertical = face === "z" ? "y" : "z";
    const blocked = (u: number, v: number) => {
      const point = { ...center, [horizontal]: center[horizontal] + u, [vertical]: center[vertical] + v };
      if (slope) point.z += (point[slope.axis] - center[slope.axis]) * slope.rise;
      const start = point[face];
      const near = start + 1e-6;
      const far = start + FACE_GAP + 1e-6;
      const blockedAt = (distance: number) => {
        point[face] = distance;
        const bucket = buckets.get(key(Math.floor(point.x / cell), Math.floor(point.y / cell), Math.floor(point.z / cell))) ?? [];
        return bucket.some((other) => {
          if (other === item || other[face] > far) return false;
          const lower = Math.max(start, other[face]);
          const upper = Math.min(far, other[face] + other[AXIS_DIM[face]]);
          if (!(upper > lower)) return false;
          const test = { ...point, [face]: (lower + upper) / 2 };
          if (!other.wedgePallet) return pointInsideItem(other, test);
          if (pointInsideItem({ ...other, H: other.palletH ?? 0 }, test)) return true;
          return other.wedgePallet.cartons.some((carton) => {
            const solid = wedgePalletCarton(other, carton);
            const min = Math.max(start, solid[face]), max = Math.min(far, solid[face] + solid[AXIS_DIM[face]]);
            return max > min && pointInsideItem(solid, { ...point, [face]: (min + max) / 2 });
          });
        });
      };
      return blockedAt(far) || (Math.floor(near / cell) !== Math.floor(far / cell) && blockedAt(near));
    };
    return blocked(0, 0) || [[-1, -1], [-1, 1], [1, -1], [1, 1]]
      .filter(([u, v]) => blocked(surface.width * u / 4, surface.height * v / 4)).length >= 3;
  };
}

export function visibleNameSurfaces(item: PackedItem, blocked: ReturnType<typeof createNameOcclusionIndex>, limit: number, selected: boolean, aspect = ASPECT) {
  return cargoNameSurfaces(item, aspect).filter((surface) => selected || !blocked(item, surface)).slice(0, limit);
}
