import type { DictEntry } from "../dictionary";

/**
 * 应用外壳（app./action./calc./empty./alert.）—— 主线组件在用键，语义保持原样。
 * 来源：原 dictionary.ts（已由旧版 i18n-static.js / app.deobf.js 三元组校准）。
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
    "zh-CN": "计算设置或货物已更改，请重新计算。",
    en: "The settings or cargo changed. Recalculate to use the latest inputs.",
    ja: "設定または貨物が変更されました。再計算してください。",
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
  "calc.step.prepare": { "zh-CN": "准备货物", en: "Prepare cargo", ja: "貨物の準備" },
  "calc.step.auto": { "zh-CN": "估算可装数量", en: "Estimate quantity", ja: "積載可能数を推定" },
  "calc.step.baseline": { "zh-CN": "按单一柜型测算", en: "Test each container type", ja: "コンテナタイプ別の試算" },
  "calc.step.searchSingle": { "zh-CN": "比较摆放顺序", en: "Compare loading orders", ja: "積載順序を比較" },
  "calc.step.searchFleet": { "zh-CN": "搜索混装方案", en: "Search mixed plans", ja: "混載プランを探索" },
  "calc.step.recovery": { "zh-CN": "补装剩余货物", en: "Load remaining cargo", ja: "残りの貨物を積載" },
  "calc.step.consolidate": { "zh-CN": "尝试减少用柜", en: "Consolidate loads", ja: "積み替えで本数を削減" },
  "calc.step.validate": { "zh-CN": "复核装载结果", en: "Verify the result", ja: "積載結果を確認" },
  "calc.status.pending": { "zh-CN": "等待中", en: "Pending", ja: "待機中" },
  "calc.status.active": { "zh-CN": "进行中", en: "In progress", ja: "処理中" },
  "calc.status.done": { "zh-CN": "已完成", en: "Done", ja: "完了" },
  "calc.status.skipped": { "zh-CN": "已跳过", en: "Skipped", ja: "スキップ" },
  "calc.checkingCargo": { "zh-CN": "核对货物和装载约束", en: "Checking cargo and loading constraints", ja: "貨物と積載条件を確認中" },
  "calc.checkingFleet": { "zh-CN": "核对货物和可用柜型", en: "Checking cargo and available container types", ja: "貨物と利用可能なコンテナを確認中" },
  "calc.checkingFit": { "zh-CN": "核对各柜型能装哪些货物", en: "Checking which cargo fits each type", ja: "コンテナタイプごとの積載可否を確認中" },
  "calc.cargoSummary": { "zh-CN": "{skus} SKU · {units} 件", en: "{skus} SKU · {units} pcs", ja: "{skus} SKU · {units} 点" },
  "calc.unitCount": { "zh-CN": "{units} 件", en: "{units} pcs", ja: "{units} 点" },
  "calc.containerCount": { "zh-CN": "{count} 柜", en: "{count} cntr", ja: "{count} 本" },
  "calc.fleetCost": { "zh-CN": "{count} 柜 · 总成本 {cost}", en: "{count} cntr · Total cost {cost}", ja: "{count} 本 · 総費用 {cost}" },
  "calc.baselineTrial": { "zh-CN": "{type} ({current}/{total})", en: "{type} ({current}/{total})", ja: "{type}（{current}/{total}）" },
  "calc.noAvailableTypes": { "zh-CN": "没有可用柜型", en: "No container types available", ja: "利用可能なコンテナなし" },
  "calc.noCompletePlan": { "zh-CN": "尚未找到全装方案", en: "No plan fits all cargo yet", ja: "全量を積めるプランなし" },
  "calc.searchRound": { "zh-CN": "第 {round} 轮 · 已试 {trials} 次", en: "Round {round} · {trials} trials", ja: "第 {round} ラウンド · 試行 {trials} 回" },
  "calc.searchSummary": { "zh-CN": "搜索 {round} 轮 · 共试装 {trials} 次", en: "{round} rounds · {trials} trials", ja: "探索 {round} ラウンド · 試行 {trials} 回" },
  "calc.recoveryUnits": { "zh-CN": "已补 {count} 柜 · 剩 {units} 件", en: "{count} added · {units} pcs left", ja: "{count} 本追加 · 残り {units} 点" },
  "calc.tailTrial": { "zh-CN": "尝试回装末 {count} 柜", en: "Repacking the last {count} cntr", ja: "最後の {count} 本を積み替え中" },
  "calc.noCompression": { "zh-CN": "保留当前方案", en: "Kept the current plan", ja: "現在のプランを採用" },
  "calc.noCompressionNeeded": { "zh-CN": "无需减柜", en: "Consolidation unnecessary", ja: "積み替え不要" },
  "calc.lowerBound": { "zh-CN": "已达理论下界", en: "Reached the lower bound", ja: "理論下限に到達" },
  "calc.budgetReached": { "zh-CN": "已用完搜索时间", en: "Search time limit reached", ja: "探索時間の上限に到達" },
  "calc.order.bottom": { "zh-CN": "从下到上", en: "Bottom-up", ja: "下から上" },
  "calc.order.inside": { "zh-CN": "从里到外", en: "Inside-out", ja: "奥から手前" },
  "calc.order.door": { "zh-CN": "靠门优先", en: "Door first", ja: "ドア側優先" },
  "calc.order.side": { "zh-CN": "靠侧优先", en: "Side first", ja: "側面優先" },
  "calc.orderTrial": { "zh-CN": "{current}/{total} {order}", en: "{current}/{total} {order}", ja: "{current}/{total} {order}" },
  "calc.bestLoadRate": { "zh-CN": "最优装载率 {rate}%", en: "Best fill {rate}%", ja: "最高積載率 {rate}%" },
  "calc.orderSummary": { "zh-CN": "已比较 {count} 种 · 装载率 {rate}%", en: "{count} orders compared · {rate}% full", ja: "{count} 種を比較 · 積載率 {rate}%" },
  "calc.checkingResult": { "zh-CN": "核对装载结果", en: "Checking the loading result", ja: "積載結果を確認中" },
  "calc.bestPlan": { "zh-CN": "当前最优 {plan}", en: "Best so far · {plan}", ja: "現在の最良案 · {plan}" },
  "calc.elapsed": { "zh-CN": "已用 {time} 秒", en: "{time} seconds elapsed", ja: "経過 {time} 秒" },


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
};
