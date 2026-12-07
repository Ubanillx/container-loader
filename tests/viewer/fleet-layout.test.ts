import { describe, expect, it } from "vitest";
import { computeFleetLayout, BAY_GAP_X, LANE_GAP_Z } from "@/components/viewer/fleetLayout";
import type { ContainerResult } from "@/lib/packing/types";
import { containerSpec } from "../packing/fixtures";

function containers(count: number, type: "20GP" | "40HQ" = "40HQ"): ContainerResult[] {
  return Array.from({ length: count }, (_, index) => ({
    index,
    items: [],
    usedWeight: 0,
    usedVol: 0,
    loadRate: 0,
    warnings: [],
    spec: containerSpec(type),
  }));
}

describe("computeFleetLayout", () => {
  it.each([1, 2, 3, 4, 6, 9])("lays out %i containers without overlap", (count) => {
    const layout = computeFleetLayout(containers(count));
    expect(layout.placements).toHaveLength(count);
    expect(layout.bounds.minX).toBe(0);
    expect(layout.bounds.minZ).toBe(0);
    expect(layout.bounds.maxX).toBe(Math.max(...layout.placements.map(({ offsetX, spec }) => offsetX + spec.l)));
    expect(layout.bounds.maxZ).toBe(Math.max(...layout.placements.map(({ offsetZ, spec }) => offsetZ + spec.w)));
    expect(layout.bounds.maxY).toBe(Math.max(...layout.placements.map(({ spec }) => spec.h)));
    expect(layout.bounds.centerX).toBe(layout.bounds.length / 2);
    expect(layout.bounds.centerZ).toBe(layout.bounds.width / 2);
    expect(Number.isFinite(layout.bounds.length / layout.bounds.width)).toBe(true);
    for (let left = 0; left < count; left++) {
      for (let right = left + 1; right < count; right++) {
        const a = layout.placements[left];
        const b = layout.placements[right];
        const overlapX = a.offsetX < b.offsetX + b.spec.l && a.offsetX + a.spec.l > b.offsetX;
        const overlapZ = a.offsetZ < b.offsetZ + b.spec.w && a.offsetZ + a.spec.w > b.offsetZ;
        expect(overlapX && overlapZ).toBe(false);
      }
    }
  });

  it("keeps mixed container sizes in non-overlapping bays", () => {
    const mixed = [
      { ...containers(1, "20GP")[0], index: 0 },
      { ...containers(1, "40HQ")[0], index: 1 },
      { ...containers(1, "20GP")[0], index: 2, spec: { ...containerSpec("20GP"), l: 13200, w: 2500 } },
    ];
    const layout = computeFleetLayout(mixed);
    for (let left = 0; left < mixed.length; left++) {
      for (let right = left + 1; right < mixed.length; right++) {
        const a = layout.placements[left];
        const b = layout.placements[right];
        const overlapX = a.offsetX < b.offsetX + b.spec.l && a.offsetX + a.spec.l > b.offsetX;
        const overlapZ = a.offsetZ < b.offsetZ + b.spec.w && a.offsetZ + a.spec.w > b.offsetZ;
        expect(overlapX && overlapZ).toBe(false);
      }
    }
    if (layout.cols > 1) expect(layout.placements.some(({ offsetX }) => offsetX >= BAY_GAP_X)).toBe(true);
    if (layout.rows > 1) expect(layout.placements.some(({ offsetZ }) => offsetZ >= LANE_GAP_Z)).toBe(true);
    expect(BAY_GAP_X).toBeGreaterThan(0);
    expect(LANE_GAP_Z).toBeGreaterThan(0);
  });

  it("returns an empty centered layout for no containers", () => {
    expect(computeFleetLayout([])).toMatchObject({ placements: [], rows: 0, cols: 0, bounds: { length: 0, width: 0 } });
  });

  it("keeps one container at the origin", () => {
    expect(computeFleetLayout(containers(1)).placements[0]).toMatchObject({ containerIdx: 0, offsetX: 0, offsetZ: 0 });
  });

  it("selects compact rows for common fleet sizes", () => {
    expect(computeFleetLayout(containers(2)).cols).toBe(1);
    expect(computeFleetLayout(containers(3)).cols).toBe(1);
    expect(computeFleetLayout(containers(4, "20GP")).cols).toBe(2);
    expect(computeFleetLayout(containers(6)).cols).toBe(2);
    expect(computeFleetLayout(containers(9)).cols).toBeLessThanOrEqual(4);
  });
});
