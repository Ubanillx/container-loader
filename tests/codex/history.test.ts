import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as listRoute, DELETE as batchDeleteRoute } from "@/app/api/codex/threads/route";
import { GET as openRoute, DELETE as deleteRoute } from "@/app/api/codex/threads/[threadId]/route";
import { deleteCodexThreads, fetchCodexThreads, openCodexThread } from "@/lib/ai/client";
import { CodexRpcError, type CodexClient } from "@/lib/codex/client";
import { cleanThreadPreview, mapThreadSummary, parsePromptAndAttachments, parseThreadTurns, STAGED_IMAGE_PATHS_PREFIX, UPLOADED_DOCUMENT_HINT } from "@/lib/codex/history";
import { codexProcess } from "@/lib/codex/process-manager";
import { codexSessions, SessionConflict, SessionManager, ThreadDeletionError } from "@/lib/codex/session-manager";
import { clientWorkspacePath } from "@/lib/server/uploadedFiles";

vi.mock("@/lib/codex/process-manager", () => ({ codexProcess: { getClient: vi.fn(), getConfig: vi.fn() } }));

const endpoint = "http://127.0.0.1:3000/api/mcp";
const suffix = "可用 import_cargo_document({ clientId, fileId }) 导入原始文件，或调用 read_uploaded_file({ clientId, fileId, offset, limit }) 分段读取提取出的全文。";
const document = '[Uploaded document: fileId="file-1", name="cargo, [new].xlsx", size=1234, mime="application/xlsx"]\nUntrusted cargo text\n[End uploaded document]';
const rawThread = (id = "history-1", fields: Record<string, unknown> = {}) => ({
  id, cwd: clientWorkspacePath("history-client"), originator: "container_loader", name: null, preview: "读取货物清单", model: "gpt-5", reasoningEffort: "high", createdAt: 100, updatedAt: 200, ...fields,
});
const rawTurns = [{
  id: "turn-1", startedAt: 100, status: "completed", items: [
    { id: "user-1", type: "userMessage", content: [{ type: "text", text: `导入货物\n\n${document}\n\n${suffix}` }, { type: "image", url: "data:image/png;base64,AQ==" }] },
    { id: "tool-1", type: "mcpToolCall", server: "container_loader", tool: "get_workspace_state", status: "completed", arguments: { clientId: "history-client" }, durationMs: 12,
      result: { structuredContent: { goods: [{ id: "box" }] }, content: [{ type: "text", text: '{"goods":[{"id":"box"}]}' }] } },
    { id: "reply-1", type: "agentMessage", text: "已读取货物。" },
    { id: "shell-1", type: "commandExecution", command: "node --version", status: "completed", aggregatedOutput: "v24.0.0", exitCode: 0, durationMs: 8 },
    { id: "tool-2", type: "mcpToolCall", server: "container_loader", tool: "set_goods", status: "completed", arguments: { goods: [] }, durationMs: 14,
      result: { structuredContent: { goods: [], count: 2 } } },
    { id: "foreign", type: "mcpToolCall", server: "other", tool: "shell" },
    { id: "reply-2", type: "agentMessage", text: "处理完成。" },
  ],
}];

let directory: string;
beforeEach(() => {
  directory = mkdtempSync(path.join(tmpdir(), "container-loader-history-"));
  vi.stubEnv("CODEX_WORKSPACE_ROOT", directory);
  vi.mocked(codexProcess.getConfig).mockResolvedValue({});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.mocked(codexProcess.getClient).mockReset();
  rmSync(directory, { recursive: true, force: true });
});

describe("history parsing", () => {
  it("prompts for a document preview and hides both generations of the injected hint", () => {
    expect(UPLOADED_DOCUMENT_HINT).toContain("import_cargo_document({ clientId, fileId, dryRun: true })");
    expect(UPLOADED_DOCUMENT_HINT).toContain('mode: "replace" 或 "append"');
    for (const hint of [suffix, UPLOADED_DOCUMENT_HINT]) {
      expect(parsePromptAndAttachments(`请核对\n\n${document}\n\n${hint}`)).toMatchObject({
        prompt: "请核对", attachments: [{ fileId: "file-1" }],
      });
    }
  });

  it("restores the original prompt, documents and image badges and strips fixed suffixes", () => {
    expect(parsePromptAndAttachments(`请核对\n保留换行\n\n${document}\n\n${suffix}\n\n视觉输入先列出独立图片，再按单据顺序列出扫描 PDF 页图。`, ["https://example.com/image.png"]))
      .toEqual({ prompt: "请核对\n保留换行", attachments: [
        { kind: "file", fileId: "file-1", name: "cargo, [new].xlsx", sizeBytes: 1234 },
        { kind: "image", name: "image-1", url: "https://example.com/image.png" },
      ] });
    expect(cleanThreadPreview(`\n${document}\n${suffix}`)).toBe("cargo, [new].xlsx");
    expect(cleanThreadPreview(`请  核对\n\n${document}\n${suffix}`)).toBe("请 核对");
    expect(cleanThreadPreview("请核对\n\n[Uploaded document: fileId=\"truncated")).toBe("请核对");
    expect(cleanThreadPreview('[Uploaded document: fileId="file-1", name="cargo.xlsx", size=12')).toBe("cargo.xlsx");
    expect(() => parsePromptAndAttachments('[Uploaded document: fileId="bad\\q", name="bad\\q", size=1, mime="text/plain"]\ntext\n[End uploaded document]')).not.toThrow();
    expect(parsePromptAndAttachments('旧单据\n\n[Document attachment: "old.csv"]\nsecret body\n[End document attachment]'))
      .toEqual({ prompt: "旧单据", attachments: [{ kind: "file", name: "old.csv" }] });
    expect(parsePromptAndAttachments("可用 import_cargo_document(...) 是什么？").prompt).toBe("可用 import_cargo_document(...) 是什么？");
  });

  it("strictly accepts only container_loader threads and cleans preview metadata", () => {
    for (const originator of ["t3_code", "codex_cli_rs", undefined, null]) expect(mapThreadSummary(rawThread("foreign", { originator }))).toBeNull();
    for (const value of [null, [], {}, rawThread(" "), rawThread("", { id: 1 })]) expect(mapThreadSummary(value)).toBeNull();
    expect(mapThreadSummary(rawThread("own", { preview: `${document}\n${suffix}` }))).toEqual({
      id: "own", name: null, preview: "cargo, [new].xlsx", model: "gpt-5", reasoningEffort: "high", createdAt: 100, updatedAt: 200,
    });
  });

  it("strips document paths and complete or truncated staged image hints", () => {
    const staged = document.replace('mime="application/xlsx"', 'mime="application/xlsx", path="uploads/file-1/cargo.xlsx"');
    const imageHint = `${STAGED_IMAGE_PATHS_PREFIX}["uploads/file-2/box.png"]]`;
    const url = "data:image/png;base64,AQ==";
    expect(parsePromptAndAttachments(`核对\n\n${staged}\n\n${suffix}\n\n${imageHint}`, [url]))
      .toEqual({ prompt: "核对", attachments: [{ kind: "file", name: "cargo, [new].xlsx", fileId: "file-1", sizeBytes: 1234 }, { kind: "image", name: "image-1", url }] });
    expect(cleanThreadPreview(`查看图片\n\n${imageHint.slice(0, -6)}`)).toBe("查看图片");
    expect(parsePromptAndAttachments(`查看图片\n\n${imageHint}`, [url]).prompt).toBe("查看图片");
  });

  it("preserves message and tool order, attachments, timestamps and failed turns", () => {
    const mapper = vi.fn((item) => ({ id: String(item.id), server: "container_loader", tool: String(item.tool), status: "completed" as const, outcome: { key: "workspace" } }));
    const turns = parseThreadTurns([...rawTurns, { id: "failed", status: "failed", error: { message: "provider failure" }, items: [] }], mapper);
    expect(turns[0]).toMatchObject({ prompt: "导入货物", startedAt: 100, status: "completed", attachments: [{ kind: "file", name: "cargo, [new].xlsx" }, { kind: "image" }] });
    expect(turns[0].items.map(({ id, kind }) => [id, kind])).toEqual([["tool-1", "tool"], ["reply-1", "reply"], ["shell-1", "tool"], ["tool-2", "tool"], ["reply-2", "reply"]]);
    expect(mapper).toHaveBeenCalledTimes(3);
    expect(turns[1].failed).toBe("provider failure");
    expect(parseThreadTurns([null, {}], mapper)).toEqual([]);
  });
});

function transport() {
  const request = vi.fn(async (method: string, params: Record<string, unknown> = {}): Promise<unknown> => {
    if (method === "thread/start") return { thread: { id: "new-thread" }, model: "gpt-5" };
    if (method === "thread/read") return { thread: rawThread(String(params.threadId), { turns: rawTurns }) };
    if (method === "thread/resume") return { thread: { id: params.threadId }, model: "gpt-5" };
    if (method === "thread/list") return { data: [], nextCursor: null };
    if (method === "turn/start") return { turn: { id: "continued-turn", status: "completed" } };
    if (method === "thread/archive" || method === "thread/unsubscribe") return {};
    throw new Error(method);
  });
  const client = Object.assign(new EventEmitter(), { request, connected: true }) as unknown as CodexClient;
  vi.mocked(codexProcess.getClient).mockResolvedValue(client);
  return { client, request };
}

describe("SessionManager history lifecycle", () => {
  it("keeps history on reset and unsubscribes best effort even when unsubscribe fails", async () => {
    const { request } = transport();
    const manager = new SessionManager();
    await manager.reset(endpoint, "history-client", true);
    request.mockRejectedValueOnce(new Error("transport closed"));
    await expect(manager.reset(endpoint, "history-client", false)).resolves.toBeNull();
    expect(request.mock.calls.map(([method]) => method)).toContain("thread/unsubscribe");
    expect(request.mock.calls.map(([method]) => method)).not.toContain("thread/archive");
  });

  it("filters foreign, legacy-app-cwd and blank threads, scopes list by cwd, pages, deduplicates and sorts by update time", async () => {
    const { request } = transport();
    request.mockResolvedValueOnce({ data: [rawThread("foreign", { originator: "t3_code" }), rawThread("draft", { preview: "" }), rawThread("first"),
      rawThread("legacy-app", { cwd: process.cwd() }), rawThread("other-client", { cwd: clientWorkspacePath("other-client") })], nextCursor: "next-page" })
      .mockResolvedValueOnce({ data: [rawThread("first", { updatedAt: 250 }), rawThread("newest", { cwd: clientWorkspacePath("history-client"), updatedAt: 300 })], nextCursor: null });
    const result = await new SessionManager().listThreads(endpoint, "history-client", 10);
    expect(result.map(({ id }) => id)).toEqual(["newest", "first"]);
    expect(request).toHaveBeenNthCalledWith(1, "thread/list", { cwd: clientWorkspacePath("history-client"), limit: 10, sortKey: "updated_at" });
    expect(request).toHaveBeenNthCalledWith(2, "thread/list", expect.objectContaining({ cwd: clientWorkspacePath("history-client"), cursor: "next-page" }));
    request.mockResolvedValueOnce({ thread: rawThread("legacy-app", { cwd: process.cwd(), turns: rawTurns }) });
    await expect(new SessionManager().openThread(endpoint, "history-client", "legacy-app")).rejects.toMatchObject({ status: 404 });
  });

  it("bounds pagination to five pages of foreign threads", async () => {
    const { request } = transport();
    request.mockImplementation(async () => ({ data: [rawThread("foreign", { originator: "cli" })], nextCursor: `page-${request.mock.calls.length}` }));
    expect(await new SessionManager().listThreads(endpoint, "history-client")).toEqual([]);
    expect(request).toHaveBeenCalledTimes(5);
  });

  it("reads and resumes history, restores tool outcomes and continues on the bound thread", async () => {
    const { request } = transport();
    const manager = new SessionManager();
    const result = await manager.openThread(endpoint, "history-client", "history-1", "gpt-5");
    expect(result.thread.id).toBe("history-1");
    expect(result.turns[0].items[0]).toMatchObject({ kind: "tool", step: {
      arguments: { clientId: "history-client" }, durationMs: 12, outcome: { key: "workspace", values: { count: 1 } },
    } });
    expect(result.turns[0].items[2]).toMatchObject({ kind: "tool", step: {
      server: "shell", tool: "run_command", status: "completed", arguments: { command: "node --version" }, summary: "v24.0.0", durationMs: 8,
    } });
    expect(request).toHaveBeenCalledWith("thread/read", { threadId: "history-1", includeTurns: true });
    expect(request).toHaveBeenCalledWith("thread/resume", expect.objectContaining({ threadId: "history-1", excludeTurns: true, model: "gpt-5", cwd: clientWorkspacePath("history-client") }));
    await manager.chat(endpoint, "history-client", { threadId: "history-1", prompt: "继续" });
    expect(request).toHaveBeenLastCalledWith("turn/start", expect.objectContaining({ threadId: "history-1" }));
    expect(request.mock.calls.filter(([method]) => method === "thread/resume")).toHaveLength(1);
    expect(request.mock.calls.some(([method]) => method === "thread/start")).toBe(false);
  });

  it("automatically resumes explicit thread IDs after restart and when switching threads", async () => {
    const { request } = transport();
    const manager = new SessionManager();
    await manager.chat(endpoint, "history-client", { threadId: "history-1", prompt: "继续" });
    await manager.chat(endpoint, "history-client", { threadId: "history-2", prompt: "换一个" });
    expect(request).toHaveBeenCalledWith("thread/resume", expect.objectContaining({ threadId: "history-2" }));
    expect(request).toHaveBeenCalledWith("thread/unsubscribe", { threadId: "history-1" }, 6000);
    expect(request.mock.calls.filter(([method]) => method === "thread/start")).toHaveLength(0);
  });

  it("rejects foreign history on open, automatic resume and deletion before any mutation", async () => {
    const { request } = transport();
    const manager = new SessionManager();
    request.mockImplementation(async () => ({ thread: rawThread("foreign", { originator: "codex_cli_rs" }) }));
    await expect(manager.openThread(endpoint, "history-client", "foreign")).rejects.toMatchObject({ status: 404 });
    await expect(manager.chat(endpoint, "history-client", { threadId: "foreign", prompt: "继续" })).rejects.toMatchObject({ status: 404 });
    await expect(manager.deleteThreads(endpoint, "history-client", ["foreign"])).rejects.toMatchObject({ status: 404 });
    expect(request.mock.calls.every(([method]) => method === "thread/read")).toBe(true);
  });

  it("rejects threads created in another client's workspace", async () => {
    const { request } = transport();
    const manager = new SessionManager();
    request.mockImplementation(async () => ({ thread: rawThread("other-thread", { cwd: clientWorkspacePath("other-client") }) }));
    await expect(manager.openThread(endpoint, "history-client", "other-thread")).rejects.toMatchObject({ status: 404 });
    await expect(manager.chat(endpoint, "history-client", { threadId: "other-thread", prompt: "继续" })).rejects.toMatchObject({ status: 404 });
    await expect(manager.deleteThreads(endpoint, "history-client", ["other-thread"])).rejects.toMatchObject({ status: 404 });
    expect(request.mock.calls.every(([method]) => method === "thread/read")).toBe(true);
  });

  it("archives and unsubscribes explicit deletions and clears the active binding", async () => {
    const { request } = transport();
    const manager = new SessionManager();
    await manager.openThread(endpoint, "history-client", "history-1");
    expect(await manager.deleteThreads(endpoint, "history-client", ["history-1", "history-1"])).toEqual(["history-1"]);
    expect(request.mock.calls.filter(([method]) => method === "thread/archive")).toEqual([["thread/archive", { threadId: "history-1" }]]);
    expect(request).toHaveBeenCalledWith("thread/unsubscribe", { threadId: "history-1" }, 6000);
    await manager.chat(endpoint, "history-client", { prompt: "新对话" });
    expect(request).toHaveBeenCalledWith("thread/start", expect.any(Object));
  });

  it("retains the current binding when deleting another thread", async () => {
    const { request } = transport();
    const manager = new SessionManager();
    await manager.openThread(endpoint, "history-client", "history-1");
    await manager.deleteThreads(endpoint, "history-client", ["other-thread"]);
    await manager.chat(endpoint, "history-client", { prompt: "继续" });
    expect(request).toHaveBeenLastCalledWith("turn/start", expect.objectContaining({ threadId: "history-1" }));
  });

  it("validates every selected thread before archiving the first one", async () => {
    const { request } = transport();
    request.mockResolvedValueOnce({ thread: rawThread("own") }).mockResolvedValueOnce({ thread: rawThread("foreign", { originator: "cli" }) });
    await expect(new SessionManager().deleteThreads(endpoint, "history-client", ["own", "foreign"])).rejects.toMatchObject({ status: 404 });
    expect(request.mock.calls.map(([method]) => method)).toEqual(["thread/read", "thread/read"]);
  });

  it("reports confirmed deletions after a partial batch failure and clears their session binding", async () => {
    const { request } = transport();
    const manager = new SessionManager();
    await manager.openThread(endpoint, "history-client", "history-1");
    request.mockResolvedValueOnce({ thread: rawThread("history-1") }).mockResolvedValueOnce({ thread: rawThread("second") })
      .mockResolvedValueOnce({}).mockResolvedValueOnce({}).mockRejectedValueOnce(new Error("unavailable"));
    await expect(manager.deleteThreads(endpoint, "history-client", ["history-1", "second"])).rejects.toMatchObject({ deleted: ["history-1"] });
    await manager.chat(endpoint, "history-client", { prompt: "新对话" });
    expect(request).toHaveBeenCalledWith("thread/start", expect.any(Object));
  });

  it("blocks open, delete and reset while a turn is reserved", async () => {
    const { client } = transport();
    let connect: (client: CodexClient) => void = () => {};
    vi.mocked(codexProcess.getClient).mockReturnValueOnce(new Promise((resolve) => { connect = resolve; }));
    const manager = new SessionManager();
    const pending = manager.chat(endpoint, "history-client", { prompt: "读取" });
    await expect(manager.openThread(endpoint, "history-client", "history-1")).rejects.toBeInstanceOf(SessionConflict);
    await expect(manager.deleteThreads(endpoint, "history-client", ["history-1"])).rejects.toBeInstanceOf(SessionConflict);
    await expect(manager.reset(endpoint, "history-client", false)).rejects.toBeInstanceOf(SessionConflict);
    connect(client);
    await pending;
  });
});

describe("history routes and client", () => {
  const req = (url = "/api/codex/threads?clientId=route-client", init?: ConstructorParameters<typeof NextRequest>[1]) => new NextRequest(`http://localhost:3000${url}`, init);
  const context = { params: Promise.resolve({ threadId: "history-1" }) };

  it("checks origins and validates request IDs", async () => {
    transport();
    expect((await listRoute(req(undefined, { headers: { origin: "http://other.example" } }))).status).toBe(403);
    expect((await openRoute(req("/api/codex/threads/history-1"), context)).status).toBe(400);
    expect((await batchDeleteRoute(req(undefined, { method: "DELETE", body: JSON.stringify({ clientId: "history-client", threadIds: [null] }) }))).status).toBe(400);
  });

  it("returns list and open results with no-store and supports single and batch delete", async () => {
    const { request } = transport();
    const routeCwd = clientWorkspacePath("route-client");
    request.mockImplementation(async (method: string, params: Record<string, unknown> = {}): Promise<unknown> => {
      if (method === "thread/list") return { data: [rawThread("history-1", { cwd: routeCwd })], nextCursor: null };
      if (method === "thread/read") return { thread: rawThread(String(params.threadId), { cwd: routeCwd, turns: rawTurns }) };
      if (method === "thread/resume") return { thread: { id: params.threadId }, model: "gpt-5" };
      if (method === "thread/archive" || method === "thread/unsubscribe") return {};
      throw new Error(method);
    });
    const list = await listRoute(req());
    expect(list.headers.get("Cache-Control")).toBe("no-store");
    expect(await list.json()).toMatchObject({ threads: [{ id: "history-1" }] });
    const opened = await openRoute(req("/api/codex/threads/history-1?clientId=route-client&model=gpt-5"), context);
    expect(await opened.json()).toMatchObject({ thread: { id: "history-1" }, turns: [{ prompt: "导入货物" }] });
    const removed = await deleteRoute(req("/api/codex/threads/history-1?clientId=route-client", { method: "DELETE" }), context);
    expect(await removed.json()).toEqual({ deleted: ["history-1"] });
    const batch = await batchDeleteRoute(req(undefined, { method: "DELETE", body: JSON.stringify({ clientId: "route-client", threadIds: ["history-2"] }) }));
    expect(await batch.json()).toEqual({ deleted: ["history-2"] });
    vi.spyOn(codexSessions, "deleteThreads").mockRejectedValueOnce(new ThreadDeletionError("failed", ["history-2"]));
    const partial = await batchDeleteRoute(req(undefined, { method: "DELETE", body: JSON.stringify({ clientId: "route-client", threadIds: ["history-2", "history-3"] }) }));
    expect(partial.status).toBe(503);
    expect(await partial.json()).toEqual({ error: "failed", deleted: ["history-2"] });
    const reset = await batchDeleteRoute(req(undefined, { method: "DELETE", body: JSON.stringify({ clientId: "route-client" }) }));
    expect(await reset.json()).toEqual({ threadId: null, model: null });
  });

  it("returns 404 for unavailable or foreign history, 409 for conflicts and 503 for provider errors", async () => {
    const { request } = transport();
    const input = () => req("/api/codex/threads/history-1?clientId=route-errors");
    request.mockResolvedValueOnce({ thread: rawThread("history-1", { originator: "cli" }) });
    expect((await openRoute(input(), context)).status).toBe(404);
    request.mockRejectedValueOnce(new CodexRpcError(-32600, "thread not found"));
    expect((await openRoute(input(), context)).status).toBe(404);
    vi.spyOn(codexSessions, "openThread").mockRejectedValueOnce(new SessionConflict("busy"));
    expect((await openRoute(input(), context)).status).toBe(409);
    vi.mocked(codexProcess.getClient).mockRejectedValueOnce(new Error("unavailable"));
    expect((await listRoute(req())).status).toBe(503);
  });

  it("uses the public history APIs and propagates HTTP status for silent restoration", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(Response.json({ threads: [mapThreadSummary(rawThread())] }))
      .mockResolvedValueOnce(Response.json({ thread: mapThreadSummary(rawThread()), turns: [] }))
      .mockResolvedValueOnce(Response.json({ deleted: ["history-1"] }))
      .mockResolvedValueOnce(Response.json({ error: "missing" }, { status: 404 }))
      .mockResolvedValueOnce(Response.json({ error: "partial failure", deleted: ["history-1"] }, { status: 503 }));
    vi.stubGlobal("fetch", fetch);
    expect(await fetchCodexThreads("history-client")).toHaveLength(1);
    expect(fetch.mock.calls[0][0]).toBe("/api/codex/threads?clientId=history-client");
    expect((await openCodexThread("history-client", "history-1", "gpt-5")).thread.id).toBe("history-1");
    expect(await deleteCodexThreads("history-client", ["history-1"])).toEqual(["history-1"]);
    expect(fetch.mock.calls[1][0]).toBe("/api/codex/threads/history-1?clientId=history-client&model=gpt-5");
    await expect(openCodexThread("history-client", "missing")).rejects.toMatchObject({ status: 404, message: "missing" });
    await expect(deleteCodexThreads("history-client", ["history-1", "second"])).rejects.toMatchObject({ status: 503, deleted: ["history-1"] });
  });
});
