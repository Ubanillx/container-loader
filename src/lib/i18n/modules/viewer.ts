import type { DictEntry } from "../dictionary";

/**
 * 3D 区（原 #threeArea / canvas HUD）。
 * 图例 chips / 手势提示：i18n-static.js:184-210；
 * HUD 标签：app.deobf.js:3037-3090；柜门贴图：app.deobf.js:2858。
 * 点选浮层（app.deobf.js:2173-2224）旧版中文-only，不在此收录，见 docs/i18n-scope.md。
 */
export const dict: Record<string, DictEntry> = {
  "viewer.title": { "zh-CN": "3D 预览", en: "3D Preview", ja: "3Dプレビュー" },
  "viewer.legendPallet": { "zh-CN": "托盘底座", en: "Pallet", ja: "パレット" },
  "viewer.legendCargo": {
    "zh-CN": "货物（按 SKU 配色 · 顶面显示名称）",
    en: "Cargo (Colored by SKU)",
    ja: "貨物（SKU別カラー表示）",
  },
  "viewer.legendShade": {
    "zh-CN": "层排交替色",
    en: "Alternating Shade",
    ja: "層・列の交互配色",
  },
  "viewer.legendShadeTitle": {
    "zh-CN": "同一货物按层/排交替深浅，便于分辨码放结构；取消勾选恢复整色",
    en: "Alternate shades by layer and row to distinguish stacking patterns",
    ja: "層と列の明暗を交互に切り替えて積み方を見分けます",
  },
  "viewer.legendGrid": { "zh-CN": "1m 网格", en: "Grid 1m", ja: "グリッド 1m" },
  "viewer.legendDoor": { "zh-CN": "柜门端", en: "Door Side", ja: "ドア側" },
  "viewer.hintDesktop": {
    "zh-CN": "💡 左键旋转 · 右键平移 · 滚轮缩放",
    en: "💡 Left drag: Rotate · Right drag: Pan · Scroll: Zoom",
    ja: "💡 左ドラッグ: 回転 · 右ドラッグ: 移動 · ホイール: ズーム",
  },
  "viewer.hintMobile": {
    "zh-CN": "单指旋转 · 双指缩放平移 · 点选货物",
    en: "1 finger: Rotate · 2 fingers: Pan/Zoom · Tap: Select",
    ja: "1本指: 回転 · 2本指: 移動/ズーム · タップ: 選択",
  },
  "viewer.hudCntrOf": {
    "zh-CN": "第 {index}/{total} 柜",
    en: "Cntr {index}/{total}",
    ja: "{index}/{total} 本目",
  },
  "viewer.hudCntrSingle": {
    "zh-CN": "第 1 柜",
    en: "Container 1",
    ja: "第 1 コンテナ",
  },
  "viewer.hudPlan": { "zh-CN": "方案 {index}", en: "Plan {index}", ja: "プラン {index}" },
  "viewer.hudLoadRate": { "zh-CN": "装载率", en: "Load Rate", ja: "積載率" },
  "viewer.hudBoxes": { "zh-CN": "箱数", en: "Boxes", ja: "箱数" },
  "viewer.hudBoxUnit": { "zh-CN": "箱", en: "boxes", ja: "箱" },
  "viewer.hudCargo": { "zh-CN": "货物主体信息", en: "Cargo Details", ja: "貨物情報" },
  "viewer.hudClickExpand": {
    "zh-CN": "点击展开卡片",
    en: "Click to expand",
    ja: "クリックして展開",
  },
  "viewer.hudNoItems": { "zh-CN": "无货物", en: "No items", ja: "貨物なし" },
  "viewer.hudCustom": { "zh-CN": "自定义", en: "Custom", ja: "カスタム" },
  // 旧版 HUD 的兜底名称（app.deobf.js:3048：l ? "Cargo" : "货物"）
  "viewer.hudFallbackCargo": { "zh-CN": "货物", en: "Cargo", ja: "货物" },
  // HUD 折叠按钮 title/aria（app.deobf.js:3061-3062）
  "viewer.hudCollapse": { "zh-CN": "收起", en: "Collapse", ja: "折りたたむ" },
  "viewer.hudExpand": { "zh-CN": "展开", en: "Expand", ja: "展開" },
  "viewer.pickRemovePairConfirm": { "zh-CN": "将这对反扣的两件 L 型箱移出装载方案？", en: "Remove both cartons in this L-shaped pair?", ja: "反転ペアの L 字箱を 2 個とも取り除きますか？" },
};
