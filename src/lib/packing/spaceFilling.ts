import type { ContainerSpec } from "./types";
import { usableHeight } from "./units";
import { checkPackingTime } from "./validate";
import type { WedgeGridCell as Cell, WedgeGridPlan as Plan } from "./wedgePacking";

// Each footprint includes the trailing horizontal gap. Adjacent blocks can
// share a boundary and the last block reserves the gap at the wall.
interface Space {
  x: number;
  y: number;
  z: number;
  endX: number;
  endY: number;
  top: number;
}

function contains(a: Space, b: Space) {
  return a.x <= b.x && a.y <= b.y && a.z <= b.z && a.endX >= b.endX && a.endY >= b.endY && a.top >= b.top;
}

// Keep overlapping maximal spaces so a pocket spanning several floors is
// available as a whole. Recompute after every accepted placement.
function emptySpaces(plan: Plan, base: Plan[], spec: ContainerSpec, gap: number) {
  let spaces: Space[] = [{ x: gap, y: gap, z: 0, endX: spec.l, endY: spec.w, top: usableHeight(spec) }];
  for (const cell of plan.cells) {
    checkPackingTime();
    const [l, w, h] = cell.orientation.dims;
    const z = cell.z ?? 0;
    const endX = cell.x + cell.nx * (l + gap);
    const endY = cell.y + cell.ny * (w + gap);
    const single = base.find(p => p.code === cell.orientation.code)?.single ?? cell.orientation;
    const top = z + cell.pairs * h + cell.singles * single.dims[2];
    const next: Space[] = [];
    for (const s of spaces) {
      if (endX <= s.x || endY <= s.y || top <= s.z || cell.x >= s.endX || cell.y >= s.endY || z >= s.top) {
        next.push(s);
        continue;
      }
      if (cell.x > s.x) next.push({ ...s, endX: cell.x });
      if (cell.y > s.y) next.push({ ...s, endY: cell.y });
      if (z > s.z) next.push({ ...s, top: z });
      if (endX < s.endX) next.push({ ...s, x: endX });
      if (endY < s.endY) next.push({ ...s, y: endY });
      if (top < s.top) next.push({ ...s, z: top });
    }
    spaces = [];
    for (const candidate of next) {
      if (spaces.some(s => contains(s, candidate))) continue;
      spaces = spaces.filter(s => !contains(candidate, s));
      spaces.push(candidate);
    }
  }
  return spaces;
}

/** Use the same legal pair offsets, orientation locks and single-column
 * limits as the original grid. Actual supports and access depend on the
 * surrounding cargo and must be checked on the expanded container. */
export function fillCandidates(plan: Plan, base: Plan[], spec: ContainerSpec, gap: number) {
  const candidates = new Map<string, Cell>();
  const fit = (span: number, pitch: number) => Math.floor((span + 1e-9) / pitch);
  for (const { x, y, z, endX, endY, top } of emptySpaces(plan, base, spec, gap)) {
    for (const template of base) {
      const column = template.cells[0];
      const { orientation } = column;
      const [l, w, h] = orientation.dims;
      const paired = column.pairs > 0;
      const units = paired ? 2 : 1;
      const nx = fit(endX - x, l + gap);
      const ny = fit(endY - y, w + gap);
      const layers = Math.min(column.pairs || column.singles, fit(top - z, h));
      if (!nx || !ny || !layers) continue;
      // Try a full block first, then a single level or unit if the block
      // overloads a support or blocks the previously verified entry lane.
      for (const [cols, rows, levels] of [[nx, ny, layers], [nx, ny, 1], [1, 1, 1]]) {
        const key = [orientation.code, l, w, h, x, y, z, cols, rows, levels, units].join("/");
        candidates.set(key, { orientation, x, y, z, nx: cols, ny: rows, pairs: paired ? levels : 0, singles: paired ? 0 : levels });
      }
    }
  }
  return [...candidates.values()];
}
