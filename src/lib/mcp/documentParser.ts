import "server-only";

import * as XLSX from "xlsx";
import { applyImportedHandlingPrecedence, cargoColumnAliases, cargoOptionAliases, parseCargoDimensions, parseLocalizedBool } from "@/lib/importers/excel";
import { ORIENTATION_CODES, type OrientationCode } from "@/lib/packing/orientation";
import type { Goods } from "@/lib/packing/types";
import { parseCargoShape } from "@/lib/packing/wedge";
import { isRecord } from "@/lib/server/workbenchRequest";
import { validateCargoDraft } from "./cargo-input";

export const MAX_DOCUMENT_CHARS = 200_000;
const MAX_SPREADSHEET_BYTES = 6 * 1024 * 1024;
export const MAX_SPREADSHEET_BASE64 = 4 * Math.ceil(MAX_SPREADSHEET_BYTES / 3);
const MAX_GOODS = 200;

export type DimensionUnit = "mm" | "cm" | "m";
type WeightUnit = "kg" | "g";
type CargoOptions = Partial<Pick<Goods, Exclude<keyof typeof cargoOptionAliases, "allowSide" | "stackable">>>;
type CargoDraft = Pick<Goods, "name" | "l" | "w" | "h" | "weight" | "shape" | "l2" | "h2" | "allowWedgePair"> & CargoOptions & { qty: number };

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
  ...cargoOptionAliases,
  palletPerLayer: [...cargoOptionAliases.palletPerLayer, "PalletPerLayer"],
  perPalletManual: [...cargoOptionAliases.perPalletManual, "PerPalletManual"],
  sideTopOnly: [...cargoOptionAliases.sideTopOnly, "SideTopOnly"],
  maxTopWeight: [...cargoOptionAliases.maxTopWeight, "MaxTopWeight"],
  maxLayers: [...cargoOptionAliases.maxLayers, "MaxLayers", "MaxStack"],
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
type CargoColumn = keyof typeof aliases;

function text(value: unknown): string {
  return typeof value === "number" || typeof value === "string" ? String(value).normalize("NFKC").trim() : "";
}

function normalizedLabel(value: string): string {
  return value.toLowerCase().replace(/[\s._/×*-]/g, "");
}

const fieldsByAlias = new Map(Object.entries(aliases).flatMap(([key, names]) =>
  names.map((name) => [normalizedLabel(name), key as CargoColumn] as const)));

function identifyColumn(value: unknown) {
  const label = text(value).toLowerCase();
  const unit = /\s*\((mm|cm|m|kg|g)\)$|\s*[\/\s_-]\s*(mm|cm|m|kg|g)$/.exec(label);
  const name = normalizedLabel((unit ? label.slice(0, unit.index) : label).replace(/\s*\(l\s*[x×*]\s*w\s*[x×*]\s*h\)\s*$/, ""));
  return { field: fieldsByAlias.get(name), unit: unit?.[1] ?? unit?.[2] };
}

type TableHeader = Record<CargoColumn, { index: number; unit?: string }>;
const isCode = (value: string): value is OrientationCode => ORIENTATION_CODES.some((code) => code === value);

function tableHeader(row: unknown[], current: TableHeader | null = null): TableHeader | null {
  const columns = row.map((cell, index) => {
    const column = identifyColumn(cell);
    if (current && (isCode(text(cell).toUpperCase()) ||
      (index === current.name.index && column.field !== "name"))) return { field: undefined, unit: undefined };
    return column;
  });
  const evidence = new Set(columns.flatMap(({ field }) => field ? [field] : []));
  const singleDimensions = !current && evidence.has("dimensions") && row.filter(present).length === 1 &&
    !isCode(text(row.find(present)).toUpperCase());
  if ((!singleDimensions && evidence.size < 2) || row.some((cell, index) => {
    const value = text(cell);
    return present(cell) && !columns[index].field && (current !== null || /\d/.test(value));
  })) return null;
  const get = (field: CargoColumn) => {
    const index = columns.findIndex((column) => column?.field === field);
    return { index, unit: columns[index]?.unit };
  };
  const header = Object.fromEntries((Object.keys(aliases) as CargoColumn[]).map((field) => [field, get(field)])) as Record<CargoColumn, ReturnType<typeof get>>;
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
  const token = text(shapeText).toLowerCase();
  const code = /^(36|37|38)\s+/.exec(token);
  const label = token.slice(code?.[0].length ?? 0).replace(/\s+carton$/, "");
  const known = /^(?:36|37|38|box|方箱|角箱|長方形|triangle|(?:直角)?三角[箱形]?|trapezoid|(?:直角)?梯形箱?|台形箱?|l[\s_-]*shaped|l\s*[型形字]箱)$/;
  const explicit = known.test(label) ? parseCargoShape(label) : undefined;
  if (present(shapeText) && (!explicit || (code && parseCargoShape(code[1]) !== explicit))) {
    throw new Error("箱型无效");
  }
  const shape = explicit ?? (l2 !== undefined ? "l_shaped" : h2 === undefined ? undefined : h2 === 0 ? "triangle" : "trapezoid");
  const allowWedgePair = flagValue(pair);
  return { ...(shape ? { shape } : {}), ...(h2 === undefined ? {} : { h2 }), ...(l2 !== undefined ? { l2 } : {}),
    ...(allowWedgePair == null ? {} : { allowWedgePair }) };
}

function weight(value: unknown, fallback: WeightUnit = "kg"): number {
  const match = weightCell.exec(text(value));
  return match ? number(match[1]) / ((match[2]?.toLowerCase() ?? fallback) === "g" ? 1000 : 1) : present(value) ? NaN : 0;
}

function quantity(value: unknown): number {
  const match = qtyCell.exec(text(value));
  return match ? number(match[1]) : present(value) ? NaN : 0;
}

function present(value: unknown): boolean {
  return value != null && (typeof value !== "string" || Boolean(text(value)));
}

function flagValue(value: unknown) {
  const flag = parseLocalizedBool(value);
  if (flag === undefined) throw new Error("运输标志无效");
  return flag;
}

function cargoOptions(get: (field: CargoColumn) => unknown, unitFor: (field: CargoColumn) => string | undefined,
  defaultUnit: DimensionUnit): CargoOptions {
  const fields: CargoOptions = {};
  const flag = (field: CargoColumn) => flagValue(get(field)) ?? undefined;
  for (const key of ["isPallet", "allowRotate", "doNotRoll", "noSideLay", "noStand", "sideTopOnly"] as const) {
    const value = flag(key);
    if (value !== undefined) fields[key] = value;
  }
  const allowSide = flag("allowSide");
  const stackable = flag("stackable");
  const thisWayUp = flag("thisWayUp") ?? (allowSide === undefined ? undefined : !allowSide);
  const doNotStack = flag("doNotStack") ?? (stackable === undefined ? undefined : !stackable);
  if (thisWayUp !== undefined) fields.thisWayUp = thisWayUp;
  if (doNotStack !== undefined) fields.doNotStack = doNotStack;
  for (const key of ["palletL", "palletW", "palletH"] as const) {
    if (present(get(key))) fields[key] = measure(get(key), dimensionUnit(unitFor(key), defaultUnit));
  }
  for (const key of ["palletWeight", "palletMaxLoad", "maxTopWeight"] as const) {
    if (present(get(key))) fields[key] = weight(get(key), unitFor(key) === "g" ? "g" : "kg");
  }
  for (const key of ["palletPerLayer", "palletLayers", "perPalletManual", "maxLayers", "priority"] as const) {
    if (present(get(key))) fields[key] = quantity(get(key));
  }
  const palletFace = text(get("palletFace")).toLowerCase();
  if (palletFace === "short" || palletFace === "long") fields.palletFace = palletFace;
  else if (present(get("palletFace"))) throw new Error("托盘进叉方向无效");
  const group = text(get("group"));
  if (group) fields.group = group;
  const orientation = text(get("orientation")).toUpperCase();
  if (isCode(orientation)) fields.orientation = orientation;
  else if (orientation === "AUTO") fields.orientation = "auto";
  else if (present(get("orientation"))) throw new Error("摆放朝向无效");
  const codes = get("allowedOrientations");
  const allowed = [...new Set((Array.isArray(codes) ? codes : text(codes).split(/[,\s/]+/))
    .map((code) => text(code).toUpperCase()).filter(isCode))];
  if (allowed.length) fields.allowedOrientations = allowed;
  applyImportedHandlingPrecedence(fields);
  return fields;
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
    weight: weight(get("weight"), header.weight.unit === "g" ? "g" : "kg"), qty: quantity(get("qty")),
    ...cargoOptions(get, (field) => header[field].unit, defaultUnit) };
}

function fromLine(line: string, defaultUnit: DimensionUnit): CargoDraft | null {
  if (summaryRow.test(line)) return null;
  const dimensions = parseCargoDimensions(line, defaultUnit);
  if (!dimensions) return null;
  const orientationLabel = /(?:摆放朝向|指定朝向|朝向|\borientation)\s*[:：=]\s*([^\s,;|，；]+)?/gi;
  const rollLabel = /(?:禁止翻滚|禁止滚动|\bdoNotRoll)\s*[:：=]\s*([^\s,;|，；]+)?/gi;
  const before = line.slice(0, dimensions.index);
  const after = line.slice(dimensions.end);
  const handling = `${before} ${after}`;
  const orientations = [...handling.matchAll(orientationLabel)].map((match) => match[1]?.toUpperCase() ?? "");
  const rollFlags = [...handling.matchAll(rollLabel)].map((match) => parseLocalizedBool(match[1]));
  if (orientations.some((value) => value !== "AUTO" && !isCode(value)) || rollFlags.some((value) => value == null)) return null;
  const orientation = orientations.at(-1);
  const options = cargoOptions((field) => field === "orientation" ? orientation : field === "doNotRoll" ? rollFlags.at(-1) : undefined,
    () => undefined, defaultUnit);
  const withoutHandling = (value: string) => value.replace(orientationLabel, "").replace(rollLabel, "");
  const metadata = withoutHandling(handling);
  const mass = lineWeight.exec(metadata);
  const qty = lineQty.exec(metadata);
  const name = withoutHandling(before).replace(lineWeight, "").replace(lineQty, "")
    .replace(/^(?:[-•]\s+|\d+[.)、]\s*)/, "").replace(/[\s|:;,\-]+$/, "").trim();
  const { l, w, h, h2, l2 } = dimensions;
  const explicit = /(?:箱型|包装名称|\bshape)\s*[:：=]\s*(36|37|38|l[\s_-]*shaped|\S+)/i.exec(metadata)?.[1];
  const named = /三角箱|三角形|梯形箱|台形箱|l\s*[型形字]箱|l[\s_-]*shaped|(?:triangle|trapezoid)\s+carton/i.exec(metadata)?.[0];
  const code = /^\s*(36|37|38)(?:\s|$)/.exec(metadata)?.[1];
  const shape = explicit ?? named ?? code;
  return { name, l, w, h, ...shapeFields(shape, h2, undefined, l2), weight: mass ? weight(mass[0]) : 0,
    qty: qty ? number(qty[1] ?? qty[2] ?? qty[3]) : 0, ...options };
}

function fromJson(row: unknown, defaultUnit: DimensionUnit): CargoDraft | null {
  if (!isRecord(row)) return null;
  const { allowedOrientations } = row;
  if (allowedOrientations !== undefined && (!Array.isArray(allowedOrientations) || allowedOrientations.length < 1 ||
    allowedOrientations.length > ORIENTATION_CODES.length || !allowedOrientations.every((code) => typeof code === "string" && isCode(code)))) return null;
  if ((present(row.perPallet) && present(row.perPalletManual)) || (present(row.maxStack) && present(row.maxLayers))) return null;
  const unit = dimensionUnit(text(row.unit).toLowerCase(), defaultUnit);
  const [h, splitH2] = splitSpan(row.h, unit);
  const [l, splitL2] = splitSpan(row.l, unit);
  const combined = parseCargoDimensions(row.dimensions, unit);
  const weightUnit = text(row.weightUnit).toLowerCase();
  const get = (field: CargoColumn) => {
    if (present(row[field])) return row[field];
    if (field === "perPalletManual") return row.perPallet;
    if (field === "maxLayers") return row.maxStack;
  };
  return { name: text(row.name), l: present(row.l) ? l : combined?.l ?? l, w: present(row.w) ? measure(row.w, unit) : combined?.w ?? NaN,
    h: present(row.h) ? h : combined?.h ?? h,
    ...shapeFields(row.shape, present(row.h2) ? measure(row.h2, unit) : splitH2 ?? combined?.h2, row.allowWedgePair,
      present(row.l2) ? measure(row.l2, unit) : splitL2 ?? combined?.l2), weight: weight(row.weight, weightUnit === "g" ? "g" : "kg"), qty: quantity(row.qty),
    ...cargoOptions(get, () => weightUnit, unit) };
}

function tryRow(parse: () => CargoDraft | null) {
  try { return parse(); } catch { return null; }
}

function* parseRows(rows: unknown[][], defaultUnit: DimensionUnit) {
  let header: ReturnType<typeof tableHeader> = null;
  for (const row of rows) {
    if (row.every((value) => !present(value) || /^:?-{2,}:?$/.test(text(value)))) continue;
    const draft = header ? tryRow(() => fromTable(row, header!, defaultUnit)) : null;
    // A data cell can contain a header alias, for example LWH in the orientation column.
    if (draft && [draft.l, draft.w, draft.h].every((size) => Number.isFinite(size) && size > 0)) {
      yield draft;
      continue;
    }
    const nextHeader = tableHeader(row, header);
    if (nextHeader) {
      header = nextHeader;
      continue;
    }
    yield header ? draft : tryRow(() => fromLine(row.map(text).join(" "), defaultUnit));
  }
}

function sheetRows(workbook: XLSX.WorkBook, name = workbook.SheetNames[0]): unknown[][] {
  const sheet = workbook.Sheets[name];
  return sheet ? XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, blankrows: false }) : [];
}

function readWorkbook(base64: string, filename?: string): XLSX.WorkBook {
  if (base64.length > MAX_SPREADSHEET_BASE64 || base64.length % 4 || /[^A-Za-z0-9+/=]/.test(base64)) {
    throw new Error("spreadsheetBase64 必须为有效的 Base64，文件大小最多 6 MiB");
  }
  const bytes = Buffer.from(base64, "base64");
  if (bytes.toString("base64") !== base64) throw new Error("spreadsheetBase64 格式无效");
  try {
    return filename?.toLowerCase().endsWith(".csv")
      ? XLSX.read(new TextDecoder().decode(bytes).trimEnd(), { type: "string", raw: true, dense: true })
      : XLSX.read(bytes, { type: "buffer", raw: true, dense: true, nodim: true });
  } catch {
    throw new Error("无法读取工作簿，请使用有效的 XLSX、XLS 或 CSV 文件");
  }
}

function* parseContent(content: string, defaultUnit: DimensionUnit) {
  if (content.trimStart().startsWith("[")) {
    let rows: unknown;
    try { rows = JSON.parse(content); } catch { /* Continue with text formats. */ }
    if (Array.isArray(rows)) {
      for (const row of rows) yield tryRow(() => fromJson(row, defaultUnit));
      return;
    }
  }
  const lines = content.split(/\r\n?|\n/);
  const markdown = lines.map((line) => {
    if (!line.includes("|")) return [line];
    return line.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((cell) => cell.replaceAll("\\|", "|"));
  });
  if (markdown.some((row) => tableHeader(row))) {
    yield* parseRows(markdown, defaultUnit);
    return;
  }
  for (const delimiter of ["\t", ","]) {
    if (!lines.some((line) => line.includes(delimiter) && tableHeader(line.split(delimiter).map((cell) => cell.replace(/^\s*"|"\s*$/g, ""))))) continue;
    const rows = sheetRows(XLSX.read(content, { type: "string", raw: true, FS: delimiter, dense: true }));
    yield* parseRows(rows, defaultUnit);
    return;
  }
  for (const line of lines.map(text).filter(Boolean)) yield tryRow(() => fromLine(line, defaultUnit));
}

function* parseWorkbook(workbook: XLSX.WorkBook, unit: DimensionUnit) {
  for (const name of workbook.SheetNames) yield* parseRows(sheetRows(workbook, name), unit);
}

export function parseCargoDocument({ content, spreadsheetBase64, workbook, filename, defaultUnit = "mm" }: CargoDocumentInput) {
  const goods: CargoDraft[] = [];
  let skippedCount = 0;
  let truncatedCount = 0;
  const spreadsheet = workbook ?? (spreadsheetBase64 ? readWorkbook(spreadsheetBase64, filename) : undefined);
  const rows = spreadsheet ? parseWorkbook(spreadsheet, defaultUnit) : parseContent(content ?? "", defaultUnit);
  for (const row of rows) {
    const draft = row && !summaryRow.test(row.name) ? { ...row, name: row.name || `货物${goods.length + 1}` } : null;
    try {
      if (!draft) throw new Error("缺少可导入的货物数据");
      validateCargoDraft(draft);
    } catch {
      skippedCount++;
      continue;
    }
    if (goods.length === MAX_GOODS) {
      truncatedCount++;
    } else {
      goods.push(draft);
    }
  }
  return { goods, parsedCount: goods.length, skippedCount, truncatedCount, ...(spreadsheet ? { sheetCount: spreadsheet.SheetNames.length } : {}) };
}
