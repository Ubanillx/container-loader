/**
 * 单位与自动数量的单元测试（不依赖 oracle）。
 */
import { describe, expect, it } from "vitest";
import { CONTAINER_TYPES } from "@/lib/goods";
import { dimInputToMm, dimToDisplay, kgToGrams } from "@/lib/format";
import { runPackingJob } from "@/lib/packing/engine";
import { buildItems, calculateAutoQuantity } from "@/lib/packing/engine";
import { buildOrientationOptions, defaultOrientation } from "@/lib/packing/orientation";
import { palletLevelLayout, palletPlanSvg, palletPlanText } from "@/lib/packing/pallet";
import { theoryCapacity, type TheoryContainerSpec } from "@/lib/packing/theory";
import { toCount, toGrams, toMm } from "@/lib/packing/units";
import { containerSpec, makeGood, makeJob } from "./fixtures";

describe("单位换算", () => {
  it("cm/mm 录入与显示", () => {
    expect(dimInputToMm(12.3, "cm")).toBe(123);
    expect(dimInputToMm(12.3, "mm")).toBe(12);
    expect(dimToDisplay(1230, "cm")).toBe(123);
    expect(dimToDisplay(1230, "mm")).toBe(1230);
  });

  it("尺寸/数量/重量取整", () => {
    expect(toMm(123.4)).toBe(123);
    expect(toMm("123.6")).toBe(124);
    expect(toMm(-5)).toBe(0);
    expect(toCount(9.99)).toBe(9);
    expect(toGrams(12.345)).toBe(12345);
    expect(kgToGrams(12.345)).toBe(12345);
  });

  it("kg→克保持旧引擎的浮点语义，不从十进制原文重算", () => {
    // Packing results depend on this value, so it must stay byte-identical to the
    // frozen legacy worker. Parsing the decimal text instead changed the rounding
    // at decimal boundaries (0.5005 kg became 501 g instead of 500 g) and shifted
    // the box count on tight limits.
    expect(toGrams(0.5005)).toBe(500);
    expect(kgToGrams(0.5005)).toBe(500);
    expect(toGrams(0.0005)).toBe(1);
    expect(toGrams(12.345)).toBe(12345);
  });

  it("柜型 maxLoad：kg 预设 → 克", () => {
    expect(CONTAINER_TYPES["40HQ"].maxLoad).toBe(28690);
    expect(containerSpec("40HQ").maxLoad).toBe(28690000);
    // buildItems 以克计重：12.5kg → 12500g（每件一个装柜单元）
    const good = makeGood({ l: 600, w: 400, h: 400, weight: 12.5, qty: 2 });
    const units = buildItems([good], { h: 2690, doorW: 2340, doorH: 2585 });
    expect(units).toHaveLength(2);
    expect(units[0].weight).toBe(12500);
    expect(units.reduce((sum, unit) => sum + unit.weight, 0)).toBe(25000);
  });
});

describe("自动数量", () => {
  it("单柜自动数量唯一且可复现", () => {
    const first = runPackingJob(
      makeJob([makeGood({ name: "自动货物", l: 400, w: 300, h: 300, weight: 3, qty: "" })], containerSpec("40HQ"))
    );
    const second = runPackingJob(
      makeJob([makeGood({ name: "自动货物", l: 400, w: 300, h: 300, weight: 3, qty: "" })], containerSpec("40HQ"))
    );
    expect(first.result.autoFilled).not.toBeNull();
    const qty = first.result.autoFilled?.qty ?? 0;
    expect(qty).toBeGreaterThan(0);
    expect(second.result.autoFilled?.qty).toBe(qty);
    expect(first.result.containers).toHaveLength(1);
    expect(first.result.unplaced).toHaveLength(0);
    // 回写后的 goods 数量即自动数量
    expect(first.goods[0].qty).toBe(qty);
  });

  it("每次只允许一个自动数量项", () => {
    expect(() =>
      runPackingJob(
        makeJob(
          [
            makeGood({ name: "自动1", l: 400, w: 300, h: 300, weight: 3, qty: "" }),
            makeGood({ name: "自动2", l: 500, w: 400, h: 300, weight: 4, qty: "" }),
          ],
          containerSpec("40HQ")
        )
      )
    ).toThrow("每次只能有一个货物数量留空或填 0");
  });

  it("calculateAutoQuantity 返回的 qty 恰好单柜可装", () => {
    const good = makeGood({ name: "自动货物", l: 400, w: 300, h: 300, weight: 3, qty: "" });
    const spec = containerSpec("40HQ");
    const estimate = calculateAutoQuantity(good, spec, 0, "bottom", [good]);
    expect(estimate.error).toBeUndefined();
    expect(estimate.qty).toBeGreaterThan(0);
    good.qty = estimate.qty;
    // 该数量可单柜装下；+1 则装不下
    const units = buildItems([good], { h: spec.h, doorW: spec.doorW, doorH: spec.doorH });
    expect(units).toHaveLength(estimate.qty);
  });
});

describe("theoryCapacity（主线程副本）", () => {
  it("散货简单网格：1200×1000×1000 装 40HQ", () => {
    const good = makeGood({
      name: "理论箱",
      l: 1200,
      w: 1000,
      h: 1000,
      weight: 30,
      qty: 1,
      allowRotate: false,
    });
    const spec = containerSpec("40HQ") as TheoryContainerSpec;
    const result = theoryCapacity(spec, 0, good);
    expect(result).toEqual({ unit: "箱", total: 40, perLayer: 20, layers: 2 });
  });

  it("托盘：字段自洽并回写 good", () => {
    const good = makeGood({
      name: "理论托",
      l: 400,
      w: 300,
      h: 250,
      weight: 5,
      qty: 60,
      isPallet: true,
      palletPerLayer: 10,
      palletWeight: 15,
    });
    const spec = containerSpec("40HQ") as TheoryContainerSpec;
    const layout = palletLevelLayout(1200, 1000, 400, 300, 10);
    expect(layout?.n).toBeGreaterThan(0);
    const result = theoryCapacity(spec, 0, good);
    expect(result).not.toBeNull();
    if (!result || result.unit !== "托") throw new Error("expected pallet result");
    expect(result.perLayer0).toBe(layout?.n);
    expect(result.total).toBe(result.perLayer * result.layers);
    expect(result.boxEquiv).toBe(result.total * good.perPallet);
    expect(good.palletResolvedLayers).toBe(result.boxLayers);
    expect(result.palletHmm).toBe(150 + result.boxLayers * 250);
  });
});

describe("朝向选项文案（xe/be 旧文案）", () => {
  it("默认可旋转：仅两个朝向，文案与旧版一致", () => {
    const good = makeGood({ l: 1000, w: 800, h: 600, allowRotate: true, thisWayUp: true });
    const options = buildOrientationOptions(good);
    expect(options.map((option) => option.value)).toEqual(["LWH", "WLH"]);
    expect(options[0].label).toBe("1000×800×600（长沿柜长、高朝上）");
    expect(defaultOrientation(good)).toBe("LWH");
  });

  it("侧放仅顶层附加文案 + 三语分支", () => {
    const good = makeGood({ l: 600, w: 400, h: 300, allowRotate: true, thisWayUp: true, sideTopOnly: true });
    const zh = buildOrientationOptions(good, "zh-CN");
    expect(zh.map((option) => option.value)).toEqual(["LWH", "WLH", "LHW", "HLW"]);
    expect(zh[2].label).toBe("600×300×400（长沿柜长、宽朝上·侧放，仅顶层）");
    const en = buildOrientationOptions(good, "en");
    expect(en[2].label).toBe("600×300×400（L along length, W up; side lay, top layer only）");
  });
});

describe("托盘俯视图 / 文案（Lt/vt）", () => {
  it("生成 SVG 与中文描述", () => {
    const good = makeGood({
      l: 400,
      w: 300,
      h: 250,
      isPallet: true,
      palletL: 1200,
      palletW: 1000,
      palletPerLayer: 10,
      palletResolvedLayers: 9,
      perPallet: 90,
    });
    const layout = palletLevelLayout(1200, 1000, 400, 300, 10);
    const svg = palletPlanSvg(layout, 1200, 1000, { size: 220 });
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain("#fef3c7");
    expect(svg).toContain("#d97706");
    expect(svg).toContain('viewBox="0 0 220 220"');
    const text = palletPlanText(good);
    expect(text).toContain("每托 9 层");
    expect(text).toContain("共 90 个");
    expect(palletPlanSvg(null, 1200, 1000)).toContain("无法摆放");
  });
});
