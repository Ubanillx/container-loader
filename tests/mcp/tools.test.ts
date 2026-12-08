import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";
import { GET, POST } from "@/app/api/mcp/route";
import { GET as eventsRoute } from "@/app/api/mcp/events/route";
import { codexMcpScope } from "@/lib/mcp/scope";
import { closeHistoryDb, getWorkspaceSession, saveWorkspaceSession } from "@/lib/server/historyDb";
import { saveUploadedFile } from "@/lib/server/uploadedFiles";
import { readWorkspace, subscribeWorkspaceEvents, writeWorkspace } from "@/lib/mcp/workspace-bridge";
import type { WorkspaceEvent } from "@/lib/mcp/events";

const endpoint = "http://127.0.0.1:33771/api/mcp";
const directory = mkdtempSync(path.join(tmpdir(), "container-loader-mcp-"));
const initParams = { capabilities: {}, clientInfo: { name: "test", version: "1" } };

function call(method: string, params?: object, headers?: Record<string, string>) {
  return POST(new NextRequest(endpoint, { method: "POST", headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify({ jsonrpc: "2.0", id: 42, method, params }) }));
}

async function tool(name: string, args: object = {}, headers?: Record<string, string>) {
  const response = await call("tools/call", { name, arguments: args }, headers);
  expect(response.status).toBe(200);
  return (await response.json()).result;
}

beforeAll(() => {
  vi.stubEnv("HISTORY_DB_PATH", path.join(directory, "test.db"));
  vi.stubEnv("UPLOAD_DIR", path.join(directory, "uploads"));
});
afterAll(() => {
  closeHistoryDb();
  vi.unstubAllEnvs();
  rmSync(directory, { recursive: true, force: true });
});

describe("Container Loader Streamable HTTP MCP", () => {
  it("sets, updates, normalizes and validates orientation selections", async () => {
    const clientId = "orientation-picker-mcp";
    const cargo = { name: "Selected carton", l: 720, w: 670, h: 130, weight: 10, qty: 2 };
    expect(await tool("set_goods", { clientId, mode: "replace", goods: [{ ...cargo, doNotRoll: true,
      allowedOrientations: ["LHW", "LWH", "LHW"] }] })).toMatchObject({ structuredContent: { goodsCount: 1 } });
    const good = () => readWorkspace(clientId)!.goods[0];
    expect(good()).toMatchObject({ orientation: "auto", allowedOrientations: ["LWH", "LHW"], doNotRoll: false, thisWayUp: false });

    const patch = (fields: object) => tool("update_good", { clientId, id: good().id, patch: fields });
    expect(await patch({ allowedOrientations: [] })).toMatchObject({ isError: true });
    expect(await patch({ allowedOrientations: ["XYZ"] })).toMatchObject({ isError: true });
    expect(good().allowedOrientations).toEqual(["LWH", "LHW"]);
    expect(await patch({ allowedOrientations: ["HLW", "LHW"], allowRotate: false })).toMatchObject({
      structuredContent: { good: { allowedOrientations: ["LHW", "HLW"], allowRotate: true } },
    });
    await patch({ allowRotate: false });
    expect(good()).toMatchObject({ orientation: "LHW", allowRotate: false });
    expect(good()).not.toHaveProperty("allowedOrientations");

    await patch({ allowedOrientations: ["LWH", "WLH"] });
    expect(good()).toMatchObject({ orientation: "auto", thisWayUp: true, noSideLay: true, noStand: true, allowRotate: true });
    expect(good()).not.toHaveProperty("allowedOrientations");
  });

  it("sets, validates, packs and appends L-carton documents with both cutout dimensions", async () => {
    const clientId = "l-shape-cargo-workspace";
    const item = { name: "L-carton", l: 1000, l2: 500, w: 800, h: 1000, h2: 500, shape: "l_shaped", weight: 10, qty: 2 };
    expect(await tool("set_goods", { clientId, mode: "replace", goods: [item] })).toMatchObject({ structuredContent: { goodsCount: 1 } });
    expect(await tool("set_goods", { clientId, mode: "replace", goods: [{ ...item, l2: 1000 }] })).toMatchObject({ isError: true });
    expect(readWorkspace(clientId)?.goods[0]).toMatchObject(item);
    expect(await tool("run_packing", { clientId })).toMatchObject({ structuredContent: { result: { containerCount: 1, unplacedCount: 0 } } });
    expect(readWorkspace(clientId)?.result?.containers[0].usedVol).toBe(1200e6);
    const content = "38 L型箱 1000/500 * 1000/500 * 800 mm 10 kg 2 pcs";
    expect(await tool("import_cargo_document", { clientId, content, mode: "append", dryRun: true })).toMatchObject({
      structuredContent: { parsedCount: 1, applied: false, goods: [expect.objectContaining({ shape: "l_shaped", l2: 500, h2: 500 })] },
    });
    expect(readWorkspace(clientId)?.goods).toHaveLength(1);
    expect(await tool("import_cargo_document", { clientId, content, mode: "append" })).toMatchObject({ structuredContent: { applied: true, goodsCount: 2 } });
    expect(await tool("run_packing", { clientId })).toMatchObject({ structuredContent: { result: { containerCount: 1, unplacedCount: 0 } } });
    expect(readWorkspace(clientId)?.result?.containers[0].usedVol).toBe(2400e6);
  });

  it("sets and loads wedge cartons, previews document drafts, and appends confirmed imports", async () => {
    const clientId = "wedge-cargo-workspace";
    const item = { name: "Triangle", l: 600, w: 400, h: 400, h2: 0, shape: "triangle", weight: 10, qty: 2 };
    expect(await tool("set_goods", { clientId, mode: "replace", goods: [item] })).toMatchObject({
      structuredContent: { added: [expect.objectContaining({ name: "Triangle" })] },
    });
    expect(readWorkspace(clientId)?.goods[0]).toMatchObject({ shape: "triangle", h2: 0 });
    expect(await tool("run_packing", { clientId })).toMatchObject({ structuredContent: { result: { containerCount: 1, unplacedCount: 0 } } });
    const packed = readWorkspace(clientId)!.result!.containers[0];
    expect(packed.usedVol).toBe(96000000);
    expect(packed.items.map(({ wedgeFlip }) => wedgeFlip)).toEqual([false, true]);
    const content = "| Name | Dimensions | Shape | Qty |\n|---|---|---|---|\n| Trapezoid | 600×400×400/100 | 37 | 2 |";
    expect(await tool("import_cargo_document", { clientId, content, mode: "append", dryRun: true })).toMatchObject({
      structuredContent: { parsedCount: 1, applied: false, goods: [expect.objectContaining({ shape: "trapezoid", h2: 100 })] },
    });
    expect(readWorkspace(clientId)?.goods).toHaveLength(1);
    expect(await tool("import_cargo_document", { clientId, content, mode: "append" })).toMatchObject({
      structuredContent: { applied: true, goodsCount: 2 },
    });
    expect(await tool("run_packing", { clientId })).toMatchObject({ structuredContent: { result: { containerCount: 1, unplacedCount: 0 } } });
    expect(readWorkspace(clientId)?.result?.containers[0].usedVol).toBe(216000000);
    expect(await tool("set_goods", { clientId, mode: "replace", goods: [{ ...item, shape: "trapezoid" }] })).toMatchObject({ isError: true });
    expect(readWorkspace(clientId)?.goods).toHaveLength(2);
  });

  it("negotiates both versions, acknowledges notifications and publishes input schemas", async () => {
    for (const protocolVersion of ["2025-06-18", "2025-03-26"]) {
      const response = await call("initialize", { ...initParams, protocolVersion });
      expect(await response.json()).toMatchObject({ jsonrpc: "2.0", id: 42, result: { protocolVersion, capabilities: { tools: {}, resources: {} } } });
    }
    const notice = new NextRequest(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"jsonrpc":"2.0","method":"notifications/initialized"}' });
    expect((await POST(notice)).status).toBe(202);
    const { result } = await (await call("tools/list")).json();
    expect(result.tools).toHaveLength(14);
    expect(result.tools).toContainEqual(expect.objectContaining({ name: "import_cargo_document",
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false } }));
    expect(result.tools).toContainEqual(expect.objectContaining({ name: "read_uploaded_file",
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false } }));
    expect(result.tools.every((entry: { inputSchema: { additionalProperties: boolean } }) => entry.inputSchema.additionalProperties === false)).toBe(true);
    expect(await (await call("ping")).json()).toMatchObject({ result: {} });
    expect(await (await call("resources/list")).json()).toMatchObject({ result: { resources: [{ uri: "container-loader://workspace/current" }] } });
    expect(await (await call("resources/templates/list")).json()).toMatchObject({ result: { resourceTemplates: [] } });
    expect(GET().status).toBe(405);
  });

  it("reads original uploaded workbook and text files and imports cargo across all sheets", async () => {
    const clientId = "uploaded-mcp-cargo";
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([["Name", "Length (cm)", "Width (cm)", "Height (cm)", "Qty"], ["First crate", 60, 40, 30, 2]]), "First");
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([["Name", "Dimensions", "Weight", "Qty"], ["Last crate", "700 x 500 x 350 mm", "9 kg", 3]]), "Second");
    const excel = saveUploadedFile(clientId, { name: "cargo.xlsx", mimeType: "", bytes: XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer });
    const source = `\uFEFFText crate 800 x 400 x 350 mm 6 kg 4 pcs\n${"padding ".repeat(4000)}`;
    const text = saveUploadedFile(clientId, { name: "cargo.txt", mimeType: "text/plain", bytes: Buffer.from(source) });
    const scope = { "x-container-loader-scope": codexMcpScope(clientId) };
    expect(await tool("read_uploaded_file", { clientId: "other-workspace", fileId: excel.fileId }, scope)).toMatchObject({ isError: true });
    expect(await tool("import_cargo_document", { clientId: "other-workspace", fileId: excel.fileId })).toMatchObject({ isError: true });
    expect(await tool("read_uploaded_file", { fileId: excel.fileId }, scope)).toMatchObject({ structuredContent: {
      name: "cargo.xlsx", sizeBytes: excel.sizeBytes, mimeType: excel.mimeType, text: expect.stringContaining("Last crate"), hasMore: false,
    } });
    const first = await tool("read_uploaded_file", { fileId: text.fileId, limit: 24_000 }, scope);
    expect(first.structuredContent).toMatchObject({ name: "cargo.txt", totalChars: source.length - 1, hasMore: true, nextOffset: 24_000 });
    const last = await tool("read_uploaded_file", { fileId: text.fileId, offset: first.structuredContent.nextOffset }, scope);
    expect(last.structuredContent.hasMore).toBe(false);
    expect(first.structuredContent.text + last.structuredContent.text).toBe(source.slice(1));
    expect(readWorkspace(clientId)).toBeNull();

    expect(await tool("import_cargo_document", { fileId: excel.fileId, dryRun: true }, scope)).toMatchObject({ structuredContent: { applied: false, parsedCount: 2 } });
    expect(await tool("import_cargo_document", { fileId: excel.fileId }, scope)).toMatchObject({ structuredContent: { applied: true, parsedCount: 2, goodsCount: 2 } });
    expect(await tool("import_cargo_document", { fileId: text.fileId, mode: "append" }, scope)).toMatchObject({ structuredContent: { applied: true, parsedCount: 1, goodsCount: 3 } });
    expect(readWorkspace(clientId)?.goods).toMatchObject([
      { name: "First crate", l: 600, w: 400, h: 300, qty: 2 },
      { name: "Last crate", l: 700, w: 500, h: 350, weight: 9, qty: 3 },
      { name: "Text crate", l: 800, w: 400, h: 350, weight: 6, qty: 4 },
    ]);
  });

  it("rejects stale or forged scope, cross-origin, and malformed tool inputs", async () => {
    expect((await call("tools/list", undefined, { Origin: "https://elsewhere.example" })).status).toBe(403);
    expect((await call("tools/list", undefined, { "x-forwarded-for": "192.0.2.80" })).status).toBe(403);
    expect((await call("tools/list", undefined, { "x-container-loader-scope": "forged.bad" })).status).toBe(403);
    expect(await tool("set_goods", { clientId: "bad-input", mode: "replace", goods: [{ name: "Part", l: "100", w: 20, h: 20, weight: 4, qty: 1 }] })).toMatchObject({ isError: true });
    expect(await tool("configure_fleet", { clientId: "bad-input", fleet: [{ type: "custom", maxCount: 1 }] })).toMatchObject({ isError: true });
    expect(await tool("update_good", { clientId: "bad-input", id: 1, name: "duplicate selector", patch: { qty: 10 } })).toMatchObject({ isError: true });
    expect(await tool("open_panel", { clientId: "bad-input", extra: true })).toMatchObject({ isError: true });
    expect(readWorkspace("bad-input")).toBeNull();
  });

  it("writes goods, runs the mixed-fleet engine and emits the exact workspace and UI commands", async () => {
    const id = "mcp-fleet-test";
    const changes: WorkspaceEvent[] = [];
    const release = subscribeWorkspaceEvents(id, (event) => changes.push(event), true);
    try {
      const set = await tool("set_goods", { mode: "replace", goods: [
        { name: "Tall rack", l: 11500, w: 2200, h: 2500, weight: 800, qty: 1, doNotRoll: true, maxStack: 1 },
        { name: "Equipment crate", l: 5500, w: 2200, h: 2100, weight: 500, qty: 1, doNotRoll: true },
        { name: "Oversize", l: 14000, w: 2300, h: 2650, weight: 500, qty: 1, doNotRoll: true },
      ] });
      expect(set.structuredContent.goodsCount).toBe(3);
      expect(await tool("configure_fleet", { fleet: [{ type: "20GP", maxCount: 1, cost: 1 }, { type: "40HQ", maxCount: 1, cost: 2 }],
        fleetMaxTotal: 2, cgap: 0, balanceLength: true, packOrder: "inside" })).toMatchObject({ structuredContent: { fleetEnabled: true, fleetMaxTotal: 2 } });
      const packing = await tool("run_packing");
      expect(packing.structuredContent.result).toMatchObject({ containerCount: 2, unplacedCount: 1, unplaced: [{ name: "Oversize", reasonCode: "exceeds_dimensions", reason: expect.any(String) }] });
      expect(packing.structuredContent.result.containers.map((c: { type: string }) => c.type).sort()).toEqual(["20GP", "40HQ"]);
      expect(packing.structuredContent.result.containers.reduce((kg: number, c: { usedWeightKg: number }) => kg + c.usedWeightKg, 0)).toBe(1300);
      const workbench = await tool("get_workspace_state");
      expect(workbench.structuredContent).toMatchObject({ clientId: id, dimensionUnit: "mm", weightUnit: "kg", result: packing.structuredContent.result });
      const stored = readWorkspace(id)!;
      expect(stored.goods[0]).toMatchObject({ maxLayers: 1, doNotRoll: true });
      expect(stored.resultSourceSignature).toBeTruthy();
      expect(stored.result?.containers[0].items[0]).toMatchObject({ x: expect.any(Number), y: expect.any(Number), z: expect.any(Number) });
      expect(await tool("select_container", { containerNumber: 2 })).toMatchObject({ structuredContent: { index: 1 } });
      const focus = await tool("focus_sku", { name: "Tall rack" });
      expect(focus.structuredContent.goodId).toBe(stored.goods[0].id);
      expect(await tool("open_panel", { dockTab: "summary", dockCollapsed: false, leftCollapsed: true })).toMatchObject({ structuredContent: { dockTab: "summary", leftCollapsed: true } });
      expect(changes.map((event) => event.sourceTool)).toEqual(["set_goods", "configure_fleet", "run_packing", "select_container", "focus_sku", "open_panel"]);
      expect(changes[4]).toMatchObject({ type: "workspace_sync", clientId: id, uiCommands: [{ type: "focus_sku", goodId: stored.goods[0].id }] });
      expect(changes.map((event) => event.updatedAt)).toEqual([...new Set(changes.map((event) => event.updatedAt))].sort((a, b) => a - b));
      saveWorkspaceSession(id, changes[2].updatedAt, { stale: true });
      expect(getWorkspaceSession(id)?.updatedAt).toBe(changes[5].updatedAt);
      const saved = await tool("save_history", { title: "Mixed fleet fixture" });
      expect((await tool("list_history")).structuredContent.items).toMatchObject([{ id: saved.structuredContent.item.id, containerCount: 2 }]);
      await tool("update_good", { id: stored.goods[0].id, patch: { weight: 1000 } });
      await tool("remove_good", { name: "Equipment crate" });
      expect(readWorkspace(id)?.goods).toHaveLength(2);
      await tool("restore_history", { id: saved.structuredContent.item.id });
      expect(readWorkspace(id)?.goods[0].weight).toBe(800);
      expect(changes.some((event) => event.type === "ui_command" && event.sourceTool === "save_history")).toBe(true);
    } finally { release(); }
  });

  it("streams updates, replays the latest mutation on reconnect, and scopes tools to the Codex thread", async () => {
    const id = "mcp-events-test";
    const scope = { "x-container-loader-scope": codexMcpScope(id) };
    const disconnect = new AbortController();
    const request = () => new NextRequest(`${endpoint}/events?clientId=${id}`, { signal: disconnect.signal });
    const feed = eventsRoute(request()).body!.getReader();
    try {
      expect(new TextDecoder().decode((await feed.read()).value)).toContain(": connected");
      expect(await tool("set_goods", { clientId: "other-client", mode: "replace", goods: [] }, scope)).toMatchObject({ isError: true });
      const result = await tool("set_goods", { mode: "replace", goods: [{ name: "Box", l: 600, w: 400, h: 400, weight: 12, qty: 4 }] }, scope);
      expect(result.structuredContent.goodsCount).toBe(1);
      const update = new TextDecoder().decode((await feed.read()).value);
      expect(update).toContain("event: workspace_sync");
      expect(update).toContain('"name":"Box"');
      expect(await (await call("resources/read", { uri: "container-loader://workspace/current" }, scope)).json()).toMatchObject({ result: { contents: [{ text: expect.stringContaining(id) }] } });
      const replay = eventsRoute(request()).body!.getReader();
      await replay.read();
      expect(new TextDecoder().decode((await replay.read()).value)).toContain('"sourceTool":"set_goods"');
      await replay.cancel();
      disconnect.abort();
      expect((await feed.read()).done).toBe(true);
    } finally { await feed.cancel(); }
  });
});

describe("import_cargo_document", () => {
  it("replaces cargo from bilingual packing text, persists the reset, and emits workspace_sync SSE", async () => {
    const clientId = "document-replace";
    await tool("set_goods", { clientId, mode: "replace", goods: [{ name: "Old crate", l: 600, w: 400, h: 400, weight: 12, qty: 2 }] });
    await tool("run_packing", { clientId });
    const previous = readWorkspace(clientId)!;
    expect(previous.result).toBeTruthy();
    expect(previous.lastAuto).toBeTruthy();
    expect(previous.resultSourceSignature).toBeTruthy();
    writeWorkspace(clientId, { ...previous, updatedAt: previous.updatedAt + 1, activeContainer: 1,
      manual: [{ key: 1, goodId: previous.goods[0].id, x: "0", y: "0", z: "0", orient: "LWH" }] });
    const cursor = readWorkspace(clientId)!.updatedAt;
    const events = eventsRoute(new NextRequest(`${endpoint}/events?clientId=${clientId}&since=${cursor}`)).body!.getReader();
    try {
      await events.read();
      const imported = await tool("import_cargo_document", { clientId, content: [
        "装箱单 / Packing list", "1. 木箱 62×41×33 cm，单重 8500g，12 箱", "Steel rack: 1.2*0.6*0.5m, 24 kg, Qty: 3",
        "Small crate | 620 x 410 x 330 mm × 5", "Missing dimensions | 8 pcs",
      ].join("\n") });
      expect(imported.structuredContent).toMatchObject({ parsedCount: 3, skippedCount: 2, applied: true, goodsCount: 3 });
      const stored = readWorkspace(clientId)!;
      expect(stored).toMatchObject({ activeContainer: 0, result: null, lastAuto: null, resultSourceSignature: null, manual: [],
        goods: [{ name: "木箱", l: 620, w: 410, h: 330, weight: 8.5, qty: 12 },
          { name: "Steel rack", l: 1200, w: 600, h: 500, weight: 24, qty: 3 },
          { name: "Small crate", l: 620, w: 410, h: 330, weight: 0, qty: 5 }] });
      expect(stored.goods[0].id).toBeGreaterThan(previous.goods[0].id);
      expect(getWorkspaceSession(clientId)?.payload).toMatchObject({ goods: stored.goods, result: null });
      const frame = new TextDecoder().decode((await events.read()).value);
      expect(frame).toContain("event: workspace_sync");
      expect(frame).toContain('"sourceTool":"import_cargo_document"');
      expect(frame).toContain('"name":"木箱"');
    } finally { await events.cancel(); }
  });

  it("appends CSV, Markdown and TSV tables with translated headers and dimension and weight units", async () => {
    const clientId = "document-append";
    const documents = [
      'Product Name,Length (cm),Width (mm),Height (m),Unit Weight (g),Qty\n"Box, white",62,410,0.33,2500,4\nTotal,62,410,0.33,2500,4',
      "| 品名 | 外箱尺寸 | 单重 | 箱数 |\n| :--- | --- | ---: | --- |\n| 椅子 | 62*41*33cm | 2300 g | 3 箱 |\n| 无效 | — | 40 | 2 |",
      "商品名\t長\t幅\t高さ\t単重\t数量\n台\t62\t41\t33\t2.5kg\t4",
    ];
    for (const [index, content] of documents.entries()) {
      const result = await tool("import_cargo_document", { clientId, mode: "append", content, defaultUnit: "cm" });
      expect(result.structuredContent).toMatchObject({ parsedCount: 1, applied: true, goodsCount: index + 1 });
    }
    expect(readWorkspace(clientId)?.goods).toMatchObject([
      { name: "Box, white", l: 620, w: 410, h: 330, weight: 2.5, qty: 4 },
      { name: "椅子", l: 620, w: 410, h: 330, weight: 2.3, qty: 3 },
      { name: "台", l: 620, w: 410, h: 330, weight: 2.5, qty: 4 },
    ]);
  });

  it.each(["xlsx", "xls", "csv"] as const)("reads a Base64 %s workbook through the MCP endpoint", async (format) => {
    const clientId = `document-${format}`;
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
      ["品名", "長 (cm)", "幅 (mm)", "高 (m)", "単重 (g)", "数量"], ["First SKU", 62, 410, 0.33, 3500, 6],
    ]), "Cargo");
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["Name", "L", "W", "H"], ["Ignored", 10, 20, 30]]), "Other");
    const spreadsheetBase64 = XLSX.write(book, { bookType: format, type: "base64" }) as string;
    const imported = await tool("import_cargo_document", { clientId, filename: `cargo.${format}`, spreadsheetBase64 });
    expect(imported.structuredContent).toMatchObject({ parsedCount: 1, applied: true });
    expect(readWorkspace(clientId)?.goods).toMatchObject([{ name: "First SKU", l: 620, w: 410, h: 330, weight: 3.5, qty: 6 }]);
  });

  it("accepts up to 6 MiB of decoded spreadsheet data through the MCP endpoint", async () => {
    const filename = "large.csv";
    const clientId = "document-large";
    const maxSize = 6 * 1024 * 1024;
    const content = "Name,L,W,H\nLarge file,620,410,330\n";
    const encode = (size: number) => Buffer.from(content.padEnd(size, "\n")).toString("base64");
    const result = await tool("import_cargo_document", { clientId, filename, spreadsheetBase64: encode(maxSize) });
    expect(result.structuredContent).toMatchObject({ parsedCount: 1, applied: true });
    expect(await tool("import_cargo_document", { clientId, filename, spreadsheetBase64: encode(maxSize + 1) })).toMatchObject({ isError: true });
  });

  it("previews at most 200 JSON drafts without writing or sending an event", async () => {
    const clientId = "document-preview";
    const changes: WorkspaceEvent[] = [];
    const release = subscribeWorkspaceEvents(clientId, (event) => changes.push(event));
    try {
      const item = { name: "Crate", l: 0.62, w: "41cm", h: "330mm", weight: "1,500g", qty: 4 };
      const content = JSON.stringify([...Array.from({ length: 201 }, () => item), { ...item, l: -1 }]);
      const result = await tool("import_cargo_document", { clientId, content, defaultUnit: "m", dryRun: true });
      expect(result.structuredContent).toMatchObject({ parsedCount: 200, truncatedCount: 1, skippedCount: 1, applied: false, needsExtraction: false });
      expect(result.structuredContent.goods[0]).toEqual({ name: "Crate", l: 620, w: 410, h: 330, weight: 1.5, qty: 4 });
      expect(readWorkspace(clientId)).toBeNull();
      expect(changes).toEqual([]);
    } finally { release(); }
  });

  it("leaves the workspace intact when dimensions are unavailable or validation fails", async () => {
    const clientId = "document-unrecognized";
    await tool("set_goods", { clientId, mode: "replace", goods: [{ name: "Keep", l: 600, w: 400, h: 400, weight: 12, qty: 2 }] });
    const previous = readWorkspace(clientId);
    const result = await tool("import_cargo_document", { clientId, content: "Packing list: 3 crates and 2 chairs" });
    expect(result.structuredContent).toMatchObject({ parsedCount: 0, applied: false, needsExtraction: true, hint: expect.stringContaining("set_goods") });
    for (const args of [{}, { content: " ", spreadsheetBase64: "@@==" }, { spreadsheetBase64: "@@==" },
      { content: "x".repeat(200_001) }, { content: "Too many 60×40×30 cm 12001箱" }, { content: "Crate 60×40×30 cm", mode: "delete" }]) {
      expect(await tool("import_cargo_document", { clientId, ...args })).toMatchObject({ isError: true });
    }
    expect(readWorkspace(clientId)).toEqual(previous);
  });
});
