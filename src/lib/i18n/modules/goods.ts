import type { DictEntry } from "../dictionary";

/**
 * 货物卡（原 #goodsBody 内 .good-card）。
 * 字段 / 运输标志 / 托盘参数 / 朝向选项：app.deobf.js:117-205 的真实三元组；
 * 工具栏 / 区块标题：i18n-static.js:115-140 与 body.html:168-188。
 * 运输标志 tooltip、模板按钮 tooltip 旧版为中文-only，按“保留中文”处理，
 * 在 docs/i18n-scope.md 标记「待定（无旧版译文）」。
 */
export const dict: Record<string, DictEntry> = {
  "goods.shape": { "zh-CN": "箱型", en: "Carton shape", ja: "箱の形状" },
  "goods.shape.box": { "zh-CN": "方箱", en: "Box", ja: "角箱" },
  "goods.shape.triangle": { "zh-CN": "三角箱", en: "Triangle", ja: "三角箱" },
  "goods.shape.trapezoid": { "zh-CN": "梯形箱", en: "Trapezoid", ja: "台形箱" },
  "goods.shape.l_shaped": { "zh-CN": "L型箱", en: "L-shaped", ja: "L字箱" },
  "goods.dimL2Label": { "zh-CN": "次长（缺口长）", en: "Cutout length", ja: "欠き長" },
  "goods.dimCutoutHLabel": { "zh-CN": "次高（缺口高）", en: "Cutout height", ja: "欠き高" },
  "goods.dimH2Label": { "zh-CN": "矮端高（高2）", en: "Low end (H2)", ja: "低い側 (H2)" },
  "goods.dimL2": { "zh-CN": "次长", en: "Cutout length", ja: "欠き長" },
  "goods.dimCutoutH": { "zh-CN": "次高", en: "Cutout height", ja: "欠き高" },
  "goods.cutoutL": { "zh-CN": "缺口长", en: "Cutout L", ja: "欠き長" },
  "goods.cutoutH": { "zh-CN": "缺口高", en: "Cutout H", ja: "欠き高" },
  "goods.lShapeFormula": { "zh-CN": "(长×高 − 次长×次高)×宽", en: "(L×H − cutout L×cutout H)×W", ja: "(長×高 − 欠き長×欠き高)×幅" },
  "goods.lShapePairOn": { "zh-CN": "可按朝向与支撑条件反扣", en: "Pairs where orientation and support allow", ja: "向きと支持条件に応じて反転ペア可" },
  "goods.lShapePairOff": { "zh-CN": "单件摆放", en: "Placed individually", ja: "単体配置" },
  "goods.lShapeRange": { "zh-CN": "缺口长、高须大于 0，且分别小于箱长和箱高。", en: "The cutout length and height must be positive and smaller than the carton length and height respectively.", ja: "欠き長と欠き高は 0 より大きく、箱の長さと高さよりそれぞれ小さくしてください。" },
  "goods.lShapeInvalid": { "zh-CN": "货物「{name}」的缺口长或缺口高无效。", en: "Enter a valid cutout length and height for “{name}”.", ja: "「{name}」の欠き長と欠き高を正しく入力してください。" },
  "goods.dimH1": { "zh-CN": "高端", en: "High end", ja: "高い側" },
  "goods.dimH2": { "zh-CN": "矮端", en: "Low end", ja: "低い側" },
  "goods.allowWedgePair": { "zh-CN": "允许反扣配对", en: "Allow inverted pairing", ja: "反転ペアを許可" },
  "goods.wedgeBase": { "zh-CN": "正放", en: "Standard", ja: "標準" },
  "goods.wedgeFlip": { "zh-CN": "反扣", en: "Flipped", ja: "反転" },
  "goods.wedgePalletPaired": { "zh-CN": "每托 {boxes} 箱 · {layers} 层 · 每层最多 {perLayer} 箱，两箱反扣为一格", en: "{boxes} cartons per pallet · {layers} layers · up to {perLayer} per layer, two per cell", ja: "1 パレット {boxes} 箱 · {layers} 段 · 各段最大 {perLayer} 箱、1 枠に反転ペア 2 箱" },
  "goods.wedgePalletLoose": { "zh-CN": "每托 {boxes} 箱 · 单层摆放", en: "{boxes} cartons per pallet · single layer", ja: "1 パレット {boxes} 箱 · 1 段積み" },
  "goods.wedgeSlope": { "zh-CN": "斜面沿箱长方向", en: "Slope runs along the length", ja: "長さ方向に傾斜" },
  "goods.wedgeSlopePair": { "zh-CN": "沿箱长倾斜，可反扣配对", en: "Lengthwise slope, pairing enabled", ja: "長さ方向に傾斜、反転ペア可" },
  "goods.wedgeTriangleRange": { "zh-CN": "矮端高度可为 0，须低于高端。", en: "The low end may be 0 and must be lower than the high end.", ja: "低い側は 0 以上で、高い側より低くしてください。" },
  "goods.wedgeTrapezoidRange": { "zh-CN": "矮端高度须大于 0，且低于高端。", en: "The low end must be above 0 and lower than the high end.", ja: "低い側は 0 より大きく、高い側より低くしてください。" },
  "goods.wedgeHeightInvalid": { "zh-CN": "货物「{name}」的矮端高度无效。", en: "Enter a valid low-end height for “{name}”.", ja: "「{name}」の低い側の高さを正しく入力してください。" },
  "goods.markLockedOnTitle": {
    "zh-CN": "已由「{mark}」自动生效并锁定，取消「{mark}」后可单独调整。",
    en: "Enabled and locked by “{mark}”. Turn it off to adjust this setting separately.",
    ja: "「{mark}」により自動で有効になり、固定されています。個別に設定するには「{mark}」を解除してください。",
  },
  "goods.markLockedOffTitle": {
    "zh-CN": "已由「{mark}」锁定为关闭，取消「{mark}」后可单独调整。",
    en: "Disabled and locked by “{mark}”. Turn it off to adjust this setting separately.",
    ja: "「{mark}」により無効に固定されています。個別に設定するには「{mark}」を解除してください。",
  },
  "goods.title": { "zh-CN": "货物录入", en: "Cargo Entry", ja: "貨物登録" },
  "goods.hint": {
    "zh-CN": "纸箱 / 托盘 · 多品类",
    en: "Cartons / Pallets · Multi-SKU",
    ja: "段ボール / パレット · 複数品目",
  },
  "goods.unitLabel": { "zh-CN": "尺寸单位", en: "Dimensions", ja: "寸法単位" },
  "goods.unitAria": {
    "zh-CN": "货物尺寸单位",
    en: "Cargo dimension unit",
    ja: "貨物寸法単位",
  },
  "goods.import": { "zh-CN": "导入", en: "Import", ja: "インポート" },
  "goods.importTitle": {
    "zh-CN": "导入 Excel / CSV 清单",
    en: "导入 Excel / CSV 清单",
    ja: "导入 Excel / CSV 清单",
  },
  "goods.templateTitle": {
    "zh-CN": "下载 Excel/CSV 填写模板",
    en: "下载 Excel/CSV 填写模板",
    ja: "下载 Excel/CSV 填写模板",
  },
  "goods.clearTitle": {
    "zh-CN": "清空全部货物",
    en: "清空全部货物",
    ja: "清空全部货物",
  },
  "goods.singleContainer": {
    "zh-CN": "仅使用一个柜（剩余货物列为未装载）",
    en: "Use one container only (list remaining cargo)",
    ja: "コンテナ1本のみ使用（残りは未積載に表示）",
  },
  "goods.hintText": {
    // zh-CN 旧版静态文案（i18n-static.js 对 zh 提前返回，保留 body.html 原文）；
    // en/ja 为 i18n-static.js:136-140 的长说明。
    "zh-CN": "按所选单位填写长、宽、高，单重以 kg 计；数量留空或填 0 会自动装满单柜（每次仅一项可自动）。顶承重与限高填 0 表示不限，运输标志悬停可查看限制规则。",
    en: "Enter L, W and H in the unit selected above; weight is in kg. Leave Qty blank or 0 to auto-fill the container (one item only). Top Load and Max Layers 0 = no limit; hover a handling mark to see its limit. Priority 1 = deepest inside, 3 = nearest the door.",
    ja: "寸法は上で選択した単位、単重は kg で入力します。数量は空欄または 0 で自動満載（1 品目のみ）。天面耐荷重・段積み上限は 0 で無制限。荷扱いマークにカーソルを合わせると制限の内容を確認できます。優先度 1＝奥側、3＝ドア側。",
  },
  "goods.defaultName": { "zh-CN": "货物{id}", en: "Cargo {id}", ja: "貨物{id}" },

  "goods.dimPlaceholder": { "zh-CN": "必填", en: "Required", ja: "必須" },

  "goods.dimL": { "zh-CN": "长", en: "L", ja: "長" },
  "goods.dimW": { "zh-CN": "宽", en: "W", ja: "幅" },
  "goods.dimH": { "zh-CN": "高", en: "H", ja: "高" },
  "goods.qty": { "zh-CN": "数量", en: "Qty", ja: "数量" },
  "goods.weight": { "zh-CN": "单重 (kg)", en: "Weight (kg)", ja: "単重 (kg)" },
  "goods.maxTop": { "zh-CN": "顶承重 (kg)", en: "Top Load (kg)", ja: "天面耐荷重 (kg)" },
  "goods.maxTopTitle": { "zh-CN": "上方可承受最大重量，0 表示不限", en: "Maximum weight allowed on top; 0 means unlimited", ja: "天面耐荷重の上限。0 は無制限" },
  "goods.maxLayers": { "zh-CN": "限高 (层)", en: "Max Layers", ja: "段積み上限" },
  "goods.maxLayersTitle": { "zh-CN": "最大堆码层数，0 表示不限", en: "Maximum stack layers; 0 means unlimited", ja: "最大段積み数。0 は無制限" },
  "goods.unlimitedPlaceholder": { "zh-CN": "0=不限", en: "0 = unlim", ja: "0=無制限" },
  "goods.isPallet": { "zh-CN": "打托盘", en: "Pallet", ja: "パレット" },
  "goods.priority": { "zh-CN": "顺序", en: "Priority", ja: "優先度" },
  "goods.priority1": { "zh-CN": "1 后卸/深处", en: "1 Deep", ja: "1 奥側" },
  "goods.priority2": { "zh-CN": "2 普通", en: "2 Normal", ja: "2 通常" },
  "goods.priority3": { "zh-CN": "3 先卸/靠门", en: "3 Door", ja: "3 ドア側" },
  "goods.allowRotate": { "zh-CN": "允许旋转", en: "Rotate", ja: "水平回転" },
  "goods.rotateTitle": {
    "zh-CN": "高保持朝上，仅交换长和宽",
    en: "高保持朝上，仅交换长和宽",
    ja: "高保持朝上，仅交换长和宽",
  },
  "goods.qtyPlaceholder": { "zh-CN": "留空=装满", en: "Blank = fill", ja: "空欄=満載" },

  "goods.orientation": { "zh-CN": "摆放朝向", en: "Orientation", ja: "向き" },
  "goods.orientationTitle": {
    "zh-CN": "指定该货物的摆放朝向（优先于算法自动选优）",
    en: "Fix this cargo to one orientation (your choice overrides the automatic best-orientation search)",
    ja: "この貨物の向きを固定（自動最適化より優先）",
  },
  "goods.orientationAuto": {
    "zh-CN": "自动（算法选最优）",
    en: "Auto (algorithm picks best)",
    ja: "自動（最適を自動選択）",
  },
  "goods.orientationLocked": {
    "zh-CN": "按录入朝向锁定（禁止翻滚）",
    en: "Locked to entered L×W×H (Do Not Roll)",
    ja: "入力寸法に固定（転がし禁止）",
  },
  "goods.palletSettings": { "zh-CN": "托盘参数", en: "Pallet Settings", ja: "パレット設定" },
  "goods.palletL": { "zh-CN": "托盘长", en: "Pallet L", ja: "長" },
  "goods.palletW": { "zh-CN": "托盘宽", en: "Pallet W", ja: "幅" },
  "goods.palletH": { "zh-CN": "托盘高", en: "Pallet H", ja: "高" },
  "goods.palletPerLayer": { "zh-CN": "每层数量(空=自动)", en: "Qty / Layer", ja: "1層数量" },
  "goods.palletLayers": { "zh-CN": "每托层数(空=自动)", en: "Layers", ja: "層数" },
  "goods.perPallet": { "zh-CN": "每托总数(可改)", en: "Qty / Pallet", ja: "積載数" },
  "goods.palletMaxLoad": { "zh-CN": "最大承重(kg)", en: "Max Load (kg)", ja: "最大耐荷重" },
  "goods.palletWeight": { "zh-CN": "托盘自重(kg)", en: "Tare (kg)", ja: "自重(kg)" },
  "goods.forkEntry": { "zh-CN": "叉车进叉方向", en: "Fork Entry", ja: "進入方向" },
  "goods.forkAuto": { "zh-CN": "自动混向(最高效)", en: "Auto Mixed", ja: "自動混在" },
  "goods.forkLong": { "zh-CN": "长边朝柜门", en: "Long side", ja: "長辺ドア側" },
  "goods.forkShort": { "zh-CN": "短边朝柜门", en: "Short side", ja: "短辺ドア側" },

  "goods.marksTitle": {
    "zh-CN": "运输限制标志（悬停查看说明）",
    en: "Handling Marks",
    ja: "荷扱い指示マーク",
  },
  "goods.markThisWayUp": { "zh-CN": "向上", en: "This Way Up", ja: "天地無用" },
  "goods.markDoNotStack": { "zh-CN": "禁堆叠", en: "Do Not Stack", ja: "段積み禁止" },
  "goods.markDoNotRoll": { "zh-CN": "禁翻滚", en: "Do Not Roll", ja: "転がし禁止" },
  "goods.markNoSideLay": { "zh-CN": "禁侧放", en: "No Side Lay", ja: "横積み禁止" },
  "goods.markNoStand": { "zh-CN": "禁竖放", en: "No Upright", ja: "縦積み禁止" },
  "goods.markSideTop": { "zh-CN": "顶层可侧放", en: "Side Lay on Top", ja: "最上段のみ横積み可" },
  "goods.markThisWayUpTitle": {
    "zh-CN": "向上：高必须朝上，不可侧放或竖放",
    en: "向上：高必须朝上，不可侧放或竖放",
    ja: "向上：高必须朝上，不可侧放或竖放",
  },
  "goods.markDoNotStackTitle": {
    "zh-CN": "禁止堆叠：该件上方不可再码放任何货物",
    en: "禁止堆叠：该件上方不可再码放任何货物",
    ja: "禁止堆叠：该件上方不可再码放任何货物",
  },
  "goods.markDoNotRollTitle": {
    "zh-CN": "禁止翻滚：完全锁定录入朝向",
    en: "禁止翻滚：完全锁定录入朝向",
    ja: "禁止翻滚：完全锁定录入朝向",
  },
  "goods.markNoSideLayTitle": {
    "zh-CN": "禁止侧放：宽边不可朝上",
    en: "禁止侧放：宽边不可朝上",
    ja: "禁止侧放：宽边不可朝上",
  },
  "goods.markNoStandTitle": {
    "zh-CN": "禁止竖放：长边不可朝上",
    en: "禁止竖放：长边不可朝上",
    ja: "禁止竖放：长边不可朝上",
  },
  "goods.markSideTopTitle": {
    "zh-CN": "顶层可侧放：顶部空间不够直立时允许侧放补位，其上不再压货",
    en: "顶层可侧放：顶部空间不够直立时允许侧放补位，其上不再压货",
    ja: "顶层可侧放：顶部空间不够直立时允许侧放补位，其上不再压货",
  },

  // 托盘规划预览：旧版固定中文标签（docs/i18n-scope.md §3.4），en/ja 保留中文原样。
  "goods.palletPlanTitle": { "zh-CN": "打托方案（俯视图）", en: "打托方案（俯视图）", ja: "打托方案（俯视图）" },
  "goods.palletPlanPrefix": { "zh-CN": "打托方案：", en: "打托方案：", ja: "打托方案：" },
  "goods.palletPlanFallback": { "zh-CN": "无法摆放", en: "无法摆放", ja: "无法摆放" },
  "goods.palletLegendA": { "zh-CN": "朝向A（{dims}）", en: "朝向A（{dims}）", ja: "朝向A（{dims}）" },
  "goods.palletLegendB": { "zh-CN": "朝向B（{dims}）", en: "朝向B（{dims}）", ja: "朝向B（{dims}）" },
};
