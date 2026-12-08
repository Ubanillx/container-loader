import { describe, expect, it } from "vitest";
import { toggleHandlingMark } from "@/lib/goods";
import { buildManualResult } from "@/lib/manual";
import { buildItems, runPackingJob } from "@/lib/packing/engine";
import {
  applySelectedOrientations, buildOrientationOptions, effectiveOrientationCodes, ORIENTATION_CODES, orientationDims,
  orientations, resolveOrientationLock, type OrientationCode,
} from "@/lib/packing/orientation";
import { theoryCapacity } from "@/lib/packing/theory";
import type { CargoShape, ContainerSpec, PackedItem } from "@/lib/packing/types";
import { revalidateContainer, validateGoodsInput } from "@/lib/packing/validate";
import { isWedgeItem, wedgeAxes, wedgeOrientationCode } from "@/lib/packing/wedge";
import { wedgeOrientations } from "@/lib/packing/wedgePacking";
import { makeGood, makeJob } from "./fixtures";

const subset = ["LWH", "LHW"] as const;
const spec: ContainerSpec = { name: "Test", l: 600, w: 310, h: 400, doorW: 310, doorH: 400, maxLoad: 100_000 };
const shapes: CargoShape[] = ["box", "triangle", "trapezoid", "l_shaped"];
const shapeDims = { l: 600, w: 400, h: 300, l2: 175, weight: 1, qty: 1 };
const row = (goodId: number, orient: OrientationCode) => ({ key: 1, goodId, orient, x: "0", y: "0", z: "0" });
const placedDims = ({ L, W, H }: PackedItem) => [L, W, H];

describe("orientation selection", () => {
  it("keeps presets and single selections in the legacy fields", () => {
    const good = makeGood({ doNotRoll: true, sideTopOnly: true });
    expect(effectiveOrientationCodes(good)).toEqual(["LWH"]);
    applySelectedOrientations(good, ORIENTATION_CODES);
    expect(good).toMatchObject({ doNotRoll: false, thisWayUp: false, noSideLay: false, noStand: false, sideTopOnly: false, allowRotate: true, orientation: "auto" });
    expect(good).not.toHaveProperty("allowedOrientations");
    expect(effectiveOrientationCodes(good)).toEqual(ORIENTATION_CODES);

    applySelectedOrientations(good, ["WLH", "LWH"]);
    expect(good).toMatchObject({ thisWayUp: true, noSideLay: true, noStand: true, allowRotate: true, orientation: "auto" });
    expect(good).not.toHaveProperty("allowedOrientations");

    applySelectedOrientations(good, ["LWH"]);
    expect(good).toMatchObject({ thisWayUp: true, noSideLay: true, noStand: true, allowRotate: false, orientation: "LWH" });
    expect(good).not.toHaveProperty("allowedOrientations");
    const before = { ...good };
    applySelectedOrientations(good, []);
    expect(good).toEqual(before);
    expect(buildItems([good], spec)[0]).not.toHaveProperty("allowedOrientations");
  });

  it("synchronizes marks in both directions and normalizes repeated or reordered codes", () => {
    const good = makeGood({ doNotRoll: true, noSideLay: true, noStand: true, allowRotate: false });
    applySelectedOrientations(good, ["HLW", "LWH", "HLW", "HWL"]);
    expect(good).toMatchObject({ doNotRoll: false, thisWayUp: false, noSideLay: false, noStand: false, allowRotate: true,
      orientation: "auto", allowedOrientations: ["LWH", "HLW", "HWL"] });
    applySelectedOrientations(good, [...subset, "HLW"]);
    toggleHandlingMark(good, "allowRotate", false);
    expect(effectiveOrientationCodes(good)).toEqual(subset);
    toggleHandlingMark(good, "noSideLay", true);
    expect(good.orientation).toBe("LWH");
    expect(good).not.toHaveProperty("allowedOrientations");

    applySelectedOrientations(good, ["LHW", "HLW"]);
    toggleHandlingMark(good, "thisWayUp", true);
    expect(good.orientation).toBe("auto");
    expect(good).not.toHaveProperty("allowedOrientations");
    expect(effectiveOrientationCodes(good)).toEqual(["LWH", "WLH"]);
    applySelectedOrientations(good, subset);
    toggleHandlingMark(good, "doNotRoll", true);
    expect(good).not.toHaveProperty("allowedOrientations");
    expect(effectiveOrientationCodes(good)).toEqual(["LWH"]);
  });

  it("maps only the selected codes before deduping dimensionally identical poses", () => {
    const good = makeGood({ l: 600, w: 600, h: 300 });
    expect(orientations({ L: 600, W: 600, H: 300 }, ["WLH", "LWH", "WHL"])).toEqual([[600, 600, 300], [600, 300, 600]]);
    expect(buildOrientationOptions(good, "en", ["WLH"])[0].value).toBe("WLH");
    expect(() => validateGoodsInput([{ ...good, allowedOrientations: [] }])).toThrow("摆放方向无效");
  });

  it.each(shapes)("uses the same subset for %s packing, capacity, manual rows and revalidation", (shape) => {
    const good = makeGood({ ...shapeDims, shape, h2: shape === "triangle" ? 0 : 100, allowWedgePair: false });
    applySelectedOrientations(good, subset);
    expect(good.allowedOrientations).toEqual(subset);
    expect(buildOrientationOptions(good).map(({ value }) => value)).toEqual(subset);
    expect(theoryCapacity(spec, 0, good)?.total).toBe(1);
    const result = runPackingJob(makeJob([good], spec)).result;
    expect(result.unplaced).toHaveLength(0);
    const [item] = result.containers[0].items;
    expect(placedDims(item)).toEqual([600, 300, 400]);
    if (shape !== "box") {
      expect(isWedgeItem(item)).toBe(true);
      expect(isWedgeItem(item) && wedgeOrientationCode(item)).toBe("LHW");
    }
    expect(revalidateContainer({ items: [item] }, spec, 0).ok).toBe(true);
    expect(buildManualResult(spec, 0, [row(good.id, "LHW")], [good]).rowErrors).toEqual([]);

    const excludedFit = { ...spec, l: 400, w: 600, h: 300, doorW: 600, doorH: 300 };
    expect(theoryCapacity(excludedFit, 0, good)).toBeNull();
    expect(runPackingJob(makeJob([good], excludedFit)).result.unplaced).toHaveLength(1);
    expect(buildManualResult(excludedFit, 0, [row(good.id, "WLH")], [good]).rowErrors[0]?.message).toContain("摆放方向");
    expect(revalidateContainer({ items: [{ ...item, L: 400, W: 600, H: 300,
      ...(shape !== "box" ? wedgeAxes("WLH") : {}) }] }, excludedFit, 0).errors[0]).toContain("不符合允许朝向");
  });

  it.each(shapes.slice(1))("filters %s pair candidates without reviving an excluded pose", (shape) => {
    const good = makeGood({ ...shapeDims, shape, h2: shape === "triangle" ? 0 : 100 });
    applySelectedOrientations(good, subset);
    const pairs = wedgeOrientations(good, true);
    expect(pairs.map(({ code }) => code)).toContain("LHW");
    expect(pairs.every(({ code }) => subset.some((allowed) => code === allowed))).toBe(true);
  });

  it("keeps differing SKU subsets out of shared grid and placement caches", () => {
    const first = makeGood(shapeDims);
    const second = makeGood(shapeDims);
    applySelectedOrientations(first, subset);
    applySelectedOrientations(second, ["LWH", "HLW"]);
    expect([first, second].map(({ allowedOrientations }) => allowedOrientations)).toEqual([subset, ["LWH", "HLW"]]);
    const wide = { ...spec, l: 1200, w: 900, h: 800, doorW: 900, doorH: 800, zonePacking: true };
    const result = runPackingJob(makeJob([first, second], wide)).result;
    expect(result.unplaced).toHaveLength(0);
    for (const good of [first, second]) {
      const items = result.containers.flatMap(({ items }) => items).filter(({ refId }) => refId === good.id);
      expect(items).toHaveLength(1);
      const allowed = effectiveOrientationCodes(good).map((code) => orientationDims(code, good.l, good.w, good.h));
      expect(items[0].allowedOrientations).toEqual(allowed);
      expect(allowed).toContainEqual(placedDims(items[0]));
    }
  });

  it("locks uniform packing to an enabled pose even when top-only side placement is enabled", () => {
    const good = makeGood({ ...shapeDims, sideTopOnly: true });
    applySelectedOrientations(good, subset);
    expect(good.allowedOrientations).toEqual(subset);
    const uniformSpec = { ...spec, uniformOrientation: true };
    expect(resolveOrientationLock(good, uniformSpec, 0)).toEqual([600, 300, 400]);
    const result = runPackingJob(makeJob([good], uniformSpec, { uniformOrientation: true })).result;
    expect(result.containers[0].items[0]).toMatchObject({ sideTop: true, allowedOrientations: [[600, 300, 400]] });
  });
});
