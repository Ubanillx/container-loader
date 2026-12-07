/**
 * Excel / CSV 货物清单导入（对应旧版 app.deobf.js:3842-3942 的 fileIn 监听）。
 *
 * 保真要点：
 * - 表头别名逐字对照旧版；缺失列按旧版行为写入 0 / 默认值；
 * - 整体替换货物清单（replaceGoodsList），无成功提示；
 * - CSV 仅导入（同一 xlsx 解析路径），模板另见 template.ts；
 * - 每行用 k() 工厂（本文件用 createGoods）生成，id 由调用方注入。
 */
import { createGoods, normalizeHandlingMarks } from "@/lib/goods";
import type { Goods } from "@/lib/packing/types";

export interface ImportGoodsOptions {
  /** 每货一行调用一次，返回新的自增 id（对应旧版 ++r） */
  nextId: () => number;
  /** 缺省名称（对应旧版 k() 按语言生成「货物N」） */
  defaultName: (id: number) => string;
}

export const cargoColumnAliases = {
  name: ["名称", "Name", "品名"],
  l: ["长", "Length", "L", "長"],
  w: ["宽", "Width", "W", "幅"],
  h: ["高", "Height", "H"],
  weight: ["单重", "Weight", "Wt", "単重"],
  qty: ["数量", "Qty", "Quantity"],
};

/** 旧版 xt()：parseFloat，NaN → 0 */
function toNumber(value: unknown): number {
  const parsed = parseFloat(String(value ?? ""));
  return Number.isNaN(parsed) ? 0 : parsed;
}

/** 旧版 $()：空值 → 默认值；否/no/n/false/0 → false；是/yes/y/true/1 → true；其他 → 默认值 */
function toBool(value: unknown, fallback: boolean): boolean {
  if (value == null || String(value).trim() === "") return fallback;
  const text = String(value).trim().toLowerCase();
  if (text === "否" || text === "no" || text === "n" || text === "false" || text === "0") return false;
  if (text === "是" || text === "yes" || text === "y" || text === "true" || text === "1") return true;
  return fallback;
}

/** 表头别名查找（旧版 _0x13c735，按顺序取第一个命中） */
function findColumn(header: string[], ...aliases: string[]): number {
  for (const alias of aliases) {
    const index = header.indexOf(alias);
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
  const workbook = XLSX.read(new Uint8Array(buffer), { type: "array" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) return [];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1 });
  if (!rows || rows.length < 2) return [];

  const header = (rows[0] ?? []).map((value) => String(value ?? "").trim());

  const nameCol = findColumn(header, ...cargoColumnAliases.name);
  const lengthCol = findColumn(header, ...cargoColumnAliases.l);
  const widthCol = findColumn(header, ...cargoColumnAliases.w);
  const heightCol = findColumn(header, ...cargoColumnAliases.h);
  const weightCol = findColumn(header, ...cargoColumnAliases.weight);
  const qtyCol = findColumn(header, ...cargoColumnAliases.qty);
  const isPalletCol = findColumn(header, "是否托盘", "IsPallet", "Pallet", "パレット");
  const palletLCol = findColumn(header, "托盘长", "PalletL", "パレット長");
  const palletWCol = findColumn(header, "托盘宽", "PalletW", "パレット幅");
  const palletPerLayerCol = findColumn(header, "每层数量", "每托每层数量", "PerLayer", "1層あたり数量");
  const palletLayersCol = findColumn(header, "每托层数", "托盘层数", "PalletLayers", "パレット層数");
  const perPalletCol = findColumn(header, "每托数量", "PerPallet", "パレット積載数");
  const palletMaxLoadCol = findColumn(
    header,
    "托盘最大承重",
    "托盘承重",
    "托盘最大载重",
    "PalletMaxLoad",
    "パレット最大耐荷重"
  );
  const palletWeightCol = findColumn(header, "托盘重", "托盘重量", "PalletTare", "PalletWeight", "パレット自重");
  const palletHCol = findColumn(header, "托盘高", "PalletH", "パレット高");
  const allowRotateCol = findColumn(header, "允许水平旋转", "允许旋转", "AllowRotate", "水平回転許可");
  const thisWayUpCol = findColumn(header, "向上", "This Way Up", "ThisWayUp", "天地無用");
  const allowSideCol = findColumn(header, "允许侧放", "允许倒置");
  const doNotStackCol = findColumn(header, "禁止堆叠", "Do Not Stack", "DoNotStack", "段積み禁止");
  const stackableCol = findColumn(header, "允许堆叠");
  const doNotRollCol = findColumn(header, "禁止滚动", "禁止翻滚", "禁止滚动或翻滚", "Do Not Roll", "DoNotRoll", "転がし禁止");
  const sideTopOnlyCol = findColumn(
    header,
    "顶层可侧放",
    "侧放仅顶层",
    "顶层侧放",
    "Side Lay on Top",
    "SideLayTopOnly",
    "最上段のみ横積み可"
  );
  const orientationCol = findColumn(header, "摆放朝向", "指定朝向", "Orientation", "向き");
  const priorityCol = findColumn(header, "优先级", "Priority", "優先度");
  const groupCol = findColumn(header, "分组", "Group", "グループ");
  const maxTopLoadCol = findColumn(header, "最大上层承重", "MaxTopLoad", "天面耐荷重");
  const maxLayersCol = findColumn(header, "堆码限制层数", "堆码限制", "最大堆码层数", "MaxStackLayers", "段積み上限");

  const goods: Goods[] = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.every((value) => value === "" || value == null)) continue;

    const id = options.nextId();
    const g = createGoods(id);

    const rawName = cell(row, nameCol);
    g.name = rawName == null ? options.defaultName(id) : String(rawName);
    g.l = toNumber(cell(row, lengthCol));
    g.w = toNumber(cell(row, widthCol));
    g.h = toNumber(cell(row, heightCol));
    g.weight = toNumber(cell(row, weightCol));
    g.qty = toNumber(cell(row, qtyCol));

    const rawIsPallet = cell(row, isPalletCol);
    g.isPallet =
      rawIsPallet === true ||
      String(rawIsPallet).includes("是") ||
      String(rawIsPallet).toLowerCase() === "yes" ||
      String(rawIsPallet).includes("有");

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
    if (thisWayUpCol >= 0) {
      g.thisWayUp = toBool(cell(row, thisWayUpCol), true);
    } else if (allowSideCol >= 0) {
      g.thisWayUp = !toBool(cell(row, allowSideCol), false);
    }
    if (doNotStackCol >= 0) {
      g.doNotStack = toBool(cell(row, doNotStackCol), false);
    } else if (stackableCol >= 0) {
      g.doNotStack = !toBool(cell(row, stackableCol), true);
    }
    if (doNotRollCol >= 0) g.doNotRoll = toBool(cell(row, doNotRollCol), false);
    if (sideTopOnlyCol >= 0) g.sideTopOnly = toBool(cell(row, sideTopOnlyCol), false);

    if (orientationCol >= 0) {
      const code = String(cell(row, orientationCol) ?? "")
        .trim()
        .toUpperCase();
      g.orientation = /^[LWH]{3}$/.test(code) && new Set(code).size === 3 ? (code as Goods["orientation"]) : "auto";
    }
    // 旧版在归一化前处理：禁止翻滚时朝向强制 auto
    if (g.doNotRoll) g.orientation = "auto";

    g.priority = toNumber(cell(row, priorityCol)) || 2;
    const rawGroup = cell(row, groupCol);
    g.group = rawGroup == null ? "" : String(rawGroup);
    g.maxTopWeight = toNumber(cell(row, maxTopLoadCol));
    g.maxLayers = Math.max(0, Math.floor(toNumber(cell(row, maxLayersCol))));

    normalizeHandlingMarks(g);
    goods.push(g);
  }
  return goods;
}
