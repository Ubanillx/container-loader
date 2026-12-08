import "server-only";

import * as XLSX from "xlsx";
import { cargoColumnAliases, parseCargoDimensions } from "@/lib/importers/excel";
import type { Goods } from "@/lib/packing/types";
import { isWedgeShape, parseCargoShape, validWedgeHeight } from "@/lib/packing/wedge";
import { isRecord } from "@/lib/server/workbenchRequest";

export const MAX_DOCUMENT_CHARS = 200_000;
const MAX_SPREADSHEET_BYTES = 6 * 1024 * 1024;
export const MAX_SPREADSHEET_BASE64 = 4 * Math.ceil(MAX_SPREADSHEET_BYTES / 3);
const MAX_GOODS = 200;

export type DimensionUnit = "mm" | "cm" | "m";
type WeightUnit = "kg" | "g";
type CargoDraft = Pick<Goods, "name" | "l" | "w" | "h" | "weight" | "shape" | "l2" | "h2" | "allowWedgePair"> & { qty: number };

export interface CargoDocumentInput {
  content?: string;
  spreadsheetBase64?: string;
  workbook?: XLSX.WorkBook;
  filename?: string;
  defaultUnit?: DimensionUnit;
}

const dimensionFactors = { mm: 1, cm: 10, m: 1000 };
const numeric = String.raw`[+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)`;
const dimension = String.raw`(${numeric})(?:\s*(mm|cm|m)(?![a-z]))?`;
const heightCell = new RegExp(String.raw`^${dimension}(?:\s*/\s*${dimension})?$`, "i");
const dimensionCell = new RegExp(`^${dimension}$`, "i");
const weightCell = new RegExp(String.raw`^(${numeric})\s*(kg|g)?$`, "i");
const lineWeight = new RegExp(String.raw`(?<![\d.])(${numeric})\s*(kg|g)\b`, "i");
const qtyUnit = String.raw`(?:件|箱|套|个|個|ケース|(?:pcs?\.?|ctns?\.?|cartons?|sets?|boxes|units?)\b)`;
const lineQty = new RegExp(String.raw`\b(?:qty\.?|quantity)\s*[:=]?\s*(${numeric})|(?<![\d.])(${numeric})\s*${qtyUnit}|[×*]\s*(${numeric})(?!\d|[.,]\d)`, "i");
const qtyCell = new RegExp(String.raw`^(${numeric})(?:\s*${qtyUnit})?$`, "i");
const summaryRow = /^(?:grand\s+total|sub\s*total|total)(?:$|\s|[:：])|^(?:合计|总计|小计|合計|小計)(?:$|\s|[:：])/i;

const aliases = {
  name: [...cargoColumnAliases.name, "Product", "Product Name", "Item", "Item Name", "Description", "SKU", "产品", "产品名称", "货物名称", "商品名"],
  l: [...cargoColumnAliases.l, "长度", "長さ", "奥行", "奥行き"],
  l2: cargoColumnAliases.l2,
  w: [...cargoColumnAliases.w, "宽度", "横幅"],
  h: [...cargoColumnAliases.h, "高度", "高さ"],
  h2: cargoColumnAliases.h2,
  shape: cargoColumnAliases.shape,
  allowWedgePair: cargoColumnAliases.allowWedgePair,
  weight: [...cargoColumnAliases.weight, "Unit Weight", "Net Weight", "N.W.", "重量", "単品重量"],
  qty: [...cargoColumnAliases.qty, "件数", "箱数", "個数", "入り数", "Pcs", "Count"],
  dimensions: cargoColumnAliases.dimensions,
};

function text(value: unknown): string {
  return typeof value === "number" || typeof value === "string" ? String(value).normalize("NFKC").trim() : "";
}

function normalizedLabel(value: string): string {
  return value.toLowerCase().replace(/[\s._/×*-]/g, "");
}

const fieldsByAlias = new Map(Object.entries(aliases).flatMap(([key, names]) =>
  names.map((name) => [normalizedLabel(name), key] as const)));

function identifyColumn(value: unknown) {
  const label = text(value).toLowerCase();
  const unit = /\s*\((mm|cm|m|kg|g)\)$|\s*[\/\s_-]\s*(mm|cm|m|kg|g)$/.exec(label);
  const name = normalizedLabel((unit ? label.slice(0, unit.index) : label).replace(/\s*\(l\s*[x×*]\s*w\s*[x×*]\s*h\)\s*$/, ""));
  return { field: fieldsByAlias.get(name), unit: unit?.[1] ?? unit?.[2] };
}

function tableHeader(row: unknown[]) {
  const columns = row.map(identifyColumn);
  const get = (field: keyof typeof aliases) => {
    const index = columns.findIndex((column) => column?.field === field);
    return { index, unit: columns[index]?.unit };
  };
  const header = { name: get("name"), l: get("l"), l2: get("l2"), w: get("w"), h: get("h"), h2: get("h2"), shape: get("shape"),
    allowWedgePair: get("allowWedgePair"), dimensions: get("dimensions"), weight: get("weight"), qty: get("qty") };
  return header.dimensions.index >= 0 || [header.l, header.w, header.h].every(({ index }) => index >= 0) ? header : null;
}

function number(value: string): number {
  return Number(value.replaceAll(",", ""));
}

function dimensionUnit(value: string | undefined, fallback: DimensionUnit): DimensionUnit {
  return value === "mm" || value === "cm" || value === "m" ? value : fallback;
}

function measure(value: unknown, unit: DimensionUnit): number {
  const match = dimensionCell.exec(text(value));
  return match ? number(match[1]) * dimensionFactors[dimensionUnit(match[2]?.toLowerCase(), unit)] : NaN;
}

function splitSpan(value: unknown, defaultUnit: DimensionUnit): [number, number?] {
  const match = heightCell.exec(text(value));
  if (!match) return [NaN];
  const unit = dimensionUnit((match[4] ?? match[2])?.toLowerCase(), defaultUnit);
  return [measure(match[1] + (match[2] ?? ""), unit), match[3] === undefined ? undefined : measure(match[3] + (match[4] ?? ""), unit)];
}

function shapeFields(shapeText: unknown, h2?: number, pair?: unknown, l2?: number): Pick<CargoDraft, "shape" | "l2" | "h2" | "allowWedgePair"> {
  const shape = parseCargoShape(shapeText) ?? (l2 !== undefined ? "l_shaped" : h2 === undefined ? undefined : h2 === 0 ? "triangle" : "trapezoid");
  if (!isWedgeShape(shape)) return {};
  const pairText = String(pair ?? "").trim().toLowerCase();
  return { shape, ...(h2 === undefined ? {} : { h2 }), ...(shape === "l_shaped" && l2 !== undefined ? { l2 } : {}),
    ...(pairText ? { allowWedgePair: !/^(?:false|0|no|n|否|無|いいえ)$/.test(pairText) } : {}) };
}

function weight(value: unknown, fallback: WeightUnit = "kg"): number {
  const match = weightCell.exec(text(value));
  return match ? number(match[1]) / ((match[2]?.toLowerCase() ?? fallback) === "g" ? 1000 : 1) : 0;
}

function quantity(value: unknown): number {
  const match = qtyCell.exec(text(value));
  return match ? number(match[1]) : 0;
}

function fromTable(row: unknown[], header: NonNullable<ReturnType<typeof tableHeader>>, defaultUnit: DimensionUnit): CargoDraft {
  const get = (field: keyof typeof header) => row[header[field].index];
  const unit = dimensionUnit(header.dimensions.unit ?? header.h.unit, defaultUnit);
  const combined = parseCargoDimensions(get("dimensions"), unit);
  const [length, splitL2] = splitSpan(get("l"), dimensionUnit(header.l.unit, defaultUnit));
  const [l, w, h, splitH2] = combined ? [combined.l, combined.w, combined.h, combined.h2] : [
    length, measure(get("w"), dimensionUnit(header.w.unit, defaultUnit)), ...splitSpan(get("h"), unit)];
  const l2 = text(get("l2")) ? measure(get("l2"), dimensionUnit(header.l2.unit, unit)) : combined?.l2 ?? splitL2;
  const h2 = text(get("h2")) ? measure(get("h2"), dimensionUnit(header.h2.unit, unit)) : splitH2;
  return { name: text(get("name")), l, w, h, ...shapeFields(get("shape"), h2, get("allowWedgePair"), l2),
    weight: weight(get("weight"), header.weight.unit === "g" ? "g" : "kg"), qty: quantity(get("qty")) };
}

function fromLine(line: string, defaultUnit: DimensionUnit): CargoDraft | null {
  if (summaryRow.test(line)) return null;
  const dimensions = parseCargoDimensions(line, defaultUnit);
  if (!dimensions) return null;
  const before = line.slice(0, dimensions.index);
  const after = line.slice(dimensions.end);
  const metadata = `${before} ${after}`;
  const mass = lineWeight.exec(metadata);
  const qty = lineQty.exec(metadata);
  const name = before.replace(lineWeight, "").replace(lineQty, "")
    .replace(/^(?:[-•]\s+|\d+[.)、]\s*)/, "").replace(/[\s|:;,\-]+$/, "").trim();
  const { l, w, h, h2, l2 } = dimensions;
  const explicit = /(?:箱型|包装名称|\bshape)\s*[:：=]\s*(36|37|38|l[\s_-]*shaped|\S+)/i.exec(metadata)?.[1];
  const named = /三角箱|三角形|梯形箱|台形箱|l\s*[型形字]箱|l[\s_-]*shaped|(?:triangle|trapezoid)\s+carton/i.exec(metadata)?.[0];
  const code = /^\s*(36|37|38)(?:\s|$)/.exec(metadata)?.[1];
  const shape = explicit ?? named ?? code ?? (h2 === undefined ? undefined : metadata);
  return { name, l, w, h, ...shapeFields(shape, h2, undefined, l2), weight: mass ? weight(mass[0]) : 0, qty: qty ? number(qty[1] ?? qty[2] ?? qty[3]) : 0 };
}

function fromJson(row: unknown, defaultUnit: DimensionUnit): CargoDraft | null {
  if (!isRecord(row)) return null;
  const unit = dimensionUnit(text(row.unit).toLowerCase(), defaultUnit);
  const [h, splitH2] = splitSpan(row.h, unit);
  const [l, splitL2] = splitSpan(row.l, unit);
  return { name: text(row.name), l, w: measure(row.w, unit), h,
    ...shapeFields(row.shape, text(row.h2) ? measure(row.h2, unit) : splitH2, row.allowWedgePair,
      text(row.l2) ? measure(row.l2, unit) : splitL2), weight: weight(row.weight), qty: quantity(row.qty) };
}

function* parseRows(rows: unknown[][], defaultUnit: DimensionUnit) {
  let header: ReturnType<typeof tableHeader> = null;
  for (const row of rows) {
    if (!row.some((value) => text(value))) continue;
    if (row.every((value) => !text(value) || /^:?-{2,}:?$/.test(text(value)))) continue;
    const nextHeader = tableHeader(row);
    if (nextHeader) {
      header = nextHeader;
      continue;
    }
    yield header ? fromTable(row, header, defaultUnit) : fromLine(row.map(text).join(" "), defaultUnit);
  }
}

function sheetRows(workbook: XLSX.WorkBook, name = workbook.SheetNames[0]): unknown[][] {
  const sheet = workbook.Sheets[name];
  return sheet ? XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, blankrows: false }) : [];
}

function spreadsheetRows(base64: string, filename?: string): unknown[][] {
  if (base64.length > MAX_SPREADSHEET_BASE64 || base64.length % 4 || /[^A-Za-z0-9+/=]/.test(base64)) {
    throw new Error("spreadsheetBase64 必须为有效的 Base64，文件大小最多 6 MiB");
  }
  const bytes = Buffer.from(base64, "base64");
  if (bytes.toString("base64") !== base64) throw new Error("spreadsheetBase64 格式无效");
  try {
    return sheetRows(filename?.toLowerCase().endsWith(".csv")
      ? XLSX.read(new TextDecoder().decode(bytes).trimEnd(), { type: "string", raw: true, dense: true })
      : XLSX.read(bytes, { type: "buffer", raw: true, sheets: 0, dense: true, nodim: true }));
  } catch {
    throw new Error("无法读取工作簿，请使用有效的 XLSX、XLS 或 CSV 文件");
  }
}

function* parseContent(content: string, defaultUnit: DimensionUnit) {
  if (content.trimStart().startsWith("[")) {
    let rows: unknown;
    try { rows = JSON.parse(content); } catch { /* Continue with text formats. */ }
    if (Array.isArray(rows)) {
      for (const row of rows) yield fromJson(row, defaultUnit);
      return;
    }
  }
  const lines = content.split(/\r\n?|\n/);
  const markdown = lines.map((line) => {
    if (!line.includes("|")) return [line];
    return line.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((cell) => cell.replaceAll("\\|", "|"));
  });
  if (markdown.some((row) => row.length > 1 && tableHeader(row))) {
    yield* parseRows(markdown, defaultUnit);
    return;
  }
  for (const delimiter of ["\t", ","]) {
    if (!lines.some((line) => line.includes(delimiter) && tableHeader(line.split(delimiter).map((cell) => cell.replace(/^\s*"|"\s*$/g, ""))))) continue;
    const rows = sheetRows(XLSX.read(content, { type: "string", raw: true, FS: delimiter, dense: true }));
    yield* parseRows(rows, defaultUnit);
    return;
  }
  for (const line of lines.map(text).filter(Boolean)) yield fromLine(line, defaultUnit);
}

function* parseWorkbook(workbook: XLSX.WorkBook, unit: DimensionUnit) {
  for (const name of workbook.SheetNames) yield* parseRows(sheetRows(workbook, name), unit);
}

export function parseCargoDocument({ content, spreadsheetBase64, workbook, filename, defaultUnit = "mm" }: CargoDocumentInput) {
  const goods: CargoDraft[] = [];
  let skippedCount = 0;
  let truncatedCount = 0;
  const rows = workbook ? parseWorkbook(workbook, defaultUnit) : spreadsheetBase64
    ? parseRows(spreadsheetRows(spreadsheetBase64, filename), defaultUnit) : parseContent(content ?? "", defaultUnit);
  for (const row of rows) {
    if (!row || summaryRow.test(row.name) || ![row.l, row.w, row.h].every((size) => Number.isFinite(size) && size > 0) ||
      !validWedgeHeight(row) || !Number.isFinite(row.weight) || row.weight < 0 || !Number.isSafeInteger(row.qty) || row.qty < 0) {
      skippedCount++;
    } else if (goods.length === MAX_GOODS) {
      truncatedCount++;
    } else {
      goods.push({ ...row, name: row.name.slice(0, 160) || `货物${goods.length + 1}` });
    }
  }
  return { goods, parsedCount: goods.length, skippedCount, truncatedCount };
}
