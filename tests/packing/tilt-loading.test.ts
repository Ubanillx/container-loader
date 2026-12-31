import { describe, expect, it } from "vitest";
import { loadingGuideClearance, loadingGuideStepText } from "@/lib/i18n/loadingGuideText";
import { runPackingJob } from "@/lib/packing/engine";
import { buildLoadingGuide } from "@/lib/packing/loadingGuide";
import { loaderSequence } from "@/lib/packing/loadingGuideRoute";
import { theoryCapacity } from "@/lib/packing/theory";
import { canEnter, tiltEntries } from "@/lib/packing/tiltLoading";
import { revalidateContainer } from "@/lib/packing/validate";
import { containerSpec, makeGood, makeJob } from "./fixtures";

const spec = containerSpec("40HQ", { singleContainer: true, balanceLength: true });
const tall = makeGood({ l: 400, w: 1000, h: 2600, qty: 1, orientation: "LWH", allowedOrientations: ["LWH"] });

describe("temporary angled entry", () => {
  it.each([0, 1])("shows the 110 × 75 × 260 cm interior layout separately for quantity %i", qty => {
    const good = makeGood({ l: 1100, w: 750, h: 2600, weight: 150, qty, noSideLay: true, noStand: true });
    const job = { ...makeJob([good], spec), palletCartonRules: true };
    const fleet = [{ type: "40HQ", spec, maxCount: Number.MAX_SAFE_INTEGER }];
    for (const input of [job, { ...job, fleet }]) {
      const { result } = runPackingJob(input);
      expect(result.containers).toHaveLength(0);
      expect(result.unplaced[0].reason).toContain("16.01 mm");
      expect(result.interiorPreview?.clearance.required).toBeCloseTo(2706.01, 2);
      expect(result.interiorPreview?.total).toBe(32);
      expect(result.interiorPreview?.regions.every(r => r.uH === 2600)).toBe(true);
      expect(result.autoFilled).toBeFalsy();
    }
    expect(theoryCapacity(spec, 0, good)).toMatchObject({ total: 32, interiorOnly: true, loadable: false });
    expect(theoryCapacity({ ...spec, maxLoad: 300000 }, 0, good)?.total).toBe(2);
    expect(theoryCapacity({ ...spec, maxLoad: 149999 }, 0, good)).toBeNull();
    expect(theoryCapacity(spec, 0, { ...good, orientation: "LWH" })?.total).toBe(30);
  });

  it("accepts the same carton when the measured door clears it or recovery space is sufficient", () => {
    const good = makeGood({ l: 1100, w: 750, h: 2600, qty: 1, weight: 150 });
    for (const limits of [{ ...spec, doorH: 2600 }, { ...spec, h: 2707 }]) {
      const { result } = runPackingJob({ ...makeJob([good], limits), palletCartonRules: true });
      expect(result.interiorPreview).toBeUndefined();
      expect(loaderSequence(result.containers[0].items, limits)).toHaveLength(1);
    }
  });

  it("solves the angle continuously and checks the peak between the two poses", () => {
    const [entry] = tiltEntries(spec, 400, 1000, 2600);
    expect(entry.plane).toBe("xz");
    expect(entry.degrees).toBeCloseTo(19.429, 3);
    expect(entry.entryH).toBeCloseTo(2585);
    expect(entry.L).toBeCloseTo(1242.07, 2);
    expect(entry.H).toBeCloseTo(Math.hypot(400, 2600));
    expect(canEnter(spec, 690, 1000, 2600)).toBe(true);
    expect(canEnter(spec, 691, 1000, 2600)).toBe(false);
    expect(canEnter({ ...spec, topGap: 60 }, 400, 1000, 2600)).toBe(false);
    expect(canEnter({ ...spec, l: 1200 }, 400, 1000, 2600)).toBe(false);
    expect(canEnter(spec, 400, 1000, 2600, true)).toBe(false);
    expect(tiltEntries(spec, 400, 1000, 2585)).toHaveLength(0);
  });

  it("can lean sideways, turn across a narrow door and reach a right angle", () => {
    expect(tiltEntries(spec, 1000, 400, 2600)[0].plane).toBe("yz");
    expect(tiltEntries({ ...spec, doorW: 2100 }, 400, 2220, 1800)[0].plane).toBe("xy");
    expect(tiltEntries({ ...spec, doorH: 400 }, 400, 1000, 2600)[0].degrees).toBeCloseTo(90);
    expect(canEnter({ ...spec, doorH: 399 }, 400, 1000, 2600)).toBe(false);
  });

  it.each(["box", "l_shaped", "trapezoid"] as const)("preserves the final pose for %s", shape => {
    const good = makeGood({ ...tall, shape, l2: 200, h2: 1300 });
    const { result } = runPackingJob({ ...makeJob([good], spec), palletCartonRules: true });
    const container = result.containers[0];
    expect(container.items).toMatchObject([{ L: 400, W: 1000, H: 2600 }]);
    const steps = buildLoadingGuide(container, "inside", [good]);
    expect(steps[0].liftInside).toBeUndefined();
    expect(steps[0].firstEntry?.tilt?.plane).toBe("xz");
    expect(loadingGuideClearance("zh-CN", spec, steps)).toContain("斜入 1 件");
    expect(loadingGuideStepText("zh-CN", steps[0], spec).notes.join(" ")).toContain("沿柜长倾斜");
  });

  it("rejects a sealed turning area and reserves it in fixed and automatic grids", () => {
    const good = { ...tall, qty: 0 };
    const job = { ...makeJob([good], spec), palletCartonRules: true };
    const { result } = runPackingJob(job);
    const container = result.containers[0];
    expect(theoryCapacity(spec, 0, good)?.total).toBe(58);
    expect(result.autoFilled?.qty).toBe(58);
    expect(loaderSequence(container.items, spec)).toHaveLength(58);
    const sealed = Array.from({ length: 60 }, (_, i) => ({ ...container.items[0], x: (i % 30) * 400, y: Math.floor(i / 30) * 1000 }));
    expect(revalidateContainer({ items: sealed }, spec, 0).ok).toBe(true);
    expect(loaderSequence(sealed, spec)).toBeNull();
    const fixed = runPackingJob({ ...job, goods: [{ ...tall, qty: 60 }] }).result;
    expect(fixed.unplaced).toHaveLength(2);
    expect(loaderSequence(fixed.containers[0].items, spec)).toHaveLength(58);
  });

  it("combines the two approved flat orientations in a single-cabinet fleet", () => {
    const good = makeGood({ ...tall, orientation: "auto", allowedOrientations: ["LWH", "WLH"], qty: 0 });
    const { result } = runPackingJob({ ...makeJob([good], spec), palletCartonRules: true,
      fleet: [{ type: "40HQ", spec, maxCount: 1, cost: 1 }] });
    const items = result.containers[0].items;
    expect(items.every(item => item.H === 2600)).toBe(true);
    expect(theoryCapacity(spec, 0, good)?.total).toBe(64);
    expect(loaderSequence(items, spec)).toHaveLength(64);
  });
});
