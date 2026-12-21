export const MCP_GUIDE_URI = "container-loader://guide/usage";

const shapeExamples = {
  box: { name: "普通方箱", shape: "box", l: 900, w: 700, h: 500, weight: 12, qty: 6 },
  triangle: { name: "36 直角三角箱", shape: "triangle", l: 900, w: 700, h: 500, h2: 0, allowWedgePair: true, weight: 12, qty: 6 },
  trapezoid: { name: "37 直角梯形箱", shape: "trapezoid", l: 900, w: 700, h: 500, h2: 200, allowWedgePair: true, weight: 12, qty: 6 },
  l_shaped: { name: "38 L 型箱", shape: "l_shaped", l: 900, w: 700, h: 500, l2: 300, h2: 200, allowWedgePair: true, weight: 12, qty: 6 },
};

const shapeGeometry = {
  box: "box（默认普通方箱）用 l、w、h 表示长、宽、高，体积 `l*w*h`。",
  triangle: "triangle（36 直角三角箱）沿 l 从高端 h 线性下降至矮端 h2，宽 w 恒定。须满足 `0 <= h2 < h`。尖角填 0，有封边时填实测矮端高。体积 `l*w*(h+h2)/2`。",
  trapezoid: "trapezoid（37 直角梯形箱）沿 l 从高端 h 线性下降至矮端 h2，宽 w 恒定，须满足 `0<h2<h`，体积 `l*w*(h+h2)/2`。",
  l_shaped: "l_shaped（38 L 型箱）从 `l*w*h` 外框的长高截面右上角挖去 `l2*h2`，缺口贯穿宽 w，须满足 `0<l2<l` 和 `0<h2<h`，体积 `(l*h - l2*h2)*w`。",
};

const nativeShapeRule = "每种异形货物用一条 SKU 记录和真实件数 qty。严禁将三角箱、梯形箱或 L 型箱拆成多个方箱/阶梯方箱近似，也严禁以一个外接方箱代替。";
const wedgePairRule = "allowWedgePair 仅用于异形箱，默认 true，允许引擎在货物数量、姿态和堆码条件满足时尝试同规格货物 180° 反扣互补配对。明确禁止反扣时填 false。";
const orientationRule = "LWH/WLH/LHW/HLW/WHL/HWL 的三个字符依次对应柜内 X/Y/Z。orientation 默认 auto，可填一个编码锁定姿态。优先用 allowedOrientations 明确指定 1–6 个可用姿态，它优先于 orientation 并同步运输标志。";

export const MCP_NATIVE_SHAPE_INSTRUCTIONS = [
  nativeShapeRule,
  ...Object.values(shapeGeometry),
  wedgePairRule,
].join("\n");

export const MCP_SLIP_SHEET_INSTRUCTIONS = [
  "为指定箱子共用一张纸滑托用 edit_slip_sheet。先读 get_container_items，按实际位置和层确认同柜散箱。界面箱号 cartonNumber 从 1 开始，itemIndex 从 0 开始。",
  "用户提到选中箱子或当前规则时，采用本条消息附带的纸滑托草稿中的柜号、箱号或分组规则、翻边长度、方向与夹角。用户明确指定的设置优先。草稿本身只提供参数，仅在用户要求执行时写入。",
  "纸滑托为零厚度矩形，底面位于箱组底部。默认柜门侧和右侧各留 180 mm 翻边，向上折至与竖直箱壁成 10°。overhangMm 是展开长度，按草稿单位换算成毫米（18 cm = 180 mm）。angleDeg 为与箱壁夹角，0° 贴箱，90° 平铺。",
  "界面从柜门往里看，柜门侧为 door，柜内侧为 inner，右侧为 yMax，左侧为 yMin。用户问操作时，说明可在货物面板的「纸滑托」里直接点「整柜添加」或「手动选箱」，展开「翻边设置」可修改长度、角度和位置。",
  "单张新增传 containerNumber、expectedRevision（取 resultRevision）、action=create 和一张托的完整 itemIndices。修改或移除用 update 或 remove 加 sheetId。每次编辑后重读结果再操作。",
  "整柜批量添加用 batch_add_slip_sheets。按用户指定的柜号或当前柜（activeContainer + 1）传 containerNumber。默认 cartonsPerLayer=3、layersPerSheet=2，每 6 箱共用一张。按实际相邻箱位和对齐层分组，保持当前摆放，保留已有纸滑托，跳过整托和未成组散箱。",
  "先 dryRun:true 预览。用户要求添加且有可用组时，在同一轮按相同参数传 dryRun:false、expectedRevision=预览的 resultRevision 一次提交。仅咨询或预览时只读。版本变化后重新预览，按实际返回报告张数、覆盖箱数和余箱号。",
].join("\n");

export const MCP_SERVER_INSTRUCTIONS = [
  "Container Loader 装柜工作台。所有工具输入的尺寸、坐标和间隙用 mm，重量用 kg。有效方案的 loadRate 为 0..1，无效手动预览可能超过 1。显示单位不改变 API 单位。内置 Codex 每次调用须带线程分配的 clientId。外部客户端省略 clientId 时使用最近活跃工作台。",
  nativeShapeRule,
  ...Object.entries(shapeExamples).map(([shape, example]) => `${shapeGeometry[shape as keyof typeof shapeGeometry]} ${JSON.stringify(example)}`),
  wedgePairRule,
  orientationRule,
  MCP_SLIP_SHEET_INSTRUCTIONS,
  "先用 get_workspace_state 核对货物、柜源、库存及现有结果。用 import_cargo_document（先 dryRun: true 核对解析结果）或 set_goods 写入货物，按用户要求选择 append 或 replace。用 configure_fleet 设置柜源、库存及高级规则，只提交所需变更。",
  "自动装柜用 run_packing（单 SKU 规则网格可选 planIndex 0–2），核对未装货物和警告。单件编辑前，用 get_container_items 分页读取目标柜号、itemIndex、resultRevision 和 placementId，再一起传给 edit_packed_item（resultRevision 对应 expectedRevision）。指定坐标、姿态或反扣状态时用 set_manual_plan 和 validate_manual_plan。确认结果有效后用 export_packing_plan 导出。",
  "批量改 SKU、配置柜源、计算并保存等连续操作用 run_batch_operations，默认原子提交。比较柜型、装载规则或独立订单用 batch_pack_scenarios 并行计算，每个方案都提供 goods 和 fleet 时可无工作台运行。HTTP 和 stdio 支持最多 32 项 JSON-RPC 批量请求。",
  `填写异形尺寸、选姿态、设托盘、纸滑托或柜源规则、手动摆放、微调或导出前，用 resources/read 读取 ${MCP_GUIDE_URI}。tools/list 提供各工具参数与限制。`,
].join("\n");

export const MCP_USAGE_GUIDE = `# Container Loader MCP 使用指南

用 \`tools/list\` 获取工具参数、枚举和限制。工具的成功结果可读 \`structuredContent\`，失败时读取 \`isError\` 和 \`content\` 中的错误。指南资源可直接读取，无需浏览器工作台。

## 从读取工作台到导出

1. 调用 \`get_workspace_state\`，记录返回的 \`clientId\`、SKU ID、现有柜源和结果。内置 Codex 每次调用都带线程给出的 \`clientId\`。外部客户端可显式传入目标 \`clientId\`，省略时使用最近活跃工作台。\`container-loader://workspace/current\` 提供当前工作台的 JSON 快照，无活跃或已绑定的工作台时用工具显式指定目标。
2. 用 \`import_cargo_document\` 预览单据或用 \`set_goods\` 写入已核对的货物。只在用户要求覆盖清单时使用 \`replace\`。
3. 用 \`configure_fleet\` 更新柜源或规则，保留用户未要求更改的选项。需要估计单一 SKU 的容量时用 \`get_theory_capacity\`。
4. 用 \`run_packing\` 计算自动方案，检查未装件数、柜数、库存限制、警告和 \`loadRate\`。用 \`get_container_items\` 找到当前结果中的 \`itemIndex\`，再用 \`edit_packed_item\` 旋转或删除。自定义坐标和姿态用 \`set_manual_plan\`，再用 \`validate_manual_plan\` 确认 \`valid: true\`。
5. 用 \`save_history\` 保存当前快照，或用 \`export_packing_plan\` 导出当前结果。货物或柜源发生变化后，重新运行装柜或完成手动校验，再导出。

尺寸、坐标和间隙均用 mm，货重、限重和承重用 kg。有效方案的 \`loadRate\` 为 0..1，例如 0.82 表示 82%。\`valid: false\` 的手动预览按各箱原始体积相加，货物重叠时可能超过 1。历史摘要的 \`fillRate\` 使用百分数。以下体积公式的单位为 mm³，换算 m³ 时除以 10⁹。

## 批量编辑和并行装柜

- \`run_batch_operations\` 按顺序执行 1–50 个步骤。每步用 \`{ id?, tool, arguments? }\`，参数和单独调用一致，\`clientId\` 由外层注入。适合批量修改 SKU，或一次执行 \`set_goods → configure_fleet → run_packing → save_history\`。默认 \`atomic: true\` 与 \`stopOnError: true\`，后一步读取前一步暂存的状态，全部成功后工作台与历史一起提交，界面只收到一次同步事件。检查 \`committed\` 和各步的 \`ok\`、\`error\`。设置 \`atomic: false, stopOnError: false\` 可独立提交并在失败后继续执行。批量工具不能嵌套。步骤返回的 Excel Base64 只在 \`structuredContent.results[].result.base64\` 中提供。
- 步骤的 \`id\` 是原样返回的标签。要使用 \`save_history\` 生成的历史 ID，等待批次提交，再在后续调用中传入返回的 \`item.id\`。保存步骤产生的记录若被后续步骤移除或随批次回滚，结果标记为 \`retained: false\`。\`list_history\` 和 \`read_uploaded_file\` 须直接调用。
- \`batch_pack_scenarios\` 并行计算 1–32 个方案。每项提供唯一 \`id\`，可继承工作台货物或柜源，也可为独立订单提供完整 \`goods\` 和 \`fleet\`。\`goodPatches\` 用 SKU 的 ID 或唯一名称修改本方案的货物，柜源规则使用 \`configure_fleet\` 的同名字段。若所有项均指定货物和柜源且只比较结果，省略 \`clientId\` 即可无工作台运行。逐项检查 \`ok\` 和 \`error\`。排名先按未装件数升序，再按 \`rankBy\` 的柜数（默认）、已完整报价的费用、平均装载率或未装件数比较。需要确认并写入工作台时可用 \`applyBest: true\` 或 \`applyScenarioId\`，二者只能选一个。
- HTTP 和 stdio 支持由 1–32 条消息组成的 JSON-RPC 请求数组。同一工作台的写操作按数组顺序执行。读操作、不同工作台的操作和无工作台的方案比较可以并行。通知不产生回复。需要前一步结果或统一回滚时，使用 \`run_batch_operations\`。

## 货物和四种原生箱型

\`set_goods\` 每行必填 \`name\`、\`l\`、\`w\`、\`h\`、\`weight\`（单箱 kg）、\`qty\`（实物件数，非负整数，0 或空字符串表示自动装满）。工作台最多 200 个 SKU，单个散货 SKU 的显式数量上限为 12,000。\`append\` 至少提供一行。\`replace\` 传空数组会清空清单，同时替换会清空既有计算结果和手动行。\`update_good\` 用 \`id\` 或唯一 \`name\` 加非空 \`patch\`，仅修改提供的字段。\`remove_good\` 用同一套选择器删除 SKU 及其手动摆放行。名称重复时使用 ID。

**${nativeShapeRule}**

| 箱型 | 截面几何、参数和单件体积 |
| --- | --- |
${Object.entries(shapeGeometry).map(([shape, geometry]) => `| \`${shape}\` | ${geometry} |`).join("\n")}

在基准姿态中，沿本地 L 正方向看长高截面，三角箱和梯形箱的高端在 L=0，矮端在 L=l。L 型箱缺口位于 L=l 一端和 H=h 一侧。\`l2\` 是挖掉的长度，\`h2\` 是挖掉的高度。方箱省略 \`l2\`、\`h2\`，三角箱和梯形箱省略 \`l2\`。更新箱型时同时传入新箱型所需的几何字段。

### 错误示范 vs 正确写法

**错误示范（勿提交）**　把一件 900×700×500/0 三角箱录成三件名为「阶梯1/3」「阶梯2/3」「阶梯3/3」的方箱，或录成一件 900×700×500 方箱。这会改变 SKU、体积、件数或支撑关系，丢失原生斜面和反扣能力。

**正确写法**　把该尺寸录成一条 \`shape: "triangle", h2: 0\` 的货物。下例的三角箱 SKU 有 6 件，每件 12 kg。将所需行放入 \`set_goods.goods\`，按任务选择 \`mode\`。

\`\`\`json
[
${Object.values(shapeExamples).map((example) => `  ${JSON.stringify(example)}`).join(",\n")}
]
\`\`\`

${wedgePairRule} \`doNotRoll\` 会禁止反扣，堆码限制也可能阻止成对装载。每件实物仍计为一件，配对后的摆放可以通过 \`get_container_items\` 的 \`pairId\` 和 \`wedgeFlip\` 检查。

\`priority\` 为 1–999 的整数，默认 2，常用 1 后卸/深处、2 普通、3 先卸/靠门。\`group\` 是可选分组标签，引擎会优先尝试将同组货物放进同一柜。\`maxLayers\` 和 \`maxStack\` 是互斥的同义字段，以货物自身为一层，0 表示不限。\`maxTopWeight\` 限制该件上方承受的重量，0 表示不限。\`doNotStack: true\` 禁止在该件上继续堆放。

## 朝向与运输标志

${orientationRule} 例如 \`allowedOrientations: ["LWH", "LHW"]\`。服务端可能将单选保存为 \`orientation\`，将等价于标志默认组合的多选保存为 \`orientation: "auto"\`。如需把现有选择重置为按运输标志决定，单独传 \`orientation: "auto"\`。

| 编码 | 姿态 | X（柜长） | Y（柜宽） | Z（柜高） |
| --- | --- | --- | --- | --- |
| LWH | 平放正向 | L | W | H |
| WLH | 平放横向 | W | L | H |
| LHW | 侧放正向 | L | H | W |
| HLW | 侧放横向 | H | L | W |
| WHL | 竖放正向 | W | H | L |
| HWL | 竖放横向 | H | W | L |

| 运输标志 | 行为 |
| --- | --- |
| \`thisWayUp\` | 新货物默认 true，保持 H 朝上。关闭时归一化会解除禁止翻滚、侧放和竖放标志，显式传入的其他标志仍按其联动规则处理。 |
| \`doNotRoll\` | 默认 false。开启时保持向上、关闭水平旋转和反扣。用单一 \`orientation\` 指定非 LWH 姿态时须先设置 \`doNotRoll: false\`。显式 \`allowedOrientations\` 列表按其选项同步标志。 |
| \`noSideLay\` | 禁止以 W 为高度的侧放。与 \`noStand\` 同时开启时联动为向上。显式开启时关闭 \`sideTopOnly\`。 |
| \`noStand\` | 禁止以 L 为高度的竖放。向上标志开启时也禁止竖放。 |
| \`sideTopOnly\` | 默认 false。允许侧放的货物只能在该侧放姿态用于顶层，不能继续承托货物。禁止翻滚时无效。 |
| \`allowRotate\` | 默认 true，允许水平转向。省略 \`allowedOrientations\` 时，\`doNotRoll\` 与 \`allowRotate\` 不能同时传 true。 |
| \`doNotStack\` | 默认 false。独立控制上方能否堆货，姿态选择不会解除该标志。 |

## 托盘

\`isPallet: true\` 将该 SKU 作为托盘货物处理。\`qty\` 仍填箱数。\`palletL\`、\`palletW\`、\`palletH\` 是空托盘尺寸，默认 1200×1000×150 mm。\`palletWeight\` 是空盘自重，默认 0 kg。\`palletMaxLoad\` 是盘上货物承重上限，0 表示不设此上限。

- \`palletPerLayer\` 每层箱数，\`palletLayers\` 层数，都是非负整数，0 表示自动。引擎会按实际摆放、过门高度、承重和堆码约束限缩设定。更新任一字段时，原有手动每托数量会清除，除非这次同时提供每托数量。
- \`perPalletManual\` 与 \`perPallet\` 是设置每托箱数的两种写法，每次只传其一。0 恢复自动，并清除旧的层数设定，除非同时传 \`palletLayers\`。正整数优先于手动指定层数并受容量限制。柜源和规则变化时，预览更新 \`perPallet\` 和 \`palletResolvedLayers\`，保留录入的目标件数和层数。
- \`palletFace\` 锁定载货托盘进叉方向。\`""\` 自动，\`long\` 表示长边朝向柜门（长边沿 Y），\`short\` 表示短边朝向柜门（短边沿 Y）。箱体朝向和整托进叉方向分别设置。手动模式只支持散货，托货用自动装载。

MCP 和浏览器遵守 \`allowRotate: false\` 的箱底朝向限制。\`doNotStack\` 将每托箱层和理论整托层数限制为一层，\`maxLayers\` 限制箱层数，\`maxTopWeight\` 限制上方整托总重。托盘预览采用可通过柜门且可装入柜内的柜源中每托箱数最多的方案；无可用柜源时显示 0。直接调用旧版单柜接口 \`runPackingJob\` 并省略 \`palletCartonRules\` 时，普通长方体箱仍可混排两种箱底朝向，箱层上限沿用柜内/过门高度与托盘承重规则，超限的每层和每托数量会回写到返回的货物行。

例如，40 箱 500×400×300 mm、每箱 10 kg，使用自重 20 kg、限载 500 kg 的托盘，每托目标 20 箱。可提交货物行 \`{"name":"托货 A","l":500,"w":400,"h":300,"weight":10,"qty":40,"isPallet":true,"palletL":1200,"palletW":1000,"palletH":150,"palletWeight":20,"palletMaxLoad":500,"perPalletManual":20,"palletFace":"long"}\`，随后用 \`get_theory_capacity\` 核对实际每托箱数。

## 柜源、理论容量和高级规则

\`configure_fleet\` 可只提交规则。传 \`fleet\` 会替换柜源列表，可提交 0–100 条，\`type\` 与显示名称分别唯一。标准柜型为 \`20GP\`、\`40GP\`、\`40HQ\`、\`45HQ\`，省略 \`dimensions\` 时使用预设值。自定义柜源用唯一 \`type\` 和完整 \`dimensions\`，包括内长 \`l\`、内宽 \`w\`、内高 \`h\`、载重 \`maxLoad\`、门宽 \`doorW\`、门高 \`doorH\`，均须大于 0，门宽高不可大于内宽高。\`name\` 默认用 \`type\`，\`cost\` 为非负单柜费用，需用同一币种。\`maxCount\` 单柜源库存与 \`fleetMaxTotal\` 全局开柜上限都用正整数或 \`null\`（不限）。省略 \`fleetMaxTotal\` 时保留现值。

退出启用列表的柜源保存在 \`inactiveFleet\` 中，可用 \`get_workspace_state\` 查看。传 \`fleet: []\` 可停用全部柜源，自动装柜需要至少一个启用柜源。在 \`fleet\` 中传记住的 \`type\` 可再次启用，也可用 \`inactiveFleet\` 更新停用配置，用 \`removeInactiveTypes\` 移除停用柜源。

| 选项 | 值和作用 |
| --- | --- |
| \`cgap\` | 箱间隙及柜壁预留（mm），默认 0，柜源要求其两倍小于最短内长宽。 |
| \`topGap\` | 顶部操作间隙（mm），默认 0。须非负并小于所有启用柜源及手动货柜的内高。 |
| \`strictStackLayers\` | 默认 false。开启后逐层检查每件承托货物的堆码上限，包含其自身。 |
| \`balanceLength\` | 默认 true。优先平衡柜内端与柜门端货重。 |
| \`packOrder\` | \`inside\`（默认）柜里端优先，\`bottom\` 底层优先，\`door\` 柜门端优先，\`side\` 宽度方向优先。 |
| \`sameSkuStackOnly\` | 默认 false。开启后禁止不同 SKU 上下混压。 |
| \`uniformOrientation\` | 默认 false。开启后为每种散货选择单一允许姿态，显式锁定姿态优先。托盘用 \`palletFace\`。 |
| \`zonePacking\` | 默认 false。开启后沿柜长按 SKU 与卸货优先级分段。 |
| \`zoneOverlapMode\` | 分段重叠方式，\`auto\` 默认由引擎选择，\`custom\` 使用指定正长度。 |
| \`zoneOverlapLen\` | 分段重叠长度（mm）。只传长度时，正数切到 \`custom\`，0 切到 \`auto\`。即使显式指定 \`custom\`，0 也按自动值处理。实际重叠不超过相邻两段中较短者的一半。 |
| \`noLooseOnPallet\` | 默认 false。开启后禁止将散货放在托货上方。 |

\`get_theory_capacity\` 用 \`goodId\` 或唯一 \`name\` 查询单 SKU，省略两者时逐个计算，个别 SKU 无效会在该项返回 \`error\`。默认使用当前柜型，也可传标准或已配置的 \`containerType\`，或传 \`containerType: "CUSTOM"\` 加 \`dimensions\`。提供尺寸时至少传 \`l/w/h\`，门宽高默认对应内尺寸，载重未传时继承柜源或当前工作台值。\`cgap\` 按毫米取整，与界面及装柜计算一致。普通散货返回考虑过门、间隙和箱级堆码的几何容量。托盘方案中的 \`boxLayers\` 是每托箱层数，\`capacity.layers\` 是柜内整托堆叠的理论层数。实际限重和混装请核对 \`run_packing\` 结果。

例如，用 \`configure_fleet\` 提交 \`{"fleet":[{"type":"20GP","maxCount":2},{"type":"40HQ","maxCount":1}],"fleetMaxTotal":2,"cgap":10,"topGap":30,"strictStackLayers":true}\`，允许两种标准柜源且总共最多开两柜。如只需修改顶部间隙，提交 \`{"topGap":30}\` 即可。

## 单据录入和浏览器视图

- \`import_cargo_document\` 优先用当前工作台上传返回的 \`fileId\`，可解析整本 Excel 的非空表、PDF、DOCX、CSV、TSV、JSON、Markdown 或文本。也可用 \`content\`（最多 200,000 字符），或 \`spreadsheetBase64\`（XLSX/XLS/CSV，解码后最多 6 MiB），提供 \`filename\` 辅助识别文件。在直接提供文本和 Base64 时优先读 Base64。\`defaultUnit\` 用于未标尺寸单位的来源，支持 \`mm\`（默认）、\`cm\`、\`m\`。默认模式是 \`replace\`，保留现有货物时显式传 \`append\`。先用 \`dryRun: true\` 核对解析件数和箱型字段，成功后再提交。返回 \`needsExtraction: true\` 时，从原件提取真实字段并通过 \`set_goods\` 写入。
- \`read_uploaded_file\` 按 \`fileId\` 读取提取的文本。\`offset\` 从 0 开始，\`limit\` 默认 12,000、最大 24,000 字符。有 \`hasMore\` 时用 \`nextOffset\` 继续。PDF 文本最多提取前 20 页，扫描件需查看页图。
- 附件首次调用可用 \`{"fileId":"…","dryRun":true}\`。预览和写入按同一规则跳过无效行。JSON 行的 \`weightUnit\`（\`kg\` / \`g\`）适用于单重、托盘自重、托盘最大承重及最大上层承重。二进制 Excel 读取全部工作表并返回 \`sheetCount\`。附件导入还返回 \`truncated\` 和 \`scannedPdf\`。
- \`set_workspace_settings\` 至少提交一项。\`unit\`（\`mm\` / \`cm\`）只改显示单位，\`mode\`（\`auto\` / \`manual\`）切换模式。\`shade\` 控制箱体交替明暗配色（按层/行区分相邻箱体），\`hudCollapsed\` 和 \`detailCollapsed\` 控制折叠，\`selectedGoodId\` 用现有 SKU ID 选中货物或用 \`null\` 取消选中。
- \`select_container\` 用从 0 开始的 \`index\` 或从 1 开始的 \`containerNumber\` 选择单柜。\`viewScope: "all"\` 查看总览且不能传柜号。只有一柜时实际视图为 \`single\`。\`focus_sku\` 用 \`goodId\` 或唯一 \`name\` 高亮货物，未指定柜号时使用第一只含该 SKU 的柜。
- \`open_panel\` 至少提交一项。\`dockTab\` 支持 \`summary\`、\`detail\`、\`unplaced\`、\`warnings\`、\`strategy\`、\`guide\`。\`manualTab\` 只在手动模式生效，支持 \`goods\`、\`manual\`。\`dockCollapsed\`、\`leftCollapsed\` 控制折叠。桌面端可用 \`dockMaximized: true\` 展开并最大化结果区。

## 自动结果检查和单件微调

\`run_packing\` 切换到自动模式，由服务端计算线程在引擎时间预算内计算，完成后写入 3D 结果。实时取消和 WebGL PDF 导出属于浏览器功能。\`planIndex\` 为单 SKU 规则网格方案的备选索引（0–2）。省略时采用默认推荐方案：单柜自动装满会选已确认能排出入柜顺序、箱数合适的方案；固定数量超过推荐方案容量时，若某张更大方案能装下全部需求则改选它（此时可能是索引 0，即使它不是推荐卡）。当没有任何方案能装下全部需求时，不同计算分支的取舍可能不同，以结果中的 \`selectedPlanIndex\` 和未装清单为准。缺省结果的 \`selectedPlanIndex\` 可能是 0、1 或 2。想强制指定某一张卡时才传索引。检查 \`planApplied\` 和结果中的 \`selectedPlanIndex\` 确认应用情况。每次至多一个 SKU 可填写 \`qty: 0\` 或空字符串自动装满。单柜源算法每次最多展开 12,000 个装载单元。\`lang\` 支持 \`zh-CN\`（默认）、\`en\`、\`ja\`。

\`get_container_items\` 默认读活动柜，\`index\` / \`containerNumber\` 只能选一个。可用 \`goodId\` 或唯一 \`name\` 过滤，返回的 \`refId\` 即 SKU 的 \`goodId\`。\`offset\` 按筛选后的列表从 0 开始，\`limit\` 为 1–500，默认 100。按 \`nextOffset\` 分页。\`itemIndex\` 是在柜内全部装载单元中的索引，托盘的 \`count\` 可大于 1。用 \`includeCartons: true\` 查看异形托盘内的 \`wedgePallet.cartons\`。

\`edit_packed_item\` 应同时提交目标柜号、\`itemIndex\`、\`action\`、\`expectedRevision\` 和 \`placementId\`。后两项分别取自 \`get_container_items\` 的 \`resultRevision\` 与单元的 \`placementId\`。版本或单元不匹配、或完成编辑后，重新读取再编辑。\`rotate\` 水平旋转 90°，受水平旋转和进叉方向限制，已配对异形箱可一起旋转。\`delete\` 将装载单元移至未装清单，L 型配对件会一起移除。操作会重校验整柜并同步手动摆放行。移动位置用手动摆放。

## 纸滑托（Slip sheet）

${MCP_SLIP_SHEET_INSTRUCTIONS}

1. 在已计算的自动方案或已校验的手动方案上操作。先用 \`get_container_items\` 按柜读取，必要时分页。按每只箱的 x、y、z、L、W、H 和 refId 确认位置。可跨层、跨 SKU 共用一张。同一箱仅归一张，跳过整托货物和其他纸滑托的成员。箱组由实际成员决定，不能只按 SKU 或数组顺序猜测。
2. 例如第 1 柜的界面箱号 1–6 对应 3 列 × 2 层，每箱 1380 × 670 × 650 mm。核实后调用 \`edit_slip_sheet\`，参数为 \`{"containerNumber":1,"action":"create","expectedRevision":123,"itemIndices":[0,1,2,3,4,5]}\`。实际调用时替换版本和索引，可按顺序同时提交 \`placementIds\`。每次写入后重新读取版本再编辑下一张。
3. 默认 \`overhangMm: 180\`（18 cm），\`sides: ["door","yMax"]\`。可选 door（柜门 X+）、inner（柜内 X−）、yMax（Y+ 侧）、yMin（Y− 侧）。纸滑托取整组箱底外接矩形，在每个所选方向留出等长的矩形翻边。默认 \`angleDeg: 10\`，每条翻边沿箱底边向上折，竖直高度约 177.3 mm，水平投影约 31.3 mm。厚度和自重按零计算，箱数、装载率及支撑关系均按原摆放计算。
4. 核对返回的 \`sheet\` 或重读本柜 \`slipSheets\` 和各箱 \`slipSheetId\`。\`group\` 是箱组底角及长宽高（例中 L1380 × W2010 × H1300 mm），\`blank\` 给出矩形纸滑托展开后的底角 x、y、z 和长宽 L、W（例中 1560 × 2190 mm）。\`riseMm\` 和 \`projectionMm\` 分别是翻边上升高度及水平投影。\`update\` 示例 \`{"containerNumber":1,"action":"update","sheetId":1,"expectedRevision":124,"overhangMm":200,"angleDeg":5}\`。修改成员要传完整索引数组。\`remove\` 示例 \`{"containerNumber":1,"action":"remove","sheetId":1,"expectedRevision":125}\`，保留全部货物。保存方案可用 \`save_history\`。重新装柜生成新结果后按新位置选箱。

### 整柜批量添加

用户可说「第 1 柜每层 3 箱、叠 2 层，6 箱共用一张，给整柜添加纸滑托」。使用当前有效装柜结果，无需列出所有箱号或重新装柜。

1. 先调用 \`batch_add_slip_sheets\`，传 \`{"containerNumber":1,"cartonsPerLayer":3,"layersPerSheet":2,"dryRun":true}\`。默认预览。可同时指定 \`overhangMm\`、\`angleDeg\`、\`sides\`。
2. 检查 \`plannedSheetCount\`、\`coveredCartonCount\`、\`existingSheetCount\`、\`skippedUnitCount\` 和 \`unassignedCartonNumbers\`。分组优先沿柜宽，按柜内间隙寻找相邻的完整矩形，再检查各层上下对齐。\`sheets\` 给出每张的编号、成员箱号、尺寸和翻边。既有分组和余箱原位保留。
3. 用户要求添加时沿用相同参数，例如 \`{"containerNumber":1,"cartonsPerLayer":3,"layersPerSheet":2,"dryRun":false,"expectedRevision":123}\`，把 123 换成预览返回的 \`resultRevision\`。检查 \`applied\`、\`addedSheetCount\` 和 \`slipSheetCount\`，必要时调用 \`get_container_items\` 核对。零个完整组时跳过写入。用户要求多柜时逐柜预览并写入，每次都使用最新版本。

## 手动柜型和摆放

\`set_manual_plan\` 切换到手动模式。可只传 \`container\`，或与 \`action\` 同时传。\`container.type\` 支持四种标准柜型和 \`CUSTOM\`。标准柜型载入预设值，可按需覆盖 \`l/w/h/maxLoad/doorW/doorH\`。自定义柜建议传齐六项，省略项沿用当前值。另可覆盖 \`cgap\`、\`topGap\`、\`strictStackLayers\`、\`sameSkuStackOnly\`、\`noLooseOnPallet\`。

一行对应一件散货。新行用 \`goodId\` 或唯一 \`name\` 引用货物。坐标是装载外框的最小坐标，从柜内端壁沿柜长向门为 \`x\`，从柜侧壁沿柜宽为 \`y\`，从地板向上为 \`z\`。可用非负数或数字字符串，单位均为 mm。方箱坐标会四舍五入为整毫米，异形箱保留小数。\`orient\` 填六种编码之一，省略则用货物默认允许的姿态。

异形箱可设置三个独立标志，默认 false。\`wedgeFlip\` 选用反扣互补几何，须允许反扣。\`wedgeSlopeReversed\` 反转箱体本地 L 方向上的斜面或缺口。\`wedgeHeightReversed\` 反转本地 H 方向。手动校验时，两个方向反转都受 \`allowRotate\` 和 \`doNotRoll\` 约束，高度反转还要求解除 \`thisWayUp\`。从自动结果导入时保留这些标志及异形箱坐标精度。

| \`action\` | 参数与结果 |
| --- | --- |
| \`set\` | 提供 \`rows\`，替换全部手动摆放行。 |
| \`append\` | 提供 \`rows\`，追加摆放行，合计最多 2,000 行。 |
| \`update\` | 提供 \`key\`（返回的稳定行键）或 \`rowNumber\`（从 1 开始），及非空 \`row\` 补丁。 |
| \`remove\` | 用 \`key\` 或 \`rowNumber\` 删除一行。 |
| \`clear\` | 清空手动行。 |
| \`generate_by_qty\` | 按正整数 \`qty\` 为散货追加占位行，坐标留空，需后续填写后校验。 |
| \`import_from_auto\` | 用 \`sourceContainerIndex\`（从 0 开始）或 \`sourceContainerNumber\`（从 1 开始）选最近自动结果的一柜，默认第 1 柜。替换手动行并跳过托货，检查 \`skippedPallets\` 确认遗漏件数。 |

示例参数 \`{"action":"set","rows":[{"goodId":1,"x":0,"y":0,"z":0,"orient":"LWH"}],"validate":true}\`。将示例 ID 换成实际 SKU ID。先录草稿或执行 \`generate_by_qty\` 时传 \`validate: false\`，填完坐标后调用 \`validate_manual_plan\`。校验返回通过的行数 \`okCount\`、预览单元数 \`previewItemCount\`、\`errorCount\` 和 \`rowErrors\`，并更新 3D 与错误高亮。所有摆放行都无错误时，\`valid\` 为 true。另查 \`result.containers[0].warnings\` 中的超重、重心不均和数量不符提醒。\`lang\` 用于本地化校验摘要和工作台状态，行诊断仍为中文（见 \`docs/i18n-scope.md\`）。

## 历史方案和导出

- \`list_history\` 列出本工作台历史，可用 \`query\` 按标题或柜型名称搜索，\`limit\` 为 1–100，默认 60。记录的 \`id\` 与 SKU ID 无关。
- \`save_history\` 保存当前工作台快照，\`title\` 可省略以自动命名。\`restore_history\` 用历史 \`id\` 恢复整个快照，会覆盖当前工作台状态。
- \`update_history\` 用历史 \`id\` 加 \`title\` 或 \`pinned\` 重命名、置顶或取消置顶。\`delete_history\` 用 \`id\` 删除一条，或用 \`clearUnpinned: true\` 批量删除未置顶历史。两种参数互斥。
- \`export_packing_plan\` 的 \`format: "json"\`（默认）和 \`format: "xlsx_base64"\` 导出已有装柜结果。自动结果的输入发生变化或旧方案无法核对时，先重新运行 \`run_packing\`。手动结果须与通过校验的当前摆放一致，修改草稿或货物后用 \`validate_manual_plan\` 重验。\`format: "template_xlsx_base64"\` 可直接导出导入模板。Excel 格式在 \`structuredContent\` 返回 \`filename\`、\`mimeType\`、\`base64\` 和 \`sizeBytes\`。将 \`base64\` 解码并按 \`filename\` 保存为 XLSX。\`lang\` 可用 \`zh-CN\`（默认）、\`en\`、\`ja\`。`;
