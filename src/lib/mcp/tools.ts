import "server-only";

import { FILE_ID_PATTERN } from "@/lib/ai/file-types";
import { containerSourceSignature, fleetOptionFromContainer, primaryContainerFields, requiresFleetPacking, restoreFleetConfig, validateFleetConfig } from "@/lib/fleetConfig";
import { createGoods, HANDLING_MARK_FIELDS, normalizeHandlingMarks, toggleHandlingMark, validateGoodsListForCompute } from "@/lib/goods";
import { runPackingJob } from "@/lib/packing/engine";
import { buildPackingJob } from "@/lib/packing/job";
import { deriveSkuDistribution } from "@/components/results/skuDistribution";
import { createHistoryRecord, getHistoryRecord, listHistorySummaries } from "@/lib/server/historyDb";
import { extractUploadedFileContent, getUploadedFile } from "@/lib/server/uploadedFiles";
import { summarizeSnapshot } from "@/lib/workspaceSummary";
import type { WorkspaceSnapshot } from "@/lib/persistence";
import type { ContainerFormState, FleetConfig } from "@/lib/store";
import { applySelectedOrientations, ORIENTATION_CODES, reconcileOrientationSelection } from "@/lib/packing/orientation";
import type { Goods, Lang, PackingResult } from "@/lib/packing/types";
import { isWedgeGood, validWedgeHeight } from "@/lib/packing/wedge";
import { MAX_DOCUMENT_CHARS, MAX_SPREADSHEET_BASE64, parseCargoDocument, type CargoDocumentInput } from "./documentParser";
import type { WorkbenchCommand } from "./events";
import { emptyWorkspace } from "./snapshot";
import { array, boolean, choice, integer, nullable, number, object, str, validate } from "./schema";
import { publishWorkspaceCommand, readWorkspace, resolveTargetClientId, writeWorkspace } from "./workspace-bridge";

const clientId = { ...str(64), pattern: "^[a-zA-Z0-9_-]{1,64}$", description: "Codex 必须传入线程指令提供的 clientId。外部工具可省略以使用最近活跃的工作台。" };
const fileId = { ...str(36), pattern: FILE_ID_PATTERN, description: "上传成功返回的 fileId，只能访问当前工作台的附件。" };
const MAX_READ_CHARS = 24_000;
const dim = number(1, 1_000_000);
const weight = number(0, 1_000_000);
const goodFields = {
  name: str(160), l: dim, w: dim, h: dim, weight, qty: { anyOf: [integer(0), choice("")], description: "件数，0 或空字符串表示自动装满" },
  shape: choice("box", "triangle", "trapezoid", "l_shaped"), l2: number(0, 1_000_000), h2: number(0, 1_000_000), allowWedgePair: boolean,
  thisWayUp: boolean, doNotStack: boolean, doNotRoll: boolean, allowRotate: boolean, noSideLay: boolean, noStand: boolean, sideTopOnly: boolean,
  isPallet: boolean, palletL: dim, palletW: dim, palletH: dim, palletWeight: weight, palletMaxLoad: weight,
  palletPerLayer: integer(0), palletLayers: integer(0), perPalletManual: integer(0), palletFace: choice("", "long", "short"),
  maxStack: integer(0), maxLayers: integer(0), maxTopWeight: weight, priority: integer(1, 3), group: { ...str(100), pattern: undefined },
  orientation: choice("auto", ...ORIENTATION_CODES),
  allowedOrientations: { ...array(choice(...ORIENTATION_CODES), 1, 6), description: "允许姿态；提供后同步运输标志并优先于 orientation" },
};
const fleetOption = object({
  type: { ...str(80), description: "20GP、40GP、40HQ、45HQ 或自定义柜源的唯一标识" }, name: str(80),
  maxCount: nullable(integer(1)), cost: number(0, 1_000_000_000),
  dimensions: object({ l: dim, w: dim, h: dim, maxLoad: { ...weight, minimum: 0.001 }, doorW: dim, doorH: dim }, ["l", "w", "h", "maxLoad", "doorW", "doorH"]),
}, ["type"]);
const selectorFields = { id: integer(1), name: str(160) };
const indexFields = { index: integer(0), containerNumber: integer(1) };
const tool = (name: string, description: string, inputSchema: ReturnType<typeof object>, readOnlyHint = false, destructiveHint = false) => ({
  name, description, inputSchema, annotations: { readOnlyHint, destructiveHint, openWorldHint: false },
});

export const mcpTools = [
  tool("get_workspace_state", "读取当前工作台和最近装柜结果摘要。货物和柜源尺寸均为 mm，重量为 kg，装载率为 0–1。", object({ clientId }), true),
  tool("set_goods", "替换或追加货物。尺寸用 mm，重量用 kg。36 三角箱用 triangle，37 梯形箱用 trapezoid，h 和 h2 分别为高端与矮端。38 L型箱用 l_shaped，l2 和 h2 分别为右上角缺口长与缺口高。maxStack 为堆码层数上限（0 为不限）。", object({ clientId, mode: choice("replace", "append"), goods: array(object(goodFields, ["name", "l", "w", "h", "weight", "qty"]), 0, 200) }, ["mode", "goods"]), false, true),
  tool("update_good", "按 id 或唯一名称更新一个货物，patch 字段与 set_goods 一致。", {
    ...object({ clientId, ...selectorFields, patch: object(goodFields) }, ["patch"]), oneOf: [{ required: ["id"], type: "object" }, { required: ["name"], type: "object" }],
  }, false, true),
  tool("remove_good", "按 id 或唯一名称删除一个货物。", {
    ...object({ clientId, ...selectorFields }), oneOf: [{ required: ["id"], type: "object" }, { required: ["name"], type: "object" }],
  }, false, true),
  tool("configure_fleet", "配置可用柜源、库存、成本、总开柜上限和装柜选项。尺寸和箱间隙用 mm，限重用 kg。自定义柜源必须提供 dimensions。", object({
    clientId, fleet: array(fleetOption, 1, 100), fleetMaxTotal: nullable(integer(1)), cgap: number(0, 100_000),
    balanceLength: boolean, sameSkuStackOnly: boolean, uniformOrientation: boolean, packOrder: choice("bottom", "inside", "door", "side"),
  })),
  tool("run_packing", "对当前货物与柜源运行真实装柜引擎，更新 3D 与结果区，返回装载率、载重、SKU 分布与未装载原因。", object({ clientId, lang: choice("zh-CN", "en", "ja") })),
  tool("select_container", "切换当前查看货柜。index 从 0 开始，containerNumber 从 1 开始。", {
    ...object({ clientId, ...indexFields }), oneOf: [{ required: ["index"], type: "object" }, { required: ["containerNumber"], type: "object" }],
  }),
  tool("focus_sku", "按 goodId 或唯一名称高亮 SKU。未指定柜号时选择装有该 SKU 的第一个货柜。", {
    ...object({ clientId, goodId: integer(1), name: str(160), ...indexFields }), oneOf: [{ required: ["goodId"], type: "object" }, { required: ["name"], type: "object" }],
  }),
  tool("open_panel", "切换结果区的汇总、明细或未装载标签，控制左侧货物栏和底部结果区展开状态。", object({ clientId, dockTab: choice("summary", "detail", "unplaced"), dockCollapsed: boolean, leftCollapsed: boolean })),
  tool("list_history", "列出当前工作台的 SQLite 历史方案。", object({ clientId, query: str(120), limit: integer(1, 100) }), true),
  tool("save_history", "保存当前工作台为一条历史方案。", object({ clientId, title: str(120) })),
  tool("restore_history", "按历史方案 ID 恢复整个工作台。", object({ clientId, id: str(64) }, ["id"]), false, true),
  tool("import_cargo_document", "通过 fileId 直接解析并导入已上传的整本 Excel、PDF、DOCX、CSV、TSV、JSON、Markdown 或文本。缺省替换清单，dryRun 可预览；没有有效尺寸时不写入。", {
    ...object({ clientId, fileId, mode: { ...choice("replace", "append"), default: "replace" }, content: str(MAX_DOCUMENT_CHARS),
      spreadsheetBase64: { ...str(MAX_SPREADSHEET_BASE64), description: "XLSX、XLS 或 CSV 文件的标准 Base64 编码，解码后最多 6 MiB。与 content 同时提供时优先读取文件。" },
      filename: str(255), defaultUnit: { ...choice("mm", "cm", "m"), default: "mm" }, dryRun: boolean }),
    anyOf: [{ type: "object", required: ["fileId"] }, { type: "object", required: ["content"] }, { type: "object", required: ["spreadsheetBase64"] }],
  }, false, true),
  tool("read_uploaded_file", "分页读取服务端附件提取的文本。offset 从 0 开始，下一页使用返回的 nextOffset。PDF 最多提取前 20 页，扫描 PDF 请查看页图。", object({
    clientId, fileId, offset: integer(0, Number.MAX_SAFE_INTEGER), limit: integer(1, MAX_READ_CHARS),
  }, ["fileId"]), true),
];

function summarizeResult(result: PackingResult | null) {
  if (!result) return null;
  const distribution = deriveSkuDistribution(result);
  return {
    containerCount: result.containers.length, fleetPlan: result.fleetPlan, fleetCost: result.fleetCost,
    budgetExhausted: Boolean(result.budgetExhausted || result.fleetBudgetExhausted), autoFilled: result.autoFilled, warnings: result.warnings,
    containers: result.containers.map((container, index) => ({
      index, containerNumber: index + 1, type: container.spec.name,
      dimensionsMm: [container.spec.l, container.spec.w, container.spec.h], loadRate: container.loadRate,
      usedWeightKg: container.usedWeight / 1000, maxLoadKg: container.spec.maxLoad / 1000,
      skuDistribution: [...distribution.skus].flatMap(([goodId, sku]) => sku.containers.has(index) ? [{ goodId, name: sku.name, count: sku.containers.get(index) }] : []),
      warnings: container.warnings,
    })),
    unplacedCount: distribution.unplacedCount,
    unplaced: [...distribution.skus].flatMap(([goodId, sku]) => sku.reasonDetails.map(({ code, ...rest }) => ({ goodId, name: sku.name, reasonCode: code, ...rest }))),
  };
}

function currentSnapshot(id: string): WorkspaceSnapshot {
  const saved = readWorkspace(id) ?? emptyWorkspace();
  return { ...saved, ...restoreFleetConfig(saved.container, saved) };
}

function workspaceState(snapshot: WorkspaceSnapshot) {
  return {
    unit: snapshot.unit, dimensionUnit: "mm", weightUnit: "kg", mode: snapshot.mode, goods: snapshot.goods,
    fleet: snapshot.fleet, fleetEnabled: snapshot.fleetEnabled, fleetMaxTotal: snapshot.fleetMaxTotal,
    container: snapshot.container, activeContainer: snapshot.activeContainer, selectedGoodId: snapshot.selectedGoodId,
    updatedAt: snapshot.updatedAt, result: summarizeResult(snapshot.result),
  };
}

export function currentWorkspaceResource(client?: string) {
  const id = resolveTargetClientId(client);
  return { clientId: id, ...workspaceState(currentSnapshot(id)) };
}

type GoodPatch = Partial<Goods> & { maxStack?: number };
function patchGood(good: Goods, patch: GoodPatch): Goods {
  const { maxStack, allowedOrientations, ...fields } = patch;
  if (maxStack !== undefined && fields.maxLayers !== undefined) throw new Error("maxStack 与 maxLayers 只能选一个");
  const changed = { ...good, ...fields };
  if (fields.orientation !== undefined || allowedOrientations) delete changed.allowedOrientations;
  if (changed.shape !== "l_shaped") delete changed.l2;
  if ((good.shape === "l_shaped") !== (changed.shape === "l_shaped") && fields.h2 === undefined) delete changed.h2;
  if (!isWedgeGood(changed)) {
    delete changed.shape;
    delete changed.h2;
    delete changed.allowWedgePair;
  } else if (!validWedgeHeight(changed)) {
    throw new Error(`货物「${changed.name}」的${changed.shape === "l_shaped" ? "缺口长或缺口高" : "矮端高度"}无效`);
  }
  if (fields.name !== undefined) changed.name = fields.name.trim();
  for (const mark of HANDLING_MARK_FIELDS) if (fields[mark] !== undefined) toggleHandlingMark(changed, mark, fields[mark], false);
  if (allowedOrientations) applySelectedOrientations(changed, allowedOrientations);
  else if (fields.orientation === undefined && HANDLING_MARK_FIELDS.some((mark) => mark !== "doNotStack" && fields[mark] !== undefined)) {
    reconcileOrientationSelection(changed);
  }
  if (maxStack !== undefined) changed.maxLayers = maxStack;
  if (fields.perPalletManual === undefined && (fields.palletPerLayer !== undefined || fields.palletLayers !== undefined)) changed.perPalletManual = 0;
  return normalizeHandlingMarks(changed);
}

function findGood(snapshot: WorkspaceSnapshot, id: unknown, name: unknown): Goods {
  const matches = snapshot.goods.filter((good) => id !== undefined ? good.id === id : good.name === String(name).trim());
  if (!matches.length) throw new Error("未找到该货物");
  if (matches.length !== 1) throw new Error("货物名称重复，请使用 ID");
  return matches[0];
}

function containerIndex(args: Record<string, unknown>): number | undefined {
  if (args.index !== undefined && args.containerNumber !== undefined) throw new Error("index 与 containerNumber 只能选一个");
  return args.index as number | undefined ?? (args.containerNumber === undefined ? undefined : Number(args.containerNumber) - 1);
}

async function executeTool(name: string, args: Record<string, unknown>, id: string): Promise<object> {
  if (name === "list_history") return { items: listHistorySummaries(id, args.query as string | undefined, args.limit as number | undefined) };
  let cargoInput: CargoDocumentInput = args;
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
  }
  const snapshot = currentSnapshot(id);
  const save = (updated: WorkspaceSnapshot, summary: string, uiCommands: WorkbenchCommand[] = []) =>
    writeWorkspace(id, updated, { sourceTool: name, summary, uiCommands });
  const setGoods = (list: GoodPatch[], mode: "replace" | "append") => {
    const replacing = mode === "replace";
    if (!replacing && !list.length) throw new Error("追加的货物不能为空");
    const goods = replacing ? [] : [...snapshot.goods];
    let goodsSeq = Math.max(snapshot.goodsSeq, ...snapshot.goods.map((good) => good.id), 0);
    const added = list.map((patch) => patchGood(createGoods(++goodsSeq), patch));
    validateGoodsListForCompute(added);
    goods.push(...added);
    if (goods.length > 200) throw new Error("工作台最多支持 200 种货物");
    save({ ...snapshot, goods, goodsSeq, ...(replacing ? {
      selectedGoodId: goods[0]?.id ?? null, manual: [], result: null, lastAuto: null, resultSourceSignature: null, activeContainer: 0, calcState: "",
    } : {}) }, replacing ? "替换货物清单" : "追加货物");
    return { goodsCount: goods.length, added: added.map(({ id, name }) => ({ id, name })) };
  };
  switch (name) {
    case "get_workspace_state": return { clientId: id, ...workspaceState(snapshot) };
    case "set_goods": return setGoods(args.goods as GoodPatch[], args.mode as "replace" | "append");
    case "import_cargo_document": {
      const { goods, ...stats } = parseCargoDocument(cargoInput);
      if (!stats.parsedCount) return { ...stats, applied: false, needsExtraction: true,
        hint: "未能直接从格式中提取尺寸，请提取 name/l/w/h/weight/qty。三角箱和梯形箱另填 shape 与 h2，L型箱另填 shape、l2、h2，再调用 set_goods 写入。" };
      if (args.dryRun === true) return { ...stats, goods, applied: false, needsExtraction: false };
      return { ...stats, ...setGoods(goods, args.mode === "append" ? "append" : "replace"), applied: true, needsExtraction: false };
    }
    case "update_good": {
      if (!Object.keys(args.patch as object).length) throw new Error("patch 不能为空");
      const existing = findGood(snapshot, args.id, args.name);
      const good = patchGood(existing, args.patch as GoodPatch);
      validateGoodsListForCompute([good]);
      save({ ...snapshot, goods: snapshot.goods.map((row) => row.id === good.id ? good : row) }, "更新货物参数");
      return { good };
    }
    case "remove_good": {
      const good = findGood(snapshot, args.id, args.name);
      const goods = snapshot.goods.filter((row) => row.id !== good.id);
      save({ ...snapshot, goods, manual: snapshot.manual.filter((row) => row.goodId !== good.id),
        selectedGoodId: snapshot.selectedGoodId === good.id ? goods[0]?.id ?? null : snapshot.selectedGoodId }, "删除货物");
      return { removed: { id: good.id, name: good.name }, goodsCount: goods.length };
    }
    case "configure_fleet": {
      const { fleet: inputs, fleetMaxTotal: maxTotal, cgap, balanceLength, sameSkuStackOnly, uniformOrientation, packOrder } = args as {
        fleet?: Array<Omit<FleetConfig, "maxCount"> & { maxCount?: number | null }>;
        fleetMaxTotal?: number | null;
      } & Partial<Pick<ContainerFormState, "cgap" | "balanceLength" | "sameSkuStackOnly" | "uniformOrientation" | "packOrder">>;
      const fleet = inputs?.map((option) => ({ ...option, type: option.type.trim(), name: option.name?.trim(), maxCount: option.maxCount ?? null })) ?? snapshot.fleet!;
      const fleetMaxTotal = maxTotal === undefined ? snapshot.fleetMaxTotal ?? null : maxTotal;
      const container = { ...snapshot.container, ...primaryContainerFields(fleet), cgap: cgap ?? snapshot.container.cgap,
        balanceLength: balanceLength ?? snapshot.container.balanceLength, sameSkuStackOnly: sameSkuStackOnly ?? snapshot.container.sameSkuStackOnly,
        uniformOrientation: uniformOrientation ?? snapshot.container.uniformOrientation, packOrder: packOrder ?? snapshot.container.packOrder,
        singleContainer: fleetMaxTotal === 1 };
      if (!validateFleetConfig(fleet, fleetMaxTotal, container.cgap)) throw new Error("柜源无效，请核对唯一名称、尺寸、柜门、库存与箱间隙");
      const fleetEnabled = requiresFleetPacking(fleet, fleetMaxTotal);
      const inactiveFleet = snapshot.inactiveFleet?.filter((option) => !fleet.some((active) => active.type === option.type)) ?? [];
      // The auto fleet can be edited without replacing the source of an open manual plan.
      const savedContainer = snapshot.mode === "manual"
        ? { ...container, ...primaryContainerFields([fleetOptionFromContainer(snapshot.container)]) } : container;
      save({ ...snapshot, container: savedContainer, fleet, inactiveFleet, fleetMaxTotal, fleetEnabled }, "配置可用柜源");
      return { fleet, fleetMaxTotal, fleetEnabled, cgap: container.cgap };
    }
    case "run_packing": {
      if (!snapshot.goods.length) throw new Error("请先录入货物");
      validateGoodsListForCompute(snapshot.goods);
      const state = { ...snapshot, mode: "auto" as const, fleet: snapshot.fleet!, fleetEnabled: snapshot.fleetEnabled!, fleetMaxTotal: snapshot.fleetMaxTotal ?? null,
        manualSource: snapshot.mode === "manual" ? fleetOptionFromContainer(snapshot.container) : snapshot.manualSource,
        container: { ...snapshot.container, ...primaryContainerFields(snapshot.fleet!) } };
      const job = buildPackingJob(state, (args.lang as Lang | undefined) ?? "zh-CN");
      if (!job) throw new Error("请先配置有效柜源");
      const { result, goods } = runPackingJob(job);
      save({ ...state, goods, result, lastAuto: result, resultSourceSignature: containerSourceSignature(state), activeContainer: 0,
        detailCollapsed: result.containers.some(({ items }) => items.length > 20), calcState: "" }, "运行 3D 装柜计算", [{ type: "show_result" }]);
      return { result: summarizeResult(result) };
    }
    case "select_container": {
      const index = containerIndex(args)!;
      if (!snapshot.result?.containers[index]) throw new Error("柜号超出当前装柜结果");
      save({ ...snapshot, activeContainer: index }, "切换查看货柜", [{ type: "select_container", index }]);
      return { index, containerNumber: index + 1 };
    }
    case "focus_sku": {
      const good = findGood(snapshot, args.goodId, args.name);
      const index = containerIndex(args) ?? snapshot.result?.containers.findIndex(({ items }) => items.some((item) => item.refId === good.id)) ?? -1;
      if (!snapshot.result?.containers[index]?.items.some((item) => item.refId === good.id)) throw new Error("该货柜未装载此 SKU");
      save({ ...snapshot, activeContainer: index, selectedGoodId: good.id }, "高亮货物", [{ type: "focus_sku", index, goodId: good.id }]);
      return { goodId: good.id, name: good.name, index, containerNumber: index + 1 };
    }
    case "open_panel": {
      const { dockTab, dockCollapsed, leftCollapsed } = args as Omit<Extract<WorkbenchCommand, { type: "open_panel" }>, "type">;
      if (dockTab === undefined && dockCollapsed === undefined && leftCollapsed === undefined) throw new Error("至少提供一个面板设置");
      save(snapshot, "调整工作台面板", [{ type: "open_panel", dockTab, dockCollapsed, leftCollapsed }]);
      return { dockTab, dockCollapsed, leftCollapsed };
    }
    case "save_history": {
      const item = createHistoryRecord({ clientId: id, ...summarizeSnapshot(snapshot, args.title as string | undefined), payload: snapshot });
      publishWorkspaceCommand(id, { sourceTool: name, summary: "保存历史方案", uiCommands: [{ type: "refresh_history" }] });
      return { item };
    }
    case "restore_history": {
      const record = getHistoryRecord(id, String(args.id));
      const payload = record?.payload as WorkspaceSnapshot | undefined;
      if (!record || payload?.v !== 1 || !payload.container || !Array.isArray(payload.goods)) throw new Error("历史方案不存在或已损坏");
      save(payload, "恢复历史方案", payload.result ? [{ type: "show_result" }] : []);
      return { id: record.id, title: record.title };
    }
    default: throw new Error("未知工具");
  }
}

export async function callMcpTool(name: string, args: unknown, boundClientId?: string) {
  try {
    const definition = mcpTools.find((entry) => entry.name === name);
    if (!definition) throw new Error(`未知工具 ${name}`);
    const error = validate(definition.inputSchema, args);
    if (error) throw new Error(error);
    const input = args as Record<string, unknown>;
    if (boundClientId && input.clientId !== undefined && input.clientId !== boundClientId) throw new Error("工具不能访问其他工作台");
    const id = resolveTargetClientId(boundClientId ?? input.clientId as string | undefined);
    const result = await executeTool(name, input, id);
    return { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result };
  } catch (error) {
    return { isError: true, content: [{ type: "text", text: error instanceof Error ? error.message : "工具执行失败" }] };
  }
}
