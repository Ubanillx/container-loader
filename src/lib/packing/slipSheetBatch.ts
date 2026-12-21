import { MAX_PACKING_ITEMS, PACKING_EPS } from "./constants";
import { canUseSlipSheet, DEFAULT_SHEET_FLAPS, DEFAULT_SHEET_ANGLE_DEG, sheetMembership,
  validSheetFlaps, withContainerSlipSheets, type SlipSheetFlaps } from "./slipSheets";
import type { PackedItem, PackingResult, SlipSheet } from "./types";

export interface SlipSheetBatchRule extends SlipSheetFlaps {
  cartonsPerLayer: number;
  layersPerSheet: number;
}

export const DEFAULT_SHEET_BATCH: SlipSheetBatchRule = {
  cartonsPerLayer: 3, layersPerSheet: 2, ...DEFAULT_SHEET_FLAPS,
};

export function validBatchCounts({ cartonsPerLayer, layersPerSheet }: SlipSheetBatchRule) {
  return Number.isSafeInteger(cartonsPerLayer) && cartonsPerLayer > 0 &&
    Number.isSafeInteger(layersPerSheet) && layersPerSheet > 0 && cartonsPerLayer * layersPerSheet <= MAX_PACKING_ITEMS;
}

// Neighbours are full, aligned faces. Different SKUs can share a sheet.
interface Cell {
  index: number;
  item: PackedItem;
  nextX?: Cell;
  nextY?: Cell;
  above?: Cell;
  spanX: number;
  spanY: number;
  height: number;
}

function position(x: number, y: number, z: number) {
  return [x, y, z].map((mm) => Math.round(mm / PACKING_EPS)).join("/");
}

function linkNeighbours(cells: Cell[], gap: number, layers: number) {
  // In reverse loading order, the run lengths ahead of each cell are already known.
  const at = new Map<string, Cell>();
  for (let i = cells.length - 1; i >= 0; i--) {
    const cell = cells[i];
    const { x, y, z, L, W, H } = cell.item;
    const above = at.get(position(x, y, z + H));
    if (above && above.item.L === L && above.item.W === W) {
      cell.above = above;
      cell.height += above.height;
    }
    if (cell.height >= layers) {
      const nextX = at.get(position(x + L + gap, y, z));
      const nextY = at.get(position(x, y + W + gap, z));
      if (nextX && nextX.item.W === W && nextX.height >= layers) {
        cell.nextX = nextX;
        cell.spanX += nextX.spanX;
      }
      if (nextY && nextY.item.L === L && nextY.height >= layers) {
        cell.nextY = nextY;
        cell.spanY += nextY.spanY;
      }
    }
    at.set(position(x, y, z), cell);
  }
}

function layerShapes(count: number) {
  // Prefer a row across the container, then try other complete rectangular grids.
  const shapes = [];
  for (let nx = 1; nx <= count; nx++) {
    if (count % nx === 0) shapes.push({ nx, ny: count / nx });
  }
  return shapes;
}

function matchGroup(start: Cell, nx: number, ny: number, layers: number, available: Set<number>) {
  if (start.spanX < nx || start.spanY < ny) return;
  const base: Cell[] = [];
  let row: Cell | undefined = start;
  for (let ix = 0; ix < nx; ix++) {
    if (!row || row.spanY < ny) return;
    let cell: Cell | undefined = row;
    for (let iy = 0; iy < ny; iy++) {
      if (!cell || !available.has(cell.index)) return;
      if (ix && base[base.length - ny].nextX !== cell) return;
      base.push(cell);
      cell = cell.nextY;
    }
    row = row.nextX;
  }

  const indices = base.map((cell) => cell.index);
  let level = base;
  for (let layer = 1; layer < layers; layer++) {
    // All base cells have sufficient height. Check that each new layer starts level.
    level = level.map((cell) => cell.above!);
    for (const cell of level) {
      if (!available.has(cell.index) || Math.abs(cell.item.z - level[0].item.z) > PACKING_EPS) return;
      indices.push(cell.index);
    }
  }
  return indices.sort((a, b) => a - b);
}

/** Pure preview. A caller can commit the returned result in one workspace write. */
export function planSlipSheetBatch(result: PackingResult, containerIndex: number, rule = DEFAULT_SHEET_BATCH) {
  const container = result.containers[containerIndex];
  if (!container) throw new Error("柜号超出当前装柜结果");
  if (!validBatchCounts(rule)) throw new Error("每层箱数和层数须为正整数，每张纸滑托的箱数不能超过 " + MAX_PACKING_ITEMS);
  const { cartonsPerLayer, layersPerSheet, sides, overhangMm, angleDeg = DEFAULT_SHEET_ANGLE_DEG } = rule;
  if (!validSheetFlaps(rule)) throw new Error("请核对纸滑托翻边长度、夹角及方向，方向须唯一");

  const existing = container.slipSheets ?? [];
  const assigned = sheetMembership(existing);
  const cells: Cell[] = [];
  const available = new Set<number>();
  container.items.forEach((item, index) => {
    if (assigned.has(index) || !canUseSlipSheet(item)) return;
    cells.push({ item, index, height: 1, spanX: 1, spanY: 1 });
    available.add(index);
  });
  cells.sort((a, b) => a.item.z - b.item.z || a.item.x - b.item.x || a.item.y - b.item.y);
  linkNeighbours(cells, container.gap ?? result.gap ?? 0, layersPerSheet);
  const levels = new Map<number, Cell[]>();
  for (const cell of cells) {
    if (cell.height < layersPerSheet) continue;
    const z = cell.item.z;
    const level = levels.get(z);
    if (level) level.push(cell);
    else levels.set(z, [cell]);
  }
  const shapes = layerShapes(cartonsPerLayer);
  const sheets: SlipSheet[] = [];
  let id = existing.reduce((max, sheet) => Math.max(max, sheet.id), 0);
  // Complete the widthwise runs across a whole level before trying lengthwise
  // groups, so a loose end carton cannot break several complete rows.
  for (const level of levels.values()) {
    for (const { nx, ny } of shapes) {
      for (const cell of level) {
        if (!available.has(cell.index)) continue;
        const itemIndices = matchGroup(cell, nx, ny, layersPerSheet, available);
        if (!itemIndices) continue;
        sheets.push({ id: ++id, itemIndices, sides: [...sides], overhangMm, angleDeg });
        for (const index of itemIndices) available.delete(index);
      }
    }
  }
  return {
    result: sheets.length ? withContainerSlipSheets(result, containerIndex, [...existing, ...sheets]) : result,
    sheets,
    coveredCartonCount: cells.length - available.size,
    existingCartonCount: assigned.size,
    skippedUnitCount: container.items.length - cells.length - assigned.size,
    unassignedIndices: [...available],
  };
}

export type SlipSheetBatchPlan = ReturnType<typeof planSlipSheetBatch>;
