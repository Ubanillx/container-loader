import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";
import { GET as openEvents } from "@/app/api/mcp/events/route";
import { GET as getWorkspaceRoute, PUT as putWorkspaceRoute } from "@/app/api/workspace/route";
import { GET as getHistoryRoute, POST as postHistoryRoute } from "@/app/api/history/route";
import { GET as getHistoryItemRoute } from "@/app/api/history/[id]/route";
import { useLayoutStore } from "@/lib/layoutStore";
import { getManualValidationSnapshot, shouldValidateManualOnMount } from "@/lib/manual";
import { useHistoryStore } from "@/lib/historyStore";
import { createGoods } from "@/lib/goods";
import type { WorkspaceEvent } from "@/lib/mcp/events";
import { callMcpTool } from "@/lib/mcp/tools";
import { getWorkspaceReplay, readWorkspace, subscribeWorkspaceEvents, writeWorkspace } from "@/lib/mcp/workspace-bridge";
import { applyRemoteWorkspaceSync, buildWorkspaceSnapshot, flushWorkspaceNow, loadHistoryList, restoreHistoryItem, saveCurrentToHistory, useWorkspacePersistence } from "@/lib/persistence";
import { closeHistoryDb, createHistoryRecord, getWorkspaceSession, saveWorkspaceSession, type HistorySummary } from "@/lib/server/historyDb";
import { useAppStore } from "@/lib/store";
import { buildPackingJob } from "@/lib/packing/job";
import { buildItems } from "@/lib/packing/engine";
import { syncAllPalletGoods, syncPalletGood } from "@/lib/goodsReducer";
import { checkPackingTime, getPackingDeadline, setPackingDeadline, withPackingBudget } from "@/lib/packing/validate";

const effects = vi.hoisted(() => ({ collect: null as Array<() => void | (() => void)> | null }));
vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  const capture = (hook: typeof react.useEffect): typeof react.useEffect => (effect, dependencies) => {
    if (effects.collect) effects.collect.push(effect);
    else hook(effect, dependencies);
  };
  return { ...react, useEffect: capture(react.useEffect), useLayoutEffect: capture(react.useLayoutEffect),
    useState: (initial: unknown) => effects.collect ? [initial, vi.fn()] : react.useState(initial) };
});

const directory = mkdtempSync(path.join(tmpdir(), "container-loader-full-mcp-"));
const box = { name: "Box", l: 300, w: 200, h: 150, weight: 1.5, qty: 2 };
const lShape = { name: "L carton", l: 1000, l2: 500, w: 800, h: 1000, h2: 500, shape: "l_shaped", weight: 10, qty: 2 };
const size = { l: 1400, w: 1400, h: 1500, maxLoad: 2000, doorW: 1400, doorH: 1500 };
const custom = { type: "CUSTOM", ...size };
const row = { name: "Box", x: 0, y: 0, z: 0 };
const client = (clientId: string) => (tool: string, args: object = {}) => callMcpTool(tool, { clientId, ...args });
const failed = { isError: true };

async function eventStream(clientId: string) {
  const since = readWorkspace(clientId)?.updatedAt ?? 0;
  const response = openEvents(new NextRequest(`http://127.0.0.1/api/mcp/events?clientId=${clientId}&since=${since}`));
  const reader = response.body!.getReader();
  expect(new TextDecoder().decode((await reader.read()).value)).toContain("connected");
  return {
    async next(): Promise<WorkspaceEvent> {
      const frame = new TextDecoder().decode((await reader.read()).value);
      return JSON.parse(frame.split("\n").find((line) => line.startsWith("data: "))!.slice(6));
    },
    close: () => reader.cancel(),
  };
}

beforeAll(() => vi.stubEnv("HISTORY_DB_PATH", path.join(directory, "workbench.db")));
afterAll(() => {
  closeHistoryDb();
  vi.unstubAllEnvs();
  rmSync(directory, { recursive: true, force: true });
});

describe("MCP workbench parity", () => {
  it("shares one slip sheet across two layers, preserves its members through edits and exports the actual layout", async () => {
    const id = "manual-slip-sheet";
    const tool = client(id);
    const goods = [{ ...box, l: 1380, w: 670, h: 650, qty: 7 }];
    await tool("set_goods", { mode: "replace", goods });
    const rows = [row, ...Array.from({ length: 6 }, (_, i) => ({
      name: box.name, x: 1600, y: i % 3 * 670, z: Math.floor(i / 3) * 650, orient: "LWH",
    }))];
    expect(await tool("set_manual_plan", { action: "set", rows })).toMatchObject({ structuredContent: { valid: true } });
    const query = async () => (await tool("get_container_items")).structuredContent as {
      resultRevision: number; items: { itemIndex: number; placementId: string; slipSheetId?: number }[];
    };
    const before = await query();
    const create = { action: "create", containerNumber: 1, expectedRevision: before.resultRevision,
      itemIndices: [1, 2, 3, 4, 5, 6], placementIds: before.items.slice(1).map((entry) => entry.placementId) };
    for (const invalid of [{ placementIds: create.placementIds.slice(1) }, { placementIds: [...create.placementIds].reverse() },
      { containerNumber: 2 }, { index: 0 }, { overhangMm: 0 }, { sides: ["door", "door"] }, { sides: [] }]) {
      expect(await tool("edit_slip_sheet", { ...create, ...invalid })).toMatchObject(failed);
    }
    const sheet = { id: 1, itemIndices: create.itemIndices, sides: ["door", "yMax"], overhangMm: 180, angleDeg: 10,
      group: { x: 1600, y: 0, z: 0, L: 1380, W: 2010, H: 1300 }, blank: { L: 1560, W: 2190 } };
    expect(await tool("edit_slip_sheet", create)).toMatchObject({ structuredContent: { sheet, slipSheetCount: 1 } });
    expect(await tool("edit_slip_sheet", create)).toMatchObject({ isError: true, content: [{ text: expect.stringContaining("get_container_items") }] });
    const saved = await query();
    expect(saved.items.map((item) => item.slipSheetId)).toEqual([undefined, 1, 1, 1, 1, 1, 1]);
    expect(await tool("get_container_items", { limit: 1 })).toMatchObject({ structuredContent: { slipSheets: [sheet] } });
    expect(await tool("get_workspace_state")).toMatchObject({ structuredContent: { result: { containers: [{ slipSheetCount: 1, boxCount: 7 }] } } });
    expect(await tool("export_packing_plan")).toMatchObject({ structuredContent: { slipSheets: [sheet], totals: { boxCount: 7, usedWeightKg: 10.5 } } });
    const exported = (await tool("export_packing_plan", { format: "xlsx_base64", lang: "en" })).structuredContent as { base64: string };
    const workbook = XLSX.read(Buffer.from(exported.base64, "base64"));
    const data = XLSX.utils.sheet_to_json(workbook.Sheets["Slip Sheets"], { header: 1 });
    expect(data[1]).toEqual([1, 1, 6, "1380×2010×1300", "1560×2190", 180, "Door · Right", "2–7", 10]);
    expect(workbook.Sheets["Loading Details"].M3.v).toBe("Sheet #1");
    const details = XLSX.utils.sheet_to_json(workbook.Sheets["Loading Details"], { header: 1 }) as unknown[][];
    expect(details.slice(1).map((row) => row.at(-1))).toEqual([1, 2, 3, 4, 5, 6, 7]);
    const history = (await tool("save_history")).structuredContent as { item: { id: string } };
    await tool("validate_manual_plan");
    expect(await query()).toMatchObject({ slipSheets: [sheet] });
    await tool("set_manual_plan", { action: "remove", rowNumber: 1 });
    expect(await query()).toMatchObject({ slipSheets: [{ id: 1, itemIndices: [0, 1, 2, 3, 4, 5] }] });
    await tool("edit_packed_item", { action: "delete", itemIndex: 5 });
    const shorter = await query();
    expect(shorter).toMatchObject({ slipSheets: [{ id: 1, itemIndices: [0, 1, 2, 3, 4] }] });
    expect(await tool("edit_slip_sheet", { action: "update", index: 0, sheetId: 1, expectedRevision: shorter.resultRevision,
      itemIndices: [0, 1], sides: ["yMin"], overhangMm: 200 })).toMatchObject({ structuredContent: {
      sheet: { id: 1, itemIndices: [0, 1], sides: ["yMin"], overhangMm: 200,
        blank: { x: 1600, y: -200, z: 0, L: 1380, W: 1540 } },
    } });
    const remove = { action: "remove", sheetId: 1, index: 0, expectedRevision: (await query()).resultRevision };
    expect(await tool("edit_slip_sheet", remove)).toMatchObject({ structuredContent: { sheet: null, slipSheetCount: 0 } });
    expect((await query()).items).toHaveLength(5);
    await tool("restore_history", { id: history.item.id });
    expect(await query()).toMatchObject({ slipSheets: [sheet] });
  });

  it("previews, atomically applies and restores a container batch with the original placements and folded dimensions", async () => {
    const id = "batch-slip-sheets";
    const tool = client(id);
    const name = "batch_add_slip_sheets";
    const rows = Array.from({ length: 13 }, (_, i) => ({ ...row, orient: "LWH", x: i === 12 ? 3000 : (i % 2) * 1380,
      y: Math.floor(i / 2) % 3 * 670, z: i >= 6 && i < 12 ? 650 : 0 }));
    await tool("set_goods", { mode: "replace", goods: [{ ...box, l: 1380, w: 670, h: 650, qty: rows.length }] });
    expect(await tool("set_manual_plan", { action: "set", rows })).toMatchObject({ structuredContent: { valid: true } });
    const before = readWorkspace(id)!;
    const expectedRevision = before.updatedAt;
    const preview = await tool(name, { containerNumber: 1 });
    const sheets = [
      { id: 1, itemIndices: [0, 2, 4, 6, 8, 10], group: { x: 0, W: 2010, H: 1300 }, blank: { L: 1560, W: 2190 } },
      { id: 2, itemIndices: [1, 3, 5, 7, 9, 11], group: { x: 1380, W: 2010, H: 1300 }, blank: { L: 1560, W: 2190 } },
    ];
    expect(preview).toMatchObject({ structuredContent: { dryRun: true, applied: false, resultRevision: expectedRevision,
      cartonsPerLayer: 3, layersPerSheet: 2, cartonsPerSheet: 6, sides: ["door", "yMax"], overhangMm: 180, angleDeg: 10,
      plannedSheetCount: 2, addedSheetCount: 0, slipSheetCount: 0, coveredCartonCount: 12, unassignedCartonCount: 1,
      unassignedCartonNumbers: "13", sheets } });
    expect(readWorkspace(id)).toEqual(before);
    for (const invalid of [{}, { index: 0, containerNumber: 1 }, { index: 1 }, { index: 0, dryRun: false },
      { index: 0, angleDeg: -1 }, { index: 0, angleDeg: 91 }, { index: 0, overhangMm: 0 }, { index: 0, sides: ["door", "door"] },
      { index: 0, cartonsPerLayer: 0 }, { index: 0, layersPerSheet: 1.5 }, { index: 0, expectedRevision: 1 }]) {
      expect(await tool(name, invalid)).toMatchObject(failed);
    }
    const apply = { index: 0, dryRun: false, expectedRevision };
    expect(await tool("run_batch_operations", { steps: [{ tool: name, arguments: apply },
      { tool: "edit_packed_item", arguments: { action: "delete", itemIndex: 99 } }] }))
      .toMatchObject({ structuredContent: { committed: false, succeededSteps: 1 } });
    expect(readWorkspace(id)).toEqual(before);
    const committed = await tool(name, apply);
    expect(committed).toMatchObject({ structuredContent: { dryRun: false, applied: true, addedSheetCount: 2, slipSheetCount: 2, sheets } });
    expect(await tool(name, apply)).toMatchObject(failed);
    const saved = readWorkspace(id)!;
    expect(saved.manual.map((entry) => entry.slipSheet?.id)).toEqual([1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 2, undefined]);
    expect(saved.result!.containers[0].items).toEqual(before.result!.containers[0].items);
    expect(await tool(name, { ...apply, expectedRevision: saved.updatedAt })).toMatchObject({ structuredContent: {
      applied: false, existingSheetCount: 2, existingCartonCount: 12, plannedSheetCount: 0, addedSheetCount: 0, resultRevision: saved.updatedAt,
    } });
    expect(readWorkspace(id)).toEqual(saved);
    const extra = { ...apply, expectedRevision: saved.updatedAt, cartonsPerLayer: 1, layersPerSheet: 1, sides: ["inner"], angleDeg: 0, overhangMm: 150 };
    expect(await tool(name, extra)).toMatchObject({ structuredContent: { addedSheetCount: 1, slipSheetCount: 3, unassignedCartonCount: 0,
      sheets: [{ id: 3, itemIndices: [12], angleDeg: 0, projectionMm: 0, riseMm: 150 }] } });
    await tool("validate_manual_plan");
    expect(await tool("get_container_items")).toMatchObject({ structuredContent: { slipSheets: [...sheets, { id: 3, angleDeg: 0 }] } });
    const history = (await tool("save_history")).structuredContent as { item: { id: string } };
    const edit = { index: 0, sheetId: 1, expectedRevision: readWorkspace(id)!.updatedAt, angleDeg: 90 };
    expect(await tool("edit_slip_sheet", { ...edit, action: "remove" })).toMatchObject(failed);
    expect(await tool("edit_slip_sheet", { ...edit, action: "update" })).toMatchObject({ structuredContent: {
      sheet: { angleDeg: 90, projectionMm: 180, riseMm: 0, itemIndices: sheets[0].itemIndices },
    } });
    await tool("restore_history", { id: history.item.id });
    expect(await tool("export_packing_plan")).toMatchObject({ structuredContent: {
      slipSheets: [{ ...sheets[0], angleDeg: 10 }, { ...sheets[1], angleDeg: 10 }, { id: 3, angleDeg: 0 }], totals: { boxCount: 13 },
    } });
  });

  it("checks actual auto-packed cartons and carries sheets into manual placement without assigning new items by index", async () => {
    const tool = client("auto-slip-sheet");
    await tool("set_goods", { mode: "replace", goods: [{ ...box, qty: 4 }] });
    await tool("run_packing");
    const query = async () => (await tool("get_container_items")).structuredContent as { resultRevision: number };
    const create = { action: "create", index: 0, expectedRevision: (await query()).resultRevision, itemIndices: [0, 1] };
    expect(await tool("edit_slip_sheet", create)).toHaveProperty("structuredContent");
    const revision = (await query()).resultRevision;
    expect(await tool("edit_slip_sheet", { ...create, expectedRevision: revision })).toMatchObject(failed);
    expect(await tool("run_batch_operations", { steps: [
      { tool: "edit_slip_sheet", arguments: { ...create, itemIndices: [2, 3], expectedRevision: revision } },
      { tool: "edit_packed_item", arguments: { action: "delete", itemIndex: 99 } },
    ] })).toMatchObject({ structuredContent: { committed: false, succeededSteps: 1 } });
    expect(await query()).toMatchObject({ resultRevision: revision, slipSheets: [{ id: 1, itemIndices: [0, 1] }] });
    expect(await tool("set_manual_plan", { action: "import_from_auto" })).toMatchObject({ structuredContent: { valid: true } });
    expect(await query()).toMatchObject({ slipSheets: [{ id: 1, itemIndices: [0, 1] }] });
    await tool("run_packing");
    expect(await query()).toMatchObject({ slipSheets: [] });
    await tool("update_good", { name: box.name, patch: { qty: 8 } });
    expect(await tool("edit_slip_sheet", { ...create, expectedRevision: (await query()).resultRevision })).toMatchObject(failed);
  });

  it("configures all advanced fleet options, infers overlap mode and checks the shortest active height", async () => {
    const tool = client("full-fleet");
    const settings = { cgap: 5, topGap: 200, strictStackLayers: true, zonePacking: true, zoneOverlapMode: "custom",
      zoneOverlapLen: 120, noLooseOnPallet: true, balanceLength: false, packOrder: "side", uniformOrientation: true, sameSkuStackOnly: true };
    expect(await tool("configure_fleet", { fleet: [{ type: "40HQ" }, { type: "short", dimensions: size }], fleetMaxTotal: 3, ...settings }))
      .toMatchObject({ structuredContent: { ...settings, fleetMaxTotal: 3, fleetEnabled: true } });
    expect(readWorkspace("full-fleet")?.container).toMatchObject(settings);
    expect(await tool("configure_fleet", { topGap: size.h })).toMatchObject(failed);
    expect(await tool("configure_fleet", { topGap: -1 })).toMatchObject(failed);
    expect(await tool("configure_fleet", { zoneOverlapLen: 0 })).toMatchObject({ structuredContent: { zoneOverlapMode: "auto" } });
    expect(await tool("configure_fleet", { zoneOverlapLen: 125 })).toMatchObject({ structuredContent: { zoneOverlapMode: "custom" } });
    expect(await tool("configure_fleet", { zoneOverlapLen: 0, zoneOverlapMode: "custom" })).toMatchObject({
      structuredContent: { zoneOverlapMode: "custom", zoneOverlapLen: 0 },
    });
    expect(await tool("configure_fleet", { zoneOverlapLen: 250, zoneOverlapMode: "auto" })).toMatchObject({ structuredContent: { zoneOverlapMode: "auto" } });
    expect(readWorkspace("full-fleet")?.container.topGap).toBe(200);
  });

  it("selects an alternate plan and reports strategy, volume, load and balance metrics", async () => {
    const tool = client("full-packing");
    await tool("configure_fleet", { fleet: [{ type: "20GP", dimensions: size }], fleetMaxTotal: 1 });
    await tool("set_goods", { mode: "replace", goods: [{ ...box, qty: 6 }] });
    const packed = await tool("run_packing", { lang: "en", planIndex: 1 });
    expect(packed).toMatchObject({ structuredContent: { result: {
      plans: expect.arrayContaining([expect.objectContaining({ desc: expect.any(String), total: expect.any(Number) })]), selectedPlanIndex: 1,
      manual: false, wonOrder: expect.any(String), orderComparison: expect.arrayContaining([expect.objectContaining({ order: expect.any(String) })]),
      containers: [{ itemCount: 6, boxCount: 6, usedVolCbm: 0.054, interiorVolCbm: 2.94, usedWeightKg: 9, weightBalance: {
        lengthRatio: expect.any(Number), widthRatio: expect.any(Number), innerWeightKg: expect.any(Number), doorWeightKg: expect.any(Number),
        leftWeightKg: expect.any(Number), rightWeightKg: expect.any(Number), cgMm: expect.objectContaining({ x: expect.any(Number) }),
      } }],
    } } });
    expect(await tool("get_workspace_state")).toMatchObject({ structuredContent: { planIdx: 1 } });
    expect(await tool("select_container", { viewScope: "all" })).toMatchObject({ structuredContent: { viewScope: "single", effectiveViewScope: "single", containerCount: 1 } });
    expect(await tool("run_packing", { planIndex: 3 })).toMatchObject(failed);
    expect(await tool("run_packing")).toMatchObject({ structuredContent: { result: { selectedPlanIndex: 0 } } });
    await tool("run_packing", { planIndex: 1 });
    await tool("configure_fleet", { topGap: 20 });
    expect(readWorkspace("full-packing")?.planIdx).toBe(0);
    await tool("run_packing", { planIndex: 1 });
    await tool("set_goods", { mode: "replace", goods: [box] });
    expect(readWorkspace("full-packing")).toMatchObject({ planIdx: 0, result: null });
  });

  it("accepts custom priorities and pallet quantity aliases and resolves pallet metadata before browser sync", async () => {
    const tool = client("full-pallet");
    const pallet = { ...box, isPallet: true, palletL: 1200, palletW: 1000, palletH: 150, palletPerLayer: 10, perPallet: 21, priority: 999 };
    expect(await tool("set_goods", { mode: "replace", goods: [pallet] })).toMatchObject({ structuredContent: { goodsCount: 1 } });
    expect(await tool("get_workspace_state")).toMatchObject({ structuredContent: { goods: [{ priority: 999,
      perPallet: 21, perPalletManual: 21, palletResolvedLayers: 3 }] } });
    expect(await tool("update_good", { name: box.name, patch: { perPallet: 12, priority: 8 } })).toMatchObject({
      structuredContent: { good: { perPallet: 12, perPalletManual: 12, palletResolvedLayers: 2, priority: 8 } },
    });
    expect(await tool("update_good", { name: box.name, patch: { perPallet: 14, perPalletManual: 0 } })).toMatchObject(failed);
    expect(await tool("set_goods", { mode: "replace", goods: [{ ...pallet, perPalletManual: 0 }] })).toMatchObject(failed);
    expect(await tool("update_good", { name: box.name, patch: { priority: 1000 } })).toMatchObject(failed);
    expect(readWorkspace("full-pallet")?.goods[0].perPallet).toBe(12);
  });

  const importHeaders = ["名称", "长", "宽", "高", "单重", "数量", "是否托盘", "托盘长 (cm)", "托盘宽 (m)", "托盘高 (mm)", "每托每层数量",
    "PalletLayers", "PerPallet", "托盘最大承重 (g)", "PalletWeight (g)", "PalletFace", "允许水平旋转", "允许侧放", "允许堆叠",
    "DoNotRoll", "NoSideLay", "NoStand", "SideTopOnly", "Orientation", "AllowedOrientations", "Priority", "Group", "MaxTopLoad (g)", "MaxStack"];
  const importRow = ["Box", 300, 200, 150, 1.5, 19, true, 120, 1, 150, 10, 2, 19, 500000, 20000, "long", false, true,
    false, false, true, false, true, "lwh", "LWH / WLH", 17, "A", 25000, 4];
  const documentDraft = { ...box, qty: 19, isPallet: true, palletL: 1200, palletW: 1000, palletH: 150, palletPerLayer: 10,
    palletLayers: 2, perPalletManual: 19, palletMaxLoad: 500, palletWeight: 20, palletFace: "long", allowRotate: false,
    thisWayUp: false, doNotStack: true, doNotRoll: false, noSideLay: true, noStand: false, sideTopOnly: true, orientation: "LWH",
    allowedOrientations: ["LWH", "WLH"], priority: 17, group: "A", maxTopWeight: 25, maxLayers: 4 };

  it.each(["xlsx", "csv", "markdown", "json"])("imports all cargo fields from %s and keeps dry-run drafts sparse", async (format) => {
    const tool = client(`full-import-${format}`);
    const table = [importHeaders, importRow];
    let input: object;
    if (format === "xlsx") {
      const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(table), "Cargo");
      input = { filename: "full.xlsx", spreadsheetBase64: XLSX.write(book, { type: "base64", bookType: "xlsx" }) };
    } else if (format === "csv") {
      input = { content: table.map((line) => line.map((cell) => `"${cell}"`).join(",")).join("\n") };
    } else if (format === "markdown") {
      input = { content: [importHeaders, importHeaders.map(() => "---"), importRow].map((line) => `| ${line.join(" | ")} |`).join("\n") };
    } else {
      const { thisWayUp, doNotStack, perPalletManual, maxLayers, ...fields } = documentDraft;
      input = { content: JSON.stringify([{ ...fields, palletL: "120cm", palletW: "1m", palletH: "150mm", palletMaxLoad: "500000g",
        palletWeight: "20000g", maxTopWeight: "25000g", allowSide: !thisWayUp, stackable: !doNotStack, perPallet: perPalletManual, maxStack: maxLayers },
      { ...box, allowSide: true, stackable: false, thisWayUp: true, doNotStack: false }, box]) };
    }
    const preview = await tool("import_cargo_document", { ...input, dryRun: true });
    expect(preview).toMatchObject({ structuredContent: { parsedCount: format === "json" ? 3 : 1 } });
    const drafts = (preview.structuredContent as { goods: object[] }).goods;
    expect(drafts[0]).toEqual(documentDraft);
    if (format === "json") expect(drafts.slice(1)).toEqual([{ ...box, thisWayUp: true, doNotStack: false }, box]);
    expect(await tool("import_cargo_document", input)).toMatchObject({ structuredContent: { applied: true } });
    expect(readWorkspace(`full-import-${format}`)?.goods[0]).toMatchObject({ palletH: 150, perPallet: 10, palletResolvedLayers: 1, perPalletManual: 19,
      priority: 17, group: "A", maxTopWeight: 25, maxLayers: 4, doNotStack: true });
  });

  it("syncs overview, single-container selection, dock tabs and maximization over SSE", async () => {
    const clientId = "full-panels";
    const tool = client(clientId);
    const hold = { l: 500, w: 400, h: 300, maxLoad: 100, doorW: 400, doorH: 300 };
    await tool("set_goods", { mode: "replace", goods: [{ ...box, l: 500, w: 400, h: 300 }] });
    await tool("configure_fleet", { fleet: [{ type: "A", dimensions: hold, maxCount: 1 }, { type: "B", dimensions: hold, maxCount: 1 }] });
    expect(await tool("run_packing")).toMatchObject({ structuredContent: { result: { containerCount: 2 } } });
    applyRemoteWorkspaceSync(readWorkspace(clientId)!);
    const feed = await eventStream(clientId);
    try {
      const applyEvent = async (command: object) => {
        const event = await feed.next();
        expect(event.uiCommands).toEqual([command]);
        applyRemoteWorkspaceSync(event.type === "workspace_sync" ? event.snapshot : undefined, event.uiCommands);
      };
      expect(await tool("select_container", { viewScope: "all" })).toMatchObject({ structuredContent: { viewScope: "all" } });
      await applyEvent({ type: "select_container", viewScope: "all" });
      expect(useAppStore.getState().viewScope).toBe("all");
      expect(await tool("select_container", { viewScope: "all", index: 0 })).toMatchObject(failed);
      expect(await tool("select_container", { viewScope: "single" })).toMatchObject(failed);
      expect(await tool("select_container", { viewScope: "single", index: 1 })).toMatchObject({ structuredContent: { containerNumber: 2 } });
      await applyEvent({ type: "select_container", index: 1, viewScope: "single" });
      expect(useAppStore.getState()).toMatchObject({ viewScope: "single", activeContainer: 1 });
      expect(await tool("open_panel")).toMatchObject(failed);
      const panels = { dockTab: "warnings", dockMaximized: true, dockCollapsed: false, manualTab: "goods" };
      expect(await tool("open_panel", { ...panels, dockCollapsed: true })).toMatchObject({ structuredContent: panels });
      await applyEvent({ type: "open_panel", ...panels });
      expect(useLayoutStore.getState()).toMatchObject({ dockTab: "warnings", dockCollapsed: false, dockMax: true });
      await tool("open_panel", { dockTab: "strategy", dockMaximized: false, manualTab: "manual" });
      await applyEvent({ type: "open_panel", dockTab: "strategy", dockMaximized: false, manualTab: "manual" });
      expect(useLayoutStore.getState()).toMatchObject({ dockTab: "strategy", dockMax: false });
    } finally { await feed.close(); }
  });

  it("persists workspace settings and restores the manual source after switching modes", async () => {
    const clientId = "full-settings";
    const tool = client(clientId);
    await tool("set_goods", { mode: "replace", goods: [box] });
    await tool("configure_fleet", { fleet: [{ type: "20GP" }] });
    expect(await tool("set_workspace_settings", { selectedGoodId: 99 })).toMatchObject(failed);
    expect(await tool("set_workspace_settings")).toMatchObject(failed);
    const settings = { unit: "cm", mode: "manual", shade: false, hudCollapsed: true, detailCollapsed: true, selectedGoodId: 1 };
    expect(await tool("set_workspace_settings", settings)).toMatchObject({ structuredContent: settings });
    await tool("set_manual_plan", { container: custom });
    await tool("set_workspace_settings", { mode: "auto" });
    expect(readWorkspace(clientId)).toMatchObject({ mode: "auto", manualSource: { type: "CUSTOM", dimensions: size }, container: { ctype: "20GP" } });
    await tool("set_workspace_settings", { mode: "manual", selectedGoodId: null });
    const snapshot = readWorkspace(clientId)!;
    expect(snapshot).toMatchObject({ ...settings, selectedGoodId: null, container: { ctype: "CUSTOM", cl: size.l, cw: size.w, ch: size.h } });
    expect(await tool("get_workspace_state")).toMatchObject({ structuredContent: { ...settings, selectedGoodId: null, manualCount: 0, manual: [] } });
    applyRemoteWorkspaceSync(snapshot);
    expect(useAppStore.getState()).toMatchObject({ ...settings, selectedGoodId: null });
    expect(await callMcpTool("set_workspace_settings", { clientId, unit: "mm" }, "other-workbench")).toMatchObject(failed);
  });

  it("calculates loose, irregular and pallet theory capacities using cloned cargo", async () => {
    const clientId = "full-theory";
    const tool = client(clientId);
    await tool("set_goods", { mode: "replace", goods: [box, lShape, { ...box, name: "Pallet", isPallet: true, perPallet: 21, palletPerLayer: 10 }] });
    const saved = readWorkspace(clientId);
    expect(await tool("get_theory_capacity", { containerType: "40HQ", cgap: 5, topGap: 10, strictStackLayers: true, uniformOrientation: true }))
      .toMatchObject({ structuredContent: { containerType: "40HQ", cgap: 5, capacities: [
        { goodId: 1, capacity: { unit: "箱", total: expect.any(Number) } },
        { goodId: 2, capacity: { unit: "箱", total: expect.any(Number) } },
        { goodId: 3, capacity: { unit: "托", total: expect.any(Number) }, pallet: { perLayer: 10, layers: 3,
          perPallet: 21, palletHeightMm: 600, planText: expect.any(String) } },
      ] } });
    expect(await tool("get_theory_capacity", { name: "Box", dimensions: { l: 300, w: 200, h: 150 } })).toMatchObject({
      structuredContent: { containerType: "CUSTOM", capacities: [{ name: "Box", capacity: { total: 1 } }] },
    });
    expect(await tool("get_theory_capacity", { goodId: 1, name: "Box" })).toMatchObject(failed);
    expect(await tool("get_theory_capacity", { dimensions: { ...size, doorH: size.h + 1 } })).toMatchObject(failed);
    expect(readWorkspace(clientId)).toEqual(saved);
  });

  it("paginates real item indexes by SKU, revalidates rotation and deletion, and leaves failures atomic", async () => {
    const clientId = "full-items";
    const tool = client(clientId);
    await tool("set_goods", { mode: "replace", goods: [box, { ...box, name: "Other", qty: 1 }] });
    await tool("set_manual_plan", { action: "set", container: custom, rows: [row, { ...row, name: "Other", y: 250 }, { ...row, x: 400 }] });
    expect(await tool("get_container_items", { name: "Box", limit: 1 })).toMatchObject({ structuredContent: { containerIndex: 0, containerNumber: 1,
      totalItems: 3, filteredItems: 2, offset: 0, nextOffset: 1, hasMore: true, items: [{ itemIndex: 0, L: 300, W: 200, H: 150, count: 1, weightKg: 1.5, orient: "LWH" }] } });
    expect(await tool("get_container_items", { goodId: 1, offset: 1, limit: 1, containerNumber: 1 })).toMatchObject({ structuredContent: {
      nextOffset: 2, hasMore: false, items: [{ itemIndex: 2, refId: 1, x: 400 }] } });
    expect(await tool("get_container_items", { index: 0, containerNumber: 1 })).toMatchObject(failed);
    expect(await tool("get_container_items", { name: "Box", goodId: 1 })).toMatchObject(failed);
    const original = readWorkspace(clientId);
    expect(await tool("edit_packed_item", { action: "rotate", itemIndex: 0 })).toMatchObject(failed);
    expect(readWorkspace(clientId)).toEqual(original);
    expect(await tool("edit_packed_item", { action: "rotate", itemIndex: 2 })).toMatchObject({ structuredContent: { action: "rotate", itemIndex: 2 } });
    expect(readWorkspace(clientId)?.result?.containers[0].items[2]).toMatchObject({ L: 200, W: 300 });
    expect(await tool("edit_packed_item", { action: "delete", itemIndex: 1 })).toMatchObject({ structuredContent: { action: "delete",
      result: { unplacedCount: 1, containers: [{ itemCount: 2, usedWeightKg: 3 }] } } });
    expect(await tool("edit_packed_item", { action: "delete", itemIndex: 99 })).toMatchObject(failed);
    await tool("set_manual_plan", { action: "set", rows: [row, { ...row, z: 150 }] });
    expect(await tool("edit_packed_item", { action: "delete", itemIndex: 0 })).toMatchObject(failed);
    expect(readWorkspace(clientId)?.result?.containers[0].items).toHaveLength(2);
  });

  it("rotates and deletes both members of an interlocking L-carton pair", async () => {
    const tool = client("full-wedge-edit");
    const position = { name: lShape.name, x: 200, y: 300, orient: "LWH" };
    await tool("set_goods", { mode: "replace", goods: [lShape] });
    expect(await tool("set_manual_plan", { action: "set", container: custom, rows: [
      { ...position, z: 500, wedgeFlip: true }, { ...position, z: 0 },
    ] })).toMatchObject({ structuredContent: { valid: true } });
    expect(await tool("get_container_items")).toMatchObject({ structuredContent: { items: [
      { pairId: "manual:1", wedgeFlip: true, shape: "l_shaped", l1: 1000, l2: 500, h1: 1000, h2: 500, orient: "LWH" }, { pairId: "manual:1" },
    ] } });
    expect(await tool("edit_packed_item", { action: "rotate", itemIndex: 0 })).toMatchObject({ structuredContent: { result: { containers: [{ itemCount: 2 }] } } });
    expect(readWorkspace("full-wedge-edit")?.result?.containers[0].items.map(({ wedgeAxis }) => wedgeAxis)).toEqual(["y", "y"]);
    expect(readWorkspace("full-wedge-edit")?.manual.map(({ orient, x, y, wedgeFlip }) => ({ orient, x, y, wedgeFlip }))).toEqual([
      { orient: "WLH", x: "300", y: "200", wedgeFlip: true }, { orient: "WLH", x: "300", y: "200", wedgeFlip: false },
    ]);
    expect(await tool("export_packing_plan")).toMatchObject({ structuredContent: { totals: { boxCount: 2 } } });
    expect(await tool("edit_packed_item", { action: "delete", itemIndex: 0 })).toMatchObject({ structuredContent: { result: { unplacedCount: 2, containers: [{ itemCount: 0 }] } } });
    expect(readWorkspace("full-wedge-edit")).toMatchObject({ manual: [], manualValidation: { valid: true, okCount: 0, previewItemCount: 0 } });
  });

  it("sets, appends, updates, removes, generates and clears manual rows with validated container options", async () => {
    const clientId = "full-manual-actions";
    const tool = client(clientId);
    const rules = { topGap: 50, strictStackLayers: true, sameSkuStackOnly: true, noLooseOnPallet: true, cgap: 10 };
    await tool("set_goods", { mode: "replace", goods: [box, { ...box, name: "Pallet", isPallet: true }, { ...box, name: "Unbounded", qty: 0 }] });
    expect(await tool("set_manual_plan")).toMatchObject(failed);
    expect(await tool("set_manual_plan", { container: { ...custom, doorW: size.w + 1 } })).toMatchObject(failed);
    expect(await tool("set_manual_plan", { container: { ...custom, topGap: size.h } })).toMatchObject(failed);
    expect(await tool("set_manual_plan", { container: { ...custom, cgap: size.w / 2 } })).toMatchObject(failed);
    expect(await tool("set_manual_plan", { container: { type: "20GP", l: 6000, ...rules } })).toMatchObject({
      structuredContent: { container: { ctype: "20GP", cl: 6000, cw: expect.any(Number), ...rules }, manualCount: 0 } });
    expect(await tool("set_manual_plan", { action: "set", rows: [{ goodId: 1, x: "10", y: 10, z: 0 }] })).toMatchObject({ structuredContent: {
      valid: true, manualCount: 1, manual: [{ key: 1, goodId: 1, x: "10", y: "10", z: "0", orient: "LWH" }],
    } });
    expect(await tool("set_manual_plan", { action: "append", rows: [{ ...row, x: 350, y: 10 }] })).toMatchObject({ structuredContent: { valid: true, manualCount: 2 } });
    expect(await tool("set_manual_plan", { action: "update", rowNumber: 2, row: { y: 20 } })).toMatchObject({ structuredContent: {
      manual: [expect.objectContaining({ key: 1 }), expect.objectContaining({ key: 2, x: "350", y: "20" })],
    } });
    expect(await tool("set_manual_plan", { action: "update", key: 2, row: {} })).toMatchObject(failed);
    expect(await tool("set_manual_plan", { action: "remove", key: 1, rowNumber: 1 })).toMatchObject(failed);
    expect(await tool("set_manual_plan", { action: "remove", key: 1 })).toMatchObject({ structuredContent: { manualCount: 1 } });
    expect(await tool("set_manual_plan", { action: "generate_by_qty" })).toMatchObject({ structuredContent: { valid: false, errorCount: 2, manualCount: 3,
      manual: [expect.objectContaining({ key: 2 }), ...[3, 4].map((key) => expect.objectContaining({ key, goodId: 1, x: "", y: "", z: "" }))],
    } });
    expect(await tool("set_manual_plan", { action: "clear" })).toMatchObject({ structuredContent: { manualCount: 0, manual: [] } });
    await tool("update_good", { id: 1, patch: { qty: 2001 } });
    expect(await tool("set_manual_plan", { action: "generate_by_qty", validate: false })).toMatchObject(failed);
    expect(readWorkspace(clientId)).toMatchObject({ mode: "manual", manual: [], manualSeq: 4 });
    expect(await tool("validate_manual_plan")).toMatchObject(failed);
  });

  it("imports an automatic fleet plan and preserves coordinates and irregular-shape flags while skipping pallet cartons", async () => {
    const clientId = "full-manual-auto";
    const tool = client(clientId);
    await tool("set_goods", { mode: "replace", goods: [lShape, { ...box, qty: 3, name: "Pallet", isPallet: true, perPallet: 3 }] });
    await tool("configure_fleet", { fleet: [{ type: "custom-auto", dimensions: { ...size, l: 4000 }, maxCount: 1 }] });
    expect(await tool("run_packing")).toMatchObject({ structuredContent: { result: { containerCount: 1, unplacedCount: 0 } } });
    const auto = readWorkspace(clientId)!.lastAuto!.containers[0];
    expect(await tool("set_manual_plan", { action: "import_from_auto", sourceContainerIndex: 0, sourceContainerNumber: 1 })).toMatchObject(failed);
    expect(await tool("set_manual_plan", { action: "import_from_auto", sourceContainerNumber: 1 })).toMatchObject({ structuredContent: {
      manualCount: 2, skippedPallets: 3, valid: true, container: { ctype: "CUSTOM", cl: auto.spec.l, cgap: 0 },
      manual: auto.items.filter((item) => !item.isPallet).map((item) => expect.objectContaining({ x: String(item.x), y: String(item.y), z: String(item.z),
        wedgeFlip: item.wedgeFlip, wedgeSlopeReversed: item.wedgeSlopeReversed, wedgeHeightReversed: item.wedgeHeightReversed })),
    } });
  });

  it("streams manual validation, highlights invalid rows, and blocks exports until corrected", async () => {
    const clientId = "full-manual-validation";
    const tool = client(clientId);
    await tool("set_goods", { mode: "replace", goods: [box] });
    expect(await tool("set_manual_plan", { action: "set", container: { ...custom, topGap: 100 }, rows: [
      row, { ...row, x: 10 }, { ...row, x: 1300 }, { ...row, x: 700, z: 200 }, { ...row, x: 350, z: 1300 },
    ], validate: false })).toMatchObject({ structuredContent: { manualCount: 5 } });
    const feed = await eventStream(clientId);
    try {
      expect(await tool("validate_manual_plan", { lang: "en" })).toMatchObject({ structuredContent: {
        valid: false, okCount: 1, previewItemCount: 5, errorCount: 4, rowErrors: [
          { row: 2, message: expect.stringContaining("重叠") }, { row: 3, message: expect.stringContaining("超界") },
          { row: 4, message: expect.stringContaining("支撑不足") }, { row: 5, message: expect.stringContaining("Z方向") },
        ], result: { manual: true },
      } });
      const event = await feed.next();
      expect(event).toMatchObject({ type: "workspace_sync", uiCommands: [
        { type: "manual_validation", errors: expect.any(Array), errorKeys: [2, 3, 4, 5], okCount: 1 }, { type: "show_result" },
      ] });
      if (event.type !== "workspace_sync") throw new Error("Expected a workspace snapshot");
      applyRemoteWorkspaceSync(event.snapshot, event.uiCommands);
      expect(useAppStore.getState().manualErrorKeys).toEqual([2, 3, 4, 5]);
      expect(getManualValidationSnapshot()).toMatchObject({ visible: true, errors: expect.arrayContaining([expect.objectContaining({ row: 5 })]) });
      expect(await tool("export_packing_plan", { format: "json" })).toMatchObject({ isError: true, content: [{ text: expect.stringContaining('"rowErrors"') }] });
      expect(await tool("export_packing_plan", { format: "xlsx_base64" })).toMatchObject(failed);
      expect(await tool("set_manual_plan", { action: "set", rows: [row, { ...row, z: 150 }] })).toMatchObject({ structuredContent: { valid: true } });
      const corrected = await feed.next();
      if (corrected.type !== "workspace_sync") throw new Error("Expected a workspace snapshot");
      applyRemoteWorkspaceSync(corrected.snapshot, corrected.uiCommands);
      expect(useAppStore.getState().manualErrorKeys).toEqual([]);
      expect(getManualValidationSnapshot()).toMatchObject({ visible: true, okCount: 2, errors: [] });
      expect(await tool("export_packing_plan")).toMatchObject({ structuredContent: { totals: { boxCount: 2, usedWeightKg: 3 } } });
      const xlsx = (await tool("export_packing_plan", { format: "xlsx_base64", lang: "ja" })).structuredContent as { filename: string; mimeType: string; base64: string; sizeBytes: number };
      expect(xlsx.filename).toMatch(/\.xlsx$/);
      expect(xlsx.mimeType).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      const bytes = Buffer.from(xlsx.base64, "base64");
      expect(bytes.length).toBe(xlsx.sizeBytes);
      const workbook = XLSX.read(bytes, { type: "buffer" });
      expect(workbook.SheetNames.length).toBeGreaterThan(1);
      expect(JSON.stringify(workbook.Sheets)).toContain("Box");
    } finally { await feed.close(); }
  });

  it("renames, pins and deletes history within the client scope and refreshes the browser", async () => {
    const clientId = "full-history";
    const tool = client(clientId);
    const other = client("full-history-other");
    const save = async (title: string) => ((await tool("save_history", { title })).structuredContent as { item: { id: string } }).item.id;
    const kept = await save("Keep");
    const deleted = await save("Delete");
    await save("Clear");
    await other("save_history", { title: "Other client" });
    const events: WorkspaceEvent[] = [];
    const stop = subscribeWorkspaceEvents(clientId, (event) => events.push(event));
    try {
      expect(await tool("update_history", { id: kept })).toMatchObject(failed);
      expect(await other("update_history", { id: kept, title: "No" })).toMatchObject(failed);
      expect(await tool("update_history", { id: kept, title: "Renamed", pinned: true })).toMatchObject({ structuredContent: { item: { id: kept, title: "Renamed", pinned: true } } });
      expect(await tool("delete_history", { id: kept, clearUnpinned: true })).toMatchObject(failed);
      expect(await tool("delete_history", { clearUnpinned: false })).toMatchObject(failed);
      expect(await tool("delete_history", { id: deleted })).toMatchObject({ structuredContent: { deletedId: deleted } });
      expect(await tool("delete_history", { id: deleted })).toMatchObject(failed);
      expect(await tool("delete_history", { clearUnpinned: true })).toMatchObject({ structuredContent: { clearedCount: 1 } });
      expect(await tool("list_history")).toMatchObject({ structuredContent: { items: [{ id: kept, title: "Renamed", pinned: true }] } });
      expect(await other("list_history")).toMatchObject({ structuredContent: { items: [{ title: "Other client" }] } });
      expect(events).toMatchObject([
        { type: "ui_command", sourceTool: "update_history", uiCommands: [{ type: "refresh_history", updated: { id: kept, title: "Renamed", pinned: true } }] },
        { type: "ui_command", sourceTool: "delete_history", uiCommands: [{ type: "refresh_history", deletedId: deleted }] },
        { type: "ui_command", sourceTool: "delete_history", uiCommands: [{ type: "refresh_history", clearUnpinned: true }] },
      ]);
    } finally { stop(); }
  });
});

describe("MCP audit regressions", () => {
  it.each([
    ["draft", "set_manual_plan", { action: "update", rowNumber: 1, row: { x: 500 }, validate: false }],
    ["clear", "set_manual_plan", { action: "clear" }],
    ["append", "set_goods", { mode: "append", goods: [{ ...box, name: "Added" }] }],
    ["update", "update_good", { id: 1, patch: { weight: 4 } }],
    ["remove", "remove_good", { id: 1 }],
    ["rules", "configure_fleet", { topGap: 10, strictStackLayers: true }],
  ] as const)("blocks a stale manual export after changing %s, including from auto mode", async (key, name, args) => {
    const id = `audit-stale-${key}`;
    const tool = client(id);
    await tool("set_goods", { mode: "replace", goods: [box] });
    await tool("set_manual_plan", { action: "set", container: custom, rows: [row] });
    expect(await tool("export_packing_plan")).toMatchObject({ structuredContent: { totals: { boxCount: 1 } } });
    expect(await tool(name, args)).toHaveProperty("structuredContent");
    expect(readWorkspace(id)).toMatchObject({ result: { manual: true }, manualValidation: null });
    await tool("set_workspace_settings", { mode: "auto" });
    const rejected = { isError: true, content: [{ text: expect.stringContaining("validate_manual_plan") }] };
    expect(await tool("export_packing_plan")).toMatchObject(rejected);
    expect(await tool("export_packing_plan", { format: "xlsx_base64" })).toMatchObject(rejected);
    if (key === "draft") {
      expect(await tool("validate_manual_plan")).toMatchObject({ structuredContent: { valid: true, resultRevision: expect.any(Number) } });
      expect((readWorkspace(id)?.result?.containers[0].items[0].x)).toBe(500);
      expect(await tool("export_packing_plan")).toMatchObject({ structuredContent: { totals: { boxCount: 1 } } });
    }
  });

  it("checks signatures and the actual placements of legacy manual results even in auto mode", async () => {
    const id = "audit-legacy-manual";
    const tool = client(id);
    await tool("set_goods", { mode: "replace", goods: [box] });
    await tool("set_manual_plan", { action: "set", rows: [row] });
    const validated = readWorkspace(id)!;
    await tool("set_workspace_settings", { mode: "auto" });
    expect(await tool("export_packing_plan")).toHaveProperty("structuredContent");
    const legacy = { ...readWorkspace(id)!, manualValidation: undefined };
    writeWorkspace(id, legacy, { sourceTool: "fixture", summary: "Fixture", uiCommands: [] });
    expect(await tool("export_packing_plan")).toHaveProperty("structuredContent");
    const moved = [{ ...legacy.manual[0], x: "400" }];
    const wrongResult = structuredClone(validated.result!);
    wrongResult.containers[0].items[0].x += 400;
    for (const fixture of [{ ...legacy, manual: moved }, { ...legacy, manual: [] }, { ...validated, manual: moved }, { ...validated, result: wrongResult }]) {
      writeWorkspace(id, fixture, { sourceTool: "fixture", summary: "Fixture", uiCommands: [] });
      expect(await tool("export_packing_plan")).toMatchObject({ isError: true, content: [{ text: expect.stringContaining("validate_manual_plan") }] });
    }
  });

  it("preserves browser edits through every presentation command and saves the edited draft", async () => {
    const id = "audit-local-pending";
    const tool = client(id);
    const tight = { l: 500, w: 400, h: 300, maxLoad: 100, doorW: 400, doorH: 300 };
    await tool("set_goods", { mode: "replace", goods: [{ ...box, ...{ l: tight.l, w: tight.w, h: tight.h } }] });
    await tool("configure_fleet", { fleet: [{ type: "A", dimensions: tight, maxCount: 1 }, { type: "B", dimensions: tight, maxCount: 1 }] });
    await tool("run_packing");
    const initial = readWorkspace(id)!;
    applyRemoteWorkspaceSync(initial);
    await Promise.resolve();
    const local = useAppStore.getState();
    const goods = [{ ...local.goods[0], name: "Unflushed edit" }];
    const container = { ...local.container, cgap: 11 };
    const fleet = local.fleet.map((entry) => ({ ...entry, maxCount: 3 }));
    const manual = [{ key: 1, goodId: 1, x: "11", y: "11", z: "0", orient: "LWH" }] as typeof local.manual;
    const received: WorkspaceEvent[] = [];
    const stop = subscribeWorkspaceEvents(id, (event) => {
      received.push(event);
      applyRemoteWorkspaceSync(event.type === "workspace_sync" ? event.snapshot : undefined, event.uiCommands);
    });
    const storage = new Map<string, string>();
    vi.stubGlobal("window", { setTimeout, clearTimeout, addEventListener: vi.fn(), removeEventListener: vi.fn(),
      localStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) },
    });
    vi.stubGlobal("document", { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    const acknowledgements: { accepted: boolean; updatedAt: number }[] = [];
    let waitForFirstPut: Promise<void> | undefined;
    let requestHeld = false;
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method !== "PUT") return Response.json({});
      const incoming = JSON.parse(init.body as string);
      if (waitForFirstPut) {
        const responseGate = waitForFirstPut;
        waitForFirstPut = undefined;
        requestHeld = true;
        await responseGate;
      }
      if (!acknowledgements.length) saveWorkspaceSession(id, incoming.updatedAt, readWorkspace(id));
      const response = await putWorkspaceRoute(new NextRequest("http://127.0.0.1/api/workspace", {
        method: "PUT", body: JSON.stringify({ ...incoming, clientId: id }),
      }));
      acknowledgements.push(await response.clone().json());
      return response;
    });
    vi.stubGlobal("fetch", fetchMock);
    const queued: NonNullable<typeof effects.collect> = [];
    effects.collect = queued;
    useWorkspacePersistence();
    effects.collect = null;
    const cleanups = queued.map((effect) => effect());
    try {
      useAppStore.setState({ goods, container, fleet, manual, manualSeq: 1 });
      await tool("open_panel", { dockTab: "warnings" });
      await tool("select_container", { viewScope: "all" });
      expect(readWorkspace(id)?.updatedAt).toBe(initial.updatedAt);
      await tool("select_container", { index: 1 });
      await tool("focus_sku", { goodId: 1, index: 1 });
      expect(received.map(({ type }) => type)).toEqual(["ui_command", "ui_command", "workspace_sync", "workspace_sync"]);
      expect(useAppStore.getState()).toMatchObject({ goods, container, fleet, manual, activeContainer: 1, selectedGoodId: 1 });
      const replayDisplay = { type: "workspace_settings", patch: { unit: initial.unit, shade: initial.shade,
        hudCollapsed: initial.hudCollapsed, detailCollapsed: initial.detailCollapsed } };
      expect(getWorkspaceReplay(id, initial.updatedAt)?.uiCommands).toEqual([{ type: "focus_sku", index: 1, goodId: 1 }]);
      expect(getWorkspaceReplay(id, initial.updatedAt - 1)).toMatchObject({ restoreSnapshot: true, uiCommands: [
        { type: "show_result" }, { type: "focus_sku", index: 1, goodId: 1 }, replayDisplay,
      ] });
      await tool("set_workspace_settings", { unit: "cm", shade: false, hudCollapsed: true, detailCollapsed: true, selectedGoodId: null });
      const display = { unit: "cm", shade: false, hudCollapsed: true, detailCollapsed: true, selectedGoodId: null };
      expect(received.at(-1)?.uiCommands).toEqual([{ type: "workspace_settings", patch: display }]);
      expect(useAppStore.getState()).toMatchObject({ goods, container, fleet, manual, activeContainer: 1, ...display });
      await vi.waitFor(() => {
        expect(acknowledgements.map(({ accepted }) => accepted)).toEqual([false, true]);
        expect(acknowledgements[1].updatedAt).toBeGreaterThan(acknowledgements[0].updatedAt);
        expect(getWorkspaceSession(id)?.payload).toMatchObject({ goods, container, fleet, manual, activeContainer: 1, ...display });
      }, { timeout: 2000 });
      let resumePut!: () => void;
      waitForFirstPut = new Promise<void>((resolve) => { resumePut = resolve; });
      useAppStore.setState({ goods: [{ ...goods[0], weight: 3 }] });
      const older = flushWorkspaceNow();
      try {
        await vi.waitFor(() => expect(requestHeld).toBe(true));
        await tool("set_workspace_settings", { unit: "mm" });
        useAppStore.setState({ goods: [{ ...goods[0], weight: 4 }] });
        await flushWorkspaceNow();
      } finally { resumePut(); }
      await older;
      expect(acknowledgements.map(({ accepted }) => accepted)).toEqual([false, true, true, false]);
      expect(getWorkspaceSession(id)?.payload).toMatchObject({ goods: [{ ...goods[0], weight: 4 }], unit: "mm" });
    } finally {
      for (const cleanup of cleanups) cleanup?.();
      stop();
      vi.unstubAllGlobals();
    }
  });

  it("rejects stale item IDs and revisions and updates manual row numbering after edit", async () => {
    const id = "audit-revision";
    const tool = client(id);
    await tool("set_goods", { mode: "replace", goods: [box] });
    const validated = await tool("set_manual_plan", { action: "set", container: custom, rows: [row, { ...row, x: 400 }] });
    const query = async () => (await tool("get_container_items")).structuredContent as { resultRevision: number; items: { placementId: string }[] };
    const before = await query();
    expect(validated).toMatchObject({ structuredContent: { resultRevision: before.resultRevision } });
    const edit = { action: "rotate", itemIndex: 1, expectedRevision: before.resultRevision, placementId: before.items[1].placementId };
    const stale = { isError: true, content: [{ text: expect.stringContaining("get_container_items") }] };
    expect(await tool("edit_packed_item", { ...edit, placementId: before.items[0].placementId })).toMatchObject(stale);
    expect(await tool("edit_packed_item", edit)).toMatchObject({ structuredContent: { resultRevision: expect.any(Number) } });
    expect(await tool("edit_packed_item", edit)).toMatchObject(stale);
    const after = await query();
    expect(after.resultRevision).toBeGreaterThan(before.resultRevision);
    expect(after.items[1].placementId).not.toBe(before.items[1].placementId);
    expect(readWorkspace(id)?.manual[1].orient).toBe("WLH");
    expect(await tool("edit_packed_item", { action: "delete", itemIndex: 0, expectedRevision: after.resultRevision, placementId: after.items[0].placementId })).toHaveProperty("structuredContent");
    expect(readWorkspace(id)).toMatchObject({ manual: [{ key: 2, orient: "WLH" }], manualValidation: { valid: true, okCount: 1 },
      result: { containers: [{ items: [{ _row: 1, L: 200, W: 300 }] }] },
    });
    expect(await tool("validate_manual_plan")).toMatchObject({ structuredContent: { valid: true } });
    expect(await tool("export_packing_plan")).toMatchObject({ structuredContent: { totals: { boxCount: 1 } } });
  });

  it("rejects rotation even when square carton or pallet dimensions are unchanged", async () => {
    const tool = client("audit-rotation-lock");
    const square = { ...box, l: 200, w: 200, qty: 1 };
    const first = await tool("set_goods", { mode: "replace", goods: [{ ...square, allowRotate: false }] });
    expect(first).toHaveProperty("structuredContent");
    await tool("set_manual_plan", { action: "set", rows: [row] });
    expect(await tool("edit_packed_item", { action: "rotate", itemIndex: 0 })).toMatchObject({ isError: true, content: [{ text: expect.stringContaining("禁止水平旋转") }] });
    await tool("set_goods", { mode: "replace", goods: [{ ...square, isPallet: true, palletL: 500, palletW: 500, palletFace: "long", perPallet: 1 }] });
    await tool("run_packing");
    expect(await tool("edit_packed_item", { action: "rotate", itemIndex: 0 })).toMatchObject({ isError: true, content: [{ text: expect.stringContaining("进叉方向") }] });
  });

  it("uses the sealed-edge triangle volume and rejects shape and pallet fields in the wrong context", async () => {
    const id = "audit-sealed-triangle";
    const tool = client(id);
    const triangular = { ...box, l: 300, w: 200, h: 100, shape: "triangle", h2: 25, qty: 1, allowWedgePair: false };
    await tool("set_goods", { mode: "replace", goods: [triangular] });
    expect(await tool("run_packing")).toMatchObject({ structuredContent: { planApplied: true, resultRevision: expect.any(Number) } });
    expect(readWorkspace(id)?.result?.containers[0].usedVol).toBe(300 * 200 * (100 + 25) / 2);
    expect(await tool("update_good", { id: 1, patch: { l2: 40 } })).toMatchObject({ isError: true, content: [{ text: expect.stringContaining("仅 l_shaped") }] });
    expect(await tool("update_good", { id: 1, patch: { h2: 100 } })).toMatchObject(failed);
    expect(await tool("update_good", { id: 1, patch: { shape: "trapezoid", h2: 0 } })).toMatchObject(failed);
    expect(await tool("update_good", { id: 1, patch: { shape: "box", allowWedgePair: false } })).toMatchObject(failed);
    expect(await tool("update_good", { id: 1, patch: { shape: "box" } })).toHaveProperty("structuredContent");
    expect(readWorkspace(id)?.goods[0]).not.toHaveProperty("h2");
    for (const patch of [{ h2: 25 }, { l2: 50 }, { allowWedgePair: true }]) {
      expect(await tool("update_good", { id: 1, patch })).toMatchObject({ isError: true, content: [{ text: expect.stringContaining("异形箱支持") }] });
    }
    const palletFields = { palletL: 1000, palletW: 1000, palletH: 140, palletWeight: 0, palletMaxLoad: 0, palletPerLayer: 0,
      palletLayers: 0, perPallet: 0, perPalletManual: 0, palletFace: "long" };
    for (const [field, value] of Object.entries(palletFields)) {
      expect(await tool("update_good", { id: 1, patch: { [field]: value } })).toMatchObject({ isError: true, content: [{ text: expect.stringContaining("isPallet: true") }] });
    }
  });

  it("clears transient orientation locks from patches, item expansion and repeated runs", async () => {
    const id = "audit-transient-orientation";
    const tool = client(id);
    await tool("set_goods", { mode: "replace", goods: [{ ...box, qty: 1 }] });
    const saved = readWorkspace(id)!;
    const staleGood = { ...saved.goods[0], lockedOrientation: [9000, 9000, 9000] as [number, number, number] };
    expect(buildItems([staleGood], { h: 1500, doorW: 1400, doorH: 1500 })[0].lockedOrientation).toBeNull();
    writeWorkspace(id, { ...saved, goods: [staleGood] }, { sourceTool: "fixture", summary: "Fixture", uiCommands: [] });
    expect(await tool("run_packing")).toMatchObject({ structuredContent: { planApplied: true, result: { unplacedCount: 0 } } });
    expect(readWorkspace(id)?.goods[0]).not.toHaveProperty("lockedOrientation");
    const repacked = readWorkspace(id)!;
    writeWorkspace(id, { ...repacked, goods: [staleGood] }, { sourceTool: "fixture", summary: "Fixture", uiCommands: [] });
    expect(await tool("update_good", { id: 1, patch: { weight: 4 } })).toHaveProperty("structuredContent");
    expect(readWorkspace(id)?.goods[0]).not.toHaveProperty("lockedOrientation");
  });

  it("preserves pallet requests across previews and refreshes them when the effective container changes", async () => {
    const id = "audit-preview-clamping";
    const tool = client(id);
    const short = { type: "Short", dimensions: { ...size, h: 450, doorH: 450 } };
    const tall = { type: "Tall", dimensions: size };
    await tool("configure_fleet", { fleet: [short] });
    await tool("set_goods", { mode: "replace", goods: [{ ...box, isPallet: true, palletPerLayer: 5, perPalletManual: 30, palletLayers: 8 }] });
    const pallet = () => readWorkspace(id)!.goods[0];
    expect(pallet()).toMatchObject({ perPallet: 10, perPalletManual: 30, palletLayers: 8, palletResolvedLayers: 2 });
    await tool("configure_fleet", { fleet: [short, tall] });
    expect(pallet()).toMatchObject({ perPallet: 30, perPalletManual: 30, palletLayers: 8, palletResolvedLayers: 6 });
    await tool("configure_fleet", { topGap: 400 });
    expect(pallet()).toMatchObject({ perPallet: 30, perPalletManual: 30, palletLayers: 8 });
    await tool("configure_fleet", { fleet: [tall], topGap: 1000 });
    expect(pallet()).toMatchObject({ perPallet: 10, perPalletManual: 30, palletLayers: 8, palletResolvedLayers: 2 });
    for (const alias of ["perPallet", "perPalletManual"]) {
      await tool("update_good", { id: 1, patch: { palletLayers: 6, perPalletManual: 30 } });
      await tool("update_good", { id: 1, patch: { [alias]: 0 } });
      expect(pallet()).toMatchObject({ perPallet: 10, perPalletManual: 0, palletLayers: 0, palletResolvedLayers: 2 });
    }
    await tool("update_good", { id: 1, patch: { perPalletManual: 0, palletLayers: 1 } });
    expect(pallet()).toMatchObject({ perPallet: 5, palletLayers: 1 });
  });

  it("remembers, re-enables, updates, and explicitly removes inactive cabinet sources", async () => {
    const tool = client("audit-inactive-fleet");
    const remembered = { type: "named", name: "Special", maxCount: 2, cost: 42, dimensions: size };
    await tool("configure_fleet", { fleet: [{ type: "20GP" }, remembered] });
    expect(await tool("configure_fleet", { fleet: [{ type: "40HQ" }] })).toMatchObject({ structuredContent: { inactiveFleet: expect.arrayContaining([
      expect.objectContaining({ type: "20GP" }), remembered,
    ]) } });
    expect(await tool("get_workspace_state")).toMatchObject({ structuredContent: { inactiveFleet: expect.arrayContaining([remembered]) } });
    expect(await tool("configure_fleet", { inactiveFleet: [{ type: "named", cost: 77 }], fleet: [{ type: "named" }], removeInactiveTypes: ["20GP"] })).toMatchObject({
      structuredContent: { fleet: [{ ...remembered, cost: 77 }], inactiveFleet: [{ type: "40HQ" }] },
    });
    expect(await tool("configure_fleet", { fleet: [{ type: "40HQ" }], removeInactiveTypes: ["named"] })).toMatchObject({ structuredContent: { inactiveFleet: [] } });
  });

  it("imports the single-source cabinet spec and gap and preserves a square carton’s explicit WLH pose", async () => {
    const id = "audit-import-single-source";
    const tool = client(id);
    await tool("set_goods", { mode: "replace", goods: [{ ...box, l: 200, w: 200, orientation: "WLH" }] });
    await tool("configure_fleet", { fleet: [{ type: "20GP" }], cgap: 13 });
    await tool("run_packing");
    const auto = readWorkspace(id)!.lastAuto!;
    expect(auto.fleetPlan).toBeUndefined();
    const { spec } = auto.containers[0];
    await tool("set_manual_plan", { container: { ...custom, cgap: 0 } });
    expect(await tool("set_manual_plan", { action: "import_from_auto" })).toMatchObject({ structuredContent: { valid: true,
      container: { ctype: "20GP", cgap: 13, cl: spec.l, cw: spec.w, ch: spec.h, cm: spec.maxLoad / 1000, cdw: spec.doorW, cdh: spec.doorH },
      manual: [{ orient: "WLH" }, { orient: "WLH" }],
    } });
  });

  it("resets wedge mirrors on an orientation edit except for explicitly supplied flags", async () => {
    const tool = client("audit-wedge-mirrors");
    await tool("set_goods", { mode: "replace", goods: [{ ...lShape, thisWayUp: false }] });
    await tool("set_manual_plan", { action: "set", validate: false, rows: [
      { goodId: 1, orient: "LWH", wedgeFlip: true, wedgeSlopeReversed: true, wedgeHeightReversed: true },
    ] });
    expect(await tool("set_manual_plan", { action: "update", rowNumber: 1, row: { orient: "WLH", wedgeHeightReversed: true }, validate: false })).toMatchObject({
      structuredContent: { manual: [{ orient: "WLH", wedgeFlip: true, wedgeSlopeReversed: false, wedgeHeightReversed: true }] },
    });
  });

  it("validates top clearance against every active source and the current manual container", async () => {
    const id = "audit-top-gap";
    const tool = client(id);
    await tool("configure_fleet", { fleet: [{ type: "40HQ" }, { type: "short", dimensions: size }] });
    expect(await tool("configure_fleet", { topGap: size.h - 0.1 })).toMatchObject(failed);
    await tool("set_manual_plan", { container: { ...custom, h: 400, doorH: 400 } });
    expect(await tool("configure_fleet", { topGap: 400 })).toMatchObject({ isError: true, content: [{ text: expect.stringContaining("手动") }] });
    const state = readWorkspace(id)!;
    const job = (topGap: number, mode: "auto" | "manual") => buildPackingJob({ ...state, mode, fleet: state.fleet!, fleetEnabled: true,
      fleetMaxTotal: null, container: { ...state.container, topGap } }, "zh-CN");
    expect(job(-1, "auto")).toBeNull();
    expect(job(size.h, "auto")).toBeNull();
    expect(job(400, "manual")).toBeNull();
    expect(job(399, "manual")).not.toBeNull();
  });

  it("reports strict stack limits, persisted row errors, and the correct successful row count on reconnect", async () => {
    const id = "audit-strict-stack";
    const tool = client(id);
    await tool("set_goods", { mode: "replace", goods: [{ ...box, name: "Base", maxLayers: 2 }, box] });
    await tool("set_manual_plan", { action: "set", container: { ...custom, strictStackLayers: true }, validate: false,
      rows: [{ ...row, name: "Base" }, { ...row, z: 150 }, { ...row, z: 300 }] });
    applyRemoteWorkspaceSync(readWorkspace(id)!);
    expect(shouldValidateManualOnMount(useAppStore.getState())).toBe(false);
    expect(getManualValidationSnapshot()).toMatchObject({ visible: false });
    const result = await tool("validate_manual_plan", { lang: "en" });
    expect(result).toMatchObject({ structuredContent: { valid: false, okCount: 2, previewItemCount: 3, errorCount: 1,
      rowErrors: [{ row: 3, message: "下方货物或当前堆码已超出严格层数限制" }], summary: expect.stringMatching(/[A-Za-z]/),
    } });
    const replay = getWorkspaceReplay(id, 0);
    if (replay?.type !== "workspace_sync") throw new Error("Missing validation replay");
    applyRemoteWorkspaceSync(replay.snapshot);
    expect(buildWorkspaceSnapshot().manualValidation).toMatchObject({ valid: false, errorKeys: [3], okCount: 2 });
    expect(useAppStore.getState().manualErrorKeys).toEqual([3]);
    expect(getManualValidationSnapshot()).toMatchObject({ visible: true, okCount: 2 });
    applyRemoteWorkspaceSync({ ...replay.snapshot, manualValidation: undefined });
    expect(getManualValidationSnapshot()).toMatchObject({ visible: false });
    expect(useAppStore.getState().manualErrorKeys).toEqual([]);
  });

  it("rounds theory gap like packing and returns independent SKU errors", async () => {
    const id = "audit-theory";
    const tool = client(id);
    await tool("set_goods", { mode: "replace", goods: [box, { ...box, name: "Over door", w: 400, orientation: "LWH" }] });
    const saved = readWorkspace(id)!;
    writeWorkspace(id, { ...saved, goods: [...saved.goods, createGoods(3)] }, { sourceTool: "fixture", summary: "Fixture", uiCommands: [] });
    const query = { dimensions: { l: 300, w: 200, h: 150 }, cgap: 0.4 };
    expect(await tool("get_theory_capacity", query)).toMatchObject({ structuredContent: { cgap: 0, capacities: [
      { goodId: 1, capacity: { total: 1 } }, { goodId: 2, capacity: null, error: expect.stringContaining("无法通过柜门") },
      { goodId: 3, capacity: null, error: expect.any(String) },
    ] } });
    expect(await tool("get_theory_capacity", { ...query, goodId: 2 })).toMatchObject(failed);
  });

  it("requires an ID for duplicate names and optionally returns the cartons in an irregular pallet", async () => {
    const tool = client("audit-pallet-details");
    const pallet = { ...lShape, l: 350, l2: 175, w: 250, h: 300, h2: 150, qty: 2, isPallet: true,
      palletL: 600, palletW: 400, palletH: 100, perPallet: 2 };
    await tool("set_goods", { mode: "replace", goods: [pallet, { ...box, name: pallet.name, qty: 1 }] });
    expect(await tool("run_packing")).toHaveProperty("structuredContent");
    expect(await tool("get_container_items", { name: pallet.name })).toMatchObject({ isError: true, content: [{ text: expect.stringContaining("名称重复") }] });
    const plain = await tool("get_container_items", { goodId: 1 });
    expect(plain.structuredContent).toMatchObject({ items: [{ refId: 1, count: 2 }] });
    expect(plain.structuredContent).not.toHaveProperty("items.0.wedgePallet");
    expect(await tool("get_container_items", { goodId: 1, includeCartons: true })).toMatchObject({ structuredContent: { items: [
      { refId: 1, wedgePallet: { cartons: [expect.any(Object), expect.any(Object)] } },
    ] } });
  });

  it("enforces scoped packing deadlines and restores the previous deadline after errors and timeouts", async () => {
    const tool = client("audit-expired-budget");
    await tool("set_goods", { mode: "replace", goods: [box] });
    await tool("set_manual_plan", { action: "set", validate: false, rows: [row] });
    const original = readWorkspace("audit-expired-budget");
    const clock = vi.spyOn(Date, "now").mockReturnValue(100);
    try {
      setPackingDeadline(150);
      expect(withPackingBudget(100, getPackingDeadline)).toBe(150);
      expect(getPackingDeadline()).toBe(150);
      expect(() => withPackingBudget(20, () => { clock.mockReturnValue(121); checkPackingTime(); })).toThrow(/时间预算/);
      expect(getPackingDeadline()).toBe(150);
      expect(() => withPackingBudget(10, () => { throw new Error("validation failed"); })).toThrow("validation failed");
      expect(getPackingDeadline()).toBe(150);
      clock.mockReturnValue(151);
      for (const [name, args] of [["get_theory_capacity", {}], ["validate_manual_plan", {}],
        ["set_manual_plan", { action: "set", rows: [row] }], ["configure_fleet", {}],
        ["update_good", { id: 1, patch: { isPallet: true } }]] as const) {
        expect(await tool(name, args)).toMatchObject({ isError: true, content: [{ text: expect.stringContaining("时间预算") }] });
      }
      expect(readWorkspace("audit-expired-budget")).toEqual(original);
    } finally { setPackingDeadline(Infinity); clock.mockRestore(); }
  });

  it("applies remote history updates and deletes to IndexedDB before rebuilding the local list", async () => {
    const id = "audit-indexeddb-history";
    const tool = client(id);
    const save = async (title: string) => ((await tool("save_history", { title })).structuredContent as { item: HistorySummary }).item;
    const kept = await save("Keep");
    const deleted = await save("Delete");
    const cleared = await save("Clear");
    const offline = { ...cleared, id: "offline", title: "Offline" };
    const payload = buildWorkspaceSnapshot();
    const cached = new Map([kept, deleted, cleared, offline].map((item) => [item.id, { ...item, payload, synced: (item !== offline) as boolean | undefined }]));
    const request = (result: unknown) => {
      const req = { result, onsuccess: () => {} };
      queueMicrotask(() => req.onsuccess());
      return req;
    };
    const db = { transaction: () => {
      const tx = { oncomplete: () => {}, objectStore: () => ({
        get: (id: string) => request(cached.get(id)), getAll: () => request([...cached.values()]),
        put: (entry: HistorySummary & { payload: typeof payload; synced: boolean }) => { cached.set(entry.id, entry); queueMicrotask(() => tx.oncomplete()); },
        delete: (id: string) => { cached.delete(id); queueMicrotask(() => tx.oncomplete()); },
      }) };
      return tx;
    } };
    vi.stubGlobal("window", { indexedDB: { open: () => request(db) } });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 503 })));
    const stop = subscribeWorkspaceEvents(id, (event) => applyRemoteWorkspaceSync(undefined, event.uiCommands));
    try {
      await tool("update_history", { id: kept.id, title: "Pinned", pinned: true });
      await tool("delete_history", { id: deleted.id });
      expect(await tool("delete_history", { clearUnpinned: true })).toMatchObject({ structuredContent: { clearedCount: 1, deletedIds: [cleared.id] } });
      expect(await tool("delete_history", { clearUnpinned: true })).toMatchObject({ structuredContent: { clearedCount: 0, deletedIds: [] } });
      await vi.waitFor(() => expect(useHistoryStore.getState().items).toMatchObject([{ id: kept.id, title: "Pinned", pinned: true }, { id: offline.id }]));
      expect([...cached.keys()]).toEqual([kept.id, offline.id]);
      expect(cached.get(kept.id)).toMatchObject({ title: "Pinned", pinned: true, payload });
      stop();

      const missed = await save("Deleted while disconnected");
      cached.set(missed.id, { ...missed, payload, synced: true });
      await tool("delete_history", { id: missed.id });
      const requestFor = (url: string) => new NextRequest(new URL(url.replace(/clientId=[^&]*/, `clientId=${id}`), "http://127.0.0.1"));
      vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
        if (init?.method === "POST") return new Response(null, { status: 201 });
        if (url.startsWith("/api/history/")) return getHistoryItemRoute(requestFor(url), { params: Promise.resolve({ id: missed.id }) });
        return getHistoryRoute(requestFor(url));
      }));
      await loadHistoryList();
      expect(cached.has(missed.id)).toBe(false);
      expect(cached.get(offline.id)?.synced).toBe(false);
      cached.set(missed.id, { ...missed, payload, synced: true });
      useHistoryStore.getState().upsertItem(missed);
      expect(await restoreHistoryItem(missed.id)).toBe(false);
      expect(cached.has(missed.id)).toBe(false);
      expect(useHistoryStore.getState().items.some((item) => item.id === missed.id)).toBe(false);
      const legacy = { ...offline, id: "legacy-offline", payload, synced: undefined };
      cached.set(legacy.id, legacy);
      expect(await restoreHistoryItem(legacy.id)).toBe(true);
      expect(cached.get(legacy.id)).toEqual(legacy);

      const { useMcpWorkbenchSync } = await import("@/lib/mcp/useMcpWorkbenchSync");
      const feed = Object.assign(new EventTarget(), { close: vi.fn() });
      vi.stubGlobal("EventSource", class { constructor() { return feed; } });
      const queued: NonNullable<typeof effects.collect> = [];
      effects.collect = queued;
      useMcpWorkbenchSync(vi.fn());
      effects.collect = null;
      const cleanups = queued.map((effect) => effect());
      try {
        cached.set(missed.id, { ...missed, payload, synced: true });
        useHistoryStore.getState().upsertItem(missed);
        feed.dispatchEvent(new Event("open"));
        expect(cached.has(missed.id)).toBe(true);
        feed.dispatchEvent(new Event("open"));
        await vi.waitFor(() => expect(useHistoryStore.getState().items.some((item) => item.id === missed.id)).toBe(false));
        expect(cached.has(missed.id)).toBe(false);
      } finally { for (const cleanup of cleanups) cleanup?.(); }
      const posted = await saveCurrentToHistory("Server confirmed");
      expect(cached.get(posted.id)?.synced).toBe(true);
    } finally { stop(); vi.unstubAllGlobals(); }
  });
});

describe("Round 3 workbench regressions", () => {
  it.each(["display", "display-batch", "append", "mode", "append-then-focus"])("reconciles an in-flight workspace PUT against %s", async (change) => {
    const id = `round3-put-${change}`;
    const tool = client(id);
    await tool("set_goods", { goods: [box], mode: "replace" });
    await tool("run_packing");
    const initial = readWorkspace(id)!;
    vi.resetModules();
    const persistence = await import("@/lib/persistence");
    const { useAppStore: store } = await import("@/lib/store");
    persistence.applyRemoteWorkspaceSync(initial);
    await Promise.resolve();
    const storage = new Map<string, string>();
    vi.stubGlobal("window", { setTimeout, clearTimeout, addEventListener: vi.fn(), removeEventListener: vi.fn(),
      localStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) },
    });
    vi.stubGlobal("document", { cookie: `cl_cid=${id}`, addEventListener: vi.fn(), removeEventListener: vi.fn() });
    let resume!: () => void;
    const gate = new Promise<void>((resolve) => { resume = resolve; });
    let started!: () => void;
    const firstPut = new Promise<void>((resolve) => { started = resolve; });
    const acknowledgements: { accepted: boolean; sourceTool: string | null }[] = [];
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        const incoming = JSON.parse(init.body as string);
        if (!acknowledgements.length) {
          saveWorkspaceSession(id, incoming.updatedAt, initial);
          started();
          await gate;
        }
        const response = await putWorkspaceRoute(new NextRequest(`http://127.0.0.1${url}`, { method: "PUT", body: init.body }));
        acknowledgements.push(await response.clone().json());
        return response;
      }
      return url.startsWith("/api/workspace") ? getWorkspaceRoute(new NextRequest(`http://127.0.0.1${url}`)) : Response.json({ items: [] });
    });
    vi.stubGlobal("fetch", fetchMock);
    const queued: NonNullable<typeof effects.collect> = [];
    effects.collect = queued;
    persistence.useWorkspacePersistence();
    effects.collect = null;
    const cleanups = queued.map((effect) => effect());
    try {
      store.setState({ goods: [{ ...initial.goods[0], name: "Local draft" }], ...(change === "display-batch" ? { unit: "cm" } : {}) });
      const writing = persistence.flushWorkspaceNow();
      await firstPut;
      try {
        if (change === "display") expect(await tool("set_workspace_settings", { shade: false, unit: "cm",
          hudCollapsed: true, detailCollapsed: true })).toHaveProperty("structuredContent");
        else if (change === "display-batch") {
          expect(await tool("run_batch_operations", { steps: [{ tool: "set_workspace_settings", arguments: { shade: false } },
            { tool: "save_history" }] })).toHaveProperty("structuredContent");
        }
        else if (change === "mode") expect(await tool("set_workspace_settings", { mode: "manual" })).toHaveProperty("structuredContent");
        else {
          expect(await tool("set_goods", { goods: [{ ...box, name: "Remote append" }], mode: "append" })).toHaveProperty("structuredContent");
          if (change === "append-then-focus") await tool("focus_sku", { goodId: 1 });
        }
      } finally { resume(); }
      await writing;
      if (change === "display") {
        expect(acknowledgements).toMatchObject([
          { accepted: false, sourceTool: "set_workspace_settings", modeChanged: false,
            display: { shade: false, unit: "cm", hudCollapsed: true, detailCollapsed: true } }, { accepted: true, sourceTool: null },
        ]);
        expect(readWorkspace(id)).toMatchObject({ shade: false, unit: "cm", goods: [{ name: "Local draft" }] });
        expect(store.getState()).toMatchObject({ shade: false, goods: [{ name: "Local draft" }] });
      } else if (change === "display-batch") {
        expect(acknowledgements).toMatchObject([
          { accepted: false, sourceTool: "run_batch_operations", display: { shade: false } }, { accepted: true, sourceTool: null },
        ]);
        expect(acknowledgements[0]).not.toHaveProperty("display.unit");
        const draft = { shade: false, unit: "cm", goods: [{ name: "Local draft" }] };
        expect(readWorkspace(id)).toMatchObject(draft);
        expect(store.getState()).toMatchObject(draft);
      } else {
        expect(acknowledgements).toHaveLength(1);
        expect(acknowledgements[0]).toMatchObject({ accepted: false, sourceTool: change === "mode" ? "set_workspace_settings" :
          change === "append-then-focus" ? "focus_sku" : "set_goods" });
        const winner = change === "mode" ? { mode: "manual", goods: [{ name: box.name }] } :
          { goods: [{ name: box.name }, { name: "Remote append" }] };
        expect(readWorkspace(id)).toMatchObject(winner);
        expect(store.getState()).toMatchObject(winner);
        await persistence.flushWorkspaceNow();
        expect(acknowledgements).toHaveLength(1);
      }
    } finally {
      resume();
      for (const cleanup of cleanups) cleanup?.();
      vi.unstubAllGlobals();
    }
  });

  it("recognizes a replacement name and dimensions header without treating pallet data as headers", async () => {
    const tool = client("round3-document-header");
    const content = ["Name,L (mm),W (mm),H (mm),Weight,Qty,Orientation", "A,300,200,150,2,1,LWH",
      "Pallet,,,,,,LWH", "B,400,300,200,2,1,WLH", "Name,Dimensions (cm)", "C,60 x 40 x 30"].join("\n");
    expect(await tool("import_cargo_document", { content, dryRun: true })).toMatchObject({ structuredContent: {
      parsedCount: 3, skippedCount: 1, goods: [{ name: "A", orientation: "LWH" }, { name: "B", orientation: "WLH" },
        { name: "C", l: 600, w: 400, h: 300 }],
    } });
  });

  it("skips malformed JSON pose lists and invalid explicit handling labels in plain text", async () => {
    const tool = client("round3-document-handling");
    const content = JSON.stringify([[], "LWH", null, ["WLH", "BAD"], Array(7).fill("LWH"), ["WHL"]]
      .map((allowedOrientations) => ({ ...box, allowedOrientations })));
    expect(await tool("import_cargo_document", { content, dryRun: true })).toMatchObject({ structuredContent: {
      parsedCount: 1, skippedCount: 5, goods: [{ allowedOrientations: ["WHL"] }],
    } });
    const lines = ["A 300 x 200 x 150 orientation:bad", "B 300 x 200 x 150 禁止翻滚:maybe",
      "C 300 x 200 x 150 orientation:", "D 300 x 200 x 150 朝向:WHL", "E 300 x 200 x 150 doNotRoll:true"].join("\n");
    expect(await tool("import_cargo_document", { content: lines, dryRun: true })).toMatchObject({ structuredContent: {
      parsedCount: 2, skippedCount: 3, goods: [{ name: "D", orientation: "WHL" }, { name: "E", doNotRoll: true }],
    } });
  });

  it("rejects legacy auto exports when an unplaced SKU or its metadata changes, or a new SKU is added", async () => {
    const id = "round3-unplaced-export";
    const tool = client(id);
    const oversized = { ...box, name: "Oversized", l: 3000, w: 3000, h: 3000, qty: 2 };
    await tool("configure_fleet", { fleet: [{ type: "20GP", dimensions: size }], fleetMaxTotal: 1 });
    await tool("set_goods", { goods: [{ ...box, qty: 1 }, oversized], mode: "replace" });
    expect(await tool("run_packing")).toMatchObject({ structuredContent: { result: { unplacedCount: 2 } } });
    const saved = readWorkspace(id)!;
    const savedResult = saved.result!;
    const legacy = (goods = saved.goods, result = savedResult) => writeWorkspace(id, {
      ...saved, updatedAt: readWorkspace(id)!.updatedAt, goods, result, resultInputSignature: undefined,
    });
    legacy();
    expect(await tool("export_packing_plan")).toHaveProperty("structuredContent");
    const [placed, unplaced] = saved.goods;
    for (const goods of [[placed], [placed, { ...unplaced, name: "Renamed" }], [placed, { ...unplaced, weight: 2 }],
      [placed, { ...unplaced, l: 3300 }], [placed, { ...unplaced, qty: 20 }],
      [...saved.goods, { ...createGoods(3), ...box, name: "New SKU" }]]) {
      legacy(goods);
      expect(await tool("export_packing_plan")).toMatchObject(failed);
    }
  });

  it("honors current rotation locks and deleted SKUs when editing cached automatic placements", async () => {
    const tool = client("round3-current-rotation");
    await tool("set_goods", { goods: [{ ...box, qty: 1 }], mode: "replace" });
    await tool("run_packing");
    await tool("update_good", { id: 1, patch: { doNotRoll: true } });
    expect(await tool("edit_packed_item", { action: "rotate", itemIndex: 0 })).toMatchObject({ isError: true,
      content: [{ text: expect.stringContaining("禁止水平旋转") }] });
    await tool("remove_good", { id: 1 });
    expect(await tool("edit_packed_item", { action: "rotate", itemIndex: 0 })).toMatchObject({ isError: true,
      content: [{ text: expect.stringContaining("get_container_items") }] });
  });

  it("uses the second feasible pallet source in both workbenches and clears capacity when the footprint cannot fit", async () => {
    const id = "round3-pallet-footprint";
    const tool = client(id);
    const short = { type: "Short", dimensions: { ...size, l: 950 } };
    const long = { type: "Long", dimensions: size };
    await tool("configure_fleet", { fleet: [short, long] });
    const pallet = { ...box, isPallet: true, palletL: 1200, palletW: 1000, palletLayers: 1, palletPerLayer: 2, allowRotate: false };
    await tool("set_goods", { goods: [pallet], mode: "replace" });
    const snapshot = readWorkspace(id)!;
    expect(snapshot.goods[0]).toMatchObject({ perPallet: 2, palletResolvedLayers: 1 });
    applyRemoteWorkspaceSync(snapshot);
    useAppStore.setState({ goods: [{ ...snapshot.goods[0], perPallet: 0, palletResolvedLayers: 0 }] });
    syncPalletGood(1);
    expect(useAppStore.getState().goods[0]).toMatchObject({ perPallet: 2, palletResolvedLayers: 1 });
    useAppStore.setState({ fleet: [snapshot.fleet![0]] });
    syncAllPalletGoods();
    expect(useAppStore.getState().goods[0]).toMatchObject({ perPallet: 0, palletResolvedLayers: 0 });
    await tool("configure_fleet", { fleet: [short] });
    expect(readWorkspace(id)?.goods[0]).toMatchObject({ perPallet: 0, palletResolvedLayers: 0 });
    expect(await tool("run_packing")).toMatchObject({ structuredContent: { result: { containerCount: 0, unplacedCount: 2 } } });
  });

  it.each([{ orientation: "WHL" }, { allowedOrientations: ["LWH", "WHL"] }])(
    "imports an automatic WHL pose into manual validation with %j", async (handling) => {
      const tool = client(`round3-whl-${Object.keys(handling)[0]}`);
      const standing = { ...box, l: 400, w: 200, h: 150, qty: 1, ...handling };
      const exact = { l: 200, w: 150, h: 400, doorW: 150, doorH: 400, maxLoad: 50 };
      await tool("configure_fleet", { fleet: [{ type: "20GP", dimensions: exact }], fleetMaxTotal: 1 });
      await tool("set_goods", { goods: [standing], mode: "replace" });
      expect(await tool("run_packing")).toMatchObject({ structuredContent: { result: { unplacedCount: 0 } } });
      expect(await tool("set_manual_plan", { action: "import_from_auto" })).toMatchObject({ structuredContent: {
        manual: [{ orient: "WHL" }], valid: true,
      } });
      expect(await tool("validate_manual_plan")).toMatchObject({ structuredContent: { valid: true, errorCount: 0 } });
    },
  );

  it("returns and persists the alternate uniform plan for a single-source custom fleet", async () => {
    const id = "round3-custom-plan";
    const tool = client(id);
    await tool("configure_fleet", { fleet: [{ type: "CUSTOM", dimensions: size }], fleetMaxTotal: 1 });
    await tool("set_goods", { goods: [{ ...box, qty: 1 }], mode: "replace" });
    expect(await tool("run_packing", { planIndex: 1 })).toMatchObject({ structuredContent: { planApplied: true,
      result: { selectedPlanIndex: 1, plans: expect.any(Array) } } });
    expect(readWorkspace(id)).toMatchObject({ planIdx: 1, result: { containers: [{ items: [{ L: 200, W: 300 }] }] } });
  });

  it("replays the stored display settings after a later selection event", async () => {
    const id = "round3-replay-display";
    const tool = client(id);
    await tool("set_goods", { goods: [box], mode: "replace" });
    await tool("run_packing");
    const before = readWorkspace(id)!;
    await tool("set_workspace_settings", { shade: false, unit: "cm", hudCollapsed: true, detailCollapsed: true });
    for (const [name, args] of [["focus_sku", { goodId: 1 }], ["select_container", { index: 0 }]] as const) {
      await tool(name, args);
      const replay = getWorkspaceReplay(id, before.updatedAt);
      expect(replay).toMatchObject({ sourceTool: name, uiCommands: [{ type: name }, { type: "workspace_settings",
        patch: { shade: false, unit: "cm", hudCollapsed: true, detailCollapsed: true } }] });
      applyRemoteWorkspaceSync(before);
      if (replay?.type !== "workspace_sync") throw new Error("Missing selection replay");
      applyRemoteWorkspaceSync(replay.snapshot, replay.uiCommands, replay.restoreSnapshot);
      expect(useAppStore.getState().shade).toBe(false);
    }
  });
});

describe("Round 4 workbench regressions", () => {
  it.each(["display", "cargo"])("reconciles a debounced PUT after a second local edit and a remote %s change", async (change) => {
    const id = `round4-put-${change}`;
    const tool = client(id);
    await tool("set_goods", { goods: [box], mode: "replace" });
    await tool("run_packing");
    const initial = readWorkspace(id)!;
    vi.resetModules();
    const persistence = await import("@/lib/persistence");
    const { useAppStore: store } = await import("@/lib/store");
    const storage = new Map<string, string>();
    vi.stubGlobal("window", { setTimeout, clearTimeout, addEventListener: vi.fn(), removeEventListener: vi.fn(),
      localStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) },
    });
    vi.stubGlobal("document", { cookie: `cl_cid=${id}`, addEventListener: vi.fn(), removeEventListener: vi.fn() });
    const firstPut = Promise.withResolvers<void>();
    const releasePut = Promise.withResolvers<void>();
    const puts: { expectedUpdatedAt: number; accepted?: boolean }[] = [];
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        const put: (typeof puts)[number] = { expectedUpdatedAt: JSON.parse(init.body as string).expectedUpdatedAt };
        puts.push(put);
        if (puts.length === 1) {
          firstPut.resolve();
          await releasePut.promise;
        }
        const response = await putWorkspaceRoute(new NextRequest(`http://127.0.0.1${url}`, { method: "PUT", body: init.body }));
        put.accepted = (await response.clone().json()).accepted;
        return response;
      }
      return url.startsWith("/api/workspace") ? getWorkspaceRoute(new NextRequest(`http://127.0.0.1${url}`)) : Response.json({ items: [] });
    });
    vi.stubGlobal("fetch", fetchMock);
    const queued: NonNullable<typeof effects.collect> = [];
    effects.collect = queued;
    persistence.useWorkspacePersistence();
    effects.collect = null;
    const cleanups = queued.map((effect) => effect());
    try {
      await vi.waitFor(() => expect(store.getState().goods).toMatchObject([{ name: box.name }]));
      store.setState({ goods: [{ ...initial.goods[0], name: "First local edit" }] });
      await vi.waitFor(() => expect(puts).toHaveLength(1), { timeout: 2000 });
      await firstPut.promise;
      expect(puts[0].expectedUpdatedAt).toBe(initial.updatedAt);
      const remote = change === "display"
        ? await tool("set_workspace_settings", { unit: "cm", shade: false, hudCollapsed: true, detailCollapsed: true })
        : await tool("set_goods", { goods: [{ ...box, name: "Remote append" }], mode: "append" });
      expect(remote).toHaveProperty("structuredContent");
      const winner = readWorkspace(id)!;
      store.setState({ goods: [{ ...initial.goods[0], name: "Second local edit" }] });
      releasePut.resolve();

      if (change === "display") {
        const merged = { unit: "cm", shade: false, hudCollapsed: true, detailCollapsed: true, goods: [{ name: "Second local edit" }] };
        await vi.waitFor(() => expect(puts).toEqual([
          { expectedUpdatedAt: initial.updatedAt, accepted: false }, { expectedUpdatedAt: winner.updatedAt, accepted: true },
        ]));
        expect(readWorkspace(id)).toMatchObject(merged);
        expect(store.getState()).toMatchObject(merged);
        const acceptedRevision = readWorkspace(id)!.updatedAt;
        store.getState().setShade(true);
        await persistence.flushWorkspaceNow();
        expect(puts[2]).toEqual({ expectedUpdatedAt: acceptedRevision, accepted: true });
      } else {
        await vi.waitFor(() => expect(store.getState().goods).toEqual(winner.goods));
        await persistence.flushWorkspaceNow();
        expect(puts).toEqual([{ expectedUpdatedAt: initial.updatedAt, accepted: false }]);
        expect(readWorkspace(id)).toEqual(winner);
      }
    } finally {
      releasePut.resolve();
      for (const cleanup of cleanups) cleanup?.();
      vi.unstubAllGlobals();
    }
  });

  it("accepts zero or blank legacy quantities only when the auto-fill SKU and count match", async () => {
    const id = "round4-legacy-qty";
    const tool = client(id);
    await tool("set_goods", { mode: "replace", goods: [{ ...box, qty: 1 }] });
    await tool("run_packing");
    const saved = readWorkspace(id)!;
    const write = (qty: 1 | 0 | "", autoFilled = saved.result!.autoFilled) => writeWorkspace(id, {
      ...saved, updatedAt: readWorkspace(id)!.updatedAt, resultInputSignature: undefined,
      goods: [{ ...saved.goods[0], qty }], result: { ...saved.result!, autoFilled },
    });
    write(1);
    expect(await tool("export_packing_plan")).toHaveProperty("structuredContent");
    for (const qty of [0, ""] as const) {
      for (const filled of [null, { name: box.name, qty: 2 }, { name: "Other", qty: 1 }]) {
        write(qty, filled);
        expect(await tool("export_packing_plan")).toMatchObject(failed);
      }
      write(qty, { name: box.name, qty: 1 });
      expect(await tool("export_packing_plan")).toHaveProperty("structuredContent");
    }
  });

  it("replaces a millimetre header whose second column was Orientation", async () => {
    const content = ["Name,Orientation,L (mm),W (mm),H (mm),Weight,Qty", "A,LWH,300,200,150,2,1",
      "Pallet,LWH,,,,,", "B,WLH,400,300,200,2,1", "Name,Dimensions (cm)", "C,60 x 40 x 30"].join("\n");
    expect(await client("round4-document-header")("import_cargo_document", { content, dryRun: true })).toMatchObject({ structuredContent: {
      parsedCount: 3, skippedCount: 1, goods: [
        { name: "A", l: 300, orientation: "LWH" }, { name: "B", l: 400, orientation: "WLH" }, { name: "C", l: 600, w: 400, h: 300 },
      ],
    } });
  });

  it("reports pallet capacity limited by the cabinet payload even for a one-carton request", async () => {
    const id = "round4-pallet-payload";
    const tool = client(id);
    await tool("configure_fleet", { fleet: [{ type: "Payload", dimensions: { ...size, maxLoad: 100 } }] });
    const pallet = { ...box, qty: 1, weight: 20, isPallet: true, palletL: 1200, palletW: 1000,
      palletWeight: 20, palletPerLayer: 2, palletLayers: 4 };
    await tool("set_goods", { goods: [pallet], mode: "replace" });
    expect(readWorkspace(id)?.goods[0]).toMatchObject({ perPallet: 4, palletResolvedLayers: 2, palletLayers: 4 });
    await tool("update_good", { id: 1, patch: { palletWeight: 80 } });
    expect(readWorkspace(id)?.goods[0]).toMatchObject({ perPallet: 1, palletResolvedLayers: 1 });
    await tool("update_good", { id: 1, patch: { palletWeight: 81 } });
    expect(readWorkspace(id)?.goods[0]).toMatchObject({ perPallet: 0, palletResolvedLayers: 0 });
    await tool("update_good", { id: 1, patch: { palletWeight: 101, weight: 0 } });
    expect(readWorkspace(id)?.goods[0]).toMatchObject({ perPallet: 0, palletResolvedLayers: 0 });
  });

  it("persists the selected uniform plan for a custom source requiring two cabinets", async () => {
    const id = "round4-custom-plan";
    const tool = client(id);
    const dimensions = { l: 350, w: 350, h: 150, doorW: 350, doorH: 150, maxLoad: 100 };
    await tool("configure_fleet", { fleet: [{ type: "CUSTOM", dimensions, maxCount: 2 }] });
    await tool("set_goods", { goods: [box], mode: "replace" });
    expect(await tool("run_packing", { planIndex: 1 })).toMatchObject({ structuredContent: { planApplied: true,
      result: { selectedPlanIndex: 1, containerCount: 2, plans: expect.any(Array), unplacedCount: 0 } } });
    expect(readWorkspace(id)).toMatchObject({ planIdx: 1, result: { containers: [
      { items: [{ L: 200, W: 300 }] }, { items: [{ L: 200, W: 300 }] },
    ] } });
  });

  it("replays the full stored display after focus followed by a partial settings update", async () => {
    const id = "round4-replay-display";
    const tool = client(id);
    await tool("set_goods", { goods: [box], mode: "replace" });
    await tool("run_packing");
    const before = readWorkspace(id)!;
    await tool("set_workspace_settings", { shade: false, hudCollapsed: true, detailCollapsed: true });
    await tool("focus_sku", { goodId: 1 });
    await tool("set_workspace_settings", { unit: "cm" });
    const display = { unit: "cm", shade: false, hudCollapsed: true, detailCollapsed: true };
    const replay = getWorkspaceReplay(id, before.updatedAt);
    expect(replay).toMatchObject({ sourceTool: "set_workspace_settings", uiCommands: [
      { type: "workspace_settings", patch: { ...display, selectedGoodId: 1 } },
      { type: "select_container", index: 0 },
    ] });
    if (replay?.type !== "workspace_sync") throw new Error("Missing settings replay");
    applyRemoteWorkspaceSync(before);
    applyRemoteWorkspaceSync(replay.snapshot, replay.uiCommands, replay.restoreSnapshot);
    expect(useAppStore.getState()).toMatchObject(display);
  });
});

describe("Round 2 workbench regressions", () => {
  it("rejects stale automatic exports after changing cargo or fleet rules", async () => {
    const tool = client("audit-auto-stale");
    await tool("set_goods", { mode: "replace", goods: [box] });
    await tool("run_packing");
    expect(await tool("export_packing_plan")).not.toMatchObject(failed);
    await tool("update_good", { id: 1, patch: { weight: 2 } });
    expect(await tool("export_packing_plan")).toMatchObject(failed);
    await tool("run_packing");
    await tool("configure_fleet", { topGap: 30 });
    expect(await tool("export_packing_plan")).toMatchObject(failed);
  });

  it("keeps unplaced quantities through manual result edits and revalidation", async () => {
    const tool = client("audit-manual-delete");
    await tool("set_goods", { mode: "replace", goods: [box] });
    await tool("set_manual_plan", { action: "set", container: custom, rows: [row, { ...row, x: 500 }] });
    expect(await tool("edit_packed_item", { itemIndex: 1, action: "delete" })).toMatchObject({ structuredContent: { result: { unplacedCount: 1 } } });
    const edited = readWorkspace("audit-manual-delete")?.result;
    expect(await tool("validate_manual_plan")).toMatchObject({ structuredContent: { result: { unplacedCount: 1 } } });
    expect(readWorkspace("audit-manual-delete")?.result).toEqual(edited);
    await tool("set_goods", { mode: "replace", goods: [{ ...box, qty: 0 }] });
    await tool("set_manual_plan", { action: "set", rows: [row] });
    expect(await tool("edit_packed_item", { itemIndex: 0, action: "delete" })).toMatchObject({ structuredContent: { result: { unplacedCount: 1 } } });
    const empty = readWorkspace("audit-manual-delete")?.result;
    expect(await tool("validate_manual_plan")).toMatchObject({ structuredContent: { valid: true, result: { unplacedCount: 1 } } });
    expect(readWorkspace("audit-manual-delete")?.result).toEqual(empty);
  });

  it("reports semantic poses for equal-sided boxes and rejects disallowed poses", async () => {
    const tool = client("audit-manual-pose");
    await tool("set_goods", { mode: "replace", goods: [{ ...box, l: 200, w: 200, h: 200, thisWayUp: true }] });
    expect(await tool("set_manual_plan", { action: "set", rows: [{ ...row, orient: "LHW" }] })).toMatchObject({ structuredContent: { valid: false } });
    await tool("set_manual_plan", { action: "set", rows: [{ ...row, orient: "WLH" }] });
    expect(await tool("get_container_items")).toMatchObject({ structuredContent: { items: [{ orient: "WLH" }] } });
  });

  it("checks the cached item fields and totals of a legacy manual snapshot", async () => {
    const id = "audit-manual-legacy-fields";
    const tool = client(id);
    await tool("set_goods", { mode: "replace", goods: [lShape] });
    expect(await tool("set_manual_plan", { action: "set", container: custom,
      rows: [{ ...row, name: lShape.name }] })).toMatchObject({ structuredContent: { valid: true } });
    const snapshot = readWorkspace(id)!;
    const original = snapshot.result!.containers[0];
    const legacy = (container = original) => writeWorkspace(id, { ...snapshot, updatedAt: readWorkspace(id)!.updatedAt, manualValidation: undefined,
      result: { ...snapshot.result!, containers: [container] } });
    legacy();
    expect(await tool("export_packing_plan")).toHaveProperty("structuredContent");
    const stale = { isError: true, content: [{ text: expect.stringContaining("validate_manual_plan") }] };
    const changes = { refId: 2, name: "Old name", group: "Old group", stackable: false, baseStackable: false, sideTop: true, weight: 1, maxTopWeight: 1,
      maxLayers: 1, x: 1, y: 1, z: 1, L: 1100, W: 900, H: 1100, count: 2, shape: "trapezoid", h1: 999,
      h2: 450, l1: 999, l2: 451, wedgeFlip: true, wedgeSlopeReversed: true, wedgeHeightReversed: true };
    for (const [field, value] of Object.entries(changes)) {
      legacy({ ...original, items: [{ ...original.items[0], [field]: value }] });
      expect(await tool("export_packing_plan"), field).toMatchObject(stale);
    }
    for (const patch of [{ usedWeight: 1 }, { usedVol: 1 }, { warnings: ["stale"] }]) {
      legacy({ ...original, ...patch });
      expect(await tool("export_packing_plan", { format: "xlsx_base64" })).toMatchObject(stale);
    }
    const unplaced = [{ refId: 1, name: lShape.name, count: 1, weight: 10_000, reason: "stale" }];
    writeWorkspace(id, { ...snapshot, updatedAt: readWorkspace(id)!.updatedAt, manualValidation: undefined,
      result: { ...snapshot.result!, unplaced } });
    expect(await tool("export_packing_plan")).toMatchObject(stale);
    expect(await tool("validate_manual_plan")).toMatchObject({ structuredContent: { valid: true } });
    expect(await tool("export_packing_plan")).toHaveProperty("structuredContent");
  });

  it("checks legacy automatic snapshots against the cargo and container inputs", async () => {
    const id = "audit-auto-legacy-fields";
    const tool = client(id);
    await tool("set_goods", { mode: "replace", goods: [box] });
    await tool("run_packing");
    const saved = readWorkspace(id)!;
    const legacy = { ...saved, resultInputSignature: undefined };
    writeWorkspace(id, legacy);
    expect(await tool("export_packing_plan")).toHaveProperty("structuredContent");
    for (const patch of [{ name: "Edited name" }, { group: "Edited group" }, { l: 450 }, { w: 325 }, { h: 200 },
      { weight: 2 }, { qty: 20 }, { shape: "triangle" as const, h2: 0 }, { doNotRoll: true }, { thisWayUp: false }, { doNotStack: true }]) {
      writeWorkspace(id, { ...legacy, updatedAt: readWorkspace(id)!.updatedAt, goods: [{ ...legacy.goods[0], ...patch }] });
      expect(await tool("export_packing_plan"), JSON.stringify(patch)).toMatchObject({ isError: true, content: [{ text: expect.stringContaining("run_packing") }] });
    }
    writeWorkspace(id, { ...legacy, updatedAt: readWorkspace(id)!.updatedAt, container: { ...saved.container, cgap: 10 } });
    expect(await tool("export_packing_plan")).toMatchObject(failed);
  });

  it("scopes identical placement identities to the containing cabinet", async () => {
    const tool = client("audit-placement-cabinet");
    const exact = { l: 300, w: 200, h: 150, doorW: 200, doorH: 150, maxLoad: 50 };
    await tool("configure_fleet", { fleet: [{ type: "exact", dimensions: exact, maxCount: 2 }] });
    await tool("set_goods", { mode: "replace", goods: [{ ...box, orientation: "LWH" }] });
    expect(await tool("run_packing")).toMatchObject({ structuredContent: { result: { containerCount: 2 } } });
    const get = async (index: number) => (await tool("get_container_items", { index })).structuredContent as { items: [
      { placementId: string; x: number; y: number; z: number }
    ] };
    const first = (await get(0)).items[0];
    const second = (await get(1)).items[0];
    expect(first).toMatchObject({ x: second.x, y: second.y, z: second.z, placementId: expect.stringMatching(/^c0:/) });
    expect(second.placementId).toMatch(/^c1:/);
    expect(first.placementId.slice(3)).toBe(second.placementId.slice(3));
    expect(await tool("edit_packed_item", { index: 0, itemIndex: 0, placementId: second.placementId, action: "delete" })).toMatchObject(failed);
  });

  it("chooses a feasible pallet source and keeps the requested pallet inputs", async () => {
    const id = "audit-feasible-pallet";
    const tool = client(id);
    await tool("configure_fleet", { fleet: [
      { type: "high-narrow-door", dimensions: { ...size, h: 2500, doorH: 2500, doorW: 800 } },
      { type: "lower-wide-door", dimensions: { ...size, h: 850, doorH: 850 } },
    ] });
    await tool("set_goods", { mode: "replace", goods: [{ ...box, isPallet: true, palletL: 1200, palletW: 1000,
      palletH: 150, palletPerLayer: 2, palletLayers: 9, perPalletManual: 20 }] });
    expect(readWorkspace(id)?.goods[0]).toMatchObject({ perPallet: 8, perPalletManual: 20, palletLayers: 9, palletResolvedLayers: 4 });
    await tool("configure_fleet", { fleet: [{ type: "high-narrow-door" }] });
    expect(readWorkspace(id)?.goods[0]).toMatchObject({ perPallet: 0, perPalletManual: 20, palletLayers: 9, palletResolvedLayers: 0 });
  });

  it("validates topGap against both the manual source and fleet during manual changes and mode switches", async () => {
    const id = "audit-top-gap-mode";
    const tool = client(id);
    await tool("configure_fleet", { fleet: [{ type: "short", dimensions: size }, { type: "40HQ" }] });
    expect(await tool("set_manual_plan", { container: { type: "40HQ", topGap: size.h }, validate: false })).toMatchObject({
      isError: true, content: [{ text: expect.stringContaining("topGap") }],
    });
    await tool("set_manual_plan", { container: { ...custom, h: 400, doorH: 400 } });
    await tool("set_workspace_settings", { mode: "auto" });
    expect(await tool("configure_fleet", { topGap: 400 })).toMatchObject(failed);
    const saved = readWorkspace(id)!;
    writeWorkspace(id, { ...saved, container: { ...saved.container, topGap: 400 } });
    expect(await tool("set_workspace_settings", { mode: "manual" })).toMatchObject({ isError: true, content: [{ text: expect.stringContaining("topGap") }] });
    expect(readWorkspace(id)?.mode).toBe("auto");
  });

  it("reports both colliding wedges and a separate unsupported wedge", async () => {
    const tool = client("audit-shape-validation");
    const wedge = { ...lShape, l: 300, w: 200, h: 150, h2: 60, l2: 150, qty: 4 };
    await tool("set_goods", { mode: "replace", goods: [wedge] });
    expect(await tool("set_manual_plan", { action: "set", container: custom, rows: [
      { goodId: 1, x: 0, y: 0, z: 0 }, { goodId: 1, x: 0, y: 0, z: 0 },
      { goodId: 1, x: 500, y: 0, z: 400 }, { goodId: 1, x: 1000, y: 0, z: 0 },
    ] })).toMatchObject({ structuredContent: { valid: false, okCount: 1, rowErrors: [
      { row: 1, message: expect.stringContaining("重叠") }, { row: 2, message: expect.stringContaining("重叠") },
      { row: 3, message: expect.stringContaining("支撑不足") },
    ] } });
  });

  it("returns an effective plan index when the requested alternate is unavailable", async () => {
    const tool = client("audit-plan-index");
    const exact = { l: 300, w: 200, h: 150, doorW: 200, doorH: 150, maxLoad: 50 };
    await tool("configure_fleet", { fleet: [{ type: "20GP", dimensions: exact }], fleetMaxTotal: 1 });
    await tool("set_goods", { mode: "replace", goods: [{ ...box, orientation: "LWH" }] });
    expect(await tool("run_packing", { planIndex: 2 })).toMatchObject({ structuredContent: { planApplied: false, result: { selectedPlanIndex: 0 } } });
    expect(await tool("get_workspace_state")).toMatchObject({ structuredContent: { planIdx: 0 } });
    expect(await tool("run_packing")).toMatchObject({ structuredContent: { planApplied: true } });
  });

  it("rejects empty manual container patches and retains an empty fleet draft", async () => {
    const id = "audit-empty-config";
    const tool = client(id);
    await tool("set_goods", { mode: "replace", goods: [box] });
    await tool("set_manual_plan", { action: "set", container: custom, rows: [row] });
    const saved = readWorkspace(id);
    expect(await tool("set_manual_plan", { container: {}, validate: false })).toMatchObject(failed);
    expect(readWorkspace(id)).toEqual(saved);
    expect(await tool("export_packing_plan")).toHaveProperty("structuredContent");
    expect(await tool("configure_fleet", { fleet: [] })).toMatchObject({ structuredContent: { fleet: [], inactiveFleet: [{ type: "40HQ" }] } });
    expect(await tool("run_packing")).toMatchObject(failed);
    expect(await tool("configure_fleet", { fleet: [{ type: "40HQ" }] })).toMatchObject({ structuredContent: { inactiveFleet: [] } });
  });

  it("shows raw preview utilization for overlapping cartons and requires a valid plan to export", async () => {
    const tool = client("audit-overlap-preview");
    const exact = { type: "CUSTOM", l: 300, w: 200, h: 150, doorW: 200, doorH: 150, maxLoad: 50 };
    await tool("set_goods", { mode: "replace", goods: [box] });
    expect(await tool("set_manual_plan", { action: "set", container: exact, rows: [row, row] })).toMatchObject({
      structuredContent: { valid: false, result: { containers: [{ loadRate: 2 }] } },
    });
    expect(await tool("export_packing_plan")).toMatchObject(failed);
  });

  it("rejects corrupt history payloads and reconciles both ID sequences on restore", async () => {
    const id = "audit-history-schema";
    const tool = client(id);
    await tool("set_goods", { mode: "replace", goods: [box] });
    await tool("set_manual_plan", { action: "set", container: custom, rows: [row] });
    const saved = readWorkspace(id)!;
    const manual = [{ ...saved.manual[0], key: 99 }];
    const payload = { ...saved, manual, manualSeq: 0, goods: [{ ...saved.goods[0], id: 50 }], goodsSeq: 0 };
    const malformed = { ...payload, manual: [{ ...manual[0], wedgeFlip: "false" }] };
    const post = (payload: unknown) => postHistoryRoute(new NextRequest("http://127.0.0.1/api/history", {
      method: "POST", body: JSON.stringify({ clientId: id, payload }),
    }));
    expect((await post(malformed)).status).toBe(400);
    expect((await post({ ...payload, resultInputSignature: false })).status).toBe(400);
    for (const patch of [{ orderComparison: {} }, { orderComparison: [{ order: "invalid", containers: 1, unplaced: 0, loadRate: 0.1 }] },
      { _plans: [{ desc: "Invalid", total: "1", loadRate: 0.1 }] }, { rejectedOrders: ["invalid"] }, { _planSel: -1 }, { _planSel: 0.5 }]) {
      expect((await post({ ...payload, result: { ...saved.result, ...patch } })).status).toBe(400);
      expect((await post({ ...payload, lastAuto: { ...saved.result, ...patch } })).status).toBe(400);
    }
    expect((await post({ ...payload, result: { ...saved.result, containers: [{ ...saved.result!.containers[0],
      items: [{ ...saved.result!.containers[0].items[0], wedgeFlip: "false" }] }] } })).status).toBe(400);
    const meta = { clientId: id, title: "Saved plan", mode: "manual" as const, containerName: "CUSTOM", skuCount: 1, boxCount: 1, containerCount: 1, fillRate: 0, totalWeightKg: 1.5 };
    const corrupt = createHistoryRecord({ ...meta, payload: malformed });
    expect(await tool("restore_history", { id: corrupt.id })).toMatchObject(failed);
    const valid = createHistoryRecord({ ...meta, payload });
    expect((await post(payload)).status).toBe(201);
    expect(await tool("restore_history", { id: valid.id })).toHaveProperty("structuredContent");
    expect(readWorkspace(id)).toMatchObject({ goodsSeq: 50, manualSeq: 99 });
    applyRemoteWorkspaceSync(payload);
    expect(buildWorkspaceSnapshot()).toMatchObject({ goodsSeq: 50, manualSeq: 99 });
    expect(await tool("set_manual_plan", { action: "append", rows: [{ goodId: 50 }], validate: false })).toMatchObject({
      structuredContent: { manual: [{ key: 99 }, { key: 100 }] },
    });
  });

  it("hydrates the full workspace after focus arrives at the same revision as the initial GET", async () => {
    const id = "audit-initial-focus";
    const tool = client(id);
    await tool("set_goods", { mode: "replace", goods: [box] });
    await tool("run_packing");
    await tool("focus_sku", { goodId: 1 });
    const focused = getWorkspaceReplay(id, readWorkspace(id)!.updatedAt - 1);
    if (focused?.type !== "workspace_sync") throw new Error("Missing focus event");
    const session = getWorkspaceRoute(new NextRequest(`http://127.0.0.1/api/workspace?clientId=${id}`));
    vi.resetModules();
    const fresh = await import("@/lib/persistence");
    const { useAppStore: store } = await import("@/lib/store");
    let respond!: (value: Response | Promise<Response>) => void;
    const pending = new Promise<Response>((resolve) => { respond = resolve; });
    const storage = new Map<string, string>();
    vi.stubGlobal("window", { setTimeout, clearTimeout, addEventListener: vi.fn(), removeEventListener: vi.fn(),
      localStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) },
    });
    vi.stubGlobal("document", { cookie: `cl_cid=${id}`, addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.stubGlobal("fetch", vi.fn((url: string) => url.startsWith("/api/workspace") ? pending : Promise.resolve(Response.json({ items: [] }))));
    const queued: NonNullable<typeof effects.collect> = [];
    effects.collect = queued;
    fresh.useWorkspacePersistence();
    effects.collect = null;
    const cleanups = queued.map((effect) => effect());
    try {
      fresh.applyRemoteWorkspaceSync(focused.snapshot, focused.uiCommands);
      expect(store.getState()).toMatchObject({ goods: [], result: null, selectedGoodId: 1 });
      respond(session);
      await vi.waitFor(() => expect(store.getState()).toMatchObject({ goods: [{ id: 1, name: box.name }],
        result: { containers: [{ items: [{ refId: 1 }, { refId: 1 }] }] }, skuFocus: { containerIdx: 0, goodId: 1 }, selectedGoodId: 1,
      }));
    } finally {
      for (const cleanup of cleanups) cleanup?.();
      vi.unstubAllGlobals();
    }
  });
});
