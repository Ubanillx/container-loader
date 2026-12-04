import type { DictEntry } from "../dictionary";

/**
 * 应用外壳（app./action./calc./empty./alert.）—— 主线组件在用键，语义保持原样。
 * 来源：原 dictionary.ts（已由旧版 i18n-static.js / app.deobf.js 三元组校准），
 * 另补 app.feedback*（i18n-static.js Feedback 段）。
 */
export const dict: Record<string, DictEntry> = {
  "app.title": {
    "zh-CN": "集装箱装柜计算工具",
    en: "3D Container Loading Calculator",
    ja: "3D コンテナ積載計算ツール",
  },
  "app.tabsAria": {
    "zh-CN": "装柜工具视图",
    en: "Loading tool views",
    ja: "積載ツールビュー",
  },
  "app.tabSetup": { "zh-CN": "设置", en: "Setup", ja: "設定" },
  "app.tabPreview": { "zh-CN": "3D 预览", en: "3D Preview", ja: "3Dプレビュー" },
  "app.tabResult": { "zh-CN": "结果", en: "Results", ja: "計算結果" },

  "action.modesAria": { "zh-CN": "装载模式", en: "Loading mode", ja: "積載モード" },
  "action.auto": { "zh-CN": "自动装载", en: "Auto Load", ja: "自動積載" },
  "action.manual": { "zh-CN": "手动摆放", en: "Manual Place", ja: "手動配置" },
  "action.calc": { "zh-CN": "开始计算", en: "Calculate", ja: "計算開始" },
  "action.cancel": { "zh-CN": "取消计算", en: "Cancel calculation", ja: "計算をキャンセル" },
  "action.validatePreview": { "zh-CN": "校验并预览", en: "Validate & Preview", ja: "検証・プレビュー" },
  "action.exportXls": { "zh-CN": "导出 Excel", en: "Export Excel", ja: "Excel 出力" },
  "action.exportPdf": { "zh-CN": "导出 PDF", en: "Export PDF", ja: "PDF 出力" },

  "calc.idle": {
    "zh-CN": "配置完成后点击开始计算",
    en: "Configure settings and click Calculate",
    ja: "設定完了後に計算開始をクリック",
  },
  "calc.manualIdle": {
    "zh-CN": "逐箱指定位置后，点击校验并预览",
    en: "Place each box manually, then validate",
    ja: "各箱を手動で配置して検証",
  },
  "calc.preparing": {
    "zh-CN": "正在准备后台计算…",
    en: "Preparing background calculation…",
    ja: "バックグラウンド計算を準備中…",
  },
  "calc.estimating": {
    "zh-CN": "正在估算单柜可装数量…",
    en: "Estimating single-container quantity…",
    ja: "単一コンテナの数量を推定中…",
  },
  "calc.comparing": {
    "zh-CN": "正在比较摆放顺序 {done}/{total}",
    en: "Comparing loading sequences {done}/{total}",
    ja: "積載順序を比較中 {done}/{total}",
  },
  "calc.cancelled": {
    "zh-CN": "已取消，保留此前的装载方案",
    en: "Cancelled; previous plan retained",
    ja: "キャンセルしました。前のプランを保持します",
  },
  "calc.failedRetained": {
    "zh-CN": "计算未完成，保留此前的装载方案",
    en: "Calculation failed; previous plan retained",
    ja: "計算に失敗しました。前のプランを保持します",
  },
  "calc.inputChanged": {
    "zh-CN": "货物输入已改变，请重新计算；新输入未被覆盖",
    en: "Cargo input changed; please recalculate. Your new input was not overwritten.",
    ja: "貨物入力が変更されました。再計算してください（新しい入力は上書きされていません）。",
  },
  "calc.timeout": {
    "zh-CN": "计算超时，已停止；请减少数量或改用托盘模式",
    en: "Calculation timed out; reduce cargo or use pallets",
    ja: "計算がタイムアウトしました。数量を減らすかパレットを使用してください",
  },
  "calc.complete": { "zh-CN": "计算完成", en: "Calculation complete", ja: "計算完了" },
  "calc.autoQty": {
    "zh-CN": " · 单柜估算数量：{qty}",
    en: " · Estimated single-container quantity: {qty}",
    ja: " · 単一コンテナ推定数量：{qty}",
  },
  "calc.budgetLimited": {
    "zh-CN": " · 已按时间预算结束比较",
    en: " · Time-limited comparison",
    ja: " · 時間制限付き比較",
  },

  "empty.title": { "zh-CN": "等待装柜计算", en: "Awaiting Calculation", ja: "積載計算待ち" },
  "empty.desc": {
    "zh-CN": "在左侧完成集装箱与货物配置后点击「开始计算」，这里将生成 3D 装载方案，支持点选箱子调整与删除",
    en: "Configure container and cargo on the left, then click \"Calculate\" to generate 3D loading simulation.",
    ja: "左側のコンテナと貨物を設定後、「計算開始」をクリックすると3D積載シミュレーションが生成されます。",
  },

  "alert.containerInvalid": {
    "zh-CN": "请核对柜内尺寸、柜门尺寸、承重与间隙",
    en: "Please check container dimensions, payload and gap",
    ja: "コンテナ寸法・積載重量・隙間を確認してください",
  },
  "alert.workerUnsupported": {
    "zh-CN": "此浏览器不支持后台计算，请使用新版浏览器",
    en: "This browser does not support background calculation. Please use an up-to-date browser.",
    ja: "バックグラウンド計算には最新のブラウザーが必要です",
  },

  "app.feedbackTitle": { "zh-CN": "需求反馈", en: "Feedback", ja: "ご意見・ご要望" },
  "app.feedbackHint": { "zh-CN": "直达站长", en: "Direct to Dev", ja: "開発者に送信" },
  "app.feedbackPlaceholder": {
    "zh-CN": "想加什么功能？遇到什么问题？写在这里，提交后站长会尽快处理…",
    en: "Need new features or found a bug? Let us know...",
    ja: "追加したい機能や問題点など、お気軽にお知らせください…",
  },
  "app.feedbackContact": {
    "zh-CN": "联系方式（选填，便于回复你）",
    en: "Contact (Email / SNS, optional)",
    ja: "ご連絡先（任意・返信希望の場合）",
  },
  "app.feedbackSubmit": { "zh-CN": "提交反馈", en: "Submit Feedback", ja: "フィードバックを送信" },
};
