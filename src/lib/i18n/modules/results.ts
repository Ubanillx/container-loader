import type { DictEntry } from "../dictionary";

/**
 * 结果区（原 #summaryArea / #detailArea / 策略对比 / Excel 导出）。
 * 统计与明细：app.deobf.js:1843-1978；策略行：1843-1867；
 * 结果汇总/明细标题：i18n-static.js:224-238；Excel：app.deobf.js:4398-4530。
 * PDF（app.deobf.js:4531-4733）旧版中文-only，不在此收录。
 */
export const dict: Record<string, DictEntry> = {
  "results.fleetOverview": { "zh-CN": "全队摘要", en: "Fleet overview", ja: "全体の概要" },
  "results.fleetCount": { "zh-CN": "全队 {n} 柜", en: "Fleet · {n} cntr", ja: "全体 {n} 本" },
  "results.fleetLoaded": { "zh-CN": "已装 {n} 箱", en: "{n} loaded", ja: "積載 {n} 箱" },
  "results.fleetWeight": { "zh-CN": "总重 {n} kg", en: "Total {n} kg", ja: "総重 {n} kg" },
  "results.fleetAverage": { "zh-CN": "平均装载率 {n}", en: "Avg. fill {n}", ja: "平均積載率 {n}" },
  "results.fleetUnplaced": { "zh-CN": "未装载 {n} 件", en: "{n} unplaced", ja: "未積載 {n} 件" },
  "results.tabUnplaced": { "zh-CN": "未装载 {n}", en: "Unplaced {n}", ja: "未積載 {n}" },
  "results.switcherLabel": { "zh-CN": "切换货柜", en: "Switch container", ja: "コンテナを切り替え" },
  "results.containerNumber": { "zh-CN": "柜 {n}", en: "Cntr {n}", ja: "コンテナ {n}" },
  "results.previousContainer": { "zh-CN": "上一柜", en: "Previous container", ja: "前のコンテナ" },
  "results.nextContainer": { "zh-CN": "下一柜", en: "Next container", ja: "次のコンテナ" },
  "results.containerSearch": { "zh-CN": "搜索柜号或柜型", en: "Search by container number or type", ja: "コンテナ番号・タイプで検索" },
  "results.containerNoMatch": { "zh-CN": "没有匹配的货柜", en: "No matching containers", ja: "一致するコンテナがありません" },
  "results.unplacedNone": { "zh-CN": "没有未装载货物", en: "No unplaced cargo", ja: "未積載の貨物はありません" },
  "results.unplacedNoReason": { "zh-CN": "该结果未记录原因", en: "No reason recorded for this result", ja: "この結果に理由の記録がありません" },
  "results.editSku": { "zh-CN": "编辑 SKU", en: "Edit SKU", ja: "SKU を編集" },
  "results.editSkuName": { "zh-CN": "编辑 SKU：{name}", en: "Edit SKU: {name}", ja: "SKU を編集：{name}" },
  "results.warningFleetScope": { "zh-CN": "全队 · {warning}", en: "Fleet · {warning}", ja: "全体 · {warning}" },
  "results.warningContainerScope": { "zh-CN": "本柜（柜 {n}）· {warning}", en: "Cntr {n} only · {warning}", ja: "コンテナ {n} · {warning}" },
  "results.skuElsewhere": { "zh-CN": "当前编辑的「{name}」不在本柜（装在 {container}）", en: "“{name}” is in {container} instead of the current container", ja: "編集中の「{name}」は本コンテナにありません（{container} に積載）" },
  "results.skuNotLoaded": { "zh-CN": "当前编辑的「{name}」未装载（{n} 件）", en: "“{name}” is unplaced ({n})", ja: "編集中の「{name}」は未積載です（{n} 件）" },
  "results.showSkuContainer": { "zh-CN": "切到{container} 查看", en: "Go to {container}", ja: "{container} を表示" },
  "results.showUnplacedReason": { "zh-CN": "查看未装原因", en: "View why", ja: "未積載の理由を見る" },
  "results.fleetNoLoad": { "zh-CN": "本次未开柜，请查看未装载清单。", en: "No containers used. See the unplaced cargo list.", ja: "使用したコンテナはありません。未積載の明細を確認してください。" },
  "results.fleetSummary": { "zh-CN": "{plan} · 共 {count} 柜 · 平均装载率 {rate}%", en: "{plan} · {count} containers · Average load {rate}%", ja: "{plan} · 合計 {count} 本 · 平均積載率 {rate}%" },
  "results.title": { "zh-CN": "结果汇总", en: "Loading Summary", ja: "積載結果サマリー" },
  "results.detailTitle": { "zh-CN": "货物明细", en: "Cargo Breakdown", ja: "積載明細" },

  "results.strategyTitle": {
    "zh-CN": "自动对比 {n} 种摆放顺序，已选最优方案",
    en: "Compared {n} loading sequences, optimal plan selected",
    ja: "{n} 種の積載順序を自動比較、最適プランを採用",
  },
  "results.orderBottom": { "zh-CN": "从下到上", en: "Bottom-up", ja: "下から上" },
  "results.orderInside": { "zh-CN": "从里到外", en: "Inside-out", ja: "奥から手前" },
  "results.orderDoor": { "zh-CN": "从外到里", en: "Outside-in", ja: "手前から奥" },
  "results.orderSide": { "zh-CN": "从一侧到另一侧", en: "Side-to-side", ja: "片側から" },
  "results.strategyAdopted": { "zh-CN": "采用", en: "Adopted", ja: "採用" },
  "results.strategyMeta": {
    "zh-CN": "{containers} 柜 · 装载率 {rate}%",
    en: "{containers} Cntr · Load {rate}%",
    ja: "{containers} 本 · 積載率 {rate}%",
  },
  "results.strategyHeaviest": {
    "zh-CN": " · 最重半柜 {pct}%",
    en: " · Heaviest {pct}%",
    ja: " · 最重 {pct}%",
  },
  "results.strategyUnplaced": {
    "zh-CN": " · 未装 {count} 件",
    en: " · Unplaced {count} pcs",
    ja: " · 未積載 {count} 個",
  },
  "results.planTitle": {
    "zh-CN": "混装方案对比（点击切换）",
    en: "Packing Plans (Click to switch)",
    ja: "混載プラン比較（クリックで切替）",
  },
  "results.planName": { "zh-CN": "方案{index}", en: "Plan {index}", ja: "プラン {index}" },
  "results.planRecommended": { "zh-CN": "推荐", en: "Recommended", ja: "推奨" },
  "results.planActive": { "zh-CN": "当前", en: "Active", ja: "選択中" },
  "results.planUnit": {
    "zh-CN": " 箱/柜",
    en: " boxes/cntr",
    ja: " 箱/コンテナ",
  },
  "results.planLoadRate": {
    "zh-CN": "装载率 {rate}%",
    en: "Load {rate}%",
    ja: "積載率 {rate}%",
  },

  "results.statContainers": { "zh-CN": "柜数", en: "Containers", ja: "コンテナ数" },
  "results.statCntrUnit": { "zh-CN": "柜", en: "cntr", ja: "本" },
  "results.statLoaded": { "zh-CN": "已装单元", en: "Loaded Units", ja: "積載ユニット" },
  "results.statTotalBoxes": {
    "zh-CN": "共 {n} 箱",
    en: "({n} total boxes)",
    ja: "(計 {n} 箱)",
  },
  "results.statWeight": { "zh-CN": "总重", en: "Total Weight", ja: "総重量" },
  "results.statSpace": { "zh-CN": "综合装载率", en: "Space Utilization", ja: "容積積載率" },
  "results.statRemaining": {
    "zh-CN": "剩余载重",
    en: "Remaining Payload",
    ja: "残り積載可能重量",
  },
  "results.statWeightRate": {
    "zh-CN": "重量利用率",
    en: "Weight Utilization",
    ja: "重量積載率",
  },
  "results.statCargoType": { "zh-CN": "货类判断", en: "Cargo Type", ja: "貨物タイプ" },
  "results.statUnplaced": { "zh-CN": "未装载", en: "Unplaced", ja: "未積載" },
  "results.statPcs": { "zh-CN": "件", en: "pcs", ja: "個" },
  "results.cargoWeightDense": {
    "zh-CN": "重货倾向",
    en: "Weight-dense",
    ja: "重量貨物傾向",
  },
  "results.cargoVolumeDense": {
    "zh-CN": "抛货倾向",
    en: "Volume-dense",
    ja: "容積貨物傾向",
  },
  "results.cargoNone": { "zh-CN": "无已装载货物", en: "No Cargo", ja: "積載なし" },

  "results.warnSameSku": {
    "zh-CN": "已限制为同类货物堆叠",
    en: "Stacking restricted to the same cargo type",
    ja: "同じ貨物のみ段積み可",
  },
  "results.warnNone": {
    "zh-CN": "无越界、超重、支撑或重量分布告警",
    en: "No overhang, overload, support or weight distribution warnings",
    ja: "はみ出し、過積載、偏荷重等の警告はありません",
  },
  "results.warnCntr": {
    "zh-CN": "柜{index}: ",
    en: "Container {index}: ",
    ja: "コンテナ{index}: ",
  },

  "results.tab": {
    "zh-CN": "柜{index} · {rate}%",
    en: "Cntr {index} · {rate}%",
    ja: "コンテナ {index} · {rate}%",
  },


  "results.detailHintDouble": {
    "zh-CN": "双击行可在 3D 中定位",
    en: "Double click row to locate in 3D",
    ja: "行をダブルクリックで3D表示連動",
  },
  "results.detailHintTap": {
    "zh-CN": "点按行可在 3D 中定位",
    en: "Tap row to locate in 3D",
    ja: "タップで行を3D連動",
  },
  "results.swipeHint": {
    "zh-CN": "左右滑动查看完整明细，点按一行可在 3D 中定位",
    en: "Swipe horizontally to view full table, tap row to locate in 3D",
    ja: "左右スワイプで全項目表示。タップで行を3D連動。",
  },
  "results.collapseDetail": {
    "zh-CN": "收起明细",
    en: "Collapse Detail",
    ja: "明細を折りたたむ",
  },
  "results.expandDetail": { "zh-CN": "展开明细", en: "Expand Detail", ja: "明細を展開" },
  "results.collapsedPrefix": {
    "zh-CN": "已折叠 · ",
    en: "Collapsed · ",
    ja: "折りたたみ中 · ",
  },
  "results.collapsedCntr": {
    "zh-CN": "柜{index} · ",
    en: "Cntr {index} · ",
    ja: "コンテナ {index} · ",
  },
  // 旧版后缀不含数量（数量由组件单独拼接：prefix + 柜N · + N + 后缀）
  "results.collapsedCount": { "zh-CN": " 条记录", en: " items", ja: " 件" },

  "results.colName": { "zh-CN": "名称", en: "Name", ja: "品名" },
  "results.colSpec": {
    "zh-CN": "规格 (尺寸mm · 坐标)",
    en: "Dimensions (mm) & Coords",
    ja: "寸法(mm)・座標",
  },
  "results.colQty": { "zh-CN": "数量", en: "Qty", ja: "数量" },
  "results.colGroup": { "zh-CN": "分组", en: "Group", ja: "グループ" },
  "results.colPallet": { "zh-CN": "托盘", en: "Pallet", ja: "パレット" },
  "results.sideTop": {
    "zh-CN": " · 侧放(仅顶层)",
    en: " · side lay (top only)",
    ja: " · 横積み(最上段)",
  },
  "results.unplacedList": {
    "zh-CN": "未装载清单",
    en: "Unplaced Cargo List",
    ja: "未積載貨物リスト",
  },

  "results.weightDistTitle": {
    "zh-CN": "重量分布",
    en: "Weight Distribution",
    ja: "重量配分",
  },
  "results.weightSummary": {
    "zh-CN": "里端 {inner} / 门端 {door} kg（最重半柜 {pct}%） · 左 {left} / 右 {right} kg · 纵向重心偏移 {cg}",
    en: "Inside {inner} / Door {door} kg (Heaviest half {pct}%) · Left {left} / Right {right} kg · Longitudinal CG offset {cg}",
    ja: "奥側 {inner} / ドア側 {door} kg（最重半区画 {pct}%） · 左 {left} / 右 {right} kg · 前後重心偏向 {cg}",
  },
  "results.weightCgCentered": { "zh-CN": "居中", en: "centered", ja: "中央" },
  "results.weightCgInside": {
    "zh-CN": "mm 偏里端",
    en: "mm toward inside",
    ja: "mm 奥寄り",
  },
  "results.weightCgDoor": { "zh-CN": "mm 偏门端", en: "mm toward door", ja: "mm ドア寄り" },

  "results.xlsFile": {
    "zh-CN": "装柜方案.xlsx",
    en: "container_loading_plan.xlsx",
    ja: "コンテナ積載プラン.xlsx",
  },
  "results.xlsSheetDetail": {
    "zh-CN": "装箱明细",
    en: "Loading Details",
    ja: "積載明細",
  },
  "results.xlsSheetSummary": { "zh-CN": "汇总", en: "Summary", ja: "サマリー" },
  "results.xlsSheetUnplaced": { "zh-CN": "未装载", en: "Unplaced", ja: "未積載" },
  "results.xlsCntr": {
    "zh-CN": "柜{index}",
    en: "Cntr {index}",
    ja: "コンテナ {index}",
  },
  "results.xlsColContainer": { "zh-CN": "柜号", en: "Container", ja: "コンテナ" },
  "results.xlsColLength": { "zh-CN": "长", en: "Length", ja: "長" },
  "results.xlsColWidth": { "zh-CN": "宽", en: "Width", ja: "幅" },
  "results.xlsColHeight": { "zh-CN": "高", en: "Height", ja: "高" },
  "results.xlsColWeight": { "zh-CN": "单重kg", en: "WeightKg", ja: "単重kg" },
  "results.xlsColOrientation": { "zh-CN": "朝向", en: "Orientation", ja: "向き" },
  "results.xlsColStackable": { "zh-CN": "可堆叠", en: "Stackable", ja: "段積み可" },
  "results.xlsColRotatable": { "zh-CN": "可旋转", en: "Rotatable", ja: "回転可" },
  "results.xlsColSideTop": {
    "zh-CN": "顶层侧放",
    en: "SideLayTopOnly",
    ja: "最上段横積み",
  },
  "results.xlsSumType": { "zh-CN": "柜型", en: "Type", ja: "種類" },
  "results.xlsSumDims": { "zh-CN": "内尺寸", en: "Dimensions", ja: "内寸" },
  "results.xlsSumUnits": { "zh-CN": "件数", en: "Units", ja: "個数" },
  "results.xlsSumWeight": { "zh-CN": "总重kg", en: "WeightKg", ja: "総重量kg" },
  "results.xlsSumRemaining": {
    "zh-CN": "剩余载重kg",
    en: "RemainingLoadKg",
    ja: "残り積載kg",
  },
  "results.xlsSumVolume": { "zh-CN": "体积m3", en: "VolumeM3", ja: "容積m3" },
  "results.xlsSumLoadRate": { "zh-CN": "装载率", en: "LoadRate", ja: "積載率" },
  "results.xlsSumStatus": { "zh-CN": "状态", en: "Status", ja: "状態" },
  "results.xlsUnplacedWeight": { "zh-CN": "重量kg", en: "WeightKg", ja: "重量kg" },
  "results.xlsUnplacedReason": {
    "zh-CN": "未装原因",
    en: "Reason",
    ja: "未積載理由",
  },
  "results.xlsStatusNormal": { "zh-CN": "正常", en: "Normal", ja: "正常" },
  "results.xlsStatusReview": { "zh-CN": "需复核", en: "Review", ja: "要確認" },
  "results.unplacedCode.exceeds_dimensions": { "zh-CN": "超柜体尺寸", en: "Oversized", ja: "寸法超過" },
  "results.unplacedCode.exceeds_door": { "zh-CN": "超柜门尺寸", en: "Door limit", ja: "ドア超過" },
  "results.unplacedCode.exceeds_weight": { "zh-CN": "超单柜限重", en: "Overweight", ja: "重量超過" },
  "results.unplacedCode.fleet_limit": { "zh-CN": "柜数上限", en: "Container limit", ja: "本数上限" },
  "results.unplacedCode.pallet_invalid": { "zh-CN": "托盘规格无效", en: "Invalid pallet", ja: "パレット無効" },
  "results.unplacedCode.timeout": { "zh-CN": "计算超时", en: "Timed out", ja: "時間上限" },
  "results.unplacedCode.no_space": { "zh-CN": "空间/约束不足", en: "No fit", ja: "配置不可" },
};
