import type { DictEntry } from "../dictionary";

/**
 * 通用词：只收录旧版确实提供三语的词（i18n-static.js / app.deobf.js 三元组）。
 * 旧版无三语来源的“无 / 取消 / 提示”等不在此虚构，见 docs/i18n-scope.md。
 */
export const dict: Record<string, DictEntry> = {
  "common.add": { "zh-CN": "＋ 添加", en: "＋ Add", ja: "＋ 追加" },
  "common.auto": { "zh-CN": "自动", en: "Auto", ja: "自動" },
  "common.clear": { "zh-CN": "清空", en: "Clear", ja: "クリア" },
  "common.collapse": { "zh-CN": "收起", en: "Collapse", ja: "折りたたむ" },
  "common.custom": { "zh-CN": "自定义", en: "Custom", ja: "カスタム" },
  "common.delete": { "zh-CN": "删除", en: "Delete", ja: "削除" },
  "common.expand": { "zh-CN": "展开", en: "Expand", ja: "展開" },
  "common.no": { "zh-CN": "否", en: "No", ja: "無" },
  "common.template": { "zh-CN": "模板", en: "Template", ja: "テンプレート" },
  "common.yes": { "zh-CN": "是", en: "Yes", ja: "有" },
};
