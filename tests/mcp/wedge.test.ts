import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import { importGoodsFromFile } from "@/lib/importers/excel";
import { parseCargoDocument } from "@/lib/mcp/documentParser";
import { buildExportModel } from "@/lib/exporters/exportData";
import { buildExcelWorkbook } from "@/lib/exporters/excel";
import { runPackingJob } from "@/lib/packing/engine";
import { makeJob, makeGood } from "../packing/fixtures";

describe("wedge cargo documents", () => {
  it("reads L-carton split fields, separate cutouts and both 亿星 dimensions orders in Excel and documents", async () => {
    const rows = [["名称", "长", "宽", "高", "次长", "缺口高", "箱型", "数量", "长/次长*高/次高*宽"],
      ["Split", "1000/500", 800, "1000/500", "", "", "", 2],
      ["Columns", 1000, 800, 1000, 500, 500, 38, 2],
      ["Combined", "", "", "", "", "", "L形箱", 2, "100/50 * 100/50 * 80 cm"],
      ["Alternate", "", "", "", "", "", "L shaped", 2, "1000/500 × 800 × 1000/500"],
      ["Ordinary", 1000, 800, 1000, 200, 200, "box", 2]];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), "Cargo");
    const bytes = XLSX.write(workbook, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    let id = 0;
    const goods = await importGoodsFromFile(new File([bytes], "cargo.xlsx"), { nextId: () => ++id, defaultName: String });
    for (const cartons of [goods, parseCargoDocument({ workbook }).goods]) {
      expect(cartons).toHaveLength(5);
      for (const item of cartons.slice(0, 4)) expect(item).toMatchObject({ shape: "l_shaped", l: 1000, l2: 500, w: 800, h: 1000, h2: 500, qty: 2 });
      expect(cartons[4]).not.toHaveProperty("l2");
      expect(cartons[4]).not.toHaveProperty("h2");
    }
    const text = "L型箱 1000/500*1000/500*800 mm 10 kg 2 pcs\nL-shaped 100/50*80*100/50 cm 10 kg 2 pcs";
    expect(parseCargoDocument({ content: text }).goods).toEqual(Array.from({ length: 2 }, () => expect.objectContaining({ shape: "l_shaped", l2: 500, h2: 500, qty: 2 })));
  });

  it.each(["zh-CN", "en", "ja"] as const)("exports L-carton extents, cutouts and real volume in %s", (lang) => {
    const good = makeGood({ name: "L-carton", shape: "l_shaped", l: 1000, l2: 500, w: 800, h: 1000, h2: 500, qty: 2 });
    const spec = { name: "Test", l: 1000, w: 800, h: 1500, doorW: 800, doorH: 1000, maxLoad: 20000 };
    const { result } = runPackingJob(makeJob([good], spec));
    const model = buildExportModel(lang, result, [good]);
    expect(model.details[0].wedge).toMatchObject({ dimensions: ["1000/500", 800, "1000/500"], volumeM3: 0.6 });
    expect(model.totals.usedVolM3).toBe(1.2);
    const workbook = buildExcelWorkbook(lang, result, [good]);
    const rows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[workbook.SheetNames[1]], { header: 1 });
    expect(rows[1].slice(3, 6)).toEqual([1000, 800, 1000]);
    expect(rows[1][12]).toContain("1000/500×800×1000/500");
    expect(rows[1].at(-1)).toBe(0.6);
  });

  it("imports the desktop XLSX and CSV variants and leaves ordinary boxes with their original fields", async () => {
    const rows = [["名称", "长", "宽", "高1/高2", "单重", "数量", "包装名称", "次高", "允许反扣配对"],
      ["Triangle", 600, 400, "400/2", 10, 2, "36 Triangle Carton", "", "否"],
      ["Trapezoid", 600, 400, 400, 10, 2, 37, 100],
      ["Inferred", 600, 400, "400/0", 10, 2],
      ["Box", 600, 400, 400, 10, 2]];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), "Cargo");
    for (const bookType of ["xlsx", "csv"] as const) {
      const bytes = XLSX.write(workbook, { type: "array", bookType }) as ArrayBuffer;
      let id = 0;
      const goods = await importGoodsFromFile(new File([bytes], `cargo.${bookType}`), { nextId: () => ++id, defaultName: String });
      expect(goods).toMatchObject([
        { name: "Triangle", h: 400, h2: 2, shape: "triangle", allowWedgePair: false },
        { name: "Trapezoid", h: 400, h2: 100, shape: "trapezoid" },
        { name: "Inferred", h: 400, h2: 0, shape: "triangle" },
        { name: "Box", h: 400 },
      ]);
      expect(goods[3]).not.toHaveProperty("shape");
      expect(goods[3]).not.toHaveProperty("h2");
    }
  });

  it.each(["尺寸", "外箱尺寸", "包装尺寸", "长宽高", "Dimensions", "Carton Size", "Size", "LWH"])("shares merged size parsing with the desktop importer for %s", async (header) => {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([["Name", header, "Qty"],
      ["Triangle", "800 × 600 × 500/0", 2], ["Trapezoid", "900 × 600 × 600/200", 2],
      ["L-carton", "1000/500 × 800 × 1000/500", 2], ["Box", "600 × 400 × 400", 2]]), "Goods");
    const file = new File([XLSX.write(workbook, { type: "array", bookType: "xlsx" })], "mixed-import.xlsx");
    let id = 0;
    const desktop = await importGoodsFromFile(file, { nextId: () => ++id, defaultName: String });
    const mcp = parseCargoDocument({ workbook }).goods;
    expect(desktop.map(({ l, w, h, l2, h2, shape }) => [l, w, h, l2, h2, shape])).toEqual([
      [800, 600, 500, undefined, 0, "triangle"], [900, 600, 600, undefined, 200, "trapezoid"],
      [1000, 800, 1000, 500, 500, "l_shaped"], [600, 400, 400, undefined, undefined, undefined],
    ]);
    expect(desktop.map(({ l, w, h, l2, h2, shape }) => [l, w, h, l2, h2, shape])).toEqual(
      mcp.map(({ l, w, h, l2, h2, shape }) => [l, w, h, l2, h2, shape]));
  });

  it("exports numeric rotated placement dimensions and explicit original carton dimensions", () => {
    const good = makeGood({ shape: "l_shaped", l: 800, l2: 200, w: 600, h: 550, h2: 150, qty: 1, orientation: "WLH" });
    const spec = { name: "Test", l: 600, w: 800, h: 550, doorW: 800, doorH: 550, maxLoad: 20000 };
    const { result } = runPackingJob(makeJob([good], spec));
    const workbook = buildExcelWorkbook("zh-CN", result, [good]);
    const rows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[workbook.SheetNames[1]], { header: 1 });
    expect(rows[1].slice(3, 6)).toEqual([600, 800, 550]);
    expect(rows[1][12]).toContain("原箱 800/200×600×550/150");
  });

  it("reads combined sizes, two heights with units and explicit shapes across document formats", () => {
    const markdown = "| Name | Dimensions | 箱型 | Qty |\n|---|---|---|---|\n| A | 60×40×40/10 cm | 37 | 2 |\n| B | 60×40×40/0 cm | 36 | 2 |";
    expect(parseCargoDocument({ content: markdown }).goods).toMatchObject([
      { name: "A", shape: "trapezoid", l: 600, h: 400, h2: 100, qty: 2 },
      { name: "B", shape: "triangle", l: 600, h: 400, h2: 0, qty: 2 },
    ]);
    const csv = "Name,L,W,高1/高2 (cm),高2 (mm),箱型,AllowWedgePair,Qty\nA,600,400,40/10,,37,false,2\nB,600,400,40,2,36,true,2\nC,600,400,40,0,37,true,2";
    expect(parseCargoDocument({ content: csv })).toMatchObject({ skippedCount: 1, goods: [
      { shape: "trapezoid", h: 400, h2: 100, allowWedgePair: false }, { shape: "triangle", h: 400, h2: 2, allowWedgePair: true },
    ] });
    expect(parseCargoDocument({ content: "Triangle Carton 600*400*400/2 mm 10 kg 2 pcs" }).goods[0]).toMatchObject({
      shape: "triangle", h: 400, h2: 2, qty: 2, weight: 10,
    });
    expect(parseCargoDocument({ content: JSON.stringify([{ name: "A", l: 60, w: 40, h: "40/0", unit: "cm", allowWedgePair: false }]) }).goods[0]).toMatchObject({
      shape: "triangle", l: 600, h2: 0, allowWedgePair: false,
    });
  });

  it.each(["zh-CN", "en", "ja"] as const)("exports actual volume and high/low dimensions in %s", (lang) => {
    const good = makeGood({ name: "Wedge", shape: "trapezoid", h2: 100, qty: 2 });
    const spec = { name: "Test", l: 600, w: 400, h: 500, doorW: 400, doorH: 400, maxLoad: 20000 };
    const { result } = runPackingJob(makeJob([good], spec));
    const model = buildExportModel(lang, result, [good]);
    expect(model.details[0].wedge).toMatchObject({ dimensions: [600, 400, "400/100"], volumeM3: 0.06 });
    expect(model.details[1].wedge?.flipped).toBeTruthy();
    expect(model.totals.usedVolM3).toBe(0.12);
    const workbook = buildExcelWorkbook(lang, result, [good]);
    const rows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[workbook.SheetNames[1]], { header: 1 });
    expect(rows[1].slice(3, 6)).toEqual([600, 400, 400]);
    expect(rows[1].at(-1)).toBe(0.06);
    expect(rows[1][12]).toBe(model.details[0].loadForm);
    expect(rows[1][12]).toContain("600×400×400/100");
  });
});
