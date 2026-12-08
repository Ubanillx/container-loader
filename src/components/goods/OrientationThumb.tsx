import { orientationDims, type OrientationCode } from "@/lib/packing/orientation";
import type { Goods } from "@/lib/packing/types";
import { isWedgeGood, validLShapeCutout, wedgeAxes, wedgeLocalPolygon2D, type Point2 } from "@/lib/packing/wedge";

type Point3 = [number, number, number];
const fallback: Point3 = [1.6, 1, 0.65];

function project([x, y, z]: Point3): Point2 {
  return [x - 0.56 * y, 0.22 * x + 0.38 * y - z];
}

export function OrientationThumb({ good, code }: { good: Goods; code: OrientationCode }) {
  const entered: Point3 = [good.l, good.w, good.h];
  const [l, w, h] = entered.every((n) => Number.isFinite(n) && n > 0) ? entered : fallback;
  const [L, W, H] = orientationDims(code, l, w, h);
  let profile: Point2[] = [[0, 0], [l, 0], [l, h], [0, h]];
  if (isWedgeGood(good)) {
    const h2 = good.shape === "triangle" && !good.h2 ? 0 : validLShapeCutout(good.h2, h) ? good.h2! : h / 2;
    const l2 = validLShapeCutout(good.l2, l) ? good.l2 : l / 2;
    profile = wedgeLocalPolygon2D({ x: 0, y: 0, z: 0, L, W, H, ...wedgeAxes(code), shape: good.shape, h1: h, h2, l2 });
  }

  const at = ([u, v]: Point2, depth: number) => orientationDims(code, u, depth, v);
  const projected = profile.flatMap((point) => [project(at(point, 0)), project(at(point, w))]);
  const minX = Math.min(...projected.map(([x]) => x));
  const maxX = Math.max(...projected.map(([x]) => x));
  const minY = Math.min(...projected.map(([, y]) => y));
  const maxY = Math.max(...projected.map(([, y]) => y));
  const scale = Math.min(36 / (maxX - minX), 25 / (maxY - minY));
  const points = (vertices: Point3[]) => vertices.map((vertex) => {
    const [x, y] = project(vertex);
    return `${22 + (x - (minX + maxX) / 2) * scale},${14.5 + (y - (minY + maxY) / 2) * scale}`;
  }).join(" ");

  const faceTone = ([nx, ny, nz]: Point3) => nz > Math.max(nx, ny) ? "top" : ny > nx ? "front" : "side";
  const cap = faceTone(at([0, 0], 1));
  const sides = profile.flatMap((a, index) => {
    const b = profile[(index + 1) % profile.length];
    const normal = at([b[1] - a[1], a[0] - b[0]], 0);
    // The projection looks toward the origin from positive x, y and z.
    if (0.56 * normal[0] + normal[1] + 0.5032 * normal[2] <= 0) return [];
    return [{ index, tone: faceTone(normal), polygon: points([at(a, 0), at(b, 0), at(b, w), at(a, w)]) }];
  });

  return (
    <svg className="orient-thumb" viewBox="0 0 44 34" width="44" height="34" aria-hidden="true" data-shape={good.shape ?? "box"}>
      <polygon className={`orient-face orient-face-${cap}`} points={points(profile.map((point) => at(point, w)))} />
      {sides.map(({ index, tone, polygon }) => <polygon key={index} className={`orient-face orient-face-${tone}`} points={polygon} />)}
      {!isWedgeGood(good) && <polyline className="orient-original-top" points={points([at([l * 0.28, h], w * 0.72), at([l * 0.72, h], w * 0.72)])} />}
      <path className="orient-axis" d="M4 27.5V32H39.5m-2-1.5 2 1.5-2 1.5" />
    </svg>
  );
}
