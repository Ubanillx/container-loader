import { describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";
import { buildExportModel, formatKgPrecise, roundKg } from "@/lib/exporters/exportData";
import { buildExcelWorkbook } from "@/lib/exporters/excel";
import { exportPdf } from "@/lib/exporters/pdf";
import {
  CONTENT_BOTTOM, CONTENT_W, FIGURE_H, FOOTER_H, MARGIN, PAGE_H, PAGE_W,
  containImage, linesThatFit, normalizeColumnWidths, wrapText,
} from "@/lib/exporters/pdfLayout";
import { runPackingJob } from "@/lib/packing/engine";
import { slopePairWarning } from "@/lib/packing/validate";
import type { Lang } from "@/lib/packing/types";
import { registerViewerCapture } from "@/lib/viewerCapture";
import { containerSpec, makeGood, makeJob } from "../packing/fixtures";

const pdf = vi.hoisted(() => ({ addPage: vi.fn(), setPage: vi.fn(), addImage: vi.fn(), save: vi.fn() }));
vi.mock("jspdf", () => ({
  jsPDF: class {
    internal = { pageSize: { getWidth: () => 210, getHeight: () => 297 } };
    addPage = pdf.addPage;
    setPage = pdf.setPage;
    addImage = pdf.addImage;
    save = pdf.save;
  },
}));

function mixedFleet(lang: Lang = "zh-CN") {
  const small = containerSpec("20GP", { maxLoad: 1_000_000 });
  const large = containerSpec("40HQ", { maxLoad: 18_600_000 });
  const job = makeJob([
    makeGood({
      id: 1, name: "托盘 A", isPallet: true, qty: 24, weight: 12.5, palletWeight: 25,
      l: 400, w: 250, h: 250, palletPerLayer: 12, palletLayers: 2, group: "A",
    }),
    makeGood({ id: 2, name: "Loose B", qty: 1, weight: 18500.4, l: 10_500, w: 2200, h: 2100 }),
    makeGood({ id: 3, name: "超长件", qty: 2, weight: 0, l: 30_000, w: 250, h: 250 }),
  ], large, { lang });
  return runPackingJob({ ...job, fleet: [
    { type: "20GP", spec: small, maxCount: 1 },
    { type: "40HQ", spec: large, maxCount: 1 },
  ] });
}

describe("shared export model", () => {
  it.each([["en", "Secure them on site with straps"], ["ja", "ベルトまたはストレッチフィルムで固定"]] as const)(
    "localizes the actual steep paired wedge warning in %s exports", (lang, phrase) => {
      const good = makeGood({ l: 600, w: 400, h: 400, shape: "triangle", h2: 0, qty: 2 });
      const spec = containerSpec("40HQ", { l: 600, w: 400, h: 400, doorW: 400, doorH: 400 });
      const { result, goods } = runPackingJob({ ...makeJob([good], spec), palletCartonRules: true });
      expect(result.containers[0].warnings).toContain(slopePairWarning);
      const model = buildExportModel(lang, result, goods);
      expect(model.warnings.map(({ message }) => message)).toContainEqual(expect.stringContaining(phrase));
      expect(model.warnings.map(({ message }) => message)).not.toContain(slopePairWarning);
    });

  it("marks a container for review when only the loading guide can see the blocked entry path", () => {
    // The low door leaves no verified loading sequence, so the guide withholds its
    // walk-through. The summary must not still call that container "Normal".
    const lowDoor = containerSpec("40HQ", { l: 1200, w: 400, h: 800, doorW: 400, doorH: 400 });
    const blocked = runPackingJob(makeJob([makeGood({ l: 600, w: 400, h: 400, qty: 4 })], lowDoor, { order: "inside", lang: "en" }));
    expect(blocked.result.containers[0].warnings).toEqual([]);
    const model = buildExportModel("en", blocked.result, blocked.goods);
    expect(model.containers[0]).toMatchObject({ status: "Review", needsReview: true });
    expect(model.warnings.some(({ message }) => message.includes("Loading access warning"))).toBe(true);
    expect(model.totals.needsReview).toBe(true);
  });

  it("reports box counts, placement units, and tare-inclusive weight at gram precision", () => {
    const { result, goods } = mixedFleet();
    const model = buildExportModel("zh-CN", result, goods);
    expect(model.totals).toMatchObject({
      containerCount: 2, boxCount: 25, unitCount: 2, usedWeightKg: 18825.4,
      maxLoadKg: 19600, remainingKg: 774.6, unplacedCount: 2,
    });
    expect(model.totals.loadRate).toBe(result.containers.reduce((sum, container) => sum + container.loadRate, 0) / 2);
    expect(model.containers.map(({ type }) => type).sort()).toEqual(["20GP", "40HQ"]);
    expect(model.details.find((item) => item.isPallet)).toMatchObject({
      boxCount: 24, boxWeightKg: 12.5, rowWeightKg: 325, palletTareKg: 25, sideTop: false, group: "A",
    });
    expect(model.details.find((item) => !item.isPallet)).toMatchObject({ boxCount: 1, boxWeightKg: 18500.4, rowWeightKg: 18500.4 });
    expect(model.details.reduce((sum, row) => sum + row.rowWeightKg, 0)).toBe(model.totals.usedWeightKg);
    expect(model.containers.reduce((sum, row) => sum + row.usedWeightKg, 0)).toBe(model.totals.usedWeightKg);
    expect(model.containers.every((container) => container.cgOffsetXmm !== null && container.leftWeightKg !== null)).toBe(true);
    expect(model.unplaced).toMatchObject([{ code: "exceeds_dimensions", reasonCode: "exceeds_dimensions", count: 2, codeLabel: "超柜体尺寸", weightKg: 0 }]);
    expect(model.weightNotice).toContain("1 项货物缺少单重");
    expect(model.warnings).toContainEqual({ scope: "全队", message: model.weightNotice });
    expect(model.warnings.some((warning) => warning.scope.startsWith("柜 "))).toBe(true);
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(model.warnings).toContainEqual({ scope: "全队", message: result.warnings[0] });
    expect(roundKg(325001)).toBe(325.001);
    expect(formatKgPrecise(18_825_400)).toBe("18,825.4");
    expect(formatKgPrecise(325001)).toBe("325.001");
  });

  it("leaves the box weight and tare unknown for a historical pallet without goods data", () => {
    const { result } = mixedFleet();
    const model = buildExportModel("en", result);
    expect(model.details.find((item) => item.isPallet)).toMatchObject({ boxWeightKg: null, palletTareKg: null, rowWeightKg: 325 });
    expect(model.details.find((item) => !item.isPallet)?.boxWeightKg).toBe(18500.4);
    expect(model.weightNotice).toBeNull();
  });

  it("flags an outdated result without changing the saved gross weights", () => {
    const { result, goods } = mixedFleet("en");
    const edited = goods.map((good) => ({ ...good, weight: good.id === 1 ? 15 : good.id === 3 ? 10 : good.weight }));
    expect(buildExportModel("en", result, edited).weightNotice).toContain("the plan has outdated weights");
    const model = buildExportModel("en", { ...result, unplaced: [] }, edited);
    expect(model.weightNotice).toContain("weights have changed");
    expect(model.details.find((item) => item.isPallet)).toMatchObject({ boxWeightKg: 15, rowWeightKg: 325 });
    expect(model.totals.usedWeightKg).toBe(18825.4);
    expect(model.warnings).toContainEqual({ scope: "Fleet", message: model.weightNotice });
  });

  it("aggregates historical unplaced items by cargo identity, reason code, and reason text", () => {
    const { result } = mixedFleet("en");
    const item = result.unplaced[0];
    const model = buildExportModel("en", { ...result, unplaced: [
      { ...item, count: 1, weight: 2001, reasonCode: undefined },
      { ...item, count: 3, weight: 6003 },
      { ...item, count: 2, reasonCode: "no_space" },
      { ...item, count: 1, reason: "Exceeds usable interior under the adjusted limits." },
      { ...item, count: 1, refId: 100 },
    ] });
    expect(model.unplaced.map(({ code, count }) => [code, count])).toEqual([
      ["exceeds_dimensions", 4], ["no_space", 2], ["exceeds_dimensions", 1], ["exceeds_dimensions", 1],
    ]);
    expect(model.unplaced[0].weightKg).toBe(8.004);
  });
});

const languages = [
  ["zh-CN", ["汇总", "装箱明细", "未装载", "告警与核验"], "全队合计", "纵向重心偏移(mm)"],
  ["en", ["Summary", "Loading Details", "Unplaced", "Warnings and Checks"], "Total", "Longitudinal CG Offset (mm)"],
  ["ja", ["サマリー", "積載明細", "未積載", "警告と確認"], "合計", "前後方向の重心ずれ (mm)"],
] as const;

describe("Excel workbook", () => {
  it.each(languages)("exports a complete numeric workbook in %s", (lang, names, totalLabel, cgHeader) => {
    const { result, goods } = mixedFleet(lang);
    const workbook = buildExcelWorkbook(lang, result, goods);
    expect(workbook.SheetNames).toEqual(names);
    const [summary, detail, unplaced, warnings] = names.map((name) => workbook.Sheets[name]);
    expect(summary.N1.v).toBe(cgHeader);
    expect(summary.N2.t).toBe("n");
    expect(summary.K2.t).toBe("n");
    expect(summary.L2.t).toBe("n");
    expect(summary.A4.v).toBe(totalLabel);
    expect(summary.D4.v).toBe(25);
    expect(summary.E4.v).toBe(2);
    expect(summary.F4).toMatchObject({ t: "n", v: 18825.4 });
    expect(summary.J2).toMatchObject({ t: "n", z: "0.0%", v: result.containers[0].loadRate });
    expect(summary.M2).toMatchObject({ t: "n", z: "0.0%", v: result.containers[0].weightBalance?.lengthRatio });
    expect(summary.J4).toMatchObject({ t: "n", z: "0.0%" });
    expect(detail.I2.v + detail.I3.v).toBe(summary.F4.v);
    expect(detail["!autofilter"]?.ref).toBe("A1:Q3");
    expect(unplaced["!autofilter"]?.ref).toBe("A1:E2");
    expect(warnings["!ref"]).toMatch(/^A1:B[3-9]\d*$/);
    expect(summary.P4.v).toBe(buildExportModel(lang, result, goods).weightNotice);
    for (const sheet of [summary, detail, unplaced, warnings]) {
      expect(sheet["!cols"]?.length).toBe(XLSX.utils.decode_range(sheet["!ref"]!).e.c + 1);
      for (const column of sheet["!cols"] ?? []) expect(column.wch).toBeGreaterThanOrEqual(8);
      for (const column of sheet["!cols"] ?? []) expect(column.wch).toBeLessThanOrEqual(56);
    }
    const binary = XLSX.write(workbook, { type: "array", bookType: "xlsx" });
    const reopened = XLSX.read(binary, { cellNF: true, cellStyles: true });
    expect(reopened.Sheets[names[0]].J2).toMatchObject({ t: "n", z: "0.0%", v: result.containers[0].loadRate });
    expect(reopened.Sheets[names[1]]["!autofilter"]?.ref).toBe("A1:Q3");
  });

  it("keeps two sheets when no cargo is unplaced and there are no warnings", () => {
    const { result } = runPackingJob(makeJob([makeGood({ l: 1000, w: 1000, h: 1000, qty: 1 })],
      containerSpec("20GP", { l: 1000, w: 1000, h: 1000, doorW: 1000, doorH: 1000 })));
    expect(buildExcelWorkbook("en", result).SheetNames).toEqual(["Summary", "Loading Details"]);
  });
});

describe("PDF geometry", () => {
  it("fills the content width exactly with rounded column widths", () => {
    expect(CONTENT_W).toBe(1104);
    expect(CONTENT_BOTTOM).toBe(1642);
    const widths = normalizeColumnWidths([0.3, 225, 5, 4.7, 80.2, 112, 500]);
    let x = MARGIN;
    widths.forEach((width) => {
      expect(width).toBeGreaterThan(0);
      x += width;
      expect(x).toBeLessThanOrEqual(PAGE_W - MARGIN);
    });
    expect(x).toBe(PAGE_W - MARGIN);
  });

  it("wraps full CJK reasons and long tokens and limits the row to the safe bottom", () => {
    const reason = "尺寸超过可用柜内空间。".repeat(60) + "\nCheck the oversized cargo.";
    const measure = (text: string) => Array.from(text).length * 12;
    const lines = wrapText(reason, 192, measure);
    expect(lines.join("").replace(/\s/g, "")).toBe(reason.replace(/\s/g, ""));
    expect(lines.every((line) => measure(line) <= 192)).toBe(true);
    expect(wrapText("Pack this carefully", 108, measure)).toEqual(["Pack this", "carefully"]);
    expect(wrapText("1800×2200×1900", 140, measure)).toEqual(["1800×2200×", "1900"]);
    const padding = 10;
    const lineHeight = 34;
    const y = 1217;
    const count = linesThatFit(y, padding, lineHeight);
    expect(y + count * lineHeight + 2 * padding).toBeLessThanOrEqual(PAGE_H - MARGIN - FOOTER_H);
    expect(y + (count + 1) * lineHeight + 2 * padding).toBeGreaterThan(CONTENT_BOTTOM);
  });

  it.each([[1920, 1080], [420, 960], [3440, 900]])("contains and centers a %sx%s screenshot", (width, height) => {
    const frame = { x: MARGIN, y: CONTENT_BOTTOM - FIGURE_H, width: CONTENT_W, height: FIGURE_H };
    const rect = containImage(width, height, frame);
    expect(rect.width / rect.height).toBeCloseTo(width / height, 12);
    expect(rect.x + rect.width).toBeLessThanOrEqual(PAGE_W - MARGIN);
    expect(rect.y + rect.height).toBeLessThanOrEqual(PAGE_H - MARGIN - FOOTER_H);
    expect(rect.x + rect.width / 2).toBeCloseTo(PAGE_W / 2, 12);
    expect(rect.y + rect.height / 2).toBeCloseTo(frame.y + frame.height / 2, 12);
  });
});

describe("PDF drawing", () => {
  it("repeats table headers across long reasons and fills all footer page counts", async () => {
    const { result, goods } = mixedFleet("en");
    const reason = "超长件超过柜体尺寸".repeat(210);
    const exportResult = { ...result, unplaced: [{ ...result.unplaced[0], reason }] };
    const bodyPages: string[][] = [];
    const footers: string[] = [];
    const captureContainer = vi.fn(() => "data:image/png;base64,test");
    const drawImage = vi.fn();
    const measure = (text: string) => Array.from(text).reduce((width, char) => width + (char.charCodeAt(0) > 127 ? 23 : 12), 0);
    vi.stubGlobal("document", {
      createElement() {
        const canvas = { width: 0, height: 0, toDataURL: () => "data:image/jpeg;base64,test" };
        return Object.assign(canvas, {
          getContext() {
            return {
              textAlign: "left",
              measureText: (text: string) => ({ width: measure(text) }),
              fillRect(x: number, y: number, width: number, height: number) {
                if (canvas.height !== PAGE_H) return;
                if (x === 0 && y === 0 && width === PAGE_W && height === PAGE_H) {
                  bodyPages.push([]);
                } else {
                  expect(x + width).toBeLessThanOrEqual(PAGE_W - MARGIN);
                  expect(y + height).toBeLessThanOrEqual(CONTENT_BOTTOM);
                }
              },
              fillText(text: string, x: number, y: number) {
                if (canvas.height === FOOTER_H) {
                  footers.push(text);
                } else {
                  const width = measure(text);
                  const left = x - (this.textAlign === "right" ? width : this.textAlign === "center" ? width / 2 : 0);
                  expect(left).toBeGreaterThanOrEqual(MARGIN);
                  expect(left + width).toBeLessThanOrEqual(PAGE_W - MARGIN);
                  expect(y + (this.textAlign === "center" ? 15 : 23)).toBeLessThanOrEqual(CONTENT_BOTTOM);
                  bodyPages.at(-1)!.push(text);
                }
              },
              drawImage, strokeRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fill() {},
            };
          },
        });
      },
    });
    vi.stubGlobal("Image", class {
      naturalWidth = 1920;
      naturalHeight = 1080;
      onload = () => {};
      set src(_src: string) { this.onload(); }
    });
    registerViewerCapture({ captureContainer });
    try {
      await exportPdf("en", exportResult, goods);
      expect(captureContainer.mock.calls).toEqual([[0, exportResult], [1, exportResult]]);
      expect(drawImage).toHaveBeenCalledTimes(2);
      for (const [, x, y, width, height] of drawImage.mock.calls) {
        expect(width / height).toBeCloseTo(1920 / 1080);
        expect(x + width).toBeLessThanOrEqual(PAGE_W - MARGIN);
        expect(y + height).toBeLessThanOrEqual(CONTENT_BOTTOM);
      }
      const reasonPages = bodyPages.filter((lines) => lines.some((line) => /^[超长件过柜体尺寸]+$/.test(line)));
      expect(reasonPages.length).toBeGreaterThan(1);
      expect(reasonPages.every((lines) => lines.includes("Reason Details"))).toBe(true);
      expect(reasonPages.flat().filter((line) => /^[超长件过柜体尺寸]+$/.test(line) && line !== "超长件").join("")).toBe(reason);
      const report = bodyPages.flat();
      const guide = report.indexOf("Loading guide");
      expect(report).toContain("Cargo Breakdown");
      // The guide leads the report so the crew reads the steps before the tables.
      expect(guide).toBeGreaterThanOrEqual(0);
      expect(guide).toBeLessThan(report.indexOf("Cargo Breakdown"));
      expect(report.indexOf("Cargo Breakdown")).toBeLessThan(report.indexOf("Unplaced Cargo List"));
      expect(report.filter((line) => line === "Door")).toHaveLength(4);
      const stepPages = bodyPages.filter((lines) => lines.some((line) => line.includes("Step 1")));
      expect(stepPages.flat().filter((line) => line.includes("Step 1"))).toHaveLength(2);
      expect(stepPages.flat().join(" ")).toContain("Load each pallet as a unit as shown.");
      for (const lines of stepPages) {
        expect(lines).toContain("Door");
        expect(lines.join(" ")).toContain("across the width.");
      }
      expect(pdf.addPage).toHaveBeenCalledTimes(bodyPages.length - 1);
      expect(footers.filter((text) => text.startsWith("Page "))).toEqual(
        bodyPages.map((_, index) => `Page ${index + 1} / ${bodyPages.length}`)
      );
      expect(pdf.save).toHaveBeenCalledWith("container_loading_guide.pdf");

      bodyPages.length = 0;
      await exportPdf("en", exportResult, goods, "inside", "warehouse");
      expect(bodyPages.flat()).toContain("Cargo checklist");
      expect(bodyPages.flat()).not.toContain("Cargo Breakdown");
      expect(pdf.save).toHaveBeenCalledWith("warehouse_loading_guide.pdf");
      bodyPages.length = 0;
      footers.length = 0;
      const lowDoor = containerSpec("40HQ", { l: 1200, w: 400, h: 800, doorW: 400, doorH: 400 });
      const fourBoxes = makeGood({ l: 600, w: 400, h: 400, qty: 4 });
      const blocked = runPackingJob(makeJob([fourBoxes], lowDoor, { order: "inside", lang: "en" }));
      await exportPdf("en", blocked.result, blocked.goods);
      const blockedReport = bodyPages.flat();
      expect(blockedReport.join(" ")).toContain("Loading access warning: No clear loading sequence could be verified");
      expect(blockedReport.some((line) => line.includes("Step 1"))).toBe(false);
      expect(footers.filter((line) => line.includes("Hold loading"))).toHaveLength(bodyPages.length);
      expect(blockedReport.join(" ")).not.toContain("across the width.");
    } finally {
      registerViewerCapture(null);
      vi.unstubAllGlobals();
    }
  });
});
