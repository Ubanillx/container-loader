import type { ContainerResult, SlipSheet, SlipSheetSide } from "@/lib/packing/types";
import { slipSheetLayout } from "@/lib/packing/slipSheets";

// Scene Y is height. The sheet and its folded flaps are double-sided, zero-thickness faces.
type Point = [number, number, number];

export function sheetVertices(container: ContainerResult, sheets: SlipSheet[]) {
  const paper: number[] = [];
  const edges: number[] = [];
  for (const sheet of sheets) {
    const { group, blank, projectionMm, riseMm } = slipSheetLayout(container, sheet);
    const { x, y, z, L, W } = riseMm ? group : blank;
    const a: Point = [x, z, y];
    const b: Point = [x + L, z, y];
    const c: Point = [x + L, z, y + W];
    const d: Point = [x, z, y + W];
    paper.push(...a, ...b, ...c, ...a, ...c, ...d);
    edges.push(...a, ...b, ...b, ...c, ...c, ...d, ...d, ...a);
    if (!riseMm) continue;

    const flap = (side: SlipSheetSide, start: Point, end: Point, dx: number, dy: number) => {
      if (!sheet.sides.includes(side)) return;
      const lift = (point: Point): Point => [point[0] + dx, z + riseMm, point[2] + dy];
      const topStart = lift(start);
      const topEnd = lift(end);
      paper.push(...start, ...end, ...topEnd, ...start, ...topEnd, ...topStart);
      edges.push(...start, ...topStart, ...topStart, ...topEnd, ...topEnd, ...end);
    };
    flap("door", b, c, projectionMm, 0);
    flap("yMax", c, d, 0, projectionMm);
    flap("inner", d, a, -projectionMm, 0);
    flap("yMin", a, b, 0, -projectionMm);
  }
  return { paper, edges };
}
