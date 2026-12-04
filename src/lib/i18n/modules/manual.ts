import type { DictEntry } from "../dictionary";

/**
 * 手动摆放模式（原 #manualSection）。
 * UI 标签 / 列头 / 空表提示 / 校验通过提示：i18n-static.js:162-182 与
 * app.deobf.js:1355-1390、1758、1800-1801。
 * 逐行校验错误（app.deobf.js:1476-1656）旧版中文-only，不在此收录。
 */
export const dict: Record<string, DictEntry> = {
  "manual.title": { "zh-CN": "手动摆放", en: "Manual Placement", ja: "手動配置" },
  "manual.hint": { "zh-CN": "逐箱指定位置", en: "Place each box", ja: "箱単位で指定" },
  "manual.coordHint": {
    "zh-CN":
      "坐标系（mm）：X＝柜长方向（0 在柜内端 → 柜门），Y＝柜宽方向（0 在左侧 → 右侧），Z＝高度（0＝地板向上）。朝向下拉已按该货物的运输标志过滤。",
    en: "Coordinates (mm): X = container length (0 at inner end → door), Y = width (0 at left → right), Z = height (0 = floor up). Orientation options are filtered by this cargo's handling marks.",
    ja: "座標（mm）：X＝コンテナ長方向（0＝奥→ドア）、Y＝幅方向（0＝左→右）、Z＝高さ（0＝床から上）。向きの選択肢は荷扱いマークで絞り込まれます。",
  },
  "manual.addBox": { "zh-CN": "＋ 添加箱子", en: "＋ Add Box", ja: "＋ 箱を追加" },
  "manual.genByQty": { "zh-CN": "按数量生成", en: "Generate by Qty", ja: "数量で生成" },
  "manual.importAuto": {
    "zh-CN": "从自动结果导入",
    en: "Import Auto Result",
    ja: "自動結果を取込",
  },
  "manual.count": { "zh-CN": "共 {n} 箱", en: "{n} boxes", ja: "{n} 箱" },
  "manual.colIndex": { "zh-CN": "#", en: "#", ja: "#" },
  "manual.colCargo": { "zh-CN": "货物", en: "Cargo", ja: "貨物" },
  "manual.colX": { "zh-CN": "X", en: "X", ja: "X" },
  "manual.colY": { "zh-CN": "Y", en: "Y", ja: "Y" },
  "manual.colZ": { "zh-CN": "Z", en: "Z", ja: "Z" },
  "manual.orientation": { "zh-CN": "朝向", en: "Orientation", ja: "向き" },
  "manual.empty": {
    "zh-CN": "暂无箱子，请添加或从自动结果导入。",
    en: "No boxes yet — add boxes or import from the auto result.",
    ja: "まだ箱がありません。追加するか自動結果から取り込んでください。",
  },
  "manual.row": { "zh-CN": "第{row}行", en: "Row {row}", ja: "{row}行目" },
  "manual.validationPassed": {
    "zh-CN": "手动校验通过",
    en: "Manual validation passed",
    ja: "手動検証に合格",
  },
  "manual.validationFailed": {
    "zh-CN": "手动校验发现 {n} 处问题",
    en: "Manual validation: {n} error(s)",
    ja: "手動検証：{n} 件のエラー",
  },
  "manual.validationOk": {
    "zh-CN": "校验通过：共 {n} 件，超界/重叠/压货/重心检查全部通过。",
    en: "Validation passed: {n} boxes. Bounds, overlap, stacking load and CG checks all clear.",
    ja: "検証合格：{n} 箱。境界・重なり・積載荷重・重心チェックはすべてクリア。",
  },
  "manual.orientationOption": {
    "zh-CN": "{first}沿柜长、{up}朝上",
    en: "{first} along length, {up} up",
    ja: "{first}を長方向・{up}を上",
  },
  "manual.sideLayTop": {
    "zh-CN": "·侧放，仅顶层",
    en: "; side lay, top layer only",
    ja: "・横積み（最上段のみ）",
  },
};
