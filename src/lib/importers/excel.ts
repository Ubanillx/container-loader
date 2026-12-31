/**
 * Excel / CSV 货物清单导入（对应旧版 app.deobf.js:3842-3942 的 fileIn 监听）。
 *
 * 保真要点：
 * - 表头别名逐字对照旧版；缺失列按旧版行为写入 0 / 默认值；
 * - 整体替换货物清单（replaceGoodsList），无成功提示；
 * - CSV 仅导入（同一 xlsx 解析路径），模板另见 template.ts；
 * - 每行用 k() 工厂（本文件用 createGoods）生成，id 由调用方注入。
 */
import { createGoods, normalizeHandlingMarks, toggleHandlingMark } from "@/lib/goods";
import { applySelectedOrientations, ORIENTATION_CODES, type OrientationCode } from "@/lib/packing/orientation";
import type { Goods } from "@/lib/packing/types";
import { isWedgeShape, parseCargoShape } from "@/lib/packing/wedge";

export interface ImportGoodsOptions {
  /** 每货一行调用一次，返回新的自增 id（对应旧版 ++r） */
  nextId: () => number;
  /** 缺省名称（对应旧版 k() 按语言生成「货物N」） */
  defaultName: (id: number) => string;
}

export const cargoColumnAliases = {
  name: ["名称", "Name", "品名"],
  l: ["长", "Length", "L", "長", "长/次长", "L/L2", "長/欠き長"],
  l2: ["次长", "缺口长", "L2", "Cutout Length", "欠き長"],
  w: ["宽", "Width", "W", "幅"],
  h: ["高", "Height", "H", "高1", "高度1", "H1", "高1/高2", "高/次高", "H/H2", "高/欠き高"],
  h2: ["高2", "次高", "H2", "Low Height", "低い側の高さ", "缺口高", "Cutout Height", "欠き高"],
  shape: ["箱型", "包装名称", "Shape", "箱の形状"],
  allowWedgePair: ["允许反扣配对", "AllowWedgePair", "反転ペアを許可"],
  weight: ["单重", "Weight", "Wt", "単重"],
  qty: ["数量", "Qty", "Quantity"],
  dimensions: ["尺寸", "外箱尺寸", "包装尺寸", "长宽高", "長幅高", "寸法", "梱包サイズ", "サイズ", "Dimensions", "Carton Size", "Size", "LWH",
    "长/次长*高/次高*宽", "长/次长*宽*高/次高"],
};

export const cargoOptionAliases = {
  isPallet: ["是否托盘", "IsPallet", "Pallet", "パレット"],
  palletL: ["托盘长", "PalletL", "パレット長"],
  palletW: ["托盘宽", "PalletW", "パレット幅"],
  palletH: ["托盘高", "PalletH", "パレット高"],
  palletPerLayer: ["每层数量", "每托每层数量", "PerLayer", "1層あたり数量"],
  palletLayers: ["每托层数", "托盘层数", "PalletLayers", "パレット層数"],
  perPalletManual: ["每托数量", "PerPallet", "パレット積載数"],
  palletMaxLoad: ["托盘最大承重", "托盘承重", "托盘最大载重", "PalletMaxLoad", "パレット最大耐荷重"],
  palletWeight: ["托盘重", "托盘重量", "PalletTare", "PalletWeight", "パレット自重"],
  allowRotate: ["允许水平旋转", "允许旋转", "AllowRotate", "水平回転許可"],
  thisWayUp: ["向上", "This Way Up", "ThisWayUp", "天地無用"],
  allowSide: ["允许侧放", "允许倒置", "AllowSide"],
  doNotStack: ["禁止堆叠", "Do Not Stack", "DoNotStack", "段積み禁止"],
  stackable: ["允许堆叠", "Stackable"],
  doNotRoll: ["禁止滚动", "禁止翻滚", "禁止滚动或翻滚", "Do Not Roll", "DoNotRoll", "転がし禁止"],
  sideTopOnly: ["顶层可侧放", "侧放仅顶层", "顶层侧放", "Side Lay on Top", "SideLayTopOnly", "最上段のみ横積み可"],
  orientation: ["摆放朝向", "指定朝向", "Orientation", "向き"],
  priority: ["优先级", "Priority", "優先度"],
  group: ["分组", "工厂", "工厂名称", "工厂 / 分组", "Group", "Factory", "グループ", "工場"],
  maxTopWeight: ["最大上层承重", "MaxTopLoad", "天面耐荷重"],
  maxLayers: ["堆码限制层数", "堆码限制", "最大堆码层数", "MaxStackLayers", "段積み上限"],
  palletFace: ["托盘进门方向", "PalletFace", "パレットの向き"],
  noSideLay: ["禁止侧放", "NoSideLay", "横積み禁止"],
  noStand: ["禁止竖放", "NoStand", "縦積み禁止"],
  allowedOrientations: ["允许朝向", "AllowedOrientations", "許可する向き"],
};

const dimensionNumber = String.raw`[+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)`;
const dimensionToken = String.raw`${dimensionNumber}(?:\s*(?:mm|cm|m)\b)?`;
const splitDimension = String.raw`${dimensionToken}\s*/\s*${dimensionToken}`;
const lShapeDimensions = new RegExp(String.raw`(?<![\d.])(${splitDimension})\s*[x×*]\s*(?:(${splitDimension})\s*[x×*]\s*(${dimensionToken})|(${dimensionToken})\s*[x×*]\s*(${splitDimension}))(?!\d|[.,]\d|\s*/)`, "i");
const triplet = new RegExp(String.raw`(?<![\d./])(${dimensionToken})\s*[x×*]\s*(${dimensionToken})\s*[x×*]\s*(${splitDimension}|${dimensionToken})(?!\d|[.,]\d|\s*/)`, "i");

function dimensionMeasure(matched: string, defaultUnit: string) {
  const factors: Record<string, number> = { mm: 1, cm: 10, m: 1000 };
  const unit = matched.match(/(?:mm|cm|m)\b/gi)?.at(-1)?.toLowerCase() ?? defaultUnit;
  return (text: string) => {
    const suffix = /\s*(mm|cm|m)$/i.exec(text);
    return Number((suffix ? text.slice(0, suffix.index) : text).replaceAll(",", "")) * factors[suffix?.[1].toLowerCase() ?? unit];
  };
}

/** A slash marks both the length and height cutouts, in either supported column order. */
export function parseLShapeDimensions(value: unknown, defaultUnit = "mm") {
  const match = lShapeDimensions.exec(String(value ?? "").normalize("NFKC"));
  if (!match) return null;
  const measure = dimensionMeasure(match[0], defaultUnit);
  const [l, l2] = match[1].split("/").map(measure);
  const [h, h2] = (match[2] ?? match[5]).split("/").map(measure);
  return { l, l2, h, h2, w: measure(match[3] ?? match[4]), index: match.index, end: match.index + match[0].length };
}

export function parseCargoDimensions(value: unknown, defaultUnit = "mm"): {
  l: number; w: number; h: number; l2?: number; h2?: number; index: number; end: number;
} | null {
  const lShape = parseLShapeDimensions(value, defaultUnit);
  if (lShape) return lShape;
  const match = triplet.exec(String(value ?? "").normalize("NFKC"));
  if (!match) return null;
  const measure = dimensionMeasure(match[0], defaultUnit);
  const [h, h2] = match[3].split("/").map(measure);
  return { l: measure(match[1]), w: measure(match[2]), h, h2, index: match.index, end: match.index + match[0].length };
}

/** 旧版 xt()：parseFloat，NaN → 0 */
function toNumber(value: unknown): number {
  const parsed = parseFloat(String(value ?? ""));
  return Number.isNaN(parsed) ? 0 : parsed;
}

/** Null denotes an empty cell; undefined denotes an unrecognized token. */
export function parseLocalizedBool(value: unknown): boolean | null | undefined {
  if (value == null) return null;
  if (!["boolean", "string", "number"].includes(typeof value)) return undefined;
  const token = String(value).normalize("NFKC").trim().toLowerCase();
  if (!token) return null;
  if (/^(?:true|1|yes|y|是|有|はい|○|✓)$/.test(token)) return true;
  if (/^(?:false|0|no|n|否|无|無|いいえ|×)$/.test(token)) return false;
}

function toBool(value: unknown, fallback: boolean): boolean {
  return parseLocalizedBool(value) ?? fallback;
}

export function applyImportedHandlingPrecedence(fields: Partial<Pick<Goods,
  "doNotRoll" | "allowRotate" | "orientation" | "sideTopOnly" | "allowedOrientations">>): void {
  if (!fields.doNotRoll) return;
  fields.allowRotate = false;
  fields.orientation = "auto";
  fields.sideTopOnly = false;
  delete fields.allowedOrientations;
}

/** 表头别名查找（旧版 _0x13c735，按顺序取第一个命中） */
function findColumn(header: string[], ...aliases: string[]): number {
  for (const alias of aliases) {
    const index = header.findIndex((label) => label.toLowerCase() === alias.toLowerCase());
    if (index >= 0) return index;
  }
  return -1;
}

function cell(row: unknown[], column: number): unknown {
  return column >= 0 ? row[column] : undefined;
}

/**
 * 解析 Excel/CSV 文件为货物列表。
 * 文件行数 < 2（无数据行）时返回空数组；调用方据此跳过整体替换。
 */
export async function importGoodsFromFile(file: File, options: ImportGoodsOptions): Promise<Goods[]> {
  const buffer = await file.arrayBuffer();
  const XLSX = await import("xlsx");
  const workbook = XLSX.read(new Uint8Array(buffer), { type: "array", raw: true });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) return [];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1 });
  if (!rows || rows.length < 2) return [];

  const header = (rows[0] ?? []).map((value) => String(value ?? "").trim());

  const nameCol = findColumn(header, ...cargoColumnAliases.name);
  const lengthCol = findColumn(header, ...cargoColumnAliases.l);
  const cutoutLengthCol = findColumn(header, ...cargoColumnAliases.l2);
  const widthCol = findColumn(header, ...cargoColumnAliases.w);
  const heightCol = findColumn(header, ...cargoColumnAliases.h);
  const lowHeightCol = findColumn(header, ...cargoColumnAliases.h2);
  const dimensionLabels = header.map((label) => label.normalize("NFKC").replace(/\s*(?:\((?:mm|cm|m)\)|[\s/_-](?:mm|cm|m))$/i, "")
    .replace(/\s*\(l\s*[x×*]\s*w\s*[x×*]\s*h\)\s*$/i, ""));
  const dimensionsCol = findColumn(dimensionLabels, ...cargoColumnAliases.dimensions);
  const dimensionsUnit = /\b(mm|cm|m)\)?$/i.exec(header[dimensionsCol] ?? "")?.[1].toLowerCase();
  const shapeCol = findColumn(header, ...cargoColumnAliases.shape);
  const pairCol = findColumn(header, ...cargoColumnAliases.allowWedgePair);
  const weightCol = findColumn(header, ...cargoColumnAliases.weight);
  const qtyCol = findColumn(header, ...cargoColumnAliases.qty);
  const isPalletCol = findColumn(header, ...cargoOptionAliases.isPallet);
  const palletLCol = findColumn(header, ...cargoOptionAliases.palletL);
  const palletWCol = findColumn(header, ...cargoOptionAliases.palletW);
  const palletPerLayerCol = findColumn(header, ...cargoOptionAliases.palletPerLayer);
  const palletLayersCol = findColumn(header, ...cargoOptionAliases.palletLayers);
  const perPalletCol = findColumn(header, ...cargoOptionAliases.perPalletManual);
  const palletMaxLoadCol = findColumn(header, ...cargoOptionAliases.palletMaxLoad);
  const palletWeightCol = findColumn(header, ...cargoOptionAliases.palletWeight);
  const palletHCol = findColumn(header, ...cargoOptionAliases.palletH);
  const allowRotateCol = findColumn(header, ...cargoOptionAliases.allowRotate);
  const thisWayUpCol = findColumn(header, ...cargoOptionAliases.thisWayUp);
  const allowSideCol = findColumn(header, ...cargoOptionAliases.allowSide);
  const doNotStackCol = findColumn(header, ...cargoOptionAliases.doNotStack);
  const stackableCol = findColumn(header, ...cargoOptionAliases.stackable);
  const doNotRollCol = findColumn(header, ...cargoOptionAliases.doNotRoll);
  const noSideLayCol = findColumn(header, ...cargoOptionAliases.noSideLay);
  const noStandCol = findColumn(header, ...cargoOptionAliases.noStand);
  const allowedOrientationsCol = findColumn(header, ...cargoOptionAliases.allowedOrientations);
  const sideTopOnlyCol = findColumn(header, ...cargoOptionAliases.sideTopOnly);
  const orientationCol = findColumn(header, ...cargoOptionAliases.orientation);
  const priorityCol = findColumn(header, ...cargoOptionAliases.priority);
  const groupCol = findColumn(header, ...cargoOptionAliases.group);
  const maxTopLoadCol = findColumn(header, ...cargoOptionAliases.maxTopWeight);
  const maxLayersCol = findColumn(header, ...cargoOptionAliases.maxLayers);

  const goods: Goods[] = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.every((value) => value === "" || value == null)) continue;

    const id = options.nextId();
    const g = createGoods(id);

    const rawName = cell(row, nameCol);
    g.name = rawName == null ? options.defaultName(id) : String(rawName);
    const combined = parseCargoDimensions(cell(row, dimensionsCol), dimensionsUnit);
    const [length, cutoutLength] = String(cell(row, lengthCol) ?? "").normalize("NFKC").split("/");
    const rawCutoutLength = cell(row, cutoutLengthCol);
    const l2 = rawCutoutLength != null && String(rawCutoutLength).trim() ? Number(rawCutoutLength) : combined?.l2 ??
      (cutoutLength === undefined ? undefined : Number(cutoutLength));
    g.l = combined?.l ?? toNumber(length);
    g.w = combined?.w ?? toNumber(cell(row, widthCol));
    const [high, low] = String(cell(row, heightCol) ?? "").normalize("NFKC").split("/");
    g.h = combined?.h ?? toNumber(high);
    const rawLow = cell(row, lowHeightCol);
    const h2Text = (rawLow == null || String(rawLow).trim() === "") ? combined?.h2 ?? low : rawLow;
    const h2 = h2Text === undefined ? undefined : Number(h2Text);
    const shape = parseCargoShape(cell(row, shapeCol)) ?? (l2 !== undefined ? "l_shaped" : h2 === undefined ? undefined : h2 === 0 ? "triangle" : "trapezoid");
    if (isWedgeShape(shape)) {
      g.shape = shape;
      if (shape === "l_shaped" && l2 !== undefined) g.l2 = l2;
      if (h2 !== undefined) g.h2 = h2;
      if (cell(row, pairCol) !== undefined) g.allowWedgePair = toBool(cell(row, pairCol), true);
    }
    g.weight = toNumber(cell(row, weightCol));
    g.qty = toNumber(cell(row, qtyCol));

    g.isPallet = toBool(cell(row, isPalletCol), false);

    g.palletL = toNumber(cell(row, palletLCol));
    g.palletW = toNumber(cell(row, palletWCol));
    g.palletPerLayer = Math.max(0, Math.floor(toNumber(cell(row, palletPerLayerCol))));
    g.palletLayers = Math.max(0, Math.floor(toNumber(cell(row, palletLayersCol))));
    g.perPallet = toNumber(cell(row, perPalletCol));
    g.perPalletManual = Math.max(0, Math.floor(g.perPallet));
    g.palletMaxLoad = toNumber(cell(row, palletMaxLoadCol));
    g.palletWeight = toNumber(cell(row, palletWeightCol));
    g.palletH = toNumber(cell(row, palletHCol));

    if (allowRotateCol >= 0) g.allowRotate = toBool(cell(row, allowRotateCol), true);
    const up = cell(row, thisWayUpCol);
    const side = cell(row, allowSideCol);
    if (up != null && up !== "") toggleHandlingMark(g, "thisWayUp", toBool(up, true), false);
    else if (side != null && side !== "") toggleHandlingMark(g, "thisWayUp", !toBool(side, false), false);
    if (doNotStackCol >= 0) {
      g.doNotStack = toBool(cell(row, doNotStackCol), false);
    } else if (stackableCol >= 0) {
      g.doNotStack = !toBool(cell(row, stackableCol), true);
    }
    for (const [mark, column] of [["noSideLay", noSideLayCol], ["noStand", noStandCol], ["sideTopOnly", sideTopOnlyCol]] as const) {
      const value = cell(row, column);
      if (value != null && value !== "") toggleHandlingMark(g, mark, toBool(value, false), false);
    }

    if (orientationCol >= 0) {
      const code = String(cell(row, orientationCol) ?? "")
        .trim()
        .toUpperCase();
      g.orientation = /^[LWH]{3}$/.test(code) && new Set(code).size === 3 ? (code as Goods["orientation"]) : "auto";
    }
    // 旧版在归一化前处理：禁止翻滚时朝向强制 auto
    const selected = String(cell(row, allowedOrientationsCol) ?? "").normalize("NFKC").toUpperCase().split(/[,\s/]+/)
      .filter((code): code is OrientationCode => ORIENTATION_CODES.includes(code as OrientationCode));
    g.doNotRoll = toBool(cell(row, doNotRollCol), false);
    if (g.doNotRoll) applyImportedHandlingPrecedence(g);
    else if (selected.length) applySelectedOrientations(g, selected);
    else if (g.orientation && g.orientation !== "auto") applySelectedOrientations(g, [g.orientation]);

    g.priority = toNumber(cell(row, priorityCol)) || 2;
    const rawGroup = cell(row, groupCol);
    g.group = rawGroup == null ? "" : String(rawGroup).trim();
    g.maxTopWeight = toNumber(cell(row, maxTopLoadCol));
    g.maxLayers = Math.max(0, Math.floor(toNumber(cell(row, maxLayersCol))));

    normalizeHandlingMarks(g);
    goods.push(g);
  }
  return goods;
}
