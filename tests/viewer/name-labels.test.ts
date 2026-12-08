import { describe, expect, it } from "vitest";
import { cargoNameSurfaces, createNameOcclusionIndex, measureNameLabel, NAME_LABEL_LIMIT, visibleNameSurfaces } from "@/components/viewer/nameLabels";
import type { PackedItem } from "@/lib/packing/types";
import { pointInsideItem } from "@/lib/packing/wedge";

const cargo = (patch: Partial<PackedItem> = {}): PackedItem => ({ refId: 1, name: "Carton", x: 0, y: 0, z: 0,
  L: 600, W: 400, H: 500, count: 1, weight: 1000, priority: 2, group: "", isPallet: false, ...patch });

describe("cargo name faces", () => {
  it("fills the texture with short names and fits each measured aspect inside the real face", () => {
    const measure = (text: string) => [...text].reduce((width, char) => width + (/^[\x20-\x7e]$/.test(char) ? 37 : 70), 0);
    for (const name of ["普通方箱", "38 L型箱"]) {
      const label = measureNameLabel(name, measure);
      expect(label.text).toBe(name);
      expect(measure(label.text) / label.width).toBeGreaterThan(0.85);
      const aspect = label.width / label.height;
      const [large] = cargoNameSurfaces(cargo({ L: 1800, W: 900 }), aspect);
      const [shallow] = cargoNameSurfaces(cargo({ L: 600, W: 120 }), aspect);
      expect(large.width).toBe(1400);
      expect(large.width / large.height).toBeCloseTo(aspect);
      expect(shallow.height).toBeCloseTo(120 * 0.72);
      expect(shallow.width).toBeLessThanOrEqual(600 * 0.88);
    }
    const long = measureNameLabel("箱".repeat(30), measure);
    expect(long.text).toBe("箱".repeat(7) + "…");
    expect(long.width).toBeLessThanOrEqual(640);
  });

  it("centers labels on the positive top, side and door faces", () => {
    const faces = cargoNameSurfaces(cargo());
    expect(faces.map(({ face, center }) => [face, center])).toEqual([
      ["z", { x: 300, y: 200, z: 500 }], ["y", { x: 300, y: 400, z: 250 }], ["x", { x: 600, y: 200, z: 250 }],
    ]);
    expect(faces.every(({ width, height }) => width > height && width <= 600)).toBe(true);
  });

  it("fits L-shaped labels into solid sections and skips a triangle's degenerate end", () => {
    const l = cargo({ shape: "l_shaped", l2: 300, h2: 250, h1: 500, wedgeAxis: "x", wedgeHeightAxis: "z" });
    const faces = cargoNameSurfaces(l);
    expect(faces[0].center).toEqual({ x: 150, y: 200, z: 500 });
    expect(faces[2].center).toEqual({ x: 600, y: 200, z: 125 });
    for (const { face, center, width, height } of faces) {
      const inset = { ...center, [face]: center[face] - 0.1 };
      const horizontal = face === "x" ? "y" : "x";
      const vertical = face === "z" ? "y" : "z";
      for (const u of [-1, 1]) for (const v of [-1, 1]) {
        expect(pointInsideItem(l, { ...inset, [horizontal]: inset[horizontal] + u * width / 2, [vertical]: inset[vertical] + v * height / 2 })).toBe(true);
      }
    }
    const triangle = cargo({ shape: "triangle", h2: 0, h1: 500, wedgeAxis: "x", wedgeHeightAxis: "z" });
    expect(cargoNameSurfaces(triangle).map(({ face }) => face)).toEqual(["z", "y"]);
    expect(cargoNameSurfaces(triangle)[0].slope).toEqual({ axis: "x", rise: -5 / 6 });
  });

  it("tests each face independently using real cargo geometry, honors 2 mm and always shows selected faces", () => {
    const item = cargo();
    const side = cargo({ y: 402 });
    const door = cargo({ x: 602.01 });
    const corner = cargo({ z: 500, L: 40, W: 40 });
    const blocked = createNameOcclusionIndex([item, side, door, corner]);
    expect(visibleNameSurfaces(item, blocked, NAME_LABEL_LIMIT, false).map(({ face }) => face)).toEqual(["z", "x"]);
    expect(visibleNameSurfaces(item, blocked, NAME_LABEL_LIMIT, true).map(({ face }) => face)).toEqual(["z", "y", "x"]);
    expect(visibleNameSurfaces(item, blocked, 1, false)).toHaveLength(1);
    const voided = cargo({ z: 500, shape: "l_shaped", l2: 480, h1: 500, h2: 250,
      wedgeAxis: "x", wedgeHeightAxis: "z", wedgeFlip: true });
    expect(visibleNameSurfaces(item, createNameOcclusionIndex([item, voided]), 3, false).map(({ face }) => face)).toContain("z");
  });
});
