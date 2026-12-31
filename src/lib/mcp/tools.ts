import "server-only";

import { createHash } from "node:crypto";
import { FILE_ID_PATTERN } from "@/lib/ai/file-types";
import * as XLSX from "xlsx";
import { buildExcelWorkbook } from "@/lib/exporters/excel";
import { buildExportModel } from "@/lib/exporters/exportData";
import { fleetOptionFromContainer, getFleetDimensions, isStandardContainer, requireWorkspaceTopGap, STANDARD_CONTAINER_TYPES, switchPackingMode } from "@/lib/fleetConfig";
import { gramsToKg, kgToGrams, num } from "@/lib/format";
import { createGoods, normalizeHandlingMarks, validateGoodsListForCompute } from "@/lib/goods";
import { translate } from "@/lib/i18n/translate";
import { runPackingInPool } from "@/lib/server/packingPool";
import { MAX_PACKING_ITEMS } from "@/lib/packing/constants";
import { applyResultEditToManual, manualPlanSignature, orientationFromItem, validateManualContainerSpec } from "@/lib/packing/manual";
import { palletPlanText, wedgePalletPlan } from "@/lib/packing/pallet";
import { isPackingResultExportable } from "@/lib/packing/resultSignature";
import { DEFAULT_SHEET_BATCH, planSlipSheetBatch } from "@/lib/packing/slipSheetBatch";
import { DEFAULT_OVERHANG_MM, DEFAULT_SHEET_ANGLE_DEG, SLIP_SHEET_SIDES, cartonNumbers, editSlipSheet, sheetMembership,
  slipSheetLayout, slipSheetWorkspacePatch, type SlipSheetEdit } from "@/lib/packing/slipSheets";
import { theoryCapacity } from "@/lib/packing/theory";
import { deriveSkuDistribution } from "@/components/results/skuDistribution";
import { deleteItem, rotateItem } from "@/lib/resultEdit";
import { listHistoryIds, listHistorySummaries, type HistorySummary } from "@/lib/server/historyDb";
import { extractUploadedFileContent, getUploadedFile } from "@/lib/server/uploadedFiles";
import { summarizeSnapshot } from "@/lib/workspaceSummary";
import type { WorkspaceSnapshot } from "@/lib/persistence";
import type { ContainerFormState, FleetDimensions } from "@/lib/store";
import { clearDerivedHandlingMarks, ORIENTATION_CODES } from "@/lib/packing/orientation";
import type { Lang, PackedItem, PackingResult } from "@/lib/packing/types";
import { isWedgeGood, isWedgeItem, wedgeOrientationCode } from "@/lib/packing/wedge";
import { MAX_DOCUMENT_CHARS, MAX_SPREADSHEET_BASE64, parseCargoDocument, type CargoDocumentInput } from "./documentParser";
import { isViewSelection, type WorkbenchCommand } from "./events";
import { historyOperations, stageHistory } from "./batch-history";
import { runBatchScenarios, scenarioUsesWorkspace } from "./batch-scenarios";
import { requireCurrentManualResult, setManualPlan, validateManualPlan, type ManualPlanInput } from "./manual-plan";
import { applyAutoPacking, configureFleetState, findGood, normalizeWorkspace, palletPreview, prepareAutoPacking } from "./packing-state";
import { cargoAliases, cargoRowSchema, goodFields, orientationCodes, patchGood, type GoodPatch } from "./cargo-input";
import { withPackingBudget } from "@/lib/packing/validate";
import { buildTemplateWorkbook } from "@/lib/importers/template";
import { emptyWorkspace, isWorkspaceSnapshot, reconcileSnapshotSequences } from "./snapshot";
import { array, boolean, choice, integer, nullable, number, object, str, validate } from "./schema";
import { publishWorkspaceCommand, readWorkspaceState, resolveTargetClientId, serializeWorkspaceMutation, writeWorkspace, type EventMeta } from "./workspace-bridge";

const describe = (schema: ReturnType<typeof object>, description: string) => ({ ...schema, description });
type Schema = ReturnType<typeof object>;
const requires = (...required: string[]): Schema => ({ type: "object", required });
const anyField = (...fields: string[]): Schema => ({ anyOf: fields.map((field) => requires(field)) });
const exclusive = (...fields: string[]): Schema => ({ not: requires(...fields) });
const without = (...fields: string[]): Schema => ({ not: anyField(...fields) });
const namedChoice = (name: string, ...values: string[]): Schema => ({
  type: "object", properties: { [name]: values.length === 1 ? { const: values[0] } : choice(...values) }, required: [name],
});
const oneSelector = (...fields: string[]): Schema => ({ oneOf: fields.map((field) => requires(field)) });
const budget = <T,>(run: () => T): T => withPackingBudget(10_000, run);
const clientId = { ...str(64), pattern: "^[a-zA-Z0-9_-]{1,64}$", description: "目标工作台 ID，1–64 个字母、数字、连字符或下划线。内置 Codex 每次须传线程分配的值。外部客户端省略时使用最近活跃的工作台。" };
const fileId = { ...str(36), pattern: FILE_ID_PATTERN, description: "上传成功返回的 fileId，只能访问当前工作台的附件。" };
const MAX_READ_CHARS = 24_000;
const dim = number(1, 1_000_000);
const gap = number(0, 100_000);
const lang = describe(choice("zh-CN", "en", "ja"), "结果或导出语言：zh-CN 中文（默认）、en 英语、ja 日语。");
const dimensions = {
  l: describe(dim, "货柜内长（mm，1–1,000,000）。"),
  w: describe(dim, "货柜内宽（mm，1–1,000,000）。"),
  h: describe(dim, "货柜内高（mm，1–1,000,000），须大于 topGap。"),
  maxLoad: describe(number(0.001, 1_000_000), "货柜最大载重（kg，0.001–1,000,000）。"),
  doorW: describe(dim, "柜门净宽（mm，1–1,000,000），不得大于柜内宽 w。"),
  doorH: describe(dim, "柜门净高（mm，1–1,000,000），不得大于柜内高 h。"),
};
const fleetOption = describe(object({
  type: describe(str(80), "唯一柜源标识，最多 80 字符。标准柜型为 20GP、40GP、40HQ、45HQ，自定义柜源须提供尺寸。"),
  name: describe(str(80), "唯一显示名称，最多 80 字符，省略时使用 type。"),
  maxCount: describe(nullable(integer(1)), "该柜源的可用库存，正整数。新柜源省略时默认不限，configure_fleet 更新已有柜源时省略则保留原上限。传 null 清除上限。"),
  cost: describe(number(0, 1_000_000_000), "单柜费用，0–1,000,000,000，同一次方案比较须使用同一币种。未报价可省略。"),
  dimensions: describe(object(dimensions, Object.keys(dimensions)), "完整柜内尺寸、柜门尺寸与载重。自定义柜源必填全部六项，标准柜源省略时用预设。"),
}, ["type"]), "一种可用柜源，至少填写 type。");
const selectorFields = {
  id: describe(integer(1), "目标 SKU 的正整数 ID，与 name 只能选一个。"),
  name: describe(str(160), "目标 SKU 的唯一货物名称，最多 160 字符。与 id 只能选一个。"),
};
const indexFields = {
  index: describe(integer(0), "结果货柜索引，从 0 开始。与 containerNumber 只能选一个。"),
  containerNumber: describe(integer(1), "显示柜号，从 1 开始。与 index 只能选一个。"),
};
const goodSelector = {
  goodId: describe(integer(1), "目标 SKU 的正整数 ID，优先使用。与 name 只能选一个。"),
  name: describe(str(160), "目标货物名称，最多 160 字符。与 goodId 只能选一个，名称重复时优先使用 ID。"),
};
const slipSheetFields = {
  overhangMm: describe({ ...integer(1, 1_000_000), default: DEFAULT_OVERHANG_MM }, "每个方向的翻边展开长度，正整数毫米。新增默认 180，更新省略时沿用。"),
  angleDeg: describe({ ...number(0, 90), default: DEFAULT_SHEET_ANGLE_DEG }, "翻边与竖直箱壁的夹角，单位度。默认向上折至 10°，0° 贴合箱壁，90° 水平展开。"),
  sides: describe(array(choice(...SLIP_SHEET_SIDES), 1, 4), "从柜门往里看，door 柜门侧 X+，inner 柜内侧 X−，yMax 右侧 Y+，yMin 左侧 Y−。新增默认 door 和 yMax。"),
};
const workspaceSettings = {
  unit: describe(choice("mm", "cm"), "界面显示单位，默认 mm。改为 cm 时 MCP 尺寸和坐标仍用 mm。"),
  mode: describe(choice("auto", "manual"), "工作台装柜模式，auto 为自动（默认），manual 为手动摆放。"),
  shade: describe(boolean, "箱体交替明暗配色（按层/行区分相邻箱体），默认 true。"),
  hudCollapsed: describe(boolean, "是否折叠 3D 视图的 HUD，默认 false。"),
  detailCollapsed: describe(boolean, "是否折叠货物明细，初始为 false。"),
  selectedGoodId: describe(nullable(integer(1)), "当前选中的货物 ID，须为已存在的正整数 SKU ID。null 取消选中。"),
};
const fleetSettings = {
  cgap: describe(gap, "箱间隙及柜壁预留（mm），默认 0。两倍间隙须小于每种柜的内长和内宽。"),
  topGap: describe(gap, "顶部操作间隙（mm），默认 0，须小于所有可用货柜的内高。"),
  strictStackLayers: describe(boolean, "严格限层校验，默认 false。开启后逐层检查下方承托货物的堆码上限，包含其自身。"),
  balanceLength: describe(boolean, "优先平衡柜内端与柜门端货重，默认 true。"),
  sameSkuStackOnly: describe(boolean, "只允许同一 SKU 上下堆叠，默认 false。"),
  uniformOrientation: describe(boolean, "每种散货使用单一允许姿态，默认 false。显式姿态锁优先，整托朝向用 palletFace。"),
  packOrder: describe(choice("bottom", "inside", "door", "side"), "摆放顺序：bottom 底层优先，inside 柜里端优先（默认），door 柜门端优先，side 宽度方向优先。"),
  zonePacking: describe(boolean, "沿柜长按 SKU 和卸货优先级分段装载，默认 false。"),
  keepSkuTogether: describe(boolean, "同一产品整柜分配，只有超过所有可用柜型单柜容量才拆分。"),
  strictGroups: describe(boolean, "按分组连续装载，允许后装组叠在紧邻前组上方，每列至多两组。未分组的每款独立成区，禁止穿插，优先于 zonePacking。"),
  zoneOverlapMode: describe(choice("auto", "custom"), "分段重叠方式，auto 由引擎选择（默认）。custom 使用正数 zoneOverlapLen，为 0 时引擎仍自动选择。"),
  zoneOverlapLen: describe(gap, "分段重叠长度（mm），默认 0 表示自动。单独传正数切到 custom，单独传 0 切到 auto。实际重叠不超过较短相邻段的一半。"),
  noLooseOnPallet: describe(boolean, "禁止把散货放在已装托盘货物上，默认 false。"),
};
const coordinate = { anyOf: [{ type: "number" as const }, { ...str(100), pattern: undefined }] };
const manualRow = describe({ ...object({
  ...goodSelector,
  x: describe(coordinate, "装载外框距柜内端壁的长度坐标（mm），沿柜长朝门，校验时须为非负数或数字字符串。"),
  y: describe(coordinate, "装载外框距柜侧壁的宽度坐标（mm），校验时须为非负数或数字字符串。"),
  z: describe(coordinate, "装载外框距地板的高度坐标（mm），校验时须为非负数或数字字符串。"),
  orient: describe(choice(...ORIENTATION_CODES), `此件摆放姿态，${orientationCodes}。新行省略时取货物默认允许姿态。`),
  wedgeFlip: describe(boolean, "选择异形箱 180° 反扣互补几何，默认 false。货物须允许反扣。"),
  wedgeSlopeReversed: describe(boolean, "反转异形箱本地 L 方向的斜面或缺口，默认 false。须允许转向且未禁止翻滚。"),
  wedgeHeightReversed: describe(boolean, "反转异形箱本地 H 方向，默认 false。须允许转向、未禁止翻滚且未锁定向上。"),
}), minProperties: 1, ...exclusive("goodId", "name") }, "一件散货的摆放行。新增时用 goodId 或唯一 name，更新时可只填变更字段。方箱坐标四舍五入，异形箱保留精度。");
const rowSelectors = ["key", "rowNumber"];
const autoSelectors = ["sourceContainerIndex", "sourceContainerNumber"];
const manualActions: Schema[] = [
  { allOf: [namedChoice("action", "set", "append"), requires("rows"), without("row", ...rowSelectors, ...autoSelectors)] },
  { allOf: [namedChoice("action", "update"), requires("row"), oneSelector(...rowSelectors), without("rows", ...autoSelectors)] },
  { allOf: [namedChoice("action", "remove"), oneSelector(...rowSelectors), without("rows", "row", ...autoSelectors)] },
  { allOf: [namedChoice("action", "clear", "generate_by_qty"), without("rows", "row", ...rowSelectors, ...autoSelectors)] },
  { allOf: [namedChoice("action", "import_from_auto"), without("rows", "row", ...rowSelectors), exclusive(...autoSelectors)] },
  { allOf: [requires("container"), without("action", "rows", "row", ...rowSelectors, ...autoSelectors)] },
];
const historyId = describe(str(64), "list_history 或 save_history 返回的历史记录 ID，最多 64 字符。");
const historyTitle = describe(str(120), "历史方案标题，最多 120 字符。保存时省略可自动命名，更新时省略保留现值。");
const tool = (name: string, description: string, inputSchema: ReturnType<typeof object>, readOnlyHint = false, destructiveHint = false) => ({
  name, description, inputSchema, annotations: { readOnlyHint, destructiveHint, openWorldHint: false },
});

const workspaceTools = [
  tool("get_workspace_state", "读取当前工作台和最近装柜结果摘要。尺寸用 mm，重量用 kg。有效方案的 loadRate 为 0–1，无效手动预览按原始体积相加，可超过 1。", object({ clientId }), true),
  tool("set_goods", "替换或追加货物。尺寸用 mm，重量用 kg。异形箱使用 triangle、trapezoid 或 l_shaped 原生几何，禁止拆成阶梯方箱或用外接方箱替代。", object({ clientId,
    mode: describe(choice("replace", "append"), "replace 替换货物并重置结果及手动摆放，append 保留现有货物并追加。"),
    goods: describe(array(describe(cargoRowSchema, "一条 SKU 记录，填写完整外形、单件重量和实物件数。"), 0, 200),
      "货物数组，合计最多 200 种。append 至少提供一条，replace 可传空数组以清空。"),
  }, ["mode", "goods"]), false, true),
  tool("update_good", "按 id 或唯一名称更新一个货物，patch 字段与 set_goods 一致。", {
    ...object({ clientId, ...selectorFields, patch: describe({ ...object(goodFields), minProperties: 1, allOf: cargoAliases }, "非空货物补丁，只更新提供的字段。修改箱型时同时提供新箱型需要的几何参数。") }, ["patch"]),
    oneOf: [{ required: ["id"], type: "object" }, { required: ["name"], type: "object" }],
  }, false, true),
  tool("remove_good", "按 id 或唯一名称删除一个货物。", {
    ...object({ clientId, ...selectorFields }), oneOf: [{ required: ["id"], type: "object" }, { required: ["name"], type: "object" }],
  }, false, true),
  tool("configure_fleet", "配置可用柜源、库存、成本、总开柜上限和装柜选项。尺寸和箱间隙用 mm，限重用 kg。自定义柜源必须提供 dimensions。", object({
    clientId,
    fleet: describe(array(fleetOption, 0, 100), "提供时整体替换可用柜源（0–100 条），空数组停用全部柜源。省略保留现有柜源。"),
    inactiveFleet: describe(array(fleetOption, 0, 100), "添加或更新记住的未启用柜源。要启用已记住的柜源，可在 fleet 中传其 type。"),
    removeInactiveTypes: describe(array(str(80), 1, 100), "从记住的未启用柜源中移除这些 type。"),
    fleetMaxTotal: describe(nullable(integer(1)), "跨柜源总开柜上限，正整数。1 为仅开一柜，null 为不限，省略保留现值。"),
    ...fleetSettings,
  })),
  tool("run_packing", "使用后台计算线程运行自动装柜，并写入工作台。浏览器支持实时取消及 WebGL PDF 导出。", object({ clientId, lang,
    planIndex: describe(integer(0, 2), "单 SKU 规则网格备选方案索引 0–2，省略时采用默认方案。检查 planApplied 和 selectedPlanIndex。") })),
  tool("select_container", "按 index 或 containerNumber 查看单柜，或用 viewScope=all 切换总览。", { ...object({ clientId, ...indexFields,
    viewScope: describe(choice("single", "all"), "single 或省略为查看单柜，须传一个柜号选择器。all 为查看总览，不传柜号。") }), oneOf: [
    { allOf: [namedChoice("viewScope", "all"), without("index", "containerNumber")] },
    { allOf: [{ not: namedChoice("viewScope", "all") }, oneSelector("index", "containerNumber")] },
  ] }),
  tool("focus_sku", "按 goodId 或唯一名称高亮 SKU。未指定柜号时选择装有该 SKU 的第一个货柜。", {
    ...object({ clientId, ...goodSelector, ...indexFields }), ...oneSelector("goodId", "name"), ...exclusive("index", "containerNumber"),
  }),
  tool("open_panel", "切换结果区或手动模式标签，展开、收起或最大化面板。至少提供一个面板设置。", { ...object({ clientId,
    dockTab: describe(choice("summary", "guide", "detail", "unplaced", "warnings", "strategy"), "结果区标签：summary 汇总、guide 装货说明书、detail 明细、unplaced 未装、warnings 警告、strategy 装柜策略。"),
    dockCollapsed: describe(boolean, "true 折叠结果区，false 展开。若同时设 dockMaximized: true，则展开。"),
    leftCollapsed: describe(boolean, "true 折叠左侧配置区，false 展开。"),
    dockMaximized: describe(boolean, "仅桌面有效。true 展开并最大化结果区，false 恢复常规大小。"),
    manualTab: describe(choice("goods", "manual"), "仅手动模式有效。goods 为货物录入，manual 为摆放行。") }),
    ...anyField("dockTab", "dockCollapsed", "leftCollapsed", "dockMaximized", "manualTab") }),
  tool("list_history", "列出当前工作台的 SQLite 历史方案。", object({ clientId,
    query: describe(str(120), "按标题或柜型名称搜索，最多 120 字符，省略时不筛选。"),
    limit: describe(integer(1, 100), "返回条数上限，整数 1–100，默认 60。") }), true),
  tool("save_history", "保存当前工作台为一条历史方案。", object({ clientId, title: historyTitle })),
  tool("restore_history", "按历史方案 ID 恢复整个工作台。", object({ clientId, id: historyId }, ["id"]), false, true),
  tool("import_cargo_document", "通过 fileId 直接解析并导入已上传的整本 Excel、PDF、DOCX、CSV、TSV、JSON、Markdown 或文本。缺省替换清单，dryRun 可预览；没有有效尺寸时不写入。", {
    ...object({ clientId, fileId,
      mode: { ...choice("replace", "append"), default: "replace", description: "replace（默认）替换货物并清空既有结果及手动行，append 保留并追加。" },
      content: describe(str(MAX_DOCUMENT_CHARS), "待解析的 JSON、CSV、TSV、Markdown 或纯文本，最多 200,000 字符。传 fileId 时优先读取附件，直接传表格 Base64 时优先读取 Base64。"),
      spreadsheetBase64: { ...str(MAX_SPREADSHEET_BASE64), description: "XLSX、XLS 或 CSV 文件的标准 Base64 编码，解码后最多 6 MiB。与 content 同时提供时优先读取文件。" },
      filename: describe(str(255), "直接传入 Base64 时用于辅助识别文件格式，最多 255 字符，CSV 宜带 .csv 扩展名。"),
      defaultUnit: { ...choice("mm", "cm", "m"), default: "mm", description: "单据未标注尺寸单位时使用，支持 mm（默认）、cm、m。输出统一换算为 mm。" },
      dryRun: describe(boolean, "true 仅返回解析预览，不写入工作台。默认 false，解析有有效货物时按 mode 写入。") }),
    anyOf: [{ type: "object", required: ["fileId"] }, { type: "object", required: ["content"] }, { type: "object", required: ["spreadsheetBase64"] }],
  }, false, true),
  tool("read_uploaded_file", "分页读取服务端附件提取的文本。offset 从 0 开始，下一页使用返回的 nextOffset。PDF 最多提取前 20 页，扫描 PDF 请查看页图。", object({
    clientId, fileId,
    offset: describe(integer(0, Number.MAX_SAFE_INTEGER), "字符起点，从 0 开始，默认 0，下一页传 nextOffset。"),
    limit: describe(integer(1, MAX_READ_CHARS), "每页字符数上限，整数 1–24,000，默认 12,000。"),
  }, ["fileId"]), true),
  tool("set_workspace_settings", "设置显示单位、装柜模式、箱体交替明暗配色、HUD、明细或选中货物。至少提供一个设置。", { ...object({ clientId, ...workspaceSettings }), ...anyField(...Object.keys(workspaceSettings)) }),
  tool("get_theory_capacity", "计算指定 SKU 或各货物的理论容量及托盘方案。省略柜型、间隙和规则时使用当前工作台设置。尺寸用 mm，限重用 kg。", { ...object({ clientId, ...goodSelector,
    containerType: describe(str(80), "标准柜型或已配置柜源标识，最多 80 字符，省略使用当前柜。查询未配置自定义柜时填 CUSTOM 并提供 dimensions。"),
    dimensions: describe(object(dimensions, ["l", "w", "h"]), "覆盖尺寸，至少提供内长、内宽、内高。门宽高默认取内尺寸，载重默认继承柜源或工作台。"),
    cgap: fleetSettings.cgap, topGap: fleetSettings.topGap, strictStackLayers: fleetSettings.strictStackLayers,
    uniformOrientation: fleetSettings.uniformOrientation }), ...exclusive("goodId", "name") }, true),
  tool("get_container_items", "分页读取装载单元及本柜纸滑托 slipSheets，省略柜号时读活动柜，可按 SKU 过滤。refId 是 SKU 的 goodId。坐标和尺寸用 mm，重量用 kg。", { ...object({ clientId, ...indexFields,
    ...goodSelector,
    includeCartons: describe(boolean, "true 返回异形整托内部的 wedgePallet.cartons 装载明细，默认 false。"),
    offset: describe(integer(0), "筛选后列表的分页起点，从 0 开始，默认 0。后续页使用 nextOffset。"),
    limit: describe(integer(1, 500), "每页装载单元数，整数 1–500，默认 100。") }), allOf: [exclusive("index", "containerNumber"), exclusive("goodId", "name")] }, true),
  tool("edit_packed_item", "旋转或删除指定装载单元，按 3D 工作台规则重新校验。请从 get_container_items 读取柜号、索引、resultRevision 和 placementId 后一起提交。", { ...object({ clientId, ...indexFields,
    itemIndex: describe(integer(0), "get_container_items 返回的原始装载单元索引，从 0 开始。编辑后必须重新读取索引。"),
    expectedRevision: describe(integer(1), "强烈建议传入 get_container_items 返回的 resultRevision。版本变化后会拒绝编辑，须重新读取。"),
    placementId: describe(str(160), "强烈建议传入目标单元的 placementId。单元变化后会拒绝编辑，须重新读取。"),
    action: describe(choice("rotate", "delete"), "rotate 水平旋转 90°，可能同时旋转配对件。delete 将目标移至未装清单，L 型配对件可能同时移除。") }, ["itemIndex", "action"]), ...exclusive("index", "containerNumber") }, false, true),
  tool("edit_slip_sheet", "为同柜指定散箱新增、修改或移除一张矩形纸滑托。先用 get_container_items 读取柜号、resultRevision 和箱号。纸滑托厚度为零，默认两边各长 180 mm，向上折至与箱壁成 10°。整柜按规则添加用 batch_add_slip_sheets。", {
    ...object({ clientId, ...indexFields,
      action: describe(choice("create", "update", "remove"), "create 新增一张，update 修改成员、翻边长度、夹角或方向，remove 只移除纸滑托。"),
      expectedRevision: describe(integer(1), "必填，使用 get_container_items 的 resultRevision。结果变化后须重读。"),
      sheetId: describe(integer(1), "update 或 remove 所需的本柜纸滑托编号，取自 slipSheets[].id。"),
      itemIndices: describe(array(integer(0), 1, 12000), "共用一张托的完整 itemIndex 数组，从 0 开始，同柜散箱，每箱限一张。create 必填，update 传入时替换成员。"),
      placementIds: describe(array(str(128), 1, 12000), "可选，按 itemIndices 的相同顺序提交对应的 placementId 以核对每只箱。"),
      ...slipSheetFields,
    }, ["action", "expectedRevision"]),
    allOf: [oneSelector("index", "containerNumber"), { anyOf: [without("placementIds"), requires("itemIndices")] }],
    oneOf: [
      { allOf: [namedChoice("action", "create"), requires("itemIndices"), without("sheetId")] },
      { allOf: [namedChoice("action", "update"), requires("sheetId"), anyField("itemIndices", ...Object.keys(slipSheetFields))] },
      { allOf: [namedChoice("action", "remove"), requires("sheetId"), without("itemIndices", "placementIds", ...Object.keys(slipSheetFields))] },
    ],
  }, false, true),
  tool("batch_add_slip_sheets", "按实际箱位为指定整柜批量添加纸滑托。默认每层 3 箱、叠 2 层，每 6 箱共用一张。保留已有纸滑托，跳过整托及未成组的散箱。默认只读预览，写入时传 dryRun:false 和预览的 resultRevision 作为 expectedRevision。", {
    ...object({ clientId, ...indexFields, ...slipSheetFields,
      cartonsPerLayer: describe({ ...integer(1, MAX_PACKING_ITEMS), default: DEFAULT_SHEET_BATCH.cartonsPerLayer }, "一张纸滑托每层相邻的箱数，优先沿柜宽组成矩形。"),
      layersPerSheet: describe({ ...integer(1, MAX_PACKING_ITEMS), default: DEFAULT_SHEET_BATCH.layersPerSheet }, "一张纸滑托的连续对齐层数，每张最多 12000 箱。"),
      dryRun: describe({ ...boolean, default: true }, "默认 true，仅预览全柜分组。false 一次性添加所有完整箱组的纸滑托。"),
      expectedRevision: describe(integer(1), "写入必填，使用相同柜号预览返回的 resultRevision，版本变化后重新预览。"),
    }),
    allOf: [oneSelector("index", "containerNumber"), { anyOf: [requires("expectedRevision"), { type: "object", properties: { dryRun: { const: true } } }] }],
  }),
  tool("set_manual_plan", "配置手动柜型并设置、追加、修改、删除、清空、按数量生成或从自动结果导入摆放行。坐标用 mm。", { ...object({ clientId,
    action: describe(choice("set", "append", "update", "remove", "clear", "generate_by_qty", "import_from_auto"),
      "set/append 用 rows 替换/追加，update 用定位参数和 row 修改，remove 用定位参数删除，clear 清空，generate_by_qty 按正件数追加空坐标行，import_from_auto 从最近自动结果导入一柜。省略 action 时须提供 container。"),
    container: describe({ ...object({
      type: describe(choice(...STANDARD_CONTAINER_TYPES, "CUSTOM"), "手动柜型，20GP/40GP/40HQ/45HQ 载入预设，CUSTOM 用现值及提交的自定义参数。省略时保留现有柜型。"),
      ...dimensions, cgap: fleetSettings.cgap, topGap: fleetSettings.topGap, strictStackLayers: fleetSettings.strictStackLayers,
      sameSkuStackOnly: fleetSettings.sameSkuStackOnly, noLooseOnPallet: fleetSettings.noLooseOnPallet,
    }), minProperties: 1 }, "非空手动柜型及规则补丁。可单独提交。标准柜型用预设补齐尺寸，其余未提供的字段沿用当前值。"),
    rows: describe(array({ ...manualRow, ...oneSelector("goodId", "name") }, 0, 2000), "set 或 append 的摆放行数组，每行一件散货，合计最多 2,000 行。"),
    row: describe(manualRow, "update 使用的非空行补丁，只修改提供的字段。"),
    key: describe(integer(1), "update/remove 使用的稳定行键，正整数，从 manual 中读取。与 rowNumber 只能选一个。"),
    rowNumber: describe(integer(1), "update/remove 使用的当前行号，从 1 开始。与 key 只能选一个。"),
    sourceContainerIndex: describe(integer(0), "import_from_auto 的来源柜索引，从 0 开始，默认首柜。与 sourceContainerNumber 只能选一个。"),
    sourceContainerNumber: describe(integer(1), "import_from_auto 的来源柜号，从 1 开始，默认首柜。与 sourceContainerIndex 只能选一个。"),
    validate: describe(boolean, "是否立即校验并更新 3D。非空方案默认 true，clear 和空方案默认 false。待填写坐标时传 false，填完另调用 validate_manual_plan。") }), oneOf: manualActions }, false, true),
  tool("validate_manual_plan", "校验手动摆放行，返回错误并更新 3D 结果和错误高亮。", object({ clientId,
    lang: describe(lang, "本地化校验摘要和工作台状态。行诊断仍为中文。") })),
  tool("update_history", "重命名或置顶历史方案，至少提供 title 或 pinned。", { ...object({ clientId, id: historyId, title: historyTitle,
    pinned: describe(boolean, "true 置顶，false 取消置顶，省略保留现值。") }, ["id"]), ...anyField("title", "pinned") }),
  tool("delete_history", "删除指定历史方案或清除全部未置顶方案。", { ...object({ clientId,
    id: describe(historyId, "单条删除的历史记录 ID，最多 64 字符，与 clearUnpinned 互斥。"),
    clearUnpinned: describe({ ...boolean, const: true }, "仅传 true 批量删除当前工作台全部未置顶历史，与 id 互斥。") }),
    oneOf: [{ type: "object", required: ["id"] }, { type: "object", required: ["clearUnpinned"] }] }, false, true),
  tool("export_packing_plan", "导出当前装柜结果或货物导入模板。", object({ clientId,
    format: { ...choice("json", "xlsx_base64", "template_xlsx_base64"), default: "json", description: "json（默认）返回结构化装柜方案。xlsx_base64 导出结果，template_xlsx_base64 导出导入模板（无需结果）。两种 Excel 格式都返回文件名和 Base64。" }, lang }), true),
];

const batchTools = workspaceTools.filter(({ name }) => name !== "list_history" && name !== "read_uploaded_file");
const batchStepFields = {
  id: describe(str(64), "可选步骤标识，最多 64 字符，原样返回以便定位。不能用它引用同批 save_history 生成的历史 ID，必须在后续调用中传实际 ID。"),
  tool: describe(choice(...batchTools.map(({ name }) => name)), "要调用的单工作台工具。仅接受列表中的工具，禁止嵌套批量工具。"),
  arguments: describe({ type: "object" }, "目标工具的参数对象，按该工具的完整参数规则校验。省略 clientId 时注入外层工作台 ID。"),
};
const batchStep = object(batchStepFields, ["tool"]);
const batchOperationsFields = {
  clientId,
  atomic: describe({ ...boolean, default: true }, "默认 true。所有步骤成功后统一提交工作台和历史；任一步失败则全部回滚。"),
  stopOnError: describe({ ...boolean, default: true }, "默认 true，遇到首个错误停止。仅 atomic 为 false 时可传 false 继续执行。"),
};
const batchOperationsExclusion: Schema = { not: { type: "object", required: ["stopOnError"],
  properties: { stopOnError: { const: false }, atomic: { not: { const: false } } } } };
const batchOperationsInput = { ...object({ ...batchOperationsFields,
  steps: describe(array(batchStep, 1, 50), "按数组顺序执行的 1–50 个工作台步骤。"),
}, ["steps"]), ...batchOperationsExclusion };
const batchOperationsSchema = { ...batchOperationsInput, properties: { ...batchOperationsFields,
  steps: describe(array({ ...batchStep, oneOf: batchTools.map(({ name, inputSchema }) => ({
    ...namedChoice("tool", name), properties: { tool: { const: name }, arguments: inputSchema },
    required: validate(inputSchema, {}) ? ["tool", "arguments"] : ["tool"],
  })) }, 1, 50), "按数组顺序执行的 1–50 个工作台步骤。"),
} };
const scenarioPatch = describe({
  ...object({ ...selectorFields,
    patch: describe({ ...object(goodFields), minProperties: 1, allOf: cargoAliases }, "非空货物补丁，只更新提供的字段。"),
  }, ["patch"]), ...oneSelector("id", "name"),
}, "按货物 ID 或唯一名称定位一条 SKU，再应用补丁。");
const scenarioSchema = describe(object({
  id: describe(str(64), "唯一方案标识，最多 64 字符。以此标识选择要应用的方案。"),
  label: describe(str(120), "用于区分方案的名称，最多 120 字符。"),
  goods: describe(array(describe(cargoRowSchema, "一条完整的货物记录，尺寸用 mm，单件重量用 kg。"), 1, 200),
    "本方案的完整货物清单，1–200 种。省略时继承当前工作台货物。"),
  goodPatches: describe(array(scenarioPatch, 1, 200), "按顺序更新本方案的货物，支持继承或本次提供的货物。"),
  fleet: describe(array(fleetOption, 1, 100), "本方案的完整可用柜源，1–100 条。省略时继承当前工作台柜源。"),
  fleetMaxTotal: describe(nullable(integer(1)), "跨柜源总开柜上限。null 表示不限。独立方案默认不限，继承工作台的方案默认沿用工作台上限。"),
  ...fleetSettings,
  planIndex: describe(integer(0, 2), "单 SKU 规则网格备选方案索引 0–2，省略时采用默认方案。"),
}, ["id"]), "可独立配置货物、柜源和装柜规则的一种方案。");
const scenarioBatchFields = {
  clientId: describe(clientId, "目标工作台 ID。方案继承货物、柜源或需要应用结果时使用；可解析到活跃工作台。"),
  lang,
  maxConcurrency: describe(integer(1, 8), "本批次最大并发数，1–8，由服务端计算线程池容量进一步限制。"),
  timeBudgetMs: describe({ ...integer(500, 20_000), default: 8000 }, "单方案引擎时间预算，500–20,000 毫秒，默认 8,000 毫秒。"),
  rankBy: describe({ ...choice("containers", "cost", "loadRate", "unplaced"), default: "containers" },
    "先比较未装件数，再比较指定指标：containers 柜数少、cost 已完整报价且费用低、loadRate 平均装载率高、unplaced 未装件数少。"),
  applyBest: describe({ ...boolean, default: false }, "true 时将排名第一的成功方案写入工作台。默认 false，与 applyScenarioId 互斥。"),
  applyScenarioId: describe(str(64), "指定要写入工作台的成功方案 ID，与 applyBest: true 互斥。"),
};
const scenarioBatchInput = { ...object({ ...scenarioBatchFields, scenarios: array({}, 1, 32) }, ["scenarios"]),
  not: { type: "object" as const, required: ["applyBest", "applyScenarioId"], properties: { applyBest: { const: true } } } };
const scenarioBatchSchema = { ...scenarioBatchInput, properties: { ...scenarioBatchFields,
  scenarios: describe(array(scenarioSchema, 1, 32), "独立计算的 1–32 个方案，方案 ID 不可重复。"),
} };

export const mcpTools = [...workspaceTools,
  tool("run_batch_operations", "按顺序执行最多 50 个单工作台步骤，例如批量改货、配置柜源、计算并保存历史。默认原子提交。list_history 和 read_uploaded_file 须直接调用。", batchOperationsSchema, false, true),
  tool("batch_pack_scenarios", "在计算线程池中并行比较最多 32 个装柜方案或独立订单，可选应用某个结果。完整指定各方案货物与柜源时可无工作台运行。", scenarioBatchSchema, false, true),
];

function summarizeResult(result: PackingResult | null) {
  if (!result) return null;
  const distribution = deriveSkuDistribution(result);
  return {
    containerCount: result.containers.length, fleetPlan: result.fleetPlan, fleetCost: result.fleetCost,
    budgetExhausted: Boolean(result.budgetExhausted || result.fleetBudgetExhausted), autoFilled: result.autoFilled, warnings: result.warnings,
    wonOrder: result.wonOrder, orderComparison: result.orderComparison, plans: result._plans, selectedPlanIndex: result._planSel, manual: Boolean(result.manual),
    containers: result.containers.map((container, index) => ({
      index, containerNumber: index + 1, type: container.spec.name,
      dimensionsMm: [container.spec.l, container.spec.w, container.spec.h], loadRate: container.loadRate,
      usedWeightKg: container.usedWeight / 1000, maxLoadKg: container.spec.maxLoad / 1000,
      itemCount: container.items.length, boxCount: container.items.reduce((sum, item) => sum + item.count, 0),
      slipSheetCount: container.slipSheets?.length ?? 0,
      usedVolCbm: Number((container.usedVol / 1e9).toFixed(4)),
      interiorVolCbm: Number(((container.interiorVol ?? container.spec.l * container.spec.w * container.spec.h) / 1e9).toFixed(4)),
      ...(container.weightBalance ? { weightBalance: {
        lengthRatio: container.weightBalance.lengthRatio, widthRatio: container.weightBalance.widthRatio,
        innerWeightKg: gramsToKg(container.weightBalance.innerWeight), doorWeightKg: gramsToKg(container.weightBalance.doorWeight),
        leftWeightKg: gramsToKg(container.weightBalance.leftWeight), rightWeightKg: gramsToKg(container.weightBalance.rightWeight), cgMm: container.weightBalance.cg,
      } } : {}),
      skuDistribution: [...distribution.skus].flatMap(([goodId, sku]) => sku.containers.has(index) ? [{ goodId, name: sku.name, count: sku.containers.get(index) }] : []),
      warnings: container.warnings,
    })),
    unplacedCount: distribution.unplacedCount,
    unplaced: [...distribution.skus].flatMap(([goodId, sku]) => sku.reasonDetails.map(({ code, ...rest }) => ({ goodId, name: sku.name, reasonCode: code, ...rest }))),
  };
}

function currentSnapshot(id: string) {
  const { snapshot, revision } = readWorkspaceState(id);
  return normalizeWorkspace(snapshot ?? { ...emptyWorkspace(), updatedAt: revision });
}

function workspaceState(snapshot: WorkspaceSnapshot) {
  return {
    unit: snapshot.unit, dimensionUnit: "mm", weightUnit: "kg", mode: snapshot.mode, goods: snapshot.goods,
    fleet: snapshot.fleet, inactiveFleet: snapshot.inactiveFleet, fleetEnabled: snapshot.fleetEnabled, fleetMaxTotal: snapshot.fleetMaxTotal,
    container: snapshot.container, activeContainer: snapshot.activeContainer, selectedGoodId: snapshot.selectedGoodId,
    planIdx: snapshot.planIdx, shade: snapshot.shade, hudCollapsed: snapshot.hudCollapsed, detailCollapsed: snapshot.detailCollapsed,
    manualCount: snapshot.manual.length, manual: snapshot.manual, manualValidation: snapshot.manualValidation,
    updatedAt: snapshot.updatedAt, result: summarizeResult(snapshot.result),
  };
}

export function currentWorkspaceResource(client?: string) {
  const id = resolveTargetClientId(client);
  return { clientId: id, ...workspaceState(currentSnapshot(id)) };
}

function containerIndex(args: Record<string, unknown>): number | undefined {
  if (args.index !== undefined && args.containerNumber !== undefined) throw new Error("index 与 containerNumber 只能选一个");
  return args.index as number | undefined ?? (args.containerNumber === undefined ? undefined : Number(args.containerNumber) - 1);
}

function optionalGoodFilter(snapshot: WorkspaceSnapshot, args: Record<string, unknown>) {
  if (args.goodId !== undefined && args.name !== undefined) throw new Error("goodId 与 name 只能选一个");
  return args.goodId === undefined && args.name === undefined ? undefined : findGood(snapshot, args.goodId, args.name);
}

function resultContainer(snapshot: WorkspaceSnapshot, args: Record<string, unknown>) {
  const index = containerIndex(args) ?? snapshot.activeContainer;
  const result = snapshot.result;
  const container = result?.containers[index];
  if (!result || !container) throw new Error("柜号超出当前装柜结果");
  return { index, result, container };
}

function placementId(containerIndex: number, item: PackedItem): string {
  const { refId, x, y, z, L, W, H, wedgeFlip, wedgeSlopeReversed, wedgeHeightReversed, wedgeAxis, wedgeHeightAxis } = item;
  return `c${containerIndex}:${refId}:${createHash("sha256").update(JSON.stringify([x, y, z, L, W, H, item.orient,
    wedgeFlip, wedgeSlopeReversed, wedgeHeightReversed, wedgeAxis, wedgeHeightAxis])).digest("base64url")}`;
}

function exportWorkbook(workbook: XLSX.WorkBook, filename: string) {
  const bytes = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
  return { filename, mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", base64: bytes.toString("base64"), sizeBytes: bytes.length };
}

function getTheoryCapacity(snapshot: WorkspaceSnapshot, args: Record<string, unknown>) {
  const { containerType, dimensions, cgap, topGap, strictStackLayers, uniformOrientation } = args as {
    containerType?: string; dimensions?: Partial<FleetDimensions> & Pick<FleetDimensions, "l" | "w" | "h">;
  } & Partial<Pick<ContainerFormState, "cgap" | "topGap" | "strictStackLayers" | "uniformOrientation">>;
  const type = containerType?.trim();
  const option = type ? snapshot.fleet?.find((entry) => entry.type === type) ?? (isStandardContainer(type) ? { type, maxCount: null } : undefined)
    : fleetOptionFromContainer(snapshot.container);
  if (!option && (!dimensions || type !== "CUSTOM")) throw new Error("未找到柜型");
  const size = option && getFleetDimensions(option);
  if (!size && !dimensions) throw new Error("柜型尺寸无效");
  const spec = {
    name: type ?? (dimensions ? "CUSTOM" : snapshot.container.ctype), l: dimensions?.l ?? size!.l, w: dimensions?.w ?? size!.w, h: dimensions?.h ?? size!.h,
    doorW: dimensions ? dimensions.doorW ?? dimensions.w : size!.doorW, doorH: dimensions ? dimensions.doorH ?? dimensions.h : size!.doorH,
    maxLoad: kgToGrams(dimensions?.maxLoad ?? size?.maxLoad ?? snapshot.container.cm),
    topGap: topGap ?? snapshot.container.topGap, strictStackLayers: strictStackLayers ?? snapshot.container.strictStackLayers,
    uniformOrientation: uniformOrientation ?? snapshot.container.uniformOrientation,
  };
  const clearance = num(cgap ?? snapshot.container.cgap);
  if (!validateManualContainerSpec(spec, clearance)) throw new Error("柜型尺寸、柜门或间隙无效");
  const good = optionalGoodFilter(snapshot, args);
  const capacities = (good ? [good] : snapshot.goods).map((entry) => {
    const sku = { goodId: entry.id, name: entry.name };
    try {
      const copy = { ...entry };
      clearDerivedHandlingMarks(copy);
      normalizeHandlingMarks(copy);
      validateGoodsListForCompute([copy]);
      const capacity = theoryCapacity(spec, clearance, copy);
      const wedgePlan = capacity?.unit === "托" && isWedgeGood(copy) ? wedgePalletPlan(copy, spec) : null;
      const planText = wedgePlan ? translate("zh-CN", wedgePlan.paired ? "goods.wedgePalletPaired" : "goods.wedgePalletLoose",
        { boxes: wedgePlan.perPallet, layers: wedgePlan.layers, perLayer: wedgePlan.perLayer }) : palletPlanText(copy);
      const pallet = capacity?.unit === "托" ? { perLayer: capacity.perLayer0, layers: capacity.boxLayers,
        perPallet: copy.perPallet, palletHeightMm: capacity.palletHmm, planText } : undefined;
      return { ...sku, capacity, ...(pallet ? { pallet, palletPlan: pallet } : {}) };
    } catch (error) {
      if (good) throw error;
      return { ...sku, capacity: null, error: error instanceof Error ? error.message : String(error) };
    }
  });
  return { containerType: spec.name, dimensionsMm: [spec.l, spec.w, spec.h], cgap: clearance, capacities };
}

type BatchContext = {
  snapshot?: WorkspaceSnapshot;
  save?: (snapshot: WorkspaceSnapshot, meta: EventMeta) => WorkspaceSnapshot;
  publish: (meta: EventMeta) => void;
  history: ReturnType<typeof historyOperations>;
};

async function executeTool(name: string, args: Record<string, unknown>, id: string, batch?: BatchContext): Promise<object> {
  if (name === "list_history") return { items: listHistorySummaries(id, args.query as string | undefined, args.limit as number | undefined) };
  let cargoInput: CargoDocumentInput = args;
  let extraction: { truncated?: boolean; scannedPdf?: boolean } = {};
  if (name === "read_uploaded_file" || (name === "import_cargo_document" && typeof args.fileId === "string")) {
    const record = getUploadedFile(id, String(args.fileId));
    if (!record) throw new Error("附件不存在或已过期");
    if (record.kind === "image" && name === "import_cargo_document") throw new Error("图片没有可提取的文字，请查看原图");
    const { text, workbook, isScannedPdf, truncated } = await extractUploadedFileContent(record, name === "read_uploaded_file");
    if (name === "read_uploaded_file") {
      const offset = Math.min(args.offset as number | undefined ?? 0, text.length);
      const end = Math.min(offset + (args.limit as number | undefined ?? 12_000), text.length);
      return { fileId: record.fileId, name: record.name, sizeBytes: record.sizeBytes, mimeType: record.mimeType,
        totalChars: text.length, offset, nextOffset: end, hasMore: end < text.length, text: text.slice(offset, end), scannedPdf: isScannedPdf, truncated };
    }
    cargoInput = { content: text, workbook, defaultUnit: args.defaultUnit as CargoDocumentInput["defaultUnit"] };
    extraction = { truncated: truncated ?? false, scannedPdf: isScannedPdf ?? false };
  }
  const snapshot = batch?.snapshot ? normalizeWorkspace(batch.snapshot) : currentSnapshot(id);
  const save = (updated: WorkspaceSnapshot, summary: string, uiCommands: WorkbenchCommand[] = []) => {
    const meta = { sourceTool: name, summary, uiCommands };
    return batch?.save ? batch.save(updated, meta) : writeWorkspace(id, updated, meta, { expectedUpdatedAt: snapshot.updatedAt });
  };
  const publish = (meta: EventMeta) => batch ? batch.publish(meta) : publishWorkspaceCommand(id, meta);
  const history = () => batch?.history ?? historyOperations(id);
  const setGoods = (list: GoodPatch[], mode: "replace" | "append", dryRun = false) => {
    const replacing = mode === "replace";
    if (!replacing && !list.length) throw new Error("追加的货物不能为空");
    const goods = replacing ? [] : [...snapshot.goods];
    if (goods.length + list.length > 200) throw new Error("工作台最多支持 200 种货物");
    let goodsSeq = Math.max(snapshot.goodsSeq, ...snapshot.goods.map((good) => good.id), 0);
    const added = budget(() => list.map((patch) => palletPreview(patchGood(createGoods(++goodsSeq), patch), snapshot)));
    goods.push(...added);
    if (!dryRun) save({ ...snapshot, goods, goodsSeq, manualValidation: null,
      selectedGoodId: replacing || !snapshot.goods.length ? goods[0]?.id ?? null : snapshot.selectedGoodId, ...(replacing ? {
      manual: [], result: null, lastAuto: null, resultSourceSignature: null, resultInputSignature: null, activeContainer: 0, planIdx: 0, calcState: "",
    } : {}) }, replacing ? "替换货物清单" : "追加货物");
    return { goodsCount: goods.length, added: added.map(({ id, name }) => ({ id, name })) };
  };
  switch (name) {
    case "get_workspace_state": return { clientId: id, ...workspaceState(snapshot) };
    case "set_workspace_settings": {
      const { mode, ...settings } = args as Partial<Pick<WorkspaceSnapshot, keyof typeof workspaceSettings>>;
      if (mode === undefined && !Object.keys(settings).length) throw new Error("至少提供一个工作台设置");
      if (settings.selectedGoodId != null) findGood(snapshot, settings.selectedGoodId, undefined);
      const updated = { ...snapshot, ...(mode ? switchPackingMode(snapshot, mode) : {}), ...settings };
      if (mode !== undefined) requireWorkspaceTopGap(updated);
      if (updated.mode !== snapshot.mode) updated.goods = budget(() => updated.goods.map((good) => palletPreview(good, updated)));
      save(updated, "更新工作台设置", updated.mode === snapshot.mode ? [{ type: "workspace_settings", patch: settings }] : []);
      const { unit, shade, hudCollapsed, detailCollapsed, selectedGoodId } = updated;
      return { unit, mode: updated.mode, shade, hudCollapsed, detailCollapsed, selectedGoodId };
    }
    case "set_goods": return setGoods(args.goods as GoodPatch[], args.mode as "replace" | "append");
    case "import_cargo_document": {
      const { goods, ...stats } = parseCargoDocument(cargoInput);
      if (!stats.parsedCount) return { ...stats, ...extraction, applied: false, needsExtraction: true,
        hint: "未能直接从格式中提取尺寸，请提取 name/l/w/h/weight/qty。三角箱和梯形箱另填 shape 与 h2，L型箱另填 shape、l2、h2，再调用 set_goods 写入。" };
      const dryRun = args.dryRun === true;
      const outcome = setGoods(goods, args.mode === "append" ? "append" : "replace", dryRun);
      return { ...stats, ...extraction, ...(dryRun ? { goods } : outcome), applied: !dryRun, needsExtraction: false };
    }
    case "update_good": {
      if (!Object.keys(args.patch as object).length) throw new Error("patch 不能为空");
      const existing = findGood(snapshot, args.id, args.name);
      const good = budget(() => palletPreview(patchGood(existing, args.patch as GoodPatch), snapshot));
      save({ ...snapshot, manualValidation: null, goods: snapshot.goods.map((row) => row.id === good.id ? good : row) }, "更新货物参数");
      return { good };
    }
    case "remove_good": {
      const good = findGood(snapshot, args.id, args.name);
      const goods = snapshot.goods.filter((row) => row.id !== good.id);
      save({ ...snapshot, goods, manualValidation: null, manual: snapshot.manual.filter((row) => row.goodId !== good.id),
        selectedGoodId: snapshot.selectedGoodId === good.id ? goods[0]?.id ?? null : snapshot.selectedGoodId }, "删除货物");
      return { removed: { id: good.id, name: good.name }, goodsCount: goods.length };
    }
    case "configure_fleet": {
      const updated = configureFleetState(snapshot, args);
      updated.goods = budget(() => updated.goods.map((good) => palletPreview(good, updated)));
      if (manualPlanSignature(updated) !== manualPlanSignature(snapshot)) updated.manualValidation = null;
      const { fleet, inactiveFleet, fleetMaxTotal, fleetEnabled, container } = updated;
      const { topGap } = container;
      save(updated, "配置可用柜源");
      const { cgap, strictStackLayers, balanceLength, sameSkuStackOnly, uniformOrientation, packOrder, zonePacking, zoneOverlapMode, zoneOverlapLen, noLooseOnPallet } = container;
      return { fleet, inactiveFleet, fleetMaxTotal, fleetEnabled, cgap, topGap, strictStackLayers, balanceLength, sameSkuStackOnly, uniformOrientation, packOrder, zonePacking, zoneOverlapMode, zoneOverlapLen, noLooseOnPallet,
        keepSkuTogether: !!container.keepSkuTogether, strictGroups: !!container.strictGroups };
    }
    case "run_packing": {
      const { state, job } = prepareAutoPacking(snapshot, (args.lang as Lang | undefined) ?? "zh-CN", args.planIndex as number | undefined);
      const outcome = await runPackingInPool(job);
      const { result } = outcome;
      const planApplied = Boolean(result._plans?.length) && (args.planIndex === undefined || result._planSel === args.planIndex);
      const saved = save(applyAutoPacking(state, outcome), "运行 3D 装柜计算", [{ type: "show_result" }]);
      return { result: summarizeResult(result), resultRevision: saved.updatedAt, planApplied };
    }
    case "select_container": {
      const index = containerIndex(args);
      if (args.viewScope === "all") {
        if (index !== undefined) throw new Error("查看总览时不能指定柜号");
        const containerCount = snapshot.result?.containers.length ?? 0;
        if (!containerCount) throw new Error("当前没有装柜结果");
        const viewScope = containerCount === 1 ? "single" : "all";
        publish({ sourceTool: name, summary: "切换货柜总览", uiCommands: [{ type: "select_container", viewScope }] });
        return { viewScope, effectiveViewScope: viewScope, containerCount };
      }
      if (index === undefined) throw new Error("查看单柜时请指定柜号");
      if (!snapshot.result?.containers[index]) throw new Error("柜号超出当前装柜结果");
      save({ ...snapshot, activeContainer: index }, "切换查看货柜", [{ type: "select_container", index, ...(args.viewScope ? { viewScope: "single" } : {}) }]);
      return { index, containerNumber: index + 1, ...(args.viewScope ? { viewScope: "single" } : {}) };
    }
    case "focus_sku": {
      const good = findGood(snapshot, args.goodId, args.name);
      const index = containerIndex(args) ?? snapshot.result?.containers.findIndex(({ items }) => items.some((item) => item.refId === good.id)) ?? -1;
      if (!snapshot.result?.containers[index]?.items.some((item) => item.refId === good.id)) throw new Error("该货柜未装载此 SKU");
      save({ ...snapshot, activeContainer: index, selectedGoodId: good.id }, "高亮货物", [{ type: "focus_sku", index, goodId: good.id }]);
      return { goodId: good.id, name: good.name, index, containerNumber: index + 1 };
    }
    case "open_panel": {
      const settings = args as Omit<Extract<WorkbenchCommand, { type: "open_panel" }>, "type">;
      if (!Object.keys(settings).length) throw new Error("至少提供一个面板设置");
      if (settings.dockMaximized) settings.dockCollapsed = false;
      publish({ sourceTool: name, summary: "调整工作台面板", uiCommands: [{ type: "open_panel", ...settings }] });
      return settings;
    }
    case "get_theory_capacity": return budget(() => getTheoryCapacity(snapshot, args));
    case "get_container_items": {
      const { index, container } = resultContainer(snapshot, args);
      const membership = sheetMembership(container.slipSheets);
      const slipSheets = (container.slipSheets ?? []).map((sheet) => ({ ...sheet, ...slipSheetLayout(container, sheet) }));
      const filterId = args.name === undefined ? args.goodId : findGood(snapshot, undefined, args.name).id;
      const goodsById = new Map(snapshot.goods.map((entry) => [entry.id, entry]));
      const filtered = container.items.map((item, itemIndex) => ({ item, itemIndex })).filter(({ item }) =>
        filterId === undefined || item.refId === filterId);
      const offset = Math.min((args.offset as number | undefined) ?? 0, filtered.length);
      const nextOffset = Math.min(offset + ((args.limit as number | undefined) ?? 100), filtered.length);
      const items = filtered.slice(offset, nextOffset).map(({ item, itemIndex }) => {
        const { refId, name, x, y, z, L, W, H, count, weight, isPallet, shape, l1, l2, h1, h2, wedgeFlip, wedgeSlopeReversed,
          wedgeHeightReversed, pairId, loadAbove, stackDepth, sideTop, palletL, palletW, palletH } = item;
        const sourceGood = goodsById.get(refId);
        return { itemIndex, placementId: placementId(index, item), refId, name, x, y, z, L, W, H, count, weightKg: gramsToKg(weight), isPallet, shape, l1, l2, h1, h2,
          wedgeFlip, wedgeSlopeReversed, wedgeHeightReversed, pairId, orient: item.orient ?? (isWedgeItem(item) ? wedgeOrientationCode(item) :
            sourceGood && !isPallet ? orientationFromItem(sourceGood, item) : undefined),
          cartonNumber: itemIndex + 1, slipSheetId: membership.get(itemIndex)?.id,
          loadAboveKg: loadAbove === undefined ? undefined : gramsToKg(loadAbove), stackDepth, sideTop, palletL, palletW, palletH,
          ...(args.includeCartons === true && item.wedgePallet ? { wedgePallet: { cartons: item.wedgePallet.cartons } } : {}) };
      });
      return { containerIndex: index, containerNumber: index + 1, resultRevision: snapshot.updatedAt, type: container.spec.name, totalItems: container.items.length,
        filteredItems: filtered.length, offset, nextOffset, hasMore: nextOffset < filtered.length, items, slipSheets };
    }
    case "batch_add_slip_sheets":
    case "edit_slip_sheet": {
      const stale = "装载结果版本或单元已变化，请重新读取 get_container_items 后再编辑";
      const dryRun = isPreview(name, args);
      if ((!dryRun || args.expectedRevision !== undefined) && args.expectedRevision !== snapshot.updatedAt) throw new Error(stale);
      const { index, result, container } = resultContainer(snapshot, args);
      if (result.manual) budget(() => requireCurrentManualResult(snapshot));
      else if (!isPackingResultExportable(snapshot)) throw new Error("请先重新计算当前装柜方案，再添加纸滑托");
      const saveSheets = (updated: PackingResult) => save(
        { ...snapshot, activeContainer: index, ...slipSheetWorkspacePatch(updated, snapshot.manual) },
        name === "batch_add_slip_sheets" ? "整柜批量添加纸滑托" : "编辑纸滑托",
        [{ type: "show_result" }, { type: "select_container", index, viewScope: "single" }]);
      if (name === "batch_add_slip_sheets") {
        const { cartonsPerLayer, layersPerSheet, overhangMm, sides, angleDeg } = { ...DEFAULT_SHEET_BATCH, ...args };
        const rule = { cartonsPerLayer, layersPerSheet, overhangMm, sides, angleDeg };
        const plan = planSlipSheetBatch(result, index, rule);
        const saved = !dryRun && plan.sheets.length ? saveSheets(plan.result) : undefined;
        const existingSheetCount = container.slipSheets?.length ?? 0;
        const addedSheetCount = saved ? plan.sheets.length : 0;
        return {
          containerIndex: index, containerNumber: index + 1, resultRevision: saved?.updatedAt ?? snapshot.updatedAt,
          dryRun, applied: !!saved, ...rule, cartonsPerSheet: cartonsPerLayer * layersPerSheet,
          plannedSheetCount: plan.sheets.length, addedSheetCount, existingSheetCount, slipSheetCount: existingSheetCount + addedSheetCount,
          coveredCartonCount: plan.coveredCartonCount, existingCartonCount: plan.existingCartonCount, skippedUnitCount: plan.skippedUnitCount,
          unassignedCartonCount: plan.unassignedIndices.length, unassignedCartonNumbers: cartonNumbers(plan.unassignedIndices),
          sheets: plan.sheets.map((sheet) => ({ ...sheet, cartonNumbers: cartonNumbers(sheet.itemIndices), ...slipSheetLayout(container, sheet) })),
        };
      }
      const edit = args as SlipSheetEdit;
      const placementIds = args.placementIds as string[] | undefined;
      if (placementIds && edit.action !== "remove") {
        const indices = edit.itemIndices ?? [];
        if (placementIds.length !== indices.length || indices.some((itemIndex, i) => {
          const item = container.items[itemIndex];
          return !item || placementId(index, item) !== placementIds[i];
        })) throw new Error(stale);
      }
      const changed = editSlipSheet(result, index, edit);
      const saved = saveSheets(changed.result);
      const { sheet, sheetId } = changed;
      return { action: edit.action, containerIndex: index, containerNumber: index + 1, resultRevision: saved.updatedAt,
        sheetId, sheet: sheet && { ...sheet, ...slipSheetLayout(container, sheet) },
        slipSheetCount: changed.result.containers[index].slipSheets?.length ?? 0 };
    }
    case "edit_packed_item": {
      const stale = "装载结果版本或单元已变化，请重新读取 get_container_items 后再编辑";
      if (args.expectedRevision !== undefined && args.expectedRevision !== snapshot.updatedAt) throw new Error(stale);
      const { index, result, container } = resultContainer(snapshot, args);
      const itemIndex = args.itemIndex as number;
      const item = container.items[itemIndex];
      if (args.placementId !== undefined && (!item || args.placementId !== placementId(index, item))) throw new Error(stale);
      const rotate = args.action === "rotate";
      if (rotate && !result.manual && item) {
        const good = snapshot.goods.find(({ id }) => id === item.refId);
        if (!good) throw new Error(stale);
        if (good.isPallet && good.palletFace) throw new Error("当前托盘已锁定进叉方向");
        if (good.doNotRoll || good.allowRotate === false) throw new Error("当前货物设置禁止水平旋转");
      }
      const updated = budget(() => {
        if (result.manual) requireCurrentManualResult(snapshot);
        const next = (rotate ? rotateItem : deleteItem)(result, index, itemIndex);
        return { ...snapshot, ...(result.manual ? applyResultEditToManual(snapshot, next, rotate ? Number(item._row) : undefined) : { result: next }) };
      });
      const saved = save({ ...updated, calcState: "" }, "编辑装载单元", [{ type: "show_result" }]);
      return { action: args.action, containerIndex: index, containerNumber: index + 1, itemIndex, resultRevision: saved.updatedAt, result: summarizeResult(saved.result) };
    }
    case "set_manual_plan": {
      const input = args as ManualPlanInput;
      const { state, skippedPallets } = setManualPlan(snapshot, input);
      const validate = input.action !== "clear" && (input.validate ?? state.manual.length > 0);
      const summary = { action: input.action, container: state.container, manualCount: state.manual.length, manual: state.manual, skippedPallets };
      if (validate) {
        const { updated, commands, validation } = budget(() => validateManualPlan(state, "zh-CN"));
        const saved = save(updated, "更新并校验手动摆放", commands);
        return { ...summary, ...validation, resultRevision: saved.updatedAt, result: summarizeResult(validation.result) };
      }
      save(state, "更新手动摆放", [{ type: "clear_manual_validation" }]);
      return summary;
    }
    case "validate_manual_plan": {
      const { updated, commands, validation } = budget(() => validateManualPlan(snapshot, (args.lang as Lang | undefined) ?? "zh-CN"));
      const saved = save(updated, validation.summary, commands);
      return { ...validation, resultRevision: saved.updatedAt, result: summarizeResult(validation.result) };
    }
    case "save_history": {
      const item = history().create({ ...summarizeSnapshot(snapshot, args.title as string | undefined), payload: snapshot });
      publish({ sourceTool: name, summary: "保存历史方案", uiCommands: [{ type: "refresh_history" }] });
      return { item };
    }
    case "restore_history": {
      const record = history().get(String(args.id));
      if (!record || !isWorkspaceSnapshot(record.payload)) throw new Error("历史方案不存在或已损坏");
      const payload = reconcileSnapshotSequences(record.payload);
      save(payload, "恢复历史方案", payload.result ? [{ type: "show_result" }] : []);
      return { id: record.id, title: record.title };
    }
    case "update_history": {
      const { id: itemId, title, pinned } = args as { id: string; title?: string; pinned?: boolean };
      if (title === undefined && pinned === undefined) throw new Error("至少提供 title 或 pinned");
      const item = history().update(itemId, { title, pinned });
      if (!item) throw new Error("历史方案不存在");
      publish({ sourceTool: name, summary: "更新历史方案", uiCommands: [{ type: "refresh_history", updated: item }] });
      return { item };
    }
    case "delete_history": {
      let outcome: { deletedId: string } | { clearedCount: number; deletedIds: string[] };
      if (args.clearUnpinned === true) {
        const deletedIds = history().clear();
        outcome = { clearedCount: deletedIds.length, deletedIds };
      } else if (typeof args.id === "string" && history().remove(args.id)) {
        outcome = { deletedId: args.id };
      } else {
        throw new Error(args.id ? "历史方案不存在" : "请提供 id 或 clearUnpinned: true");
      }
      publish({ sourceTool: name, summary: "删除历史方案", uiCommands: [
        { type: "refresh_history", ...("deletedId" in outcome ? { deletedId: outcome.deletedId } : { clearUnpinned: true, deletedIds: outcome.deletedIds }) },
      ] });
      return outcome;
    }
    case "export_packing_plan": {
      const lang = (args.lang as Lang | undefined) ?? "zh-CN";
      if (args.format === "template_xlsx_base64") {
        const { workbook, filename } = buildTemplateWorkbook(lang);
        return exportWorkbook(workbook, filename);
      }
      if (!snapshot.result) throw new Error("请先生成装柜结果");
      if (snapshot.result.manual) budget(() => requireCurrentManualResult(snapshot));
      else if (!isPackingResultExportable(snapshot)) throw new Error("自动装柜结果已过期或无法核对，请先运行 run_packing 再导出");
      if (args.format !== "xlsx_base64") return buildExportModel(lang, snapshot.result, snapshot.goods);
      return exportWorkbook(buildExcelWorkbook(lang, snapshot.result, snapshot.goods), translate(lang, "results.xlsFile"));
    }
    default: throw new Error("未知工具");
  }
}

type BatchStep = { id?: string; tool: string; arguments?: Record<string, unknown> };
type BatchStepResult = { stepIndex: number; id?: string; tool: string } & (
  { ok: true; result: object } | { ok: false; error: string }
);

function finalBatchCommands(commands: WorkbenchCommand[], snapshot: WorkspaceSnapshot): WorkbenchCommand[] {
  const settings = commands.filter((command) => command.type === "workspace_settings");
  const lastSettings = settings.at(-1);
  type SettingsPatch = NonNullable<typeof lastSettings>["patch"];
  const fields = new Set(settings.flatMap(({ patch }) => Object.keys(patch) as (keyof SettingsPatch)[]));
  const patch = Object.fromEntries([...fields].map((field) => [field, snapshot[field]])) as SettingsPatch;
  return commands.flatMap((command): WorkbenchCommand[] => {
    switch (command.type) {
      case "workspace_settings": return command === lastSettings ? [{ type: "workspace_settings", patch }] : [];
      case "select_container":
        return command.index === undefined || command.index === snapshot.activeContainer ? [command] : [];
      case "focus_sku":
        return command.index === snapshot.activeContainer && command.goodId === snapshot.selectedGoodId ? [command] : [];
      case "show_result": return snapshot.result ? [command] : [];
      case "clear_manual_validation": return snapshot.manualValidation ? [] : [command];
      default: return [command];
    }
  });
}

type BatchOperations = { steps: BatchStep[]; atomic?: boolean; stopOnError?: boolean };
const presentationTools = new Set(["open_panel", "select_container", "focus_sku", "save_history", "update_history", "delete_history"]);

function batchEvent(uiCommands: WorkbenchCommand[]): EventMeta {
  return { sourceTool: "run_batch_operations", summary: "执行工作台批量操作", uiCommands };
}

async function runBatchOperations(id: string, input: BatchOperations) {
  const { steps, atomic = true, stopOnError = true } = input;
  for (const [index, step] of steps.entries()) {
    if (step.arguments?.clientId !== undefined && step.arguments.clientId !== id) {
      throw new Error(`步骤 ${index + 1} 不能访问其他工作台`);
    }
  }
  const baseline = currentSnapshot(id);
  const revision = Math.max(Date.now(), baseline.updatedAt + 1);
  let stagedHistory: ReturnType<typeof stageHistory> | undefined;
  let changed = false;
  let fullSync = false;
  const commands: WorkbenchCommand[] = [];
  const batch: BatchContext & { snapshot: WorkspaceSnapshot } = {
    snapshot: baseline,
    save(snapshot, meta) {
      changed = true;
      fullSync ||= !isViewSelection(meta.uiCommands);
      commands.push(...meta.uiCommands);
      batch.snapshot = { ...snapshot, updatedAt: revision };
      return batch.snapshot;
    },
    publish(meta) { commands.push(...meta.uiCommands); },
    get history() { return stagedHistory ??= stageHistory(id); },
  };
  const presentationOnly = !atomic && steps.every(({ tool, arguments: args }) =>
    presentationTools.has(tool) || (tool === "set_workspace_settings" && args?.mode === undefined) ||
    batchTools.some(({ name, annotations }) => name === tool && annotations.readOnlyHint));
  let latestView: WorkspaceSnapshot = baseline;
  const presentation: BatchContext | undefined = presentationOnly ? {
    save(snapshot, meta) {
      const updatedAt = publishWorkspaceCommand(id, batchEvent(meta.uiCommands), {
        snapshot, expectedUpdatedAt: snapshot.updatedAt, emit: false,
      })!;
      commands.push(...meta.uiCommands);
      latestView = { ...snapshot, updatedAt };
      return latestView;
    },
    publish: batch.publish,
    history: historyOperations(id),
  } : undefined;
  const results: BatchStepResult[] = [];
  for (const [stepIndex, step] of steps.entries()) {
    const definition = batchTools.find(({ name }) => name === step.tool)!;
    const args = { ...step.arguments, clientId: id };
    const info = { stepIndex, id: step.id, tool: step.tool };
    try {
      const error = validate(definition.inputSchema, args, `steps[${stepIndex}].arguments`);
      if (error) throw new Error(error);
      const toolInput = { ...step.arguments };
      delete toolInput.clientId;
      const result = await executeTool(step.tool, toolInput, id, atomic ? batch : presentation);
      results.push({ ...info, ok: true, result });
    } catch (error) {
      results.push({ ...info, ok: false, error: toolError(error) });
      if (stopOnError) break;
    }
  }

  const succeededSteps = results.filter(({ ok }) => ok).length;
  const failedSteps = results.length - succeededSteps;
  const committed = atomic ? failedSteps === 0 : succeededSteps > 0;
  let updatedAt: number | undefined;
  if (atomic && committed) {
    const uiCommands = changed ? finalBatchCommands(commands, batch.snapshot) : commands;
    const meta = { ...batchEvent(uiCommands),
      ...(fullSync && isViewSelection(uiCommands) ? { restoreSnapshot: true } : {}) };
    const commit = { expectedUpdatedAt: baseline.updatedAt, updatedAt: revision, commitHistory: stagedHistory?.commit };
    updatedAt = fullSync ? writeWorkspace(id, batch.snapshot, meta, commit).updatedAt
      : publishWorkspaceCommand(id, meta, { ...commit, snapshot: changed ? batch.snapshot : undefined });
  } else if (!atomic && committed) {
    const latest = readWorkspaceState(id).revision;
    if (latest !== baseline.updatedAt) updatedAt = latest;
    if (presentation) publishWorkspaceCommand(id, batchEvent(finalBatchCommands(commands, latestView)));
  }
  const saves = results.filter((step): step is Extract<BatchStepResult, { ok: true }> & { result: { item: HistorySummary } } =>
    step.ok && step.tool === "save_history");
  if (saves.length) {
    const retained = new Set(listHistoryIds(id));
    for (const step of saves) {
      if (!retained.has(step.result.item.id)) results[step.stepIndex] = { ...step, result: { retained: false } };
    }
  }
  return { totalSteps: steps.length, executedSteps: results.length, succeededSteps, failedSteps, committed, atomic, updatedAt, results };
}

const toolError = (error: unknown) => error instanceof Error ? error.message : "工具执行失败";

function exportReceipt(result: object) {
  if (!("base64" in result)) return result;
  const { filename, mimeType, sizeBytes } = result as ReturnType<typeof exportWorkbook>;
  return { filename, mimeType, sizeBytes, base64InStructuredContent: true };
}

function isPreview(name: string, args?: Record<string, unknown>) {
  return (name === "import_cargo_document" && args?.dryRun === true) || (name === "batch_add_slip_sheets" && args?.dryRun !== false);
}

export async function callMcpTool(name: string, args: unknown, boundClientId?: string) {
  try {
    const definition = mcpTools.find((entry) => entry.name === name);
    if (!definition) throw new Error(`未知工具 ${name}`);
    const schema = name === "batch_pack_scenarios" ? scenarioBatchInput : name === "run_batch_operations" ? batchOperationsInput : definition.inputSchema;
    const error = validate(schema, args);
    if (error) {
      if (name === "run_batch_operations" && validate(batchOperationsExclusion, args)) {
        throw new Error("stopOnError 为 false 时须显式设置 atomic: false");
      }
      throw new Error(error);
    }
    const { clientId: requestedClientId, ...input } = args as Record<string, unknown>;
    if (boundClientId && requestedClientId !== undefined && requestedClientId !== boundClientId) throw new Error("工具不能访问其他工作台");
    const target = boundClientId ?? requestedClientId as string | undefined;
    if (name === "batch_pack_scenarios") {
      const scenarioInput = input as Parameters<typeof runBatchScenarios>[0];
      const apply = scenarioInput.applyBest === true || scenarioInput.applyScenarioId !== undefined;
      const destinationId = apply ? resolveTargetClientId(target) : undefined;
      const sourceId = scenarioUsesWorkspace(scenarioInput, scenarioSchema) ? destinationId ?? resolveTargetClientId(target) : undefined;
      const run = () => {
        const source = sourceId ? currentSnapshot(sourceId) : undefined;
        const target = destinationId ? source ? { snapshot: source, revision: source.updatedAt } : readWorkspaceState(destinationId) : undefined;
        const current = target?.snapshot;
        const destination = destinationId && target ? { clientId: destinationId, revision: target.revision,
          display: current ? { unit: current.unit, shade: current.shade, hudCollapsed: current.hudCollapsed } : undefined } : undefined;
        return runBatchScenarios(scenarioInput, scenarioSchema, source, destination);
      };
      const result = destinationId ? await serializeWorkspaceMutation(destinationId, run) : await run();
      return { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result };
    }
    const id = resolveTargetClientId(target);
    const batch = name === "run_batch_operations" ? input as BatchOperations : undefined;
    const readOnlyBatch = batch?.steps.every(({ tool, arguments: args }) => {
      const step = batchTools.find(({ name }) => name === tool);
      return Boolean(step && (step.annotations.readOnlyHint || isPreview(tool, args)) &&
        !validate(step.inputSchema, args ?? {}));
    });
    const run = () => batch ? runBatchOperations(id, batch) : executeTool(name, input, id);
    const result = await (definition.annotations.readOnlyHint || readOnlyBatch || isPreview(name, input)
      ? run() : serializeWorkspaceMutation(id, run));
    let receipt = result;
    if (name === "export_packing_plan") receipt = exportReceipt(result);
    if ("results" in result && name === "run_batch_operations") {
      const batch = result as Awaited<ReturnType<typeof runBatchOperations>>;
      receipt = { ...batch, results: batch.results.map((step) => step.ok && step.tool === "export_packing_plan"
        ? { ...step, result: exportReceipt(step.result) } : step) };
    }
    return { content: [{ type: "text", text: JSON.stringify(receipt) }], structuredContent: result };
  } catch (error) {
    return { isError: true, content: [{ type: "text", text: toolError(error) }] };
  }
}
