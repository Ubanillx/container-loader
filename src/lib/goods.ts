import type { ContainerPreset, Goods, Lang, Unit } from "./packing/types";
import { dimInputToMm } from "./format";
import { applyHandlingMarks, reconcileOrientationSelection } from "./packing/orientation";
import { validWedgeHeight } from "./packing/wedge";
import { translate } from "./i18n/translate";

export const CONTAINER_TYPES: Record<string, ContainerPreset> = {
  "20GP": { l: 5940, w: 2340, h: 2390, doorW: 2340, doorH: 2280, maxLoad: 28300 },
  "40GP": { l: 12060, w: 2340, h: 2390, doorW: 2340, doorH: 2280, maxLoad: 28870 },
  "40HQ": { l: 12060, w: 2340, h: 2690, doorW: 2340, doorH: 2585, maxLoad: 28690 },
  "45HQ": { l: 13580, w: 2350, h: 2690, doorW: 2340, doorH: 2585, maxLoad: 27650 },
};

/** 尺寸类字段（录入时按单位换算并取整，对应原版 b 集合） */
export const DIM_FIELDS = new Set(["l", "w", "h", "l2", "h2", "palletL", "palletW", "palletH"]);

/** 创建默认货物（对应原版 k()） */
export function createGoods(id: number): Goods {
  const g: Goods = {
    id,
    name: `货物${id}`,
    l: 0,
    w: 0,
    h: 0,
    weight: 0,
    qty: "",
    isPallet: false,
    palletL: 1200,
    palletW: 1000,
    palletPerLayer: 0,
    palletLayers: 0,
    palletResolvedLayers: 0,
    perPallet: 0,
    perPalletManual: 0,
    palletWeight: 0,
    palletH: 150,
    palletMaxLoad: 0,
    allowRotate: true,
    thisWayUp: true,
    doNotStack: false,
    doNotRoll: false,
    noSideLay: false,
    noStand: false,
    sideTopOnly: false,
    priority: 2,
    group: "",
    maxTopWeight: 0,
    maxLayers: 0,
    orientation: "auto",
  };
  return normalizeHandlingMarks(g);
}

/** 运输标志归一化（单一实现：委托 orientation.ts 的 applyHandlingMarks，与 Worker 逐字一致） */
export function normalizeHandlingMarks(g: Goods): Goods {
  applyHandlingMarks(g);
  return g;
}

/** 勾选联动（对应原版货物卡片 input 监听中 checkbox 分支的全部规则） */
export function toggleHandlingMark(g: Goods, field: keyof Goods, checked: boolean, reconcile = true): void {
  (g as unknown as Record<string, unknown>)[field as string] = checked;
  if (field === "doNotRoll" && g.doNotRoll) {
    g.allowRotate = false;
    g.orientation = "auto";
    g.sideTopOnly = false;
  }
  if (field === "thisWayUp" && !g.thisWayUp) {
    g.doNotRoll = false;
    g.noSideLay = false;
    g.noStand = false;
  }
  if (field === "thisWayUp" && g.thisWayUp) {
    g.noSideLay = true;
    g.noStand = true;
  }
  if ((field === "noSideLay" || field === "noStand") && g.noSideLay && g.noStand) {
    g.thisWayUp = true;
  }
  if (field === "allowRotate" && g.allowRotate) {
    g.doNotRoll = false;
  }
  if (field === "noSideLay" && g.noSideLay) {
    g.sideTopOnly = false;
  }
  if (field === "sideTopOnly" && g.sideTopOnly && !g.thisWayUp) {
    g.noSideLay = false;
  }
  normalizeHandlingMarks(g);
  if (reconcile && field !== "doNotStack" && HANDLING_MARK_FIELDS.some((mark) => mark === field)) reconcileOrientationSelection(g);
}

export const HANDLING_MARK_FIELDS = [
  "thisWayUp",
  "doNotStack",
  "doNotRoll",
  "allowRotate",
  "noSideLay",
  "noStand",
  "sideTopOnly",
] as const;

/** 数字字段写入（对应原版 number 分支：尺寸按单位取整，其余保留原值；perPallet 等联动） */
export function applyNumberField(g: Goods, field: string, raw: number, unit: Unit): void {
  if (field === "l2" && g.shape !== "l_shaped") return;
  const finite = Number.isFinite(raw) ? raw : 0;
  const exact = field === "h2" || field === "l2" || (g.shape === "l_shaped" && ["l", "w", "h"].includes(field));
  const value = exact ? finite * (unit === "cm" ? 10 : 1) : DIM_FIELDS.has(field) ? dimInputToMm(finite, unit) : finite;
  (g as unknown as Record<string, unknown>)[field] = value;
  if (field === "perPallet") {
    g.perPalletManual = Math.max(0, Math.floor(raw));
  } else if (field === "palletPerLayer" || field === "palletLayers") {
    g.perPalletManual = 0;
  }
}

export function isValidGoodSize(g: Pick<Goods, "l" | "w" | "h">): boolean {
  return Number(g.l) > 0 && Number(g.w) > 0 && Number(g.h) > 0;
}

/** 计算前货物校验（对应原版 Z()，错误文案与旧版逐字一致） */
export function validateGoodsListForCompute(goods: Goods[], lang: Lang = "zh-CN"): void {
  if (!Array.isArray(goods) || goods.length > 200) {
    throw new Error("每次最多计算 200 种货物，请分批计算");
  }
  for (const g of goods) {
    if (!validWedgeHeight(g)) throw new Error(translate(lang, g.shape === "l_shaped" ? "goods.lShapeInvalid" : "goods.wedgeHeightInvalid", { name: g.name }));
    if (!(g.l > 0 && g.w > 0 && g.h > 0)) {
      throw new Error(`货物「${g.name}」的长、宽、高必须大于 0`);
    }
    const fields: string[] = ["l", "w", "h", "weight", "qty", "maxTopWeight", "maxLayers"];
    if (g.isPallet) {
      fields.push("palletL", "palletW", "palletH", "palletWeight", "palletMaxLoad", "palletPerLayer", "palletLayers", "perPalletManual");
    }
    const rec = g as unknown as Record<string, unknown>;
    if (
      fields.some(
        (f) =>
          rec[f] !== undefined &&
          rec[f] !== "" &&
          (!Number.isFinite(Number(rec[f])) || Number(rec[f]) < 0)
      )
    ) {
      throw new Error(`货物「${g.name}」含无效或负数输入`);
    }
    if (g.qty !== "" && g.qty !== undefined && !Number.isSafeInteger(Number(g.qty))) {
      throw new Error("货物数量必须为非负整数");
    }
    if (!g.isPallet && Number(g.qty) > 12000) {
      throw new Error("单次最多计算 12000 件，请改用托盘或分批计算");
    }
  }
}
