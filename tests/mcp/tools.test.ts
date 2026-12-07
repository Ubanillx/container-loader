import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/mcp/route";
import { GET as eventsRoute } from "@/app/api/mcp/events/route";
import { codexMcpScope } from "@/lib/mcp/scope";
import { closeHistoryDb, getWorkspaceSession, saveWorkspaceSession } from "@/lib/server/historyDb";
import { readWorkspace, subscribeWorkspaceEvents } from "@/lib/mcp/workspace-bridge";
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

beforeAll(() => vi.stubEnv("HISTORY_DB_PATH", path.join(directory, "test.db")));
afterAll(() => {
  closeHistoryDb();
  vi.unstubAllEnvs();
  rmSync(directory, { recursive: true, force: true });
});

describe("Container Loader Streamable HTTP MCP", () => {
  it("negotiates both versions, acknowledges notifications and publishes input schemas", async () => {
    for (const protocolVersion of ["2025-06-18", "2025-03-26"]) {
      const response = await call("initialize", { ...initParams, protocolVersion });
      expect(await response.json()).toMatchObject({ jsonrpc: "2.0", id: 42, result: { protocolVersion, capabilities: { tools: {}, resources: {} } } });
    }
    const notice = new NextRequest(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"jsonrpc":"2.0","method":"notifications/initialized"}' });
    expect((await POST(notice)).status).toBe(202);
    const { result } = await (await call("tools/list")).json();
    expect(result.tools).toHaveLength(12);
    expect(result.tools.every((entry: { inputSchema: { additionalProperties: boolean } }) => entry.inputSchema.additionalProperties === false)).toBe(true);
    expect(await (await call("ping")).json()).toMatchObject({ result: {} });
    expect(await (await call("resources/list")).json()).toMatchObject({ result: { resources: [{ uri: "container-loader://workspace/current" }] } });
    expect(await (await call("resources/templates/list")).json()).toMatchObject({ result: { resourceTemplates: [] } });
    expect(GET().status).toBe(405);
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
