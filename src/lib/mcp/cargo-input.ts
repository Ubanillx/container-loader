import "server-only";

import { createGoods, HANDLING_MARK_FIELDS, normalizeHandlingMarks, toggleHandlingMark, validateGoodsListForCompute } from "@/lib/goods";
import { applySelectedOrientations, clearDerivedHandlingMarks, ORIENTATION_CODES, reconcileOrientationSelection } from "@/lib/packing/orientation";
import type { Goods } from "@/lib/packing/types";
import { isWedgeGood, validWedgeHeight } from "@/lib/packing/wedge";
import { array, boolean, choice, integer, number, object, str, validate } from "./schema";

const describe = (schema: ReturnType<typeof object>, description: string) => ({ ...schema, description });
const dim = number(1, 1_000_000);
const weight = number(0, 1_000_000);
export const orientationCodes = "LWH/WLH/LHW/HLW/WHL/HWL，三个字符依次对应柜内 X/Y/Z";
export const goodFields = {
  name: describe(str(160), "货物名称，1–160 字符。名称可重复，重复时必须用 SKU ID 选择。"),
  l: describe(dim, "长度（mm，1–1,000,000）。三角箱和梯形箱的斜面沿此轴延伸，L 型箱填写外框总长。"),
  w: describe(dim, "宽度（mm，1–1,000,000）。异形箱截面沿此轴等宽延伸。"),
  h: describe(dim, "高度（mm）。方箱为箱高；三角箱/梯形箱为高端高度 H1；L型箱为外框总高 H。"),
  weight: describe(weight, "单件货物重量（kg，0–1,000,000），不含托盘自重。"),
  qty: describe({ anyOf: [integer(0), choice("")] }, "实物件数，非负整数。0 或空字符串表示自动装满，单个散货 SKU 最多 12,000 件。托货仍填箱数。"),
  shape: describe(choice("box", "triangle", "trapezoid", "l_shaped"), "box 为普通方箱。triangle（36）须满足 0 <= h2 < h，尖角填 0，封边填实测矮端高。trapezoid（37）须满足 0 < h2 < h。两者体积均为 l × w × (h + h2) / 2。l_shaped（38）须满足 0 < l2 < l 和 0 < h2 < h，体积为 (l × h - l2 × h2) × w。严禁拆成阶梯方箱或用外接方箱替代。"),
  l2: describe(number(0, 1_000_000), "次长/缺口长（mm）。仅 l_shaped（38 L型箱）必填，表示右上角缺口长度，须满足 0 < l2 < l。其他箱型不填。"),
  h2: describe(number(0, 1_000_000), "次高/矮端高（mm）。仅异形箱填写：triangle 尖角填 0，有封边时填实测矮端高（0 ≤ h2 < h）；trapezoid 填矮端高（0 < h2 < h）；l_shaped 填右上角缺口高（0 < h2 < h）。方箱不填。"),
  allowWedgePair: describe(boolean, "仅异形箱有效，默认 true。开启后允许同规格异形箱 180° 反扣互补配对以提升装载率。"),
  thisWayUp: describe(boolean, "向上标志，默认 true。限制货物翻至侧面或竖面，allowedOrientations 可同步改写此标志。"),
  doNotStack: describe(boolean, "禁止在该件上堆货，默认 false。设置朝向不会解除此标志。"),
  doNotRoll: describe(boolean, "禁止翻滚，默认 false。开启后保持向上，禁止水平转向和异形箱反扣。"),
  allowRotate: describe(boolean, "允许水平转向，默认 true。显式开启会解除 doNotRoll，姿态多选可同步此标志。"),
  noSideLay: describe(boolean, "禁止以 W 为高度的侧放，受向上和姿态选择联动。显式开启会清除 sideTopOnly。"),
  noStand: describe(boolean, "禁止以 L 为高度的竖放，受向上和姿态选择联动。"),
  sideTopOnly: describe(boolean, "默认 false。允许侧放的货物仅可在顶层使用侧放姿态，侧放后不能承托货物。禁止翻滚时无效。"),
  isPallet: describe(boolean, "默认 false。true 启用托盘装载，qty 仍为箱数。托货使用自动模式。"),
  palletL: describe(dim, "空托盘长度（mm，1–1,000,000），默认 1200。"),
  palletW: describe(dim, "空托盘宽度（mm，1–1,000,000），默认 1000。"),
  palletH: describe(dim, "空托盘高度（mm，1–1,000,000），默认 150，不含上面的箱高。"),
  palletWeight: describe(weight, "空托盘自重（kg，0–1,000,000），默认 0。"),
  palletMaxLoad: describe(weight, "托盘上货物的承重上限（kg，0–1,000,000），默认 0 表示不限。"),
  palletPerLayer: describe(integer(0), "每层箱数，非负整数，默认 0 为自动。更新时清除旧的手动每托箱数，除非本次同时提交该值。"),
  palletLayers: describe(integer(0), "托盘上的箱层数，非负整数，默认 0 为自动。更新时清除旧的手动每托箱数，除非本次同时提交该值。"),
  perPalletManual: describe(integer(0), "手动每托箱数，非负整数，默认 0 为自动。正数优先于 palletLayers，受容量限制。与 perPallet 互斥。"),
  perPallet: describe(integer(0), "perPalletManual 的输入别名，非负整数，0 恢复自动。两者只传其一。状态中的 perPallet 为计算后的每托箱数。"),
  palletFace: describe(choice("", "long", "short"), '整托进叉方向，"" 或省略为自动，long 为长边朝柜门，short 为短边朝柜门。'),
  maxStack: describe(integer(0), "maxLayers 的输入别名，非负整数，0 为不限。包含货物自身一层，两者只传其一。"),
  maxLayers: describe(integer(0), "堆码上限层数，非负整数，默认 0 为不限。包含货物自身一层，与 maxStack 互斥。"),
  maxTopWeight: describe(weight, "该件上方可承受的重量（kg，0–1,000,000），默认 0 为不限。"),
  priority: describe(integer(1, 999), "装卸优先级整数 1–999。默认 2 普通，1 后卸/深处，3 先卸/靠门。"),
  group: describe({ ...str(100), pattern: undefined }, "装载分组标签，最多 100 字符，默认空字符串。自动装柜优先尝试将同组货物放进同一柜。"),
  orientation: describe(choice("auto", ...ORIENTATION_CODES), `单一姿态锁或 auto（默认）。编码为 ${orientationCodes}。同时传 allowedOrientations 时以多选为准。`),
  allowedOrientations: describe(array(describe(choice(...ORIENTATION_CODES), `允许的姿态编码，${orientationCodes}。`), 1, 6), `允许姿态列表，填 1–6 个编码，${orientationCodes}。优先于 orientation，并同步运输标志。仅传 orientation: auto 可取消现有选择。`),
};

type Schema = ReturnType<typeof object>;
export const cargoAliases: Schema[] = [
  { not: { type: "object", required: ["maxStack", "maxLayers"] } },
  { not: { type: "object", required: ["perPallet", "perPalletManual"] } },
];

export const cargoRowSchema = { ...object(goodFields, ["name", "l", "w", "h", "weight", "qty"]), allOf: cargoAliases };

export type GoodPatch = Partial<Goods> & { maxStack?: number };

export function patchGood(good: Goods, patch: GoodPatch): Goods {
  const { maxStack, perPallet, allowedOrientations, ...fields } = patch;
  const changed = { ...good, ...fields };
  clearDerivedHandlingMarks(changed);
  if (fields.orientation !== undefined || allowedOrientations) delete changed.allowedOrientations;
  if (!isWedgeGood(changed) && (fields.h2 !== undefined || fields.l2 !== undefined || fields.allowWedgePair !== undefined)) {
    throw new Error("仅 triangle/trapezoid/l_shaped 异形箱支持 l2/h2/allowWedgePair，请先设置对应 shape");
  }
  if (changed.shape !== "l_shaped") {
    if (fields.l2 !== undefined) throw new Error("仅 l_shaped（L型箱）支持 l2");
    delete changed.l2;
  }
  if ((good.shape === "l_shaped") !== (changed.shape === "l_shaped") && fields.h2 === undefined) delete changed.h2;
  if (!isWedgeGood(changed)) {
    delete changed.shape;
    delete changed.h2;
    delete changed.allowWedgePair;
  } else if (!validWedgeHeight(changed)) {
    throw new Error(`货物「${changed.name}」的${changed.shape === "l_shaped" ? "缺口长或缺口高" : "矮端高度"}无效`);
  }
  if (fields.name !== undefined) changed.name = fields.name.trim();
  if (!allowedOrientations && fields.doNotRoll === true && fields.allowRotate === true) {
    throw new Error("doNotRoll 与 allowRotate 不能同时为 true");
  }
  if (!changed.isPallet && (perPallet !== undefined || (["palletL", "palletW", "palletH", "palletWeight", "palletMaxLoad",
    "palletPerLayer", "palletLayers", "perPalletManual", "palletFace"] as const).some((key) => fields[key] !== undefined))) {
    throw new Error("请先设置 isPallet: true 再配置托盘参数");
  }
  for (const mark of HANDLING_MARK_FIELDS) {
    if (mark !== "doNotRoll" && fields[mark] !== undefined) toggleHandlingMark(changed, mark, fields[mark], false);
  }
  if (fields.doNotRoll !== undefined) toggleHandlingMark(changed, "doNotRoll", fields.doNotRoll, false);
  if (allowedOrientations) applySelectedOrientations(changed, allowedOrientations);
  else if (fields.orientation && fields.orientation !== "auto") {
    if ((fields.doNotRoll ?? good.doNotRoll) && fields.orientation !== "LWH") {
      throw new Error("货物已开启禁止翻滚（doNotRoll），请先设置 doNotRoll: false 再修改朝向");
    }
    applySelectedOrientations(changed, [fields.orientation]);
  } else if (fields.orientation === undefined && HANDLING_MARK_FIELDS.some((mark) => mark !== "doNotStack" && fields[mark] !== undefined)) {
    reconcileOrientationSelection(changed);
  }
  if (maxStack !== undefined) changed.maxLayers = maxStack;
  const requestedPerPallet = perPallet ?? fields.perPalletManual;
  if (requestedPerPallet !== undefined) {
    changed.perPalletManual = requestedPerPallet;
    if (requestedPerPallet === 0 && fields.palletLayers === undefined) changed.palletLayers = 0;
  } else if (fields.palletPerLayer !== undefined || fields.palletLayers !== undefined) {
    changed.perPalletManual = 0;
  }
  normalizeHandlingMarks(changed);
  validateGoodsListForCompute([changed]);
  if (!changed.isPallet && good.isPallet) {
    changed.perPallet = 0;
    changed.palletResolvedLayers = 0;
    delete changed.palletLayerNote;
  }
  return changed;
}

export function validateCargoDraft(draft: GoodPatch): void {
  const defined = Object.fromEntries(Object.entries(draft).filter(([, value]) => value !== undefined));
  const error = validate(cargoRowSchema, defined);
  if (error) throw new Error(error);
  patchGood(createGoods(1), draft);
}
