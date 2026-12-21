import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";
import { jsPDF } from "jspdf";
import { GET, POST } from "@/app/api/mcp/route";
import { GET as eventsRoute } from "@/app/api/mcp/events/route";
import { codexMcpScope } from "@/lib/mcp/scope";
import { closeHistoryDb, getWorkspaceSession, saveWorkspaceSession } from "@/lib/server/historyDb";
import { saveUploadedFile } from "@/lib/server/uploadedFiles";
import { readWorkspace, subscribeWorkspaceEvents, writeWorkspace } from "@/lib/mcp/workspace-bridge";
import type { WorkspaceEvent } from "@/lib/mcp/events";
import { importGoodsFromFile } from "@/lib/importers/excel";
import { manualOrientationLock, resolveOrientationLock } from "@/lib/packing/orientation";
import { abbreviateToolPayload } from "@/lib/codex/tool-outcome";
import { isWorkspaceSnapshot } from "@/lib/mcp/snapshot";

const endpoint = "http://127.0.0.1:33771/api/mcp";
const directory = mkdtempSync(path.join(tmpdir(), "container-loader-mcp-"));
const initParams = { capabilities: {}, clientInfo: { name: "test", version: "1" } };
const usageGuideUri = "container-loader://guide/usage";
const workspaceUri = "container-loader://workspace/current";

type PublishedSchema = {
  description?: string;
  properties?: Record<string, PublishedSchema>;
  additionalProperties?: boolean;
  items?: PublishedSchema;
};

function expectFieldDescriptions(schema: PublishedSchema, path: string) {
  if (schema.properties) expect(schema.additionalProperties, path).toBe(false);
  for (const [name, field] of Object.entries(schema.properties ?? {})) {
    const fieldPath = `${path}.${name}`;
    expect(field.description, fieldPath).toMatch(/\p{Script=Han}/u);
    expectFieldDescriptions(field, fieldPath);
  }
  if (schema.items) expectFieldDescriptions(schema.items, `${path}[]`);
}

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
  it("keeps doNotRoll authoritative for a single explicit pose and derives physical flags after it is cleared", async () => {
    const clientId = "locked-single-pose";
    const cargo = { name: "Keep upright", l: 600, w: 400, h: 250, weight: 8, qty: 1 };
    const set = (fields: object) => tool("set_goods", { clientId, mode: "replace", goods: [{ ...cargo, ...fields }] });
    expect(await set({ doNotRoll: true, allowRotate: true })).toMatchObject({ isError: true,
      content: [{ text: "doNotRoll 与 allowRotate 不能同时为 true" }] });
    expect(await set({ doNotRoll: true, orientation: "LHW" })).toMatchObject({ isError: true });
    await set({ doNotRoll: true });
    const original = readWorkspace(clientId)!;
    const patch = (fields: object) => tool("update_good", { clientId, id: original.goods[0].id, patch: fields });
    expect(await patch({ orientation: "LHW" })).toMatchObject({ isError: true, content: [{ text: expect.stringContaining("doNotRoll: false") }] });
    expect(await patch({ allowRotate: true, orientation: "LHW" })).toMatchObject({ isError: true });
    expect(readWorkspace(clientId)).toEqual(original);
    const stale = { ...original.goods[0], orientation: "LHW" as const };
    expect(manualOrientationLock(stale)).toBeNull();
    expect(resolveOrientationLock(stale, { h: 1000, w: 1000, uniformOrientation: true }, 0)).toBeNull();
    expect(await patch({ doNotRoll: false, orientation: "LHW" })).toMatchObject({ structuredContent: {
      good: { orientation: "LHW", doNotRoll: false, thisWayUp: false, noSideLay: false, noStand: true, allowSideW: true, allowRotate: false },
    } });
    expect(await patch({ orientation: "LWH" })).toMatchObject({ structuredContent: {
      good: { orientation: "LWH", thisWayUp: true, allowRotate: false, noSideLay: true, noStand: true },
    } });
  });

  it("rejects incompatible arguments in the published MCP schema before mutating state", async () => {
    const clientId = "strict-mcp-schema";
    const row = { goodId: 1, x: 0, y: 0, z: 0 };
    const cases: [string, object][] = [
      ["update_good", { id: 1, patch: {} }], ["update_good", { id: 1, name: "Box", patch: { weight: 1 } }],
      ["update_good", { id: 1, patch: { maxLayers: 1, maxStack: 2 } }],
      ["update_good", { id: 1, patch: { perPallet: 1, perPalletManual: 2 } }],
      ["set_workspace_settings", {}], ["open_panel", {}], ["update_history", { id: "only-id" }],
      ["delete_history", { clearUnpinned: false }], ["delete_history", { id: "item", clearUnpinned: true }],
      ["select_container", { viewScope: "all", index: 0 }], ["focus_sku", { goodId: 1, index: 0, containerNumber: 1 }],
      ["get_container_items", { name: "Box", goodId: 1 }], ["edit_packed_item", { action: "delete", itemIndex: 0, index: 0, containerNumber: 1 }],
      ["set_manual_plan", { action: "clear", rows: [] }], ["set_manual_plan", { action: "append", row }],
      ["set_manual_plan", { action: "set", rows: [row], rowNumber: 1 }], ["set_manual_plan", { action: "set", rows: [{ x: 0 }] }],
      ["set_manual_plan", { action: "remove", key: 1, rowNumber: 1 }], ["set_manual_plan", { action: "remove", key: 1, row }],
      ["set_manual_plan", { action: "update", key: 1, row: {} }], ["set_manual_plan", { action: "update", key: 1, row, rows: [] }],
      ["set_manual_plan", { action: "update", key: 1, row: { goodId: 1, name: "Box" } }],
      ["set_manual_plan", { action: "import_from_auto", row }],
      ["set_manual_plan", { action: "import_from_auto", sourceContainerIndex: 0, sourceContainerNumber: 1 }],
      ["set_manual_plan", { action: "generate_by_qty", key: 1 }], ["set_manual_plan", { container: { type: "40HQ" }, rows: [] }],
    ];
    for (const [name, args] of cases) {
      expect(await tool(name, { clientId, ...args }), `${name} ${JSON.stringify(args)}`).toMatchObject({
        isError: true, content: [{ text: expect.stringContaining("arguments") }],
      });
    }
    expect(readWorkspace(clientId)).toBeNull();
  });

  it("exports a readable localized import template before packing and abbreviates only the chat payload", async () => {
    const clientId = "download-template";
    const { structuredContent: data } = await tool("export_packing_plan", { clientId, format: "template_xlsx_base64", lang: "en" });
    expect(data).toMatchObject({ filename: "container_loading_template.xlsx", sizeBytes: expect.any(Number) });
    const bytes = Buffer.from(data.base64, "base64");
    const workbook = XLSX.read(bytes, { type: "buffer" });
    expect(bytes.length).toBe(data.sizeBytes);
    expect(workbook.SheetNames).toEqual(["Template"]);
    expect(XLSX.utils.sheet_to_json(workbook.Sheets.Template)).toHaveLength(3);
    expect(await tool("import_cargo_document", { clientId, spreadsheetBase64: data.base64, dryRun: true })).toMatchObject({
      structuredContent: { sheetCount: 1, parsedCount: 3, skippedCount: 0 },
    });
    expect(abbreviateToolPayload(data)).toMatchObject({ filename: data.filename, sizeBytes: data.sizeBytes, base64: expect.stringContaining("characters") });
    expect(abbreviateToolPayload({ spreadsheetBase64: data.base64 })).not.toEqual({ spreadsheetBase64: data.base64 });
    expect(readWorkspace(clientId)).toBeNull();
  });

  it("accepts legacy snapshots and checks modern optional geometry, row keys, flags and validation", async () => {
    const clientId = "snapshot-optional-validation";
    const cargo = { name: "Triangular", shape: "triangle", l: 200, w: 100, h: 100, h2: 25, allowWedgePair: false, qty: 1, weight: 2 };
    await tool("set_goods", { clientId, mode: "replace", goods: [cargo] });
    await tool("set_manual_plan", { clientId, action: "set", rows: [{ goodId: 1, x: 0, y: 0, z: 0, orient: "LWH" }] });
    const saved = readWorkspace(clientId)!;
    expect(isWorkspaceSnapshot(saved)).toBe(true);
    expect(isWorkspaceSnapshot({ ...saved, manualValidation: undefined })).toBe(true);
    expect(isWorkspaceSnapshot({ ...saved, manualValidation: null })).toBe(true);
    for (const fields of [{ shape: 36 }, { shape: "cube" }, { h2: "25" }, { l2: -1 }, { allowWedgePair: 1 }, { allowedOrientations: ["XYZ"] }, { allowedOrientations: [] }]) {
      expect(isWorkspaceSnapshot({ ...saved, goods: [{ ...saved.goods[0], ...fields }] })).toBe(false);
    }
    for (const flag of ["wedgeFlip", "wedgeSlopeReversed", "wedgeHeightReversed"]) {
      expect(isWorkspaceSnapshot({ ...saved, manual: [{ ...saved.manual[0], [flag]: "false" }] })).toBe(false);
    }
    expect(isWorkspaceSnapshot({ ...saved, manual: [...saved.manual, saved.manual[0]] })).toBe(false);
    expect(isWorkspaceSnapshot({ ...saved, manual: Array.from({ length: 2001 }, (_, i) => ({ ...saved.manual[0], key: i + 1 })) })).toBe(false);
    expect(isWorkspaceSnapshot({ ...saved, manualValidation: { ...saved.manualValidation, valid: false } })).toBe(false);
    expect(isWorkspaceSnapshot({ ...saved, manualValidation: { ...saved.manualValidation, errorKeys: ["1"] } })).toBe(false);
  });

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
      const reply = await response.json();
      expect(reply).toMatchObject({ jsonrpc: "2.0", id: 42, result: { protocolVersion, capabilities: { tools: {}, resources: {} } } });
      const { instructions } = reply.result;
      expect(instructions).toMatch(/\S/);
      for (const term of ["triangle", "trapezoid", "l_shaped", "h2", "l2", "allowWedgePair", "batch_add_slip_sheets", "angleDeg", usageGuideUri]) {
        expect(instructions).toContain(term);
      }
      expect(instructions).toContain("严禁将三角箱、梯形箱或 L 型箱拆成多个方箱/阶梯方箱近似");
    }
    const notice = new NextRequest(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"jsonrpc":"2.0","method":"notifications/initialized"}' });
    expect((await POST(notice)).status).toBe(202);
    const { result } = await (await call("tools/list")).json();
    expect(result.tools.map(({ name }: { name: string }) => name)).toEqual([
      "get_workspace_state", "set_goods", "update_good", "remove_good", "configure_fleet", "run_packing", "select_container",
      "focus_sku", "open_panel", "list_history", "save_history", "restore_history", "import_cargo_document", "read_uploaded_file",
      "set_workspace_settings", "get_theory_capacity", "get_container_items", "edit_packed_item", "edit_slip_sheet", "batch_add_slip_sheets", "set_manual_plan", "validate_manual_plan",
      "update_history", "delete_history", "export_packing_plan", "run_batch_operations", "batch_pack_scenarios",
    ]);
    expect(result.tools).toContainEqual(expect.objectContaining({ name: "import_cargo_document",
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false } }));
    expect(result.tools).toContainEqual(expect.objectContaining({ name: "read_uploaded_file",
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false } }));
    for (const entry of result.tools) {
      expect(entry.description, entry.name).toMatch(/\p{Script=Han}/u);
      expectFieldDescriptions(entry.inputSchema, entry.name);
    }
    for (const name of ["run_batch_operations", "batch_pack_scenarios"]) {
      expect(result.tools.find((entry: { name: string }) => entry.name === name).annotations)
        .toEqual({ readOnlyHint: false, destructiveHint: true, openWorldHint: false });
    }
    expect(await (await call("ping")).json()).toMatchObject({ result: {} });
    expect(await (await call("resources/list")).json()).toMatchObject({ result: { resources: [
      { uri: workspaceUri, description: expect.stringMatching(/\S/), mimeType: "application/json" },
      { uri: usageGuideUri, description: expect.stringMatching(/\S/), mimeType: "text/markdown" },
    ] } });
    expect(await (await call("resources/templates/list")).json()).toMatchObject({ result: { resourceTemplates: [] } });
    expect(GET().status).toBe(405);
  });

  it("serves the full usage guide without an active workspace and provides valid native cargo examples", async () => {
    expect(await (await call("resources/read", { uri: workspaceUri })).json()).toMatchObject({ error: { code: -32002 } });
    const reply = await (await call("resources/read", { uri: usageGuideUri })).json();
    expect(reply).toMatchObject({ result: { contents: [{ uri: usageGuideUri, mimeType: "text/markdown", text: expect.stringMatching(/\S/) }] } });
    expect(reply.result.contents[0].text.match(/^.*`open_panel` 至少提交一项.*$/m)?.[0]).toContain("`guide`");
    // A caller that omits planIndex gets the default recommendation, which is not
    // always card 0; the guide must not claim otherwise.
    expect(reply.result.contents[0].text).not.toContain("（0–2，默认 0）");
    expect(reply.result.contents[0].text).toMatch(/省略时采用默认推荐方案/);
    // Fixed demand above the recommendation picks a bigger card, so the default
    // can land on index 0 even though it is not the recommended card.
    expect(reply.result.contents[0].text).toMatch(/固定数量超过推荐方案容量时，若某张更大方案能装下全部需求则改选它/);
    // The branches disagree when nothing holds everything, so the guide must not
    // promise a single behaviour there.
    expect(reply.result.contents[0].text).toMatch(/当没有任何方案能装下全部需求时，不同计算分支的取舍可能不同/);
    const { text } = reply.result.contents[0];
    for (const term of ["box", "triangle", "trapezoid", "l_shaped", "阶梯1/3", "阶梯2/3", "get_workspace_state", "0 <= h2 < h", "l*w*(h+h2)/2",
      "expectedRevision", "placementId", "dryRun", "箱体交替明暗配色（按层/行区分相邻箱体）", "previewItemCount",
      "import_cargo_document", "set_goods", "configure_fleet", "run_packing", "get_container_items", "edit_packed_item", "edit_slip_sheet", "overhangMm",
      "batch_add_slip_sheets", "cartonsPerLayer", "layersPerSheet", "angleDeg", "plannedSheetCount", "unassignedCartonNumbers",
      "set_manual_plan", "validate_manual_plan", "get_theory_capacity", "save_history", "export_packing_plan",
      "run_batch_operations", "batch_pack_scenarios", "JSON-RPC"]) {
      expect(text).toContain(term);
    }
    const examples = JSON.parse(text.match(/```json\n([\s\S]*?)\n```/)[1]);
    expect(examples.map(({ shape }: { shape: string }) => shape)).toEqual(["box", "triangle", "trapezoid", "l_shaped"]);
    expect(examples[1]).toMatchObject({ l: 900, w: 700, h: 500, h2: 0, allowWedgePair: true });
    expect(await tool("set_goods", { clientId: "mcp-guide-examples", mode: "replace", goods: examples })).toMatchObject({
      structuredContent: { goodsCount: 4 },
    });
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
      expect(changes[5]).toMatchObject({ type: "ui_command", clientId: id, uiCommands: [{ type: "open_panel", dockTab: "summary" }] });
      const revisions = changes.filter(({ type }) => type === "workspace_sync").map(({ updatedAt }) => updatedAt);
      expect(revisions).toEqual([...new Set(revisions)].sort((a, b) => a - b));
      saveWorkspaceSession(id, changes[2].updatedAt, { stale: true });
      expect(getWorkspaceSession(id)?.updatedAt).toBe(changes[4].updatedAt);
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
  it("keeps the established header after an incomplete LWH data row and accepts a real repeated header", async () => {
    const clientId = "incomplete-orientation-csv";
    const content = [
      "Name,Length,Width,Height,Weight,Qty,Orientation", "A,600,400,300,2,1,LWH",
      "Part 23,550,,350,3,2,LWH", "B,620,420,320,4,2,LWH",
      "Name,Dimensions (cm),Qty", 'C,"71 x 45 x 31",3',
    ].join("\n");
    const result = await tool("import_cargo_document", { clientId, content, dryRun: true });
    expect(result.structuredContent).toMatchObject({ parsedCount: 3, skippedCount: 1, goods: [
      { name: "A", w: 400 }, { name: "B", w: 420 }, { name: "C", l: 710, w: 450, h: 310 },
    ] });
  });

  it("normalizes contradictory transport marks the same way in MCP and the desktop Excel import", async () => {
    const clientId = "transport-mark-import-parity";
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
      ["Name", "Length", "Width", "Height", "Weight", "Qty", "DoNotRoll", "AllowRotate", "ThisWayUp", "允许侧放", "Orientation"],
      ["Roll locked", 600, 400, 300, 2, 1, true, true, false, true, "LHW"],
      ["Up prevails", 600, 400, 300, 2, 1, false, true, true, true, "auto"],
    ]), "Cargo");
    const bytes = Buffer.from(XLSX.write(workbook, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
    let id = 0;
    const desktop = await importGoodsFromFile(new File([new Uint8Array(bytes)], "cargo.xlsx"), { nextId: () => ++id, defaultName: String });
    const preview = await tool("import_cargo_document", { clientId, spreadsheetBase64: bytes.toString("base64"), dryRun: true });
    expect(preview.structuredContent.goods[0]).toMatchObject({ doNotRoll: true, allowRotate: false, orientation: "auto" });
    await tool("import_cargo_document", { clientId, spreadsheetBase64: bytes.toString("base64") });
    const handling = ({ thisWayUp, doNotRoll, allowRotate, allowSide, allowSideW, allowStandL, noSideLay, noStand, orientation }: typeof desktop[number]) =>
      ({ thisWayUp, doNotRoll, allowRotate, allowSide, allowSideW, allowStandL, noSideLay, noStand, orientation });
    expect(readWorkspace(clientId)!.goods.map(handling)).toEqual(desktop.map(handling));
  });

  it("uses one row weight unit and the same validation rules for dry runs and writes", async () => {
    const clientId = "import-weight-unit-and-parity";
    const base = { name: "Grams", l: 500, w: 400, h: 300, weight: 12_000, qty: 10, weightUnit: "g" };
    const valid = { ...base, isPallet: true, palletWeight: 20_000, palletMaxLoad: 250_000, maxTopWeight: 60_000, priority: 999 };
    const content = JSON.stringify([valid, { ...base, qty: 12_001 }, { ...base, priority: 0 }, { ...base, priority: 1000 },
      { ...base, maxTopWeight: "heavy" }, { ...base, maxTopWeight: {} }, { ...base, palletH: 150 }, { ...base, shape: "box", h2: 5 }]);
    const preview = await tool("import_cargo_document", { clientId, content, dryRun: true });
    expect(preview.structuredContent).toMatchObject({ applied: false, parsedCount: 1, skippedCount: 7,
      goods: [{ name: "Grams", weight: 12, palletWeight: 20, palletMaxLoad: 250, maxTopWeight: 60, priority: 999 }],
    });
    const applied = await tool("import_cargo_document", { clientId, content });
    expect(applied.structuredContent).toMatchObject({ applied: true, parsedCount: 1, skippedCount: 7, goodsCount: 1 });
    expect(readWorkspace(clientId)?.goods[0]).toMatchObject(preview.structuredContent.goods[0]);
  });

  it("returns page-limit and scan metadata on standalone fileId imports", async () => {
    const clientId = "document-pdf-metadata";
    const pdf = new jsPDF();
    pdf.text("Cargo 600 x 400 x 300 mm 5 kg 2 pcs", 15, 15);
    for (let index = 1; index < 21; index++) pdf.addPage();
    const upload = (doc: jsPDF, name: string) => saveUploadedFile(clientId, { name, mimeType: "application/pdf", bytes: Buffer.from(doc.output("arraybuffer")) });
    const text = upload(pdf, "Multipage.pdf");
    expect(await tool("import_cargo_document", { clientId, fileId: text.fileId, dryRun: true })).toMatchObject({
      structuredContent: { parsedCount: 1, truncated: true, scannedPdf: false, applied: false },
    });
    const scanned = upload(new jsPDF(), "Image-only.pdf");
    expect(await tool("import_cargo_document", { clientId, fileId: scanned.fileId })).toMatchObject({
      structuredContent: { parsedCount: 0, truncated: false, scannedPdf: true, needsExtraction: true },
    });
  });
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
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["Name", "L", "W", "H"], ["Second SKU", 10, 20, 30]]), "Other");
    const spreadsheetBase64 = XLSX.write(book, { bookType: format, type: "base64" }) as string;
    const imported = await tool("import_cargo_document", { clientId, filename: `cargo.${format}`, spreadsheetBase64 });
    const expected = [{ name: "First SKU", l: 620, w: 410, h: 330, weight: 3.5, qty: 6 },
      ...(format === "csv" ? [] : [{ name: "Second SKU", l: 10, w: 20, h: 30 }])];
    expect(imported.structuredContent).toMatchObject({ parsedCount: expected.length, sheetCount: expected.length, applied: true });
    expect(readWorkspace(clientId)?.goods).toMatchObject(expected);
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
      { content: "x".repeat(200_001) }, { content: "Crate 60×40×30 cm", mode: "delete" }]) {
      expect(await tool("import_cargo_document", { clientId, ...args })).toMatchObject({ isError: true });
    }
    expect(await tool("import_cargo_document", { clientId, content: "Too many 60×40×30 cm 12001箱" })).toMatchObject({
      structuredContent: { parsedCount: 0, skippedCount: 1, applied: false },
    });
    expect(readWorkspace(clientId)).toEqual(previous);
  });
});

describe("Round 2 document imports and export receipts", () => {
  const workbookBytes = (rows: unknown[][]) => {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), "Cargo");
    return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
  };
  it("reads Japanese boolean markers with identical desktop and MCP precedence", async () => {
    const bytes = workbookBytes([
      ["品名", "長", "幅", "高", "単重", "数量", "転がし禁止", "水平回転許可", "向き", "段積み禁止"],
      ["家具", 600, 400, 300, 20, 2, "有", "有", "LHW", "無"],
    ]);
    let sequence = 0;
    const file = new File([new Uint8Array(bytes)], "japanese-template.xlsx");
    const desktop = await importGoodsFromFile(file, { nextId: () => ++sequence, defaultName: String });
    const clientId = "audit-ja-bools";
    expect(await tool("import_cargo_document", { clientId, mode: "append", spreadsheetBase64: bytes.toString("base64") }))
      .toMatchObject({ structuredContent: { parsedCount: 1, skippedCount: 0 } });
    const selectMarks = ({ doNotRoll, allowRotate, orientation, doNotStack }: typeof desktop[number]) => ({ doNotRoll, allowRotate, orientation, doNotStack });
    expect(selectMarks(desktop[0])).toEqual({ doNotRoll: true, allowRotate: false, orientation: "auto", doNotStack: false });
    expect(selectMarks(readWorkspace(clientId)!.goods[0])).toEqual(selectMarks(desktop[0]));
  });

  it("keeps combined-header units and rejects a false replacement header", async () => {
    const clientId = "audit-document-headers";
    const spreadsheetBase64 = workbookBytes([["Dimensions (cm)"], ["60 x 40 x 30"]]).toString("base64");
    expect(await tool("import_cargo_document", { clientId, spreadsheetBase64, dryRun: true })).toMatchObject({
      structuredContent: { parsedCount: 1, skippedCount: 0, goods: [{ l: 600, w: 400, h: 300 }] },
    });
    const content = ["Name,Length,Width,Height,Weight,Qty,Orientation", "A,600,400,300,10,1,LWH",
      "Pallet,,,,,,LWH", "B,500,400,300,10,1,LWH", "C,800,400,300,10,1,WLH"].join("\n");
    expect(await tool("import_cargo_document", { clientId, content, dryRun: true })).toMatchObject({
      structuredContent: { parsedCount: 3, skippedCount: 1, goods: [{ name: "A" }, { name: "B" }, { name: "C" }] },
    });
    expect(await tool("import_cargo_document", { clientId, content: "Name,LWH,Qty\nA,600 x 400 x 300,1", dryRun: true })).toMatchObject({
      structuredContent: { parsedCount: 1, skippedCount: 0, goods: [{ name: "A", l: 600, w: 400, h: 300 }] },
    });
  });

  it("skips explicitly invalid shapes, orientations, pallet faces and handling marks", async () => {
    const cargo = { name: "Good", l: 600, w: 400, h: 300, weight: 10, qty: 1 };
    const fields = ["orientation", "shape", "palletFace", "isPallet", "allowRotate", "thisWayUp", "allowSide", "doNotStack",
      "stackable", "doNotRoll", "noSideLay", "noStand", "sideTopOnly", "allowWedgePair"];
    const clientId = "audit-document-invalid";
    const json = JSON.stringify([cargo, ...fields.map((field) => ({ ...cargo, name: field, [field]: "unrecognized" }))]);
    expect(await tool("import_cargo_document", { clientId, content: json, dryRun: true })).toMatchObject({
      structuredContent: { parsedCount: 1, skippedCount: fields.length, goods: [cargo] },
    });
    const rows = [["Name", "Length", "Width", "Height", "Weight", "Qty", ...fields], Object.values(cargo),
      ...fields.map((field) => [field, cargo.l, cargo.w, cargo.h, cargo.weight, cargo.qty, ...fields.map((column) => column === field ? "unrecognized" : "")])];
    expect(await tool("import_cargo_document", { clientId, spreadsheetBase64: workbookBytes(rows).toString("base64"), dryRun: true })).toMatchObject({
      structuredContent: { parsedCount: 1, skippedCount: fields.length, goods: [cargo] },
    });
  });

  it("puts Excel bytes in structuredContent only and documents preview and execution scope", async () => {
    const clientId = "audit-binary-receipt";
    const result = await tool("export_packing_plan", { clientId, format: "template_xlsx_base64" });
    const { filename, mimeType, base64, sizeBytes } = result.structuredContent;
    expect(Buffer.from(base64, "base64").length).toBe(sizeBytes);
    expect(JSON.parse(result.content[0].text)).toEqual({ filename, mimeType, sizeBytes, base64InStructuredContent: true });
    expect(result.content[0].text.length).toBeLessThan(300);
    const guide = (await (await call("resources/read", { uri: usageGuideUri })).json()).result.contents[0].text;
    expect(guide).toContain("可能超过 1");
    expect(guide).toContain("服务端计算线程");
    expect(guide).toContain("WebGL PDF");
  });
});
