import type { DictEntry } from "../dictionary";

/**
 * 柜型卡（原 #leftCol 第 1 张 tool-card）。
 * zh 默认文案取自 .reference/body.html；en/ja 逐条取自 .reference/i18n-static.js
 * （第 21-113 行），理论容量取自 app.deobf.js:3428/3688-3693。
 * 高级设置折叠按钮的“展开高级设置 / 收起”为 CSS ::after 文案（app.css:874-878），
 * 由 <html lang> 激活，不在字典内。
 */
export const dict: Record<string, DictEntry> = {
  "setup.fleetCostPartialWarn": {
    "zh-CN": "部分柜型未报价。请补齐全部运价，或全部留空以按柜数比较。",
    en: "Some container types have no quote. Enter all rates, or leave them all blank to compare by container count.",
    ja: "一部のコンテナタイプに運賃がありません。すべて入力するか、すべて空欄にして本数で比較してください。",
  },
  "setup.topGap": { "zh-CN": "顶部操作间隙 (mm)", en: "Top clearance (mm)", ja: "天井との作業間隔 (mm)" },
  "setup.strictStackLayers": { "zh-CN": "严格下层限层校验", en: "Enforce lower-box stack limits", ja: "下段貨物の段積み上限を厳守" },
  "setup.strictStackLayersTitle": {
    "zh-CN": "逐层检查下方货物的堆码上限，层数包含该件货物自身。",
    en: "Check the stack limit of every supporting item, counting the item itself as one layer.",
    ja: "支持する各貨物の段積み上限を確認し、その貨物自体も1段として数えます。",
  },
  "setup.sourceTitle": { "zh-CN": "柜源配置", en: "Container sources", ja: "コンテナ調達設定" },
  "setup.sourceNone": { "zh-CN": "未选柜型", en: "No types selected", ja: "タイプ未選択" },
  "setup.sourceUnlimited": { "zh-CN": "不限", en: "Unlimited", ja: "上限なし" },
  "setup.sourceNoTotal": { "zh-CN": "不限总柜", en: "No total limit", ja: "総数上限なし" },
  "setup.sourceOnlyOne": { "zh-CN": "仅开 1 柜", en: "Use only 1 container", ja: "1本のみ使用" },
  "setup.sourceTotalCount": { "zh-CN": "最多 {n} 柜", en: "Up to {n} containers", ja: "最大 {n} 本" },
  "setup.sourceStock": { "zh-CN": "可用数量", en: "In stock", ja: "利用可能数" },
  "setup.sourceStockHint": { "zh-CN": "可用数量留空为不限。只开 1 柜时，也可让系统从多个柜型中择一。", en: "Leave stock blank for unlimited units. With a total limit of 1, the system can choose among several types.", ja: "利用可能数を空欄にすると上限なしになります。総数上限が1本でも、複数のタイプから自動選択できます。" },
  "setup.sourceSelectType": { "zh-CN": "使用 {name}", en: "Use {name}", ja: "{name} を使用" },
  "setup.sourceStale": { "zh-CN": "结果待更新", en: "Results need updating", ja: "結果の更新が必要" },
  "setup.sourceDone": { "zh-CN": "完成", en: "Done", ja: "完了" },
  "setup.sourceIntegerError": { "zh-CN": "请输入大于 0 的整数。", en: "Enter a positive whole number.", ja: "1以上の整数を入力してください。" },
  "setup.sourcePositiveError": { "zh-CN": "请输入大于 0 的数值。", en: "Enter a value greater than zero.", ja: "0より大きい値を入力してください。" },
  "setup.sourceDoorError": { "zh-CN": "不得超过 {max} mm。", en: "Must be at most {max} mm.", ja: "{max} mm 以下にしてください。" },
  "setup.sourceGapError": { "zh-CN": "须大于等于 0，且小于各可用柜内长、内宽的一半。", en: "Use zero or a positive gap smaller than half of every available container’s interior length and width.", ja: "0以上、かつ利用可能な各コンテナの内長・内幅の半分未満にしてください。" },
  "setup.sourceCostError": { "zh-CN": "成本不能小于 0。", en: "Cost must be zero or greater.", ja: "費用は0以上にしてください。" },
  "setup.sourceNameError": { "zh-CN": "请输入唯一的柜型名称。", en: "Enter a unique type name.", ja: "他と重複しないタイプ名を入力してください。" },
  "setup.fleetEnabled": { "zh-CN": "启用多柜型计算", en: "Use multiple container types", ja: "複数のコンテナタイプを使用" },
  "setup.fleetTitle": { "zh-CN": "可用柜队", en: "Available fleet", ja: "利用可能なコンテナ" },
  "setup.fleetSelected": { "zh-CN": "已选 {count} 种柜型", en: "{count} types selected", ja: "{count} 種類を選択" },
  "setup.fleetAvailable": { "zh-CN": "可用柜型", en: "Available container types", ja: "利用可能なタイプ" },
  "setup.fleetTotal": { "zh-CN": "本票最多开柜", en: "Maximum containers for this shipment", ja: "今回のコンテナ総数上限" },
  "setup.fleetUnlimited": { "zh-CN": "留空则不另设总上限", en: "No fleet-wide limit", ja: "空欄で全体上限なし" },
  "setup.fleetMax": { "zh-CN": "此型可用柜数", en: "Available units", ja: "このタイプの利用可能数" },
  "setup.fleetCost": { "zh-CN": "单柜成本（选填）", en: "Cost per container", ja: "1本あたりの費用" },
  "setup.fleetCostShort": { "zh-CN": "成本（选填）", en: "Cost", ja: "費用" },
  "setup.fleetEditSpec": { "zh-CN": "调整此型尺寸与限重", en: "Edit dimensions and payload", ja: "寸法と積載重量を編集" },
  "setup.fleetAddCustom": { "zh-CN": "＋ 添加自定义柜型", en: "+ Add custom type", ja: "＋ カスタムタイプを追加" },
  "setup.fleetCustomName": { "zh-CN": "自定义柜{index}", en: "Custom type {index}", ja: "カスタムコンテナ{index}" },
  "setup.fleetName": { "zh-CN": "柜型名称", en: "Type name", ja: "タイプ名" },
  "setup.fleetRemove": { "zh-CN": "移除", en: "Remove", ja: "削除" },
  "setup.fleetDoorLimit": {
    "zh-CN": "柜门宽/高不能超过内宽/内高。",
    en: "Door width and height must not exceed interior width and height.",
    ja: "ドア幅・高さは内幅・内高以下にしてください。",
  },
  "setup.fleetInvalid": {
    "zh-CN": "请核对柜型名称、内尺寸、柜门、限重、可用柜数和全队上限。",
    en: "Check type names, dimensions, doors, payload, available units, and the fleet-wide limit.",
    ja: "タイプ名、内寸、ドア、積載重量、利用可能数、全体上限を確認してください。",
  },
  "setup.fleetHint": {
    "zh-CN": "选择可用柜型、填写各型柜数，必要时调整单柜尺寸和限重。计算时自动分配货物。",
    en: "Select available types and units. Adjust dimensions and payload when needed; cargo is allocated automatically.",
    ja: "利用可能な種類と本数を選び、必要なら寸法と積載重量を調整してください。貨物は自動的に割り当てられます。",
  },
  "setup.fleetCapacity": { "zh-CN": "{vol} m³ · {load} t", en: "{vol} m³ · {load} t", ja: "{vol} m³ · {load} t" },
  "setup.fleetCostPlaceholder": { "zh-CN": "按 1 计", en: "Defaults to 1", ja: "既定値 1" },
  "setup.fleetNote": {
    "zh-CN": "成本留空按每柜 1 计；填写后按各柜成本之和择优。",
    en: "A blank cost counts as 1 per container. The lowest total cost is preferred.",
    ja: "費用が空欄なら1本あたり1として計算し、合計費用が最小の案を優先します。",
  },
  "setup.fleetEmpty": {
    "zh-CN": "请至少选一种可用柜型。",
    en: "Select at least one available container type.",
    ja: "利用可能なコンテナタイプを1つ以上選択してください。",
  },
  "setup.title": { "zh-CN": "集装箱配置", en: "Container Setup", ja: "コンテナ設定" },
  "setup.hint": {
    "zh-CN": "标准柜型 · 可自定义",
    en: "Standard Types · Custom",
    ja: "標準タイプ · カスタム可能",
  },
  "setup.type": { "zh-CN": "柜型", en: "Type", ja: "タイプ" },
  "setup.gap": {
    "zh-CN": "箱间隙·水平(mm)",
    en: "Cargo Gap (H) (mm)",
    ja: "荷物すき間・水平(mm)",
  },
  "setup.gapTitle": {
    "zh-CN": "仅水平方向(长/宽)留空，便于装卸；高度方向纸箱直接叠放不预留间隙",
    en: "Horizontal clearance between cartons for loading/unloading",
    ja: "荷積み・荷降ろし用の水平隙間（高さ方向は直積み）",
  },
  "setup.innerLength": { "zh-CN": "内长(mm)", en: "Length (mm)", ja: "内寸・長(mm)" },
  "setup.innerWidth": { "zh-CN": "内宽(mm)", en: "Width (mm)", ja: "内寸・幅(mm)" },
  "setup.innerHeight": { "zh-CN": "内高(mm)", en: "Height (mm)", ja: "内寸・高(mm)" },
  "setup.payload": { "zh-CN": "最大承重(kg)", en: "Max Payload (kg)", ja: "最大積載重量(kg)" },
  "setup.payloadTitle": {
    "zh-CN": "参考 Payload；请按实际箱门铭牌及目的国陆运限重调整",
    en: "Payload reference; please check actual container door plate and road limits.",
    ja: "参考 Payload。実際のコンテナ銘板および輸送制限をご確認ください。",
  },
  "setup.advToggle": {
    "zh-CN": "柜门尺寸与装柜顺序",
    en: "Door Dimensions & Loading Sequence",
    ja: "ドア寸法と積載順序",
  },
  "setup.advToggleFleet": {
    "zh-CN": "高级装载选项",
    en: "Advanced loading options",
    ja: "詳細な積載設定",
  },
  "setup.doorWidth": { "zh-CN": "柜门宽(mm)", en: "Door Width (mm)", ja: "ドア幅(mm)" },
  "setup.doorHeight": { "zh-CN": "柜门高(mm)", en: "Door Height (mm)", ja: "ドア高(mm)" },
  "setup.doorTitle": {
    "zh-CN": "校验货物能否从柜门进入；不同船公司/箱厂数据可能不同，请以实际柜为准",
    en: "Check whether cargo can enter through container door",
    ja: "貨物がコンテナドアを通過できるか検証します",
  },
  "setup.balance": {
    "zh-CN": "优先平衡柜内端与柜门端货重",
    en: "Balance cargo weight between the inner and door halves",
    ja: "奥側とドア側の貨物重量を均等化",
  },
  "setup.order": {
    "zh-CN": "摆放顺序（装柜优先级）",
    en: "Loading Priority / Order",
    ja: "積載順序（優先度）",
  },
  "setup.orderBottom": {
    "zh-CN": "从下到上（底层优先，层内由里向外）",
    en: "Bottom-up (Bottom first, inside out)",
    ja: "下から上（底面優先、奥から手前）",
  },
  "setup.orderInside": {
    "zh-CN": "从里到外（柜里端优先，再向上）",
    en: "Inside-out (Deep end first, then up)",
    ja: "奥から手前（奥面優先、手前へ積層）",
  },
  "setup.orderDoor": {
    "zh-CN": "从外到里（柜门端优先）",
    en: "Outside-in (Door side first)",
    ja: "手前から奥（ドア側優先）",
  },
  "setup.orderSide": {
    "zh-CN": "从一侧到另一侧（宽度方向优先）",
    en: "Side-to-side (Width first)",
    ja: "片側から反対側（幅方向優先）",
  },
  "setup.sameSku": {
    "zh-CN": "仅同类型货物上下堆叠（禁止跨品类混压）",
    en: "Stack same cargo types only (No cross-SKU stacking)",
    ja: "同一貨物のみ上下段積み（異品目の混載段積み禁止）",
  },
  "setup.sameSkuTitle": {
    "zh-CN": "开启后，只有同一种货物才能上下叠放；不同品类货物不会上下混压",
    en: "When enabled, cartons can only be stacked vertically on top of the same cargo type.",
    ja: "有効にすると、同一種類の貨物のみが上下に段積みされ、異品目同士の混載段積みを防止します。",
  },
  "setup.uniform": {
    "zh-CN": "同规格货物统一摆放朝向（一种规格只用一种摆法）",
    en: "Uniform orientation per SKU (one orientation per cargo type)",
    ja: "同一規格の貨物は単一の向きで積載（1品目1方向）",
  },
  "setup.uniformTitle": {
    "zh-CN":
      "开启后，算法会为每种货物自动选出装载量最大的单一摆放朝向，同一种货物只用这一种摆法；关闭则允许同规格混用多种朝向以提高装载率。托盘请用货物录入里的「进叉方向」统一朝向。",
    en: "When enabled, the algorithm picks the single best orientation per cargo type and uses only that; disable to allow mixed orientations for a higher fill rate. For pallets, use the fork-direction lock in cargo entry.",
    ja: "有効にすると、貨物ごとに積載量が最大となる単一の向きを自動選択し、その向きのみを使用します。パレットは貨物登録の「フォーク挿入方向」で統一してください。",
  },
  "setup.zone": {
    "zh-CN": "相同货物分段装载",
    en: "Staged loading by SKU",
    ja: "SKU別分区積載",
  },
  "setup.zoneTitle": {
    "zh-CN":
      "开启后，相同货物会被放入集装箱内沿柜长方向的同一装卸区段，方便批量装卸；区段按优先级排序，先卸/靠门的货物靠近柜门端",
    en: "When enabled, identical cargo goes into the same loading zone along the container length for batch handling; zones follow priority order, cargo unloaded first stays near the door.",
    ja: "有効にすると、同一貨物をコンテナ長方向の同一ゾーンに配置します。ゾーンは優先度順で、先降ろし貨物はドア側に配置されます。",
  },
  "setup.zoneOverlap": {
    "zh-CN": "装卸区段重叠长度",
    en: "Zone overlap length",
    ja: "ゾーン重なり長さ",
  },
  "setup.zoneOverlapAuto": { "zh-CN": "自动选择", en: "Auto", ja: "自動" },
  "setup.zoneOverlapCustom": { "zh-CN": "指定重叠长度", en: "Custom length", ja: "長さ指定" },
  "setup.noLoose": {
    "zh-CN": "禁止散货放在托货上",
    en: "No loose cargo on pallet cargo",
    ja: "バラ貨物のパレット貨物上への積載禁止",
  },
  "setup.noLooseTitle": {
    "zh-CN": "开启后，散货将不被允许放置在托货（托盘货物）上",
    en: "When enabled, loose cargo may not be placed on palletized cargo.",
    ja: "有効にすると、バラ貨物をパレット貨物の上に積載できなくなります。",
  },

  "setup.helpStackTitle": {
    "zh-CN": "仅允许相同货物自叠",
    en: "Stack same cargo only",
    ja: "同一貨物のみ段積み",
  },
  "setup.helpStackDesc": {
    "zh-CN": "仅允许相同货物堆叠在一起，最大堆叠高度由货物的堆码层数限制决定。",
    en: "Only identical cargo may be stacked together; max stack height follows each cargo\u2019s layer limit.",
    ja: "同一貨物同士のみ段積み可能。最大段積み高さは貨物の段積み制限に従います。",
  },
  "setup.helpZoneTitle": {
    "zh-CN": "相同货物分段装载",
    en: "Staged loading by SKU",
    ja: "SKU別分区積載",
  },
  "setup.helpZoneDesc": {
    "zh-CN":
      "将相同的货物放入集装箱内沿柜长方向的同一装卸区段，方便批量装卸。区段按优先级排序，先卸/靠门的货物靠近柜门端。",
    en: "Identical cargo goes into the same loading zone along the container length for batch handling. Zones follow priority order; cargo unloaded first stays near the door.",
    ja: "同一貨物をコンテナ長方向の同一ゾーンに配置し、一括荷扱いを容易にします。ゾーンは優先度順で、先降ろし貨物はドア側に配置されます。",
  },
  "setup.helpZoneSvgZ2": { "zh-CN": "区段 2", en: "Zone 2", ja: "ゾーン2" },
  "setup.helpZoneSvgZ1": { "zh-CN": "区段 1 · 柜门", en: "Zone 1 · Door", ja: "ゾーン1・ドア" },
  "setup.helpOverlapTitle": {
    "zh-CN": "装卸区段重叠长度",
    en: "Zone overlap length",
    ja: "ゾーン重なり長さ",
  },
  "setup.helpOverlapDesc": {
    "zh-CN":
      "相邻两个装载区段可以相互重叠的距离。重叠区域内不同类型的货物会适当混合，以避免区段交界区域的空间浪费。",
    en: "How far two adjacent loading zones may overlap. Cargo types mix inside the overlap band to avoid wasting space at zone boundaries.",
    ja: "隣接する2つのゾーンが重なり合える距離。重なり領域では異なる貨物が適度に混載され、境界部の空間浪費を防ぎます。",
  },
  "setup.helpPalletTitle": {
    "zh-CN": "禁止散货放在托货上",
    en: "No loose cargo on pallet cargo",
    ja: "バラ貨物のパレット貨物上積載禁止",
  },
  "setup.helpPalletDesc": {
    "zh-CN": "开启后，散货将不被允许放置在托货（托盘货物）上。",
    en: "When enabled, loose cargo may not be placed on palletized cargo.",
    ja: "有効にすると、バラ貨物をパレット貨物の上に置くことはできません。",
  },
  "setup.helpPalletSvgP": { "zh-CN": "托货", en: "Pallet cargo", ja: "パレット貨物" },
  "setup.helpPalletSvgL": { "zh-CN": "散货", en: "Loose", ja: "バラ貨物" },

  "setup.theory": {
    "zh-CN": "理论最大容量",
    en: "Theoretical Max Capacity",
    ja: "理論最大容積",
  },
  "setup.theoryPlaceholder": {
    "zh-CN": "录入纸箱尺寸后显示",
    en: "Enter carton size below to calculate",
    ja: "荷物寸法を入力後に表示",
  },
  "setup.theoryNoDims": {
    "zh-CN": "请先在「2.货物录入」填写纸箱长/宽/高",
    en: "Enter carton dimensions in Cargo Entry first",
    ja: "「2.貨物登録」で荷物の寸法を入力してください",
  },
  "setup.theoryApproxTotal": { "zh-CN": "≈{total} 箱", en: "≈{total} cartons", ja: "約 {total} 箱" },
  "setup.theoryApproxMixed": { "zh-CN": "≈{total} 箱（逐层 {counts}）", en: "≈{total} cartons ({counts} by layer)", ja: "約 {total} 箱（段ごとに {counts}）" },
  "setup.theoryLoadableMixed": { "zh-CN": "可装 {total} 箱（逐层 {counts}）", en: "{total} cartons with a verified loading sequence ({counts} by layer)", ja: "搬入順確認済み：{total} 箱（段ごとに {counts}）" },
  "setup.theoryError": { "zh-CN": "暂时无法计算理论容量，请调整参数后重试。", en: "Capacity calculation is unavailable. Adjust the inputs and try again.", ja: "理論容量を計算できません。条件を調整して再試行してください。" },
  "setup.theoryCalculating": { "zh-CN": "计算中…", en: "Calculating…", ja: "計算中…" },
  "setup.theoryRecalculating": { "zh-CN": "（重新计算中…）", en: " (recalculating…)", ja: "（再計算中…）" },
  "setup.theoryApproxBoxes": {
    "zh-CN": "≈ {total} 箱（{perLayer}箱/层 × {layers}层）",
    en: "≈ {total} Boxes ({perLayer} boxes/layer × {layers} layers)",
    ja: "≈ {total} 箱（{perLayer}箱/段 × {layers}段）",
  },
  "setup.theoryApproxPallets": {
    "zh-CN": "≈ {total} 托（{perLayer}托/柜层 × {layers}柜层，约 {boxEquiv} 箱）",
    en: "≈ {total} Pallets ({perLayer} pallets/layer × {layers} layers, approx {boxEquiv} boxes)",
    ja: "≈ {total} パレット（{perLayer}パレット/段 × {layers}段、約 {boxEquiv} 箱）",
  },
  "setup.theoryPalletDetail": {
    "zh-CN":
      "【{name}】每托{perPallet}箱 ÷ 每层{perLayer0}箱(交错码盘，单朝向仅{singlePerLayer}箱) = {boxLayers}层箱 → 整托高 = {palletH}+{boxLayers}×{boxH} = {totalH}mm",
    en: "【{name}】{perPallet} boxes/pallet ÷ {perLayer0}/layer = {boxLayers} layers → Total Pallet H = {palletH}+{boxLayers}×{boxH} = {totalH}mm",
    ja: "【{name}】1パレット{perPallet}箱 ÷ 1層{perLayer0}箱 = {boxLayers}段 → パレット総高 = {palletH}+{boxLayers}×{boxH} = {totalH}mm",
  },
  "setup.theoryTooBig": {
    "zh-CN": "当前柜型或柜门无法安全装入该尺寸的单件",
    en: "Single cargo cannot fit into selected container or through door",
    ja: "現在のコンテナまたはドアからこの寸法の貨物を搬入できません",
  },
};
