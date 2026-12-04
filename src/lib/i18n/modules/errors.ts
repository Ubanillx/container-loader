import type { DictEntry } from "../dictionary";

/**
 * 可三语化的错误 / 告警 / 确认文案。
 * 全部来自 app.deobf.js 的 `l ? EN : s ? JA : ZH` 三元组；中文-only 的
 * Worker 错误、手动逐行校验、旋转/删除 alert、Z 校验等不在此收录
 * （见 docs/i18n-scope.md 豁免清单）。
 */
export const dict: Record<string, DictEntry> = {
  "errors.addCargoFirst": {
    "zh-CN": "请先录入有效的货物",
    en: "Add a valid cargo first",
    ja: "先に有効な貨物を追加してください",
  },
  "errors.tooManyBoxes": {
    "zh-CN": "箱子数量超过上限 2000，请分批摆放",
    en: "Too many boxes (limit 2000)",
    ja: "箱数が多すぎます（上限 2000）",
  },
  "errors.noQtyCargo": {
    "zh-CN": "没有数量大于 0 的货物",
    en: "No cargo with quantity > 0",
    ja: "数量が0より大きい貨物がありません",
  },
  "errors.autoResultMissing": {
    "zh-CN": "请先运行一次自动装载，再导入其结果",
    en: "Run auto calculation first, then import its result",
    ja: "先に自動計算を実行してから取り込んでください",
  },
  "errors.replaceManualRows": {
    "zh-CN": "用自动结果替换当前手动清单？",
    en: "Replace current manual rows with the auto result?",
    ja: "現在の手動リストを自動結果で置き換えますか？",
  },
  "errors.skippedPallets": {
    "zh-CN": "已跳过 {count} 件托盘（手动模式暂只支持散货）",
    en: "Skipped {count} pallet units (manual mode supports break-bulk only)",
    ja: "パレット {count} 件をスキップ（手動はバラ積みのみ）",
  },
  "errors.addBoxesFirst": {
    "zh-CN": "请先添加箱子",
    en: "Add boxes first",
    ja: "先に箱を追加してください",
  },
};
