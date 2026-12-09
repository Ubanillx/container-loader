import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setImmediate } from "node:timers/promises";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/mcp/route";
import { GET as eventsRoute } from "@/app/api/mcp/events/route";
import { POST as postHistory } from "@/app/api/history/route";
import { PUT as putWorkspace } from "@/app/api/workspace/route";
import { codexMcpScope } from "@/lib/mcp/scope";
import { getWorkspaceReplay, subscribeWorkspaceEvents, writeWorkspace } from "@/lib/mcp/workspace-bridge";
import { buildPackingJob } from "@/lib/packing/job";
import { createGoods } from "@/lib/goods";
import { emptyWorkspace } from "@/lib/mcp/snapshot";
import { checkHistoryDbHealth, closeHistoryDb, createHistoryRecord, getHistoryRecord, getWorkspaceSession, listHistoryIds,
  listHistorySummaries, PINNED_HISTORY_LIMIT_MESSAGE, saveWorkspaceSession } from "@/lib/server/historyDb";
import * as historyDb from "@/lib/server/historyDb";
import * as pool from "@/lib/server/packingPool";
import type { WorkspaceEvent } from "@/lib/mcp/events";
import { abbreviateToolPayload, describeToolOutcome } from "@/lib/codex/tool-outcome";
import { translate } from "@/lib/i18n/translate";
import { applyRemoteWorkspaceSync } from "@/lib/persistence";
import { useAppStore } from "@/lib/store";
import { useLayoutStore } from "@/lib/layoutStore";
import { PACKING_WORKER_VERSION } from "@/lib/packing/constants";
import { validate } from "@/lib/mcp/schema";

const url = "http://127.0.0.1:33913/api/mcp";
const directory = mkdtempSync(path.join(tmpdir(), "container-loader-batch-"));
const dbPath = path.join(directory, "batch.db");
const cargo = { name: "Carton", l: 1000, w: 1000, h: 1000, weight: 1, qty: 2 };
const source = (length: number, cost?: number, maxCount?: number) => ({ type: `custom-${length}`,
  dimensions: { l: length, w: 1000, h: 1000, doorW: 1000, doorH: 1000, maxLoad: 1000 }, cost, maxCount });
const orders = [
  { id: "one", goods: [cargo], fleet: [source(3000, 7)] },
  { id: "two", goods: [cargo], fleet: [source(1000, 1)] },
  { id: "unquoted", goods: [cargo], fleet: [source(2500)] },
  { id: "incomplete", goods: [cargo], fleet: [source(1000, 0, 1)] },
];
const step = (tool: string, args?: object, id?: string) => ({ tool, arguments: args, id });
const request = (name: string, args: object, id?: number) => ({ jsonrpc: "2.0", method: "tools/call", id, params: { name, arguments: args } });
const putGoods = (goods = [cargo]) => ({ mode: "replace", goods });
const send = (body: unknown, scope?: string) => POST(new NextRequest(url, {
  method: "POST", headers: { "Content-Type": "application/json", ...(scope ? { "X-Container-Loader-Scope": codexMcpScope(scope) } : {}) },
  body: JSON.stringify(body),
}));
const call = async (name: string, args: object, scope?: string) => {
  const reply = await send(request(name, args, 1), scope);
  expect(reply.status).toBe(200);
  return (await reply.json()).result;
};

let audit: DatabaseSync;
beforeAll(() => {
  vi.stubEnv("HISTORY_DB_PATH", dbPath);
  vi.stubEnv("PACKING_WORKER_CONCURRENCY", "2");
  if (!existsSync(path.resolve("generated/packing-worker.cjs"))) {
    execFileSync(process.execPath, ["scripts/build-packing-worker.mjs"], { stdio: "inherit" });
  }
  checkHistoryDbHealth();
  audit = new DatabaseSync(dbPath);
  audit.exec(`CREATE TABLE workspace_writes (client_id TEXT);
    CREATE TRIGGER workspace_insert AFTER INSERT ON workspace_sessions BEGIN
      INSERT INTO workspace_writes VALUES (NEW.client_id);
    END;
    CREATE TRIGGER workspace_update AFTER UPDATE ON workspace_sessions BEGIN
      INSERT INTO workspace_writes VALUES (NEW.client_id);
    END;`);
});

afterAll(async () => {
  await pool.shutdownPackingPool();
  audit?.close();
  closeHistoryDb();
  vi.unstubAllEnvs();
  rmSync(directory, { recursive: true, force: true });
});

const writeCount = (clientId: string) => audit.prepare("SELECT COUNT(*) AS num FROM workspace_writes WHERE client_id = ?").get(clientId)?.num;
const historyInput = { title: "Saved", mode: "auto" as const, containerName: "40HQ", skuCount: 0, boxCount: 0,
  containerCount: 0, fillRate: 0, totalWeightKg: 0, payload: emptyWorkspace() };

function seedHistory(clientId: string, pinned: boolean) {
  return Array.from({ length: 100 }, (_, index) => createHistoryRecord({ ...historyInput, clientId, pinned, createdAt: index + 1 }).id);
}

describe("Atomic MCP operations", () => {
  it("writes the complete pipeline and history together and emits one SSE event", async () => {
    const clientId = "atomic-pipeline";
    const abort = new AbortController();
    const stream = eventsRoute(new NextRequest(`${url}/events?clientId=${clientId}`, { signal: abort.signal })).text();
    let reply;
    try {
      reply = await call("run_batch_operations", { clientId, steps: [
        step("set_goods", putGoods(), "cargo"),
        step("update_good", { name: cargo.name, patch: { qty: 4 } }),
        step("configure_fleet", { fleet: [{ type: "20GP" }], topGap: 20 }),
        step("run_packing"),
        step("save_history", { title: "Batch plan" }),
        step("open_panel", { dockTab: "summary" }),
        step("export_packing_plan", { format: "xlsx_base64" }),
      ] });
    } finally {
      abort.abort();
    }
    const { structuredContent: result } = reply;
    const events = (await stream).split("\n").filter((line) => line.startsWith("data: ")).map((line) => JSON.parse(line.slice(6)));
    expect(result).toMatchObject({ totalSteps: 7, executedSteps: 7, succeededSteps: 7, failedSteps: 0, committed: true, atomic: true });
    expect(result.results[0]).toMatchObject({ stepIndex: 0, id: "cargo", tool: "set_goods", ok: true });
    expect(result.results[3].result).toMatchObject({ resultRevision: result.updatedAt, result: { containerCount: 1, unplacedCount: 0 } });
    expect(writeCount(clientId)).toBe(1);
    expect(events).toMatchObject([{ type: "workspace_sync", updatedAt: result.updatedAt, sourceTool: "run_batch_operations", uiCommands: [
      { type: "show_result" }, { type: "refresh_history" }, { type: "open_panel", dockTab: "summary" },
    ] }]);
    expect(listHistorySummaries(clientId)).toMatchObject([{ title: "Batch plan", boxCount: 4, containerCount: 1 }]);
    expect(getWorkspaceSession(clientId)).toMatchObject({ updatedAt: result.updatedAt, payload: { goods: [{ qty: 4 }], fleet: [{ type: "20GP" }] } });
    expect(getWorkspaceReplay(clientId, 0)).toMatchObject({ updatedAt: result.updatedAt, sourceTool: "run_batch_operations" });
    const excel = result.results.at(-1).result;
    expect(Buffer.from(excel.base64, "base64").length).toBe(excel.sizeBytes);
    expect(reply.content[0].text).not.toContain(excel.base64);
    expect(JSON.parse(reply.content[0].text).results.at(-1).result).toMatchObject({ base64InStructuredContent: true });
  });

  it("rolls back staged workspace, history create/update/delete, and presentation when a later step fails", async () => {
    const clientId = "atomic-rollback";
    await call("set_goods", { clientId, ...putGoods() });
    const saved = await call("save_history", { clientId, title: "Original" });
    const historyId = saved.structuredContent.item.id;
    const baseline = getWorkspaceSession(clientId);
    const originalHistory = getHistoryRecord(clientId, historyId);
    const events: WorkspaceEvent[] = [];
    const unsubscribe = subscribeWorkspaceEvents(clientId, (event) => events.push(event));
    try {
      const result = await call("run_batch_operations", { clientId, steps: [
        step("update_good", { name: cargo.name, patch: { qty: 5 } }),
        step("save_history", { title: "Staged only" }),
        step("update_history", { id: historyId, title: "Staged title", pinned: true }),
        step("delete_history", { id: historyId }),
        step("open_panel", { dockTab: "summary" }),
        step("restore_history", { id: historyId }),
        step("set_goods", putGoods([])),
      ] });
      expect(result.structuredContent).toMatchObject({ committed: false, atomic: true, executedSteps: 6, succeededSteps: 5, failedSteps: 1 });
      expect(result.structuredContent.results.at(-1)).toMatchObject({ ok: false, error: expect.stringContaining("历史方案不存在") });
      expect(writeCount(clientId)).toBe(1);
      expect(getWorkspaceSession(clientId)).toEqual(baseline);
      expect(listHistorySummaries(clientId)).toHaveLength(1);
      expect(getHistoryRecord(clientId, historyId)).toEqual(originalHistory);
      expect(events).toEqual([]);
    } finally { unsubscribe(); }
  });

  it("continues after bad step arguments or execution errors in non-atomic mode", async () => {
    const clientId = "non-atomic";
    const reply = await call("run_batch_operations", { clientId, atomic: false, stopOnError: false, steps: [
      step("set_goods", putGoods()), step("update_good", { name: "Missing", patch: { qty: 3 } }),
      step("configure_fleet", { unknownField: true }), step("update_good", { name: cargo.name, patch: { qty: 4 } }),
      step("get_workspace_state"),
    ] });
    const result = reply.structuredContent;
    expect(result).toMatchObject({ atomic: false, committed: true, executedSteps: 5, succeededSteps: 3, failedSteps: 2 });
    expect(result.results.map(({ ok }: { ok: boolean }) => ok)).toEqual([true, false, false, true, true]);
    expect(result.results[2].error).toContain("unknownField");
    expect(result.results[4].result.goods).toMatchObject([{ qty: 4 }]);
    expect(writeCount(clientId)).toBe(2);
  });

  it("rolls back the workspace and an earlier history insert if SQLite rejects a later insert", async () => {
    const clientId = "db-commit-error";
    audit.exec(`CREATE TRIGGER reject_test_history BEFORE INSERT ON history_records
      WHEN NEW.client_id = 'db-commit-error' AND NEW.title = 'Reject me'
      BEGIN SELECT RAISE(ABORT, 'forced history commit error'); END;`);
    const events: WorkspaceEvent[] = [];
    const unsubscribe = subscribeWorkspaceEvents(clientId, (event) => events.push(event));
    try {
      expect(await call("run_batch_operations", { clientId, steps: [step("set_goods", putGoods()),
        step("save_history", { title: "Inserted first" }), step("save_history", { title: "Reject me" }),
      ] })).toMatchObject({ isError: true, content: [{ text: expect.stringContaining("forced history commit error") }] });
      expect(getWorkspaceSession(clientId)).toBeNull();
      expect(writeCount(clientId)).toBe(0);
      expect(listHistorySummaries(clientId)).toEqual([]);
      expect(events).toEqual([]);
    } finally {
      unsubscribe();
      audit.exec("DROP TRIGGER reject_test_history");
    }
  });

  it("coalesces presentation-only steps without saving a workspace", async () => {
    const clientId = "presentation-only";
    const events: WorkspaceEvent[] = [];
    const unsubscribe = subscribeWorkspaceEvents(clientId, (event) => events.push(event));
    try {
      const reply = await call("run_batch_operations", { clientId, steps: [
        step("open_panel", { leftCollapsed: true }), step("open_panel", { dockTab: "detail" }),
      ] });
      expect(reply.structuredContent).toMatchObject({ committed: true });
      expect(events).toMatchObject([{ type: "ui_command", sourceTool: "run_batch_operations", uiCommands: [
        { type: "open_panel", leftCollapsed: true }, { type: "open_panel", dockTab: "detail" },
      ] }]);
      expect(writeCount(clientId)).toBe(0);
    } finally { unsubscribe(); }
  });

  it("commits a history and panel batch without replacing the browser's unsaved cargo", async () => {
    const clientId = "history-only-draft";
    await call("set_goods", { clientId, ...putGoods() });
    const saved = getWorkspaceSession(clientId)!;
    const rename = createHistoryRecord({ ...historyInput, clientId });
    const remove = createHistoryRecord({ ...historyInput, clientId });
    applyRemoteWorkspaceSync(saved.payload as ReturnType<typeof emptyWorkspace>);
    useAppStore.setState({ goods: [{ ...useAppStore.getState().goods[0], name: "Unflushed carton", qty: 9 }] });
    const events: WorkspaceEvent[] = [];
    const stop = subscribeWorkspaceEvents(clientId, (event) => {
      events.push(event);
      applyRemoteWorkspaceSync(event.type === "workspace_sync" ? event.snapshot : undefined, event.uiCommands);
    });
    try {
      const { structuredContent: result } = await call("run_batch_operations", { clientId, steps: [
        step("save_history", { title: "New" }), step("open_panel", { dockTab: "summary" }),
        step("update_history", { id: rename.id, title: "Renamed" }), step("delete_history", { id: remove.id }),
      ] });
      expect(result.committed).toBe(true);
      expect(events).toMatchObject([{ type: "ui_command", uiCommands: [{ type: "refresh_history" },
        { type: "open_panel", dockTab: "summary" }, { type: "refresh_history", updated: { id: rename.id, title: "Renamed" } },
        { type: "refresh_history", deletedId: remove.id }] }]);
      expect(events[0]).not.toHaveProperty("snapshot");
      expect(useLayoutStore.getState().dockTab).toBe("summary");
      expect(useAppStore.getState().goods).toMatchObject([{ name: "Unflushed carton", qty: 9 }]);
      expect(getWorkspaceSession(clientId)).toEqual(saved);
      expect(writeCount(clientId)).toBe(1);
      expect(getHistoryRecord(clientId, result.results[0].result.item.id)).toMatchObject({ title: "New" });
      expect(getHistoryRecord(clientId, rename.id)).toMatchObject({ title: "Renamed" });
      expect(getHistoryRecord(clientId, remove.id)).toBeNull();
    } finally { stop(); }
  });

  it("merges only explicitly supplied display fields into a pending browser draft and its retry", async () => {
    const clientId = "display-only-draft";
    await call("set_goods", { clientId, ...putGoods() });
    const { payload, updatedAt } = getWorkspaceSession(clientId)!;
    const initial = payload as ReturnType<typeof emptyWorkspace>;
    applyRemoteWorkspaceSync(initial);
    const goods = [{ ...initial.goods[0], qty: 9 }];
    useAppStore.setState({ goods, unit: "cm" });
    const events: WorkspaceEvent[] = [];
    const stop = subscribeWorkspaceEvents(clientId, (event) => {
      events.push(event);
      applyRemoteWorkspaceSync(event.type === "workspace_sync" ? event.snapshot : undefined, event.uiCommands);
    });
    try {
      const result = await call("run_batch_operations", { clientId, steps: [
        step("set_workspace_settings", { shade: false }), step("save_history"), step("open_panel", { leftCollapsed: true }),
        step("set_workspace_settings", { hudCollapsed: true }),
      ] });
      expect(result.structuredContent.committed).toBe(true);
      expect(events.map(({ type }) => type)).toEqual(["ui_command"]);
      const patch = { shade: false, hudCollapsed: true };
      expect(events[0].uiCommands.filter(({ type }) => type === "workspace_settings")).toEqual([{ type: "workspace_settings", patch }]);
      expect(useAppStore.getState()).toMatchObject({ goods, unit: "cm", ...patch });
      expect(getWorkspaceSession(clientId)?.payload).toMatchObject({ goods: [{ qty: 2 }], unit: "mm", ...patch });
      const incoming = { ...initial, goods, unit: "cm" };
      const put = await putWorkspace(new NextRequest("http://127.0.0.1/api/workspace", { method: "PUT",
        body: JSON.stringify({ clientId, updatedAt: updatedAt + 100, expectedUpdatedAt: updatedAt, payload: incoming }) }));
      expect(await put.json()).toEqual({ accepted: false, updatedAt: result.structuredContent.updatedAt,
        sourceTool: "run_batch_operations", storage: "sqlite", display: patch, dataRevision: updatedAt });
    } finally { stop(); }
  });

  it("replays full display settings when a prior batch or calculation was missed", async () => {
    const clientId = "display-batch-replay";
    await call("set_goods", { clientId, ...putGoods() });
    await call("run_packing", { clientId });
    const packedRevision = getWorkspaceSession(clientId)!.updatedAt;
    const displayBatch = (patch: object) => call("run_batch_operations", { clientId, steps: [step("set_workspace_settings", patch)] });
    const earlier = await displayBatch({ unit: "cm", hudCollapsed: true, detailCollapsed: true });
    await displayBatch({ shade: false });
    const display = { type: "workspace_settings", patch: { unit: "cm", shade: false, hudCollapsed: true, detailCollapsed: true } };
    expect(getWorkspaceReplay(clientId, earlier.structuredContent.updatedAt)?.uiCommands)
      .toEqual([{ type: "workspace_settings", patch: { shade: false } }]);
    const missedDisplay = getWorkspaceReplay(clientId, packedRevision)!;
    expect(missedDisplay.uiCommands).toEqual([display]);
    expect(getWorkspaceReplay(clientId, packedRevision - 1)).toMatchObject({ restoreSnapshot: true,
      snapshot: { result: { containers: expect.any(Array) } }, uiCommands: [{ type: "show_result" }, display] });
    applyRemoteWorkspaceSync(undefined, missedDisplay.uiCommands);
    expect(useAppStore.getState()).toMatchObject(display.patch);
  });

  it("rolls back a non-atomic history insert if retention deletion fails", async () => {
    const clientId = "retention-failure";
    const baseline = seedHistory(clientId, false);
    audit.exec(`CREATE TRIGGER reject_retention BEFORE DELETE ON history_records WHEN OLD.client_id = 'retention-failure'
      BEGIN SELECT RAISE(ABORT, 'forced retention failure'); END;`);
    try {
      const { structuredContent } = await call("run_batch_operations", { clientId, atomic: false, steps: [step("save_history")] });
      expect(structuredContent).toMatchObject({ committed: false, results: [{ ok: false, error: "forced retention failure" }] });
      expect(new Set(listHistoryIds(clientId))).toEqual(new Set(baseline));
    } finally { audit.exec("DROP TRIGGER reject_retention"); }
  });

  it("coalesces a non-atomic view and history batch and reports a save removed by a later step", async () => {
    const clientId = "non-atomic-views";
    const events: WorkspaceEvent[] = [];
    const stop = subscribeWorkspaceEvents(clientId, (event) => events.push(event));
    try {
      const { structuredContent } = await call("run_batch_operations", { clientId, atomic: false, stopOnError: false, steps: [
        step("set_workspace_settings", { shade: false }), step("save_history"), step("open_panel", { dockTab: "summary" }),
        step("delete_history", { clearUnpinned: true }), step("set_workspace_settings", { hudCollapsed: true }),
      ] });
      expect(structuredContent).toMatchObject({ committed: true, succeededSteps: 5 });
      expect(structuredContent.results[1].result).toEqual({ retained: false });
      expect(events).toMatchObject([{ type: "ui_command", uiCommands: [{ type: "refresh_history" },
        { type: "open_panel", dockTab: "summary" }, { type: "refresh_history", clearUnpinned: true },
        { type: "workspace_settings", patch: { shade: false, hudCollapsed: true } }] }]);
      expect(listHistoryIds(clientId)).toEqual([]);
      expect(getWorkspaceSession(clientId)?.payload).toMatchObject({ shade: false, hudCollapsed: true, goods: [] });
    } finally { stop(); }
  });

  it("rejects direct and staged saves beyond 100 pinned entries and retains a save after unpinning", async () => {
    const clientId = "pinned-capacity";
    const ids = seedHistory(clientId, true);
    expect(await call("save_history", { clientId })).toMatchObject({ isError: true, content: [{ text: PINNED_HISTORY_LIMIT_MESSAGE }] });
    expect((await call("run_batch_operations", { clientId, steps: [step("save_history")] })).structuredContent)
      .toMatchObject({ committed: false, results: [{ ok: false, error: PINNED_HISTORY_LIMIT_MESSAGE }] });
    expect(new Set(listHistoryIds(clientId))).toEqual(new Set(ids));
    const { structuredContent } = await call("run_batch_operations", { clientId, steps: [
      step("update_history", { id: ids[0], pinned: false }), step("save_history", { title: "Retained" }),
    ] });
    expect(structuredContent.committed).toBe(true);
    expect(getHistoryRecord(clientId, structuredContent.results[1].result.item.id)).toMatchObject({ title: "Retained" });
    expect(listHistoryIds(clientId)).toHaveLength(100);
  });

  it("uses revision zero as an insert-only compare and swap even when a second connection wins after the read", () => {
    const clientId = "concurrent-create";
    const winning = { ...emptyWorkspace(), updatedAt: 1, unit: "cm" };
    const original = saveWorkspaceSession;
    const write = vi.spyOn(historyDb, "saveWorkspaceSession").mockImplementationOnce((...args) => {
      audit.prepare("INSERT INTO workspace_sessions VALUES (?, ?, ?)").run(clientId, 1, JSON.stringify(winning));
      return original(...args);
    });
    try {
      const attempted = { ...emptyWorkspace(), goods: [{ ...createGoods(1), ...cargo }] };
      expect(() => writeWorkspace(clientId, attempted, undefined, { expectedUpdatedAt: 0 })).toThrow("工作台已收到更新");
      expect(write.mock.calls[0][3]).toBe(0);
      expect(saveWorkspaceSession(clientId, 2, attempted, 0)).toMatchObject({ updatedAt: 1, accepted: false });
      expect(getWorkspaceSession(clientId)?.payload).toEqual(winning);
      expect(writeCount(clientId)).toBe(1);
    } finally { write.mockRestore(); }
  });

  it("returns a history upsert ownership conflict from the browser route and keeps same-client upserts usable", async () => {
    const id = "shared-record-id";
    const post = (clientId: string, title: string) => postHistory(new NextRequest("http://127.0.0.1/api/history", { method: "POST",
      body: JSON.stringify({ ...historyInput, clientId, id, title }) }));
    expect((await post("history-owner", "Original")).status).toBe(201);
    expect((await post("history-other", "Overwrite")).status).toBe(409);
    expect(getHistoryRecord("history-owner", id)).toMatchObject({ title: "Original" });
    expect(getHistoryRecord("history-other", id)).toBeNull();
    const allowed = await post("history-owner", "Same owner");
    expect(allowed.status).toBe(201);
    expect(await allowed.json()).toMatchObject({ item: { id, title: "Same owner" } });
  });

  it.each([
    [{ atomic: true, stopOnError: false, steps: [step("get_workspace_state")] }, /stopOnError/],
    [{ steps: [step("run_batch_operations")] }, /tool/],
    [{ steps: [step("batch_pack_scenarios")] }, /tool/],
    [{ atomic: false, steps: [step("set_goods", putGoods()), step("get_workspace_state", { clientId: "other" })] }, /其他工作台/],
  ])("rejects invalid combinations before any step writes", async (input, error) => {
    const clientId = "invalid-batch";
    expect(await call("run_batch_operations", { clientId, ...input }, clientId)).toMatchObject({ isError: true, content: [{ text: expect.stringMatching(error) }] });
    expect(writeCount(clientId)).toBe(0);
  });

  it("rejects a stale atomic commit if the browser saves during worker computation", async () => {
    const clientId = "concurrent-browser";
    await call("set_goods", { clientId, ...putGoods() });
    const gate = Promise.withResolvers<void>();
    const original = pool.runPackingInPool;
    const worker = vi.spyOn(pool, "runPackingInPool").mockImplementationOnce(async (...args) => {
      await gate.promise;
      return original(...args);
    });
    const pending = call("run_batch_operations", { clientId, steps: [step("save_history"), step("run_packing")] });
    try {
      await vi.waitFor(() => expect(worker).toHaveBeenCalled());
      const snapshot = getWorkspaceSession(clientId)!.payload as ReturnType<typeof emptyWorkspace>;
      writeWorkspace(clientId, { ...snapshot, unit: "cm" });
    } finally {
      gate.resolve();
      worker.mockRestore();
    }
    expect(await pending).toMatchObject({ isError: true, content: [{ text: expect.stringContaining("工作台已收到更新") }] });
    expect(listHistorySummaries(clientId)).toEqual([]);
    expect(getWorkspaceSession(clientId)?.payload).toMatchObject({ unit: "cm", result: null });
  });
});

describe("Parallel packing scenarios", () => {
  it.each([
    ["containers", ["one", "unquoted", "two", "incomplete"]],
    ["cost", ["two", "one", "unquoted", "incomplete"]],
    ["loadRate", ["two", "unquoted", "one", "incomplete"]],
    ["unplaced", ["one", "unquoted", "two", "incomplete"]],
  ])("packs independent orders without a workspace and ranks by %s", async (rankBy, ids) => {
    const { structuredContent: result } = await call("batch_pack_scenarios", { scenarios: orders, maxConcurrency: 2, rankBy });
    expect(result).toMatchObject({ totalScenarios: 4, succeededCount: 4, failedCount: 0, concurrencyUsed: 2, workerThreadCount: 2,
      wallTimeMs: expect.any(Number), rankBy, bestScenarioId: ids[0], appliedScenarioId: null });
    expect(result.ranking.map(({ id }: { id: string }) => id)).toEqual(ids);
    expect(result.scenarios).toMatchObject([
      { containerCount: 1, unplacedCount: 0, fleetCost: 7, usedWorker: true },
      { containerCount: 2, unplacedCount: 0, fleetCost: 2, averageLoadRate: 1, usedWorker: true },
      { containerCount: 1, unplacedCount: 0, fleetCost: null, costComplete: false, usedWorker: true },
      { containerCount: 1, unplacedCount: 1, fleetCost: 0, usedWorker: true },
    ]);
  });

  it("applies the best inherited scenario, then a specified scenario, and exports both exact winning states", async () => {
    const clientId = "scenario-apply";
    await call("set_goods", { clientId, ...putGoods() });
    await call("configure_fleet", { clientId, fleet: [{ type: "40HQ" }] });
    const scenarios = [
      { id: "small", fleet: [{ type: "20GP" }], goodPatches: [{ name: cargo.name, patch: { qty: 4 } }] },
      { id: "inherited", goodPatches: [{ name: cargo.name, patch: { qty: 3 } }] },
    ];
    const events: WorkspaceEvent[] = [];
    const unsubscribe = subscribeWorkspaceEvents(clientId, (event) => events.push(event), true);
    try {
      const best = await call("batch_pack_scenarios", { scenarios, applyBest: true, rankBy: "loadRate" });
      expect(best.structuredContent).toMatchObject({ bestScenarioId: "small", appliedScenarioId: "small" });
      expect(getWorkspaceSession(clientId)?.payload).toMatchObject({ goods: [{ qty: 4 }], fleet: [{ type: "20GP" }],
        inactiveFleet: [{ type: "40HQ" }], fleetEnabled: false, container: { ctype: "20GP" },
        activeContainer: 0, resultSourceSignature: expect.any(String), resultInputSignature: expect.any(String), manualValidation: null });
      expect((await call("export_packing_plan", { clientId })).isError).toBeUndefined();
      const selected = await call("batch_pack_scenarios", { clientId, scenarios: [{ ...scenarios[1], fleet: [{ type: "40HQ", cost: 4 }],
        balanceLength: false, zoneOverlapLen: 5 }], applyScenarioId: "inherited" });
      expect(selected.structuredContent).toMatchObject({ appliedScenarioId: "inherited" });
      expect(getWorkspaceSession(clientId)?.payload).toMatchObject({ goods: [{ qty: 3 }], fleet: [{ type: "40HQ", cost: 4 }], fleetEnabled: true,
        inactiveFleet: [{ type: "20GP" }], container: { balanceLength: false, zoneOverlapLen: 5, zoneOverlapMode: "custom" } });
      expect((await call("export_packing_plan", { clientId, format: "xlsx_base64" })).structuredContent).toMatchObject({ filename: expect.any(String) });
      expect(events.map(({ type, sourceTool, uiCommands }) => ({ type, sourceTool, uiCommands }))).toEqual(Array.from({ length: 2 }, () => ({
        type: "workspace_sync", sourceTool: "batch_pack_scenarios", uiCommands: [{ type: "show_result" }],
      })));
    } finally { unsubscribe(); }
  });

  it("gives complete scenarios identical preview and apply inputs despite a capped destination and inherited sibling", async () => {
    const clientId = "scenario-isolated-apply";
    await call("set_goods", { clientId, ...putGoods([{ ...cargo, qty: 1 }]) });
    await call("configure_fleet", { clientId, fleet: [{ type: "20GP" }], fleetMaxTotal: 1, cgap: 25, balanceLength: false });
    const scenarios = [{ id: "inherited" }, orders[1]];
    const input = { clientId, scenarios, rankBy: "loadRate" };
    const preview = (await call("batch_pack_scenarios", input)).structuredContent;
    const applied = (await call("batch_pack_scenarios", { ...input, applyScenarioId: "two" })).structuredContent;
    expect(applied.ranking).toEqual(preview.ranking);
    expect(preview.scenarios[1]).toMatchObject({ containerCount: 2, unplacedCount: 0, fleetCost: 2 });
    expect(applied.scenarios[1]).toMatchObject({ containerCount: 2, unplacedCount: 0, fleetCost: 2 });
    expect(getWorkspaceSession(clientId)?.payload).toMatchObject({ goods: [{ id: 1, qty: 2 }], fleet: [{ ...source(1000, 1), maxCount: null }],
      fleetMaxTotal: null, container: { ctype: "CUSTOM", cl: 1000, cw: 1000, ch: 1000, singleContainer: false, cgap: 0, balanceLength: true },
      result: { fleetPlan: preview.scenarios[1].fleetPlan, containers: [expect.any(Object), expect.any(Object)], unplaced: [] } });
    expect((await call("export_packing_plan", { clientId })).isError).toBeUndefined();
  });

  it("persists the pallet capacity resolved against the scenario fleet", async () => {
    const clientId = "scenario-pallet-preview";
    const destination = "scenario-pallet-applied";
    const pallet = { name: "Pallet", l: 300, w: 200, h: 150, qty: 1, weight: 20, isPallet: true,
      palletL: 1200, palletW: 1000, palletH: 150, palletWeight: 20, palletPerLayer: 2, palletLayers: 4 };
    const fleet = [{ type: "payload", dimensions: { l: 1400, w: 1400, h: 1500, doorW: 1400, doorH: 1500, maxLoad: 100 } }];
    await call("configure_fleet", { clientId, fleet });
    await call("set_goods", { clientId, ...putGoods([pallet]) });
    const expected = (getWorkspaceSession(clientId)!.payload as ReturnType<typeof emptyWorkspace>).goods[0];
    expect(expected).toMatchObject({ perPallet: 4, palletResolvedLayers: 2 });
    const input = { scenarios: [{ id: "pallet", goods: [pallet], fleet }] };
    const preview = await call("batch_pack_scenarios", input);
    const applied = await call("batch_pack_scenarios", { ...input, clientId: destination, applyBest: true });
    expect(applied.structuredContent.ranking).toEqual(preview.structuredContent.ranking);
    expect(getWorkspaceSession(destination)?.payload).toMatchObject({ goods: [expected], result: { unplaced: [] } });
  });

  it("reports each invalid scenario independently and rejects choosing a failed scenario without writing", async () => {
    const bad = { ...orders[0], id: "bad", goodPatches: [{ id: 1, name: cargo.name, patch: { qty: 1 } }] };
    const invalidGeometry = { ...orders[0], id: "geometry", fleet: [{ type: "custom-without-dimensions" }] };
    const scenarios = [bad, orders[0], invalidGeometry, orders[1]];
    const result = await call("batch_pack_scenarios", { scenarios });
    expect(result.structuredContent).toMatchObject({ succeededCount: 2, failedCount: 2, bestScenarioId: "one", scenarios: [
      { id: "bad", ok: false, error: expect.stringContaining("参数组合") }, { id: "one", ok: true },
      { id: "geometry", ok: false, error: expect.stringContaining("柜源无效") }, { id: "two", ok: true },
    ] });
    const clientId = "apply-failure";
    expect(await call("batch_pack_scenarios", { clientId, scenarios, applyScenarioId: "bad" })).toMatchObject({ isError: true,
      content: [{ text: expect.stringContaining("未成功") }] });
    expect(await call("batch_pack_scenarios", { clientId, scenarios, applyScenarioId: "missing" })).toMatchObject({ isError: true });
    expect(await call("batch_pack_scenarios", { clientId, scenarios, applyBest: true, applyScenarioId: "one" })).toMatchObject({ isError: true });
    expect(await call("batch_pack_scenarios", { scenarios: [orders[0], orders[0]] })).toMatchObject({ isError: true });
    expect(await call("batch_pack_scenarios", { clientId: "outside", scenarios }, clientId)).toMatchObject({ isError: true });
    expect((await call("batch_pack_scenarios", { scenarios }, clientId)).structuredContent.succeededCount).toBe(2);
    expect(writeCount(clientId)).toBe(0);
  });

  it("runs two worker threads while the main event loop moves and recovers from timeout/abort", async () => {
    await pool.shutdownPackingPool();
    const job = buildPackingJob({ ...emptyWorkspace(), fleet: [{ type: "40HQ", maxCount: null }], fleetEnabled: false,
      fleetMaxTotal: null, goods: [{ ...createGoods(1), ...cargo }] }, "en")!;
    const pending = pool.runPackingBatchInPool([job, job], { maxConcurrency: 2 });
    expect(pool.getPackingPoolStats()).toMatchObject({ busy: 2, workers: 2, queued: 0 });
    await setImmediate();
    const results = await pending;
    expect(results.every((result) => result.status === "fulfilled")).toBe(true);
    expect(new Set(results.flatMap((result) => result.status === "fulfilled" ? [result.value.threadId] : [])).size).toBe(2);
    await pool.shutdownPackingPool();
    await expect(pool.runPackingInPool(job, { timeoutMs: 1 })).rejects.toThrow(/超时/);
    const abort = new AbortController();
    const aborted = pool.runPackingInPool(job, { signal: abort.signal });
    abort.abort(new Error("cancel packing"));
    await expect(aborted).rejects.toThrow("cancel packing");
    expect(await pool.runPackingInPool(job)).toMatchObject({ usedWorker: true, threadId: expect.any(Number) });
  });

  it("preserves PACKING_TIMEOUT thrown inside a real worker", async () => {
    const state = { ...emptyWorkspace(), fleet: [{ type: "40HQ", maxCount: null }], fleetEnabled: false, fleetMaxTotal: null,
      goods: [
        { ...createGoods(1), ...cargo, l: 37, w: 29, h: 19, qty: 6000 },
        { ...createGoods(2), ...cargo, name: "Second carton", l: 43, w: 36, h: 25, qty: 6000 },
      ] };
    const job = buildPackingJob(state, "en")!;
    await expect(pool.runPackingInPool({ ...job, timeBudgetMs: 100 }, { timeoutMs: 5000 }))
      .rejects.toMatchObject({ code: "PACKING_TIMEOUT", message: expect.stringMatching(/时间预算/) });
  });
});

describe("Concurrent JSON-RPC transport", () => {
  it("executes a validated read-only tool batch ahead of a blocked same-client packing write", async () => {
    const clientId = "rpc-read-batch";
    await call("set_goods", { clientId, ...putGoods() });
    const gate = Promise.withResolvers<void>();
    const original = pool.runPackingInPool;
    const worker = vi.spyOn(pool, "runPackingInPool").mockImplementationOnce(async (...args) => {
      await gate.promise;
      return original(...args);
    });
    // Start the packing request and wait for the worker to block, then send a JSON-RPC batch with a queued write.
    const packing = call("run_packing", { clientId });
    let pending: ReturnType<typeof send> | undefined;
    try {
      await vi.waitFor(() => expect(worker).toHaveBeenCalledOnce());
      pending = send([
        request("update_good", { clientId, name: cargo.name, patch: { qty: 9 } }, 1),
        request("run_batch_operations", { clientId, steps: [step("get_workspace_state"), step("get_theory_capacity")] }, 2),
      ]);
      // The read batch snapshots the pre-packing revision. The queued update and RPC response finish after release.
      await setImmediate();
    } finally {
      gate.resolve();
      await packing;
      worker.mockRestore();
    }
    const [write, read] = await (await pending!).json();
    expect(write.result.structuredContent.good.qty).toBe(9);
    expect(read.result.structuredContent.results[0]).toMatchObject({ ok: true, result: { goods: [{ qty: 2 }], result: null } });
    expect(read.result.structuredContent.results[1].ok).toBe(true);
  });

  it("treats a batch with get_workspace_state and import_cargo_document(dryRun:true) as concurrent read-only", async () => {
    const clientId = "rpc-read-dryrun-batch";
    await call("set_goods", { clientId, ...putGoods() });
    const gate = Promise.withResolvers<void>();
    const original = pool.runPackingInPool;
    const worker = vi.spyOn(pool, "runPackingInPool").mockImplementationOnce(async (...args) => {
      await gate.promise;
      return original(...args);
    });
    const packing = call("run_packing", { clientId });
    try {
      await vi.waitFor(() => expect(worker).toHaveBeenCalledOnce());
      const readBatch = await call("run_batch_operations", { clientId, steps: [
        step("get_workspace_state"),
        step("import_cargo_document", { content: "Preview box 500x400x300 mm 5 kg 2 pcs", dryRun: true }),
      ] });
      expect(readBatch.structuredContent.results[0]).toMatchObject({ ok: true, result: { result: null } });
      expect(readBatch.structuredContent.results[1]).toMatchObject({ ok: true, result: { applied: false, parsedCount: 1 } });
    } finally {
      gate.resolve();
      await packing;
      worker.mockRestore();
    }
  });

  it("converges missed selections on presentation replay without overwriting untouched pending unit", async () => {
    const clientId = "replay-selection-and-unit";
    await call("set_goods", { clientId, mode: "replace", goods: [
      { ...cargo, name: "First", qty: 1 },
      { ...cargo, name: "Second", qty: 1 },
    ] });
    await call("configure_fleet", { clientId, fleet: [source(1000)] });
    await call("run_packing", { clientId });
    const baseline = getWorkspaceSession(clientId)!.updatedAt;
    const goods = (getWorkspaceSession(clientId)!.payload as ReturnType<typeof emptyWorkspace>).goods;

    // 1) Browser has pending unit: "cm" and cargo qty: 9; MCP sends only shade: false
    await call("run_batch_operations", { clientId, steps: [step("set_workspace_settings", { shade: false })] });
    const afterShade = getWorkspaceReplay(clientId, baseline)!;
    const shadePatch = afterShade.uiCommands.find((c) => c.type === "workspace_settings");
    expect(shadePatch).toEqual({ type: "workspace_settings", patch: { shade: false } });
    expect(shadePatch && "patch" in shadePatch ? shadePatch.patch : {}).not.toHaveProperty("unit");

    // 2) Missed focus_sku (container 1, second good) followed by display-only shade: true
    await call("focus_sku", { clientId, goodId: goods[1].id, index: 1 });
    await call("run_batch_operations", { clientId, steps: [step("set_workspace_settings", { shade: true })] });
    const replay = getWorkspaceReplay(clientId, baseline)!;
    expect(replay.uiCommands).toContainEqual({ type: "select_container", index: 1 });
    expect(replay.uiCommands).toContainEqual({ type: "workspace_settings", patch: expect.objectContaining({ shade: true, selectedGoodId: goods[1].id }) });
  });

  it("correlates unsafe >MAX_SAFE_INTEGER JSON-RPC IDs and rejects malformed bodies on HTTP 202 in stdio bridge", async () => {
    const server = createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk as Buffer);
      const raw = Buffer.concat(chunks).toString("utf8");
      if (raw.includes("http-503")) { res.writeHead(503, { "Content-Type": "application/json" }); res.end('{"status":"unavailable"}'); return; }
      if (raw.includes("http-403")) { res.writeHead(403, { "Content-Type": "application/json" }); res.end('{"jsonrpc":"2.0","id":null,"error":{"code":-32000,"message":"Forbidden"}}'); return; }
      res.writeHead(202);
      res.end();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as AddressInfo).port;
    const child = spawn(process.execPath, ["scripts/mcp-server.mjs"], {
      env: { ...process.env, CONTAINER_LOADER_MCP_URL: `http://127.0.0.1:${port}/api/mcp`, CONTAINER_LOADER_MCP_CONCURRENCY: "4" },
      stdio: ["pipe", "pipe", "pipe"],
    });
    const exited = once(child, "exit");
    let stdout = "";
    child.stdout.on("data", (chunk) => { stdout += chunk.toString("utf8"); });
    try {
      const lines = [
        '[{"jsonrpc":"2.0","id":9007199254740992,"method":"http-503"},{"jsonrpc":"2.0","id":9007199254740993,"method":"http-503"}]',
        '[{"jsonrpc":"2.0","id":9007199254740992,"method":"http-403"},{"jsonrpc":"2.0","id":9007199254740993,"method":"http-403"}]',
        '[{"jsonrpc":"2.0","id":9007199254740992,"method":"http-202"},{"jsonrpc":"2.0","id":9007199254740993,"method":"http-202"}]',
        "[]",
        "{}",
        "[{}]",
      ];
      child.stdin.end(`${lines.join("\n")}\n`);
      await exited;
      const outputLines = stdout.trim().split(/\r?\n/);
      expect(outputLines).toHaveLength(6);
      for (const status of ["503", "403", "202"]) {
        const line = outputLines.find((entry) => entry.includes(`HTTP ${status}`));
        expect(line).toBeTruthy();
        expect(line).toContain('"id":9007199254740992');
        expect(line).toContain('"id":9007199254740993');
      }
      const invalidLines = outputLines.filter((entry) => entry.includes("-32600"));
      expect(invalidLines).toHaveLength(3);
    } finally {
      if (child.exitCode === null) child.kill();
      await exited;
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }, 10_000);

  it("rejects explicit null and primitive params and defaults only omitted params", async () => {
    const ping = (id: number, params?: unknown) => ({ jsonrpc: "2.0", method: "ping", id, params });
    const replies = await (await send([ping(1), ping(2, null), ping(3, false), ping(4, "test"), ping(5, 0)])).json();
    expect(replies).toEqual([{ jsonrpc: "2.0", id: 1, result: {} }, ...[2, 3, 4, 5].map((id) => ({
      jsonrpc: "2.0", id, error: { code: -32602, message: "Invalid params" },
    }))]);
  });
  it("runs reads and other workspaces during packing and applies same-client mutations in array order", async () => {
    const first = "rpc-first";
    const second = "rpc-second";
    const gate = Promise.withResolvers<void>();
    const original = pool.runPackingInPool;
    const worker = vi.spyOn(pool, "runPackingInPool").mockImplementationOnce(async (...args) => {
      await gate.promise;
      return original(...args);
    });
    const pending = send([
      request("set_goods", { clientId: first, ...putGoods() }, 1),
      request("run_packing", { clientId: first }, 2),
      request("update_good", { clientId: first, name: cargo.name, patch: { qty: 9 } }, 3),
      request("get_workspace_state", { clientId: first }, 4),
      { jsonrpc: "2.0", method: "notifications/initialized" },
      request("set_goods", { clientId: second, ...putGoods() }, 5),
      request("update_good", { clientId: second, name: cargo.name, patch: { qty: 3 } }),
    ]);
    try {
      await vi.waitFor(() => {
        expect(worker).toHaveBeenCalledOnce();
        expect(getWorkspaceSession(second)?.payload).toMatchObject({ goods: [{ qty: 3 }] });
      });
      expect(getWorkspaceSession(first)?.payload).toMatchObject({ goods: [{ qty: 2 }], result: null });
      const readDuringPacking = await call("get_workspace_state", { clientId: first });
      expect(readDuringPacking.structuredContent).toMatchObject({ goods: [{ qty: 2 }], result: null });
    } finally {
      gate.resolve();
      worker.mockRestore();
    }
    const reply = await (await pending).json();
    expect(reply.map(({ id }: { id: number }) => id)).toEqual([1, 2, 3, 4, 5]);
    expect(reply[1].result.structuredContent.result.containers[0].boxCount).toBe(2);
    expect(reply[2].result.structuredContent.good.qty).toBe(9);
    expect(reply[3].result.structuredContent.result).toBeNull();
  });

  it("validates request arrays, notifications and scope on every element", async () => {
    const client = "rpc-scoped";
    const outside = "rpc-outside";
    const note = { jsonrpc: "2.0", method: "notifications/initialized" };
    for (const batch of [[], Array.from({ length: 33 }, () => note)]) {
      expect(await (await send(batch)).json()).toMatchObject({ id: null, error: { code: -32600 } });
    }
    expect((await send([note, note])).status).toBe(202);
    expect(await (await send([
      request("set_goods", putGoods(), 1),
      request("set_goods", { clientId: outside, ...putGoods() }, 2),
      request("batch_pack_scenarios", { clientId: outside, scenarios: orders }, 3),
      request("run_batch_operations", { steps: [step("set_goods", { clientId: outside, ...putGoods() })] }, 4),
      request("set_goods", { clientId: outside, ...putGoods() }),
      null,
    ], client)).json()).toMatchObject([
      { id: 1, result: { structuredContent: { goodsCount: 1 } } },
      { id: 2, result: { isError: true } }, { id: 3, result: { isError: true } }, { id: 4, result: { isError: true } },
      { id: null, error: { code: -32600 } },
    ]);
    expect(getWorkspaceSession(outside)).toBeNull();
  });

  it("negotiates after an earlier ping, forwards request arrays intact and drains fast replies before a slow reply", async () => {
    const ping = { jsonrpc: "2.0", id: 0, method: "ping" };
    const initialize = { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } };
    const batch = [{ jsonrpc: "2.0", id: 4, method: "ping" }, { jsonrpc: "2.0", method: "notifications/initialized" }];
    const finishInit = Promise.withResolvers<void>();
    const finishSlow = Promise.withResolvers<void>();
    const received: Array<{ body: unknown; version: string | string[] | undefined }> = [];
    const server = createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks).toString());
      received.push({ body, version: req.headers["mcp-protocol-version"] });
      if (body.id === 1) await finishInit.promise;
      if (body.id === 2) await finishSlow.promise;
      const reply = (id: number, result = {}) => ({ jsonrpc: "2.0", id, result });
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(Array.isArray(body) ? [reply(4)] : reply(body.id, body.id === 1 ? { protocolVersion: "2025-03-26" } : {})));
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const child = spawn(process.execPath, ["scripts/mcp-server.mjs"], { env: { ...process.env,
      CONTAINER_LOADER_MCP_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/mcp`,
      CONTAINER_LOADER_MCP_CONCURRENCY: "2", CONTAINER_LOADER_MCP_TIMEOUT_MS: "5000",
    }, stdio: ["pipe", "pipe", "pipe"] });
    const exited = once(child, "close");
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (chunk) => { stdout += chunk; });
    child.stderr.setEncoding("utf8").on("data", (chunk) => { stderr += chunk; });
    child.stdin.end([ping, initialize, { jsonrpc: "2.0", id: 2, method: "slow" }, { jsonrpc: "2.0", id: 3, method: "fast" }, batch]
      .map((body) => JSON.stringify(body)).join("\n") + "\n");
    try {
      await vi.waitFor(() => {
        expect(received).toHaveLength(2);
        expect(received).toEqual(expect.arrayContaining([{ body: ping, version: undefined }, { body: initialize, version: undefined }]));
        expect(stdout).toContain('"id":0');
      });
      finishInit.resolve();
      await vi.waitFor(() => {
        expect(stdout).toContain('"id":3');
        expect(stdout).toContain('"id":4');
      });
      expect(stdout).not.toContain('"id":2');
      expect(received.slice(2).every(({ version }) => version === "2025-03-26")).toBe(true);
      expect(received).toContainEqual({ body: batch, version: "2025-03-26" });
      finishSlow.resolve();
      expect((await exited)[0], stderr).toBe(0);
      expect(stdout.trim().split("\n").map((line) => {
        const message = JSON.parse(line);
        return Array.isArray(message) ? [message[0].id] : message.id;
      })).toEqual([0, 1, 3, [4], 2]);
    } finally {
      finishInit.resolve();
      finishSlow.resolve();
      if (child.exitCode === null) child.kill();
      await exited;
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }, 10_000);

  it("correlates stdio request IDs across HTTP failures and partial or invalid JSON-RPC responses", async () => {
    const notification = { jsonrpc: "2.0", method: "notifications/initialized" };
    const ping = (method: string, id: string | number | null) => ({ jsonrpc: "2.0", method, id });
    const server = createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks).toString());
      const method = Array.isArray(body) ? body[0].method : body.method;
      const response = (status: number, payload?: object) => {
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(payload && JSON.stringify(payload));
      };
      if (method === "unavailable") response(503, { status: "unavailable" });
      else if (method === "forbidden") response(403, { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Forbidden" } });
      else if (method === "partial") response(200, [{ jsonrpc: "2.0", id: "partial-ok", result: {} },
        { jsonrpc: "2.0", id: "0", result: {} }, { jsonrpc: "2.0", id: null, error: { code: "invalid", message: "Bad envelope" } }]);
      else if (method === "wrong-envelope") response(200, { jsonrpc: "1.0", id: body.id, result: {} });
      else response(202);
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const child = spawn(process.execPath, ["scripts/mcp-server.mjs"], { env: { ...process.env,
      CONTAINER_LOADER_MCP_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/mcp`,
      CONTAINER_LOADER_MCP_CONCURRENCY: "1", CONTAINER_LOADER_MCP_TIMEOUT_MS: "5000",
    }, stdio: ["pipe", "pipe", "pipe"] });
    const exited = once(child, "close");
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (chunk) => { stdout += chunk; });
    child.stderr.setEncoding("utf8").on("data", (chunk) => { stderr += chunk; });
    const methods = [["unavailable", 503], ["forbidden", 403], ["accepted", 202]] as const;
    const requests = methods.flatMap(([method]) => [ping(method, method), [ping(method, 1), notification, ping(method, "1")]]);
    child.stdin.end([...requests, [ping("partial", "partial-ok"), ping("partial", 0), ping("partial", null)],
      ping("wrong-envelope", "invalid"), notification, [notification, notification]].map((item) => JSON.stringify(item)).join("\n") + "\n");
    try {
      expect((await exited)[0], stderr).toBe(0);
      const error = (id: string | number | null, message: string) => ({ jsonrpc: "2.0", id,
        error: { code: -32000, message: expect.stringContaining(message) } });
      const invalid = "Invalid or missing JSON-RPC response";
      expect(stdout.trim().split("\n").map((line) => JSON.parse(line))).toEqual([
        ...methods.flatMap(([method, status]) => [error(method, `HTTP ${status}`), [error(1, `HTTP ${status}`), error("1", `HTTP ${status}`)]]),
        [{ jsonrpc: "2.0", id: "partial-ok", result: {} }, error(0, invalid), error(null, invalid)], error("invalid", invalid),
      ]);
    } finally {
      if (child.exitCode === null) child.kill();
      await exited;
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }, 10_000);
});

describe("Published MCP contracts", () => {
  const method = async (name: string, params?: object) => (await (await send({ jsonrpc: "2.0", id: 1, method: name, params })).json()).result;

  it("publishes batch argument exclusions with valid alternatives", async () => {
    const { tools } = await method("tools/list");
    const operations = tools.find(({ name }: { name: string }) => name === "run_batch_operations").inputSchema;
    const scenarios = tools.find(({ name }: { name: string }) => name === "batch_pack_scenarios").inputSchema;
    const steps = [{ tool: "get_workspace_state" }];
    const complete = JSON.parse(JSON.stringify(orders));
    expect(operations.not).toBeDefined();
    expect(validate(operations, { steps, atomic: true, stopOnError: false })).toBeTruthy();
    expect(validate(operations, { steps, stopOnError: false })).toBeTruthy();
    expect(validate(operations, { steps, atomic: false, stopOnError: false })).toBeNull();
    expect(validate(operations, { steps })).toBeNull();
    expect(scenarios.not).toBeDefined();
    expect(validate(scenarios, { scenarios: complete, applyBest: true, applyScenarioId: "one" })).toBeTruthy();
    expect(validate(scenarios, { scenarios: complete, applyBest: false, applyScenarioId: "one" })).toBeNull();
    expect(validate(scenarios, { scenarios: complete, applyBest: true })).toBeNull();
  });

  it("documents generated history IDs and the tools called outside the batch", async () => {
    const guide = (await method("resources/read", { uri: "container-loader://guide/usage" })).contents[0].text;
    expect(guide).toContain("后续调用中传入返回的 `item.id`");
    expect(guide).toContain("`list_history` 和 `read_uploaded_file` 须直接调用");
    const { tools } = await method("tools/list");
    const batch = tools.find(({ name }: { name: string }) => name === "run_batch_operations");
    const { id, tool } = batch.inputSchema.properties.steps.items.properties;
    expect(id.description).toMatch(/save_history.*后续调用/);
    expect(batch.description).toContain("list_history 和 read_uploaded_file 须直接调用");
    expect(tool.enum).not.toContain("list_history");
    expect(tool.enum).not.toContain("read_uploaded_file");
  });

  it("describes and honors omitted and explicit null fleet caps", async () => {
    const { tools } = await method("tools/list");
    const fleet = tools.find(({ name }: { name: string }) => name === "configure_fleet").inputSchema.properties.fleet.items;
    expect(fleet.properties.maxCount.description).toMatch(/新柜源省略时默认不限.*省略则保留原上限.*null 清除上限/);
    const clientId = "fleet-cap-contract";
    const configure = (fleet: object[]) => call("configure_fleet", { clientId, fleet });
    await configure([{ type: "20GP", maxCount: 3 }]);
    expect((await configure([{ type: "20GP" }, { type: "40HQ" }])).structuredContent.fleet)
      .toMatchObject([{ type: "20GP", maxCount: 3 }, { type: "40HQ", maxCount: null }]);
    expect((await configure([{ type: "20GP", maxCount: null }])).structuredContent.fleet).toMatchObject([{ type: "20GP", maxCount: null }]);
  });

  it("documents the 2025-06-18 batch extension and matches the browser worker version", () => {
    const contracts = readFileSync("docs/contracts.md", "utf8");
    expect(contracts).toContain("`2025-06-18` 下的 JSON-RPC 2.0 请求数组是 Container Loader 的兼容扩展");
    expect(contracts).toContain(`新 ${PACKING_WORKER_VERSION}）`);
    expect(PACKING_WORKER_VERSION).toBe("cl-next-2");
  });
});

it("localizes batch outcomes and abbreviates nested Excel payloads for the Codex drawer", () => {
  const base64 = "A".repeat(1000);
  expect(abbreviateToolPayload({ results: [{ result: { base64 } }] })).toEqual({ results: [{ result: { base64: "[Base64, 1000 characters]" } }] });
  for (const [tool, result, key] of [
    ["run_batch_operations", { atomic: true, committed: false, succeededSteps: 1, failedSteps: 1 }, "batchRolledBack"],
    ["run_batch_operations", { atomic: false, committed: true, succeededSteps: 1, failedSteps: 1 }, "batchOperations"],
    ["batch_pack_scenarios", { succeededCount: 1, failedCount: 1 }, "batchScenarios"],
    ["batch_pack_scenarios", { succeededCount: 1, failedCount: 1, appliedScenarioId: "one" }, "batchScenarioApplied"],
  ] as const) {
    const outcome = describeToolOutcome(tool, result);
    expect(outcome).toEqual({ key, values: { succeeded: 1, failed: 1 } });
    for (const lang of ["zh-CN", "en", "ja"] as const) {
      expect(translate(lang, `lab.outcome.${key}`, outcome?.values)).not.toMatch(/(^lab\.|\{)/);
      expect(translate(lang, `lab.tool.${tool}`)).not.toMatch(/^lab\./);
    }
  }
});
