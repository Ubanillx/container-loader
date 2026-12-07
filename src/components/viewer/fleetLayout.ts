import type { ContainerResult, ContainerSpec } from "@/lib/packing/types";

export const LANE_GAP_Z = 1800;
export const BAY_GAP_X = 2800;

export interface FleetPlacement {
  containerIdx: number;
  offsetX: number;
  offsetZ: number;
  spec: ContainerSpec;
}

export interface FleetLayout {
  placements: FleetPlacement[];
  bounds: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    minZ: number;
    maxZ: number;
    length: number;
    width: number;
    height: number;
    centerX: number;
    centerY: number;
    centerZ: number;
  };
  rows: number;
  cols: number;
}

function boundsFor(placements: FleetPlacement[]) {
  const maxX = Math.max(0, ...placements.map(({ offsetX, spec }) => offsetX + spec.l));
  const maxY = Math.max(0, ...placements.map(({ spec }) => spec.h));
  const maxZ = Math.max(0, ...placements.map(({ offsetZ, spec }) => offsetZ + spec.w));
  return {
    minX: 0,
    maxX,
    minY: 0,
    maxY,
    minZ: 0,
    maxZ,
    length: maxX,
    width: maxZ,
    height: maxY,
    centerX: maxX / 2,
    centerY: maxY / 2,
    centerZ: maxZ / 2,
  };
}

export function computeFleetLayout(containers: ContainerResult[]): FleetLayout {
  const count = containers.length;
  if (count <= 1) {
    const placements = count ? [{ containerIdx: 0, offsetX: 0, offsetZ: 0, spec: containers[0].spec }] : [];
    return { placements, bounds: boundsFor(placements), rows: count, cols: count };
  }

  const maxCols = Math.min(count, Math.ceil(Math.sqrt(count)) + 1);
  let cols = 1;
  let bestScore = Number.POSITIVE_INFINITY;
  for (let candidate = 1; candidate <= maxCols; candidate++) {
    const rows = Math.ceil(count / candidate);
    const columnLengths = Array.from({ length: candidate }, (_, col) =>
      Math.max(...containers.filter((_, index) => index % candidate === col).map(({ spec }) => spec.l)));
    const rowWidths = Array.from({ length: rows }, (_, row) =>
      Math.max(...containers.slice(row * candidate, (row + 1) * candidate).map(({ spec }) => spec.w)));
    const length = columnLengths.reduce((sum, value) => sum + value, 0) + (candidate - 1) * BAY_GAP_X;
    const width = rowWidths.reduce((sum, value) => sum + value, 0) + (rows - 1) * LANE_GAP_Z;
    const score = Math.abs(Math.log((length / width) / 1.45));
    if (score < bestScore) {
      bestScore = score;
      cols = candidate;
    }
  }

  const rows = Math.ceil(count / cols);
  const columnLengths = Array.from({ length: cols }, (_, col) =>
    Math.max(...containers.filter((_, index) => index % cols === col).map(({ spec }) => spec.l)));
  const rowWidths = Array.from({ length: rows }, (_, row) =>
    Math.max(...containers.slice(row * cols, (row + 1) * cols).map(({ spec }) => spec.w)));
  const columnOffsets = columnLengths.map((_, col) =>
    columnLengths.slice(0, col).reduce((sum, value) => sum + value + BAY_GAP_X, 0));
  const rowOffsets = rowWidths.map((_, row) =>
    rowWidths.slice(0, row).reduce((sum, value) => sum + value + LANE_GAP_Z, 0));
  const placements = containers.map(({ spec }, containerIdx) => {
    const col = containerIdx % cols;
    const row = Math.floor(containerIdx / cols);
    return { containerIdx, offsetX: columnOffsets[col], offsetZ: rowOffsets[row], spec };
  });

  return { placements, bounds: boundsFor(placements), rows, cols };
}
