import * as XLSX from "xlsx";
import { translate } from "@/lib/i18n/translate";
import type { Goods, Lang, PackingResult } from "@/lib/packing/types";
import { buildExportModel } from "./exportData";

type Cell = string | number;
const wideCharacter = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303f\uff01-\uff60\uffe0-\uffe6]/u;

function displayWidth(value: Cell): number {
  return String(value).split(/\r?\n/).reduce((longest, line) => {
    let width = 0;
    for (const character of line) width += wideCharacter.test(character) ? 2 : 1;
    return Math.max(longest, width);
  }, 0);
}

function buildSheet(headers: string[], rows: Cell[][], options: { filter?: boolean; percentColumns?: number[] } = {}) {
  const sheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  const widths = headers.map(displayWidth);
  const percentages = new Set(options.percentColumns);
  rows.forEach((row, rowIndex) => {
    row.forEach((value, column) => {
      let displayed: Cell = value;
      if (percentages.has(column) && typeof value === "number") {
        sheet[XLSX.utils.encode_cell({ r: rowIndex + 1, c: column })].z = "0.0%";
        displayed = `${(value * 100).toFixed(1)}%`;
      }
      widths[column] = Math.max(widths[column], displayWidth(displayed));
    });
  });
  sheet["!cols"] = widths.map((width) => ({ wch: Math.max(8, Math.min(56, width + 3)) }));
  if (options.filter && sheet["!ref"]) sheet["!autofilter"] = { ref: sheet["!ref"] };
  return sheet;
}

export function buildExcelWorkbook(lang: Lang, result: PackingResult, goods?: Goods[]): XLSX.WorkBook {
  const t = (key: string) => translate(lang, `results.${key}`);
  const yesNo = (value: boolean) => translate(lang, value ? "common.yes" : "common.no");
  const { containers, details, slipSheets, unplaced, warnings, totals, weightNotice } = buildExportModel(lang, result, goods);
  const workbook = XLSX.utils.book_new();
  const append = (name: string, headers: string[], rows: Cell[][], options?: Parameters<typeof buildSheet>[2]) => {
    XLSX.utils.book_append_sheet(workbook, buildSheet(headers.map(t), rows, options), t(name));
  };

  const summaryRows: Cell[][] = containers.map((container) => [
    container.containerNo, container.type, container.dimsText, container.boxCount,
    container.unitCount, container.usedWeightKg, container.maxLoadKg, container.remainingKg,
    container.usedVolM3, container.loadRate, container.innerWeightKg ?? "-", container.doorWeightKg ?? "-",
    container.lengthRatio ?? "-", container.cgOffsetXmm ?? "-", container.status,
    container.warnings.join(" / "),
  ]);
  summaryRows.push([
    t("exportTotal"), totals.containerCount, "-", totals.boxCount, totals.unitCount, totals.usedWeightKg,
    totals.maxLoadKg, totals.remainingKg, totals.usedVolM3, totals.loadRate,
    "-", "-", "-", "-", t(totals.needsReview ? "xlsStatusReview" : "xlsStatusNormal"), weightNotice ?? "",
  ]);
  append("xlsSheetSummary", [
    "xlsColContainer", "xlsSumType", "xlsSumDims", "exportTotalBoxes", "xlsSumUnits",
    "xlsSumWeight", "exportMaxLoad", "xlsSumRemaining", "xlsSumVolume", "xlsSumLoadRate",
    "exportInnerWeight", "exportDoorWeight", "exportLengthRatio", "exportCgOffset",
    "xlsSumStatus", "exportWarningSummary",
  ], summaryRows, { percentColumns: [9, 12] });

  const hasWedges = details.some((row) => row.wedge);
  append("xlsSheetDetail", [
    "xlsColContainer", "xlsSumType", "colName", "xlsColLength", "xlsColWidth", "xlsColHeight",
    "exportBoxQuantity", "xlsColWeight", "exportRowWeight", "exportX", "exportY", "exportZ",
    "exportLoadForm", "colGroup", "xlsColStackable", "xlsColRotatable", "xlsColSideTop",
    ...(hasWedges ? ["xlsSumVolume"] : []),
    ...(slipSheets.length ? ["sheetCartonNo"] : []),
  ], details.map((row) => [
    row.containerNo, row.containerType, row.name, row.L, row.W, row.H, row.boxCount, row.boxWeightKg ?? "-",
    row.rowWeightKg, row.x, row.y, row.z, row.loadForm,
    row.group, yesNo(row.stackable), yesNo(row.allowRotate), yesNo(row.sideTop),
    ...(hasWedges ? [row.wedge?.volumeM3 ?? (row.L * row.W * row.H) / 1e9] : []),
    ...(slipSheets.length ? [row.itemIndex === undefined ? "-" : row.itemIndex + 1] : []),
  ]), { filter: true });

  if (slipSheets.length) {
    append("sheetList", ["xlsColContainer", "sheetId", "exportBoxQuantity", "sheetGroup", "sheetBlank", "sheetExtension", "sheetSides", "sheetCartonNo", "sheetAngle"],
      slipSheets.map((sheet) => [sheet.containerNo, sheet.id, sheet.itemIndices.length, sheet.groupDims, sheet.blankDims, sheet.overhangMm, sheet.edges, sheet.cartonNumbers, sheet.angleDeg]),
      { filter: true });
  }

  if (unplaced.length) {
    append("xlsSheetUnplaced", ["colName", "exportReasonCategory", "exportPieceQuantity", "xlsUnplacedWeight", "xlsUnplacedReason"],
      unplaced.map((group) => [group.name, group.codeLabel, group.count, group.weightKg, group.reason]), { filter: true });
  }
  if (warnings.length) {
    append("exportWarnings", ["exportScope", "exportDescription"], warnings.map(({ scope, message }) => [scope, message]));
  }
  return workbook;
}

export function exportExcel(lang: Lang, result: PackingResult, goods?: Goods[]): void {
  XLSX.writeFile(buildExcelWorkbook(lang, result, goods), translate(lang, "results.xlsFile"));
}
