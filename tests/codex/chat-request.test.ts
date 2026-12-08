import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { jsPDF } from "jspdf";
import { afterEach, expect, it, vi } from "vitest";
import { streamCodexChat } from "@/lib/ai/client";
import { modelReasoning } from "@/lib/ai/reasoning";
import type { CodexClient } from "@/lib/codex/client";
import { codexProcess } from "@/lib/codex/process-manager";
import { parseCodexChat } from "@/lib/codex/request";
import { SessionManager } from "@/lib/codex/session-manager";
import { saveUploadedFile } from "@/lib/server/uploadedFiles";

vi.mock(import("@/lib/codex/client"), async (original) => ({
  ...await original(),
  CodexClient: class extends EventEmitter {
    connected = true;
    version = "test";
    diagnostics: string[] = [];
    initialize() { return Promise.resolve({ userAgent: "codex/test" }); }
    request() { throw new Error("Unexpected provider request"); }
    close() { this.connected = false; }
  } as unknown as typeof CodexClient,
}));

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

it.each(["none", "minimal", "low", "medium", "high", "xhigh", "max", "ultra"])("sends %s reasoning through the chat request", async (effort) => {
  const event = { type: "turn_completed", threadId: "thread-1", turnId: "turn-1", status: "completed" };
  const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(`data: ${JSON.stringify(event)}\n\n`));
  vi.stubGlobal("fetch", fetch);
  const onEvent = vi.fn();

  await streamCodexChat({ clientId: "workbench-test", prompt: "Read the workbench", effort }, onEvent);

  const [url, init] = fetch.mock.calls[0];
  expect(url).toBe("/api/codex/chat");
  expect(parseCodexChat(JSON.parse(String(init?.body))).effort).toBe(effort);
  expect(onEvent).toHaveBeenCalledWith(event);
});

it("accepts at most six distinct file IDs and rejects unsafe IDs and mismatched previews", () => {
  const request = { clientId: "workbench-test", prompt: "Read the attachments" };
  const fileIds = Array.from({ length: 6 }, randomUUID);
  expect(parseCodexChat({ ...request, fileIds }).fileIds).toEqual(fileIds);
  for (const invalid of ["not-an-array", ["../secret"], [...fileIds, randomUUID()], [fileIds[0], fileIds[0]]]) {
    expect(() => parseCodexChat({ ...request, fileIds: invalid })).toThrow("fileIds 无效");
  }
  expect(() => parseCodexChat({ ...request, fileIds, imagePreviews: { [randomUUID()]: "data:image/png;base64,AA==" } })).toThrow("imagePreviews");
});

it("preserves the real runtime effort defaults and supported order and falls back on a model switch", async () => {
  const firstEfforts = ["none", "minimal", "high", "xhigh", "ultra"];
  const otherEfforts = ["medium", "max"];
  const model = (id: string, efforts: string[], defaultReasoningEffort: string) => ({ id, model: id, displayName: id, isDefault: id === "primary", hidden: false,
    supportedReasoningEfforts: efforts.map((reasoningEffort) => ({ reasoningEffort })), defaultReasoningEffort });
  const catalog = [model("primary", firstEfforts, "high"), model("other", otherEfforts, "max")];
  const request = vi.fn(async (method: string) => {
    if (method === "model/list") return { data: catalog };
    if (method === "mcpServerStatus/list") return { data: [] };
    if (method === "account/read") return { requiresOpenaiAuth: false };
    if (method === "config/read") return { config: { model: "primary", model_reasoning_effort: "xhigh" } };
    throw new Error(method);
  });
  const { CodexClient: ClientClass } = await import("@/lib/codex/client");
  vi.spyOn(ClientClass.prototype, "request").mockImplementation(request as CodexClient["request"]);
  try {
    const status = await codexProcess.getStatus("http://127.0.0.1:33773/api/mcp");
    expect(status).toMatchObject({ defaultEffort: "xhigh", models: catalog });
    expect(modelReasoning(status, "primary", null)).toEqual({ efforts: firstEfforts, effort: "xhigh" });
    expect(modelReasoning(status, "primary", "ultra").effort).toBe("ultra");
    expect(modelReasoning(status, "other", "ultra")).toEqual({ efforts: otherEfforts, effort: "max" });
    expect(modelReasoning(status, "unknown", "low")).toEqual({ efforts: [], effort: undefined });
  } finally {
    codexProcess.dispose();
  }
});

it("passes uploaded bytes and document metadata to turn/start without inserting a default effort", async () => {
  const directory = mkdtempSync(path.join(tmpdir(), "container-loader-chat-upload-"));
  vi.stubEnv("UPLOAD_DIR", path.join(directory, "originals"));
  vi.stubEnv("CODEX_WORKSPACE_ROOT", path.join(directory, "workspaces"));
  const codexSessions = new SessionManager();
  const clientId = "chat-persisted-attachments";
  const request = vi.fn(async (...[method]: [method: string, params?: object]) => {
    if (method === "thread/start") return { thread: { id: "thread-upload" }, model: "real-model" };
    if (method === "turn/start") return { turn: { id: "turn-upload", status: "completed" } };
    throw new Error(method);
  });
  const transport = Object.assign(new EventEmitter(), { request, connected: false }) as unknown as CodexClient;
  vi.spyOn(codexProcess, "getClient").mockResolvedValue(transport);
  vi.spyOn(codexProcess, "getConfig").mockResolvedValue({});
  try {
    const content = `Cargo ${"x".repeat(12_000)}over-preview`;
    const document = saveUploadedFile(clientId, { name: "cargo.txt", mimeType: "text/plain", bytes: Buffer.from(content) });
    const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const picture = saveUploadedFile(clientId, { name: "box.png", mimeType: "image/png", bytes: pngSig });
    const input = parseCodexChat({ clientId, model: "real-model", prompt: "Read the uploaded documents", fileIds: [document.fileId, picture.fileId] });
    const endpoint = "http://127.0.0.1:33774/api/mcp";
    await codexSessions.chat(endpoint, clientId, input);
    const cwd = path.join(directory, "workspaces", clientId);
    const threadParams = request.mock.calls.find(([method]) => method === "thread/start")?.[1];
    expect(threadParams).toMatchObject({ cwd, approvalPolicy: "never",
      developerInstructions: expect.stringMatching(/严禁将三角箱、梯形箱或 L 型箱拆成多个方箱\/阶梯方箱近似[\s\S]*triangle[\s\S]*trapezoid[\s\S]*l_shaped[\s\S]*allowWedgePair[\s\S]*container-loader:\/\/guide\/usage/),
      config: { "features.shell_tool": process.platform === "linux", "shell_environment_policy.inherit": "none" },
    });
    const params = request.mock.calls.find(([method]) => method === "turn/start")?.[1];
    if (process.platform === "linux") {
      expect(threadParams).toMatchObject({ permissions: "container-loader-workspace", runtimeWorkspaceRoots: [cwd], config: {
        "permissions.container-loader-workspace.filesystem": { ":workspace_roots": { ".": "write", uploads: "read" } },
        "permissions.container-loader-workspace.network.enabled": false,
      } });
      expect(params).toMatchObject({ permissions: "container-loader-workspace" });
      expect(params).not.toHaveProperty("sandboxPolicy");
    } else {
      expect(threadParams).toMatchObject({ sandbox: "workspace-write" });
      expect(params).toMatchObject({ sandboxPolicy: { type: "workspaceWrite", networkAccess: false } });
    }
    const documentPath = `uploads/${document.fileId}/cargo.txt`;
    const imagePath = `uploads/${picture.fileId}/box.png`;
    expect(readFileSync(path.join(cwd, documentPath), "utf8")).toBe(content);
    expect(readFileSync(path.join(cwd, imagePath))).toEqual(pngSig);
    expect(params).not.toHaveProperty("effort");
    expect(params).toMatchObject({ input: [
      { type: "text", text: expect.stringContaining(`[Uploaded document: fileId="${document.fileId}", name="cargo.txt", size=${content.length}, mime="text/plain", path="${documentPath}"]\n${content.slice(0, 12_000)}\n[End uploaded document]`) },
      { type: "image", url: `data:image/png;base64,${pngSig.toString("base64")}` },
    ] });
    expect(JSON.stringify(params)).toContain(imagePath);
    expect(JSON.stringify(params)).not.toContain("over-preview");
    await codexSessions.chat(endpoint, clientId, { ...input, effort: "ultra" });
    expect(request.mock.lastCall?.[1]).toHaveProperty("effort", "ultra");
    await expect(codexSessions.chat(endpoint, "other-workspace", input)).rejects.toMatchObject({ status: 404 });

    const scanned = new jsPDF().rect(10, 10, 20, 20, "F");
    const scan = saveUploadedFile(clientId, { name: "scan.pdf", mimeType: "application/pdf", bytes: Buffer.from(scanned.output("arraybuffer")) });
    const largeBytes = Buffer.alloc(2 * 1024 * 1024 + 1);
    pngSig.copy(largeBytes);
    const thirdBytes = Buffer.concat([pngSig, Buffer.from([1])]);
    const fourthBytes = Buffer.concat([pngSig, Buffer.from([2])]);
    const large = saveUploadedFile(clientId, { name: "large.png", mimeType: "image/png", bytes: largeBytes });
    const third = saveUploadedFile(clientId, { name: "third.png", mimeType: "image/png", bytes: thirdBytes });
    const fourth = saveUploadedFile(clientId, { name: "fourth.png", mimeType: "image/png", bytes: fourthBytes });
    const preview = "data:image/jpeg;base64,AQID";
    const scanPage = "data:image/jpeg;base64,AgME";
    const mixed = parseCodexChat({ ...input, fileIds: [document.fileId, scan.fileId, picture.fileId, large.fileId, third.fileId, fourth.fileId],
      imagePreviews: { [large.fileId]: preview }, images: Array<string>(4).fill(scanPage) });
    await codexSessions.chat(endpoint, clientId, mixed);
    expect(request.mock.lastCall?.[1]).toMatchObject({ input: [
      { type: "text", text: expect.stringContaining("扫描 PDF，没有可提取文字") },
      { type: "image", url: `data:image/png;base64,${pngSig.toString("base64")}` },
      { type: "image", url: preview },
      { type: "image", url: `data:image/png;base64,${thirdBytes.toString("base64")}` },
      { type: "image", url: `data:image/png;base64,${fourthBytes.toString("base64")}` },
      ...Array.from({ length: 4 }, () => ({ type: "image", url: scanPage })),
    ] });

    const deck = saveUploadedFile(clientId, { name: "packing.pptx", mimeType: "application/octet-stream", bytes: Buffer.from([80, 75, 3, 4]) });
    await codexSessions.chat(endpoint, clientId, { ...input, fileIds: [deck.fileId] });
    expect(request.mock.lastCall?.[1]).toMatchObject({ input: [
      { type: "text", text: expect.stringContaining(`path="uploads/${deck.fileId}/packing.pptx"]\n请使用工作区工具查看原文件。`) },
    ] });
    expect(readFileSync(path.join(cwd, "uploads", deck.fileId, "packing.pptx"))).toEqual(Buffer.from([80, 75, 3, 4]));
  } finally {
    await codexSessions.reset("http://127.0.0.1:33774/api/mcp", clientId, false);
    rmSync(directory, { recursive: true, force: true });
  }
});

it("streams started and failed shell steps with bounded output and ignores foreign MCP tools", async () => {
  const directory = mkdtempSync(path.join(tmpdir(), "container-loader-shell-"));
  vi.stubEnv("CODEX_WORKSPACE_ROOT", directory);
  const endpoint = "http://127.0.0.1:33775/api/mcp";
  const transport = new EventEmitter();
  const command = { type: "commandExecution", id: "shell-1", command: "python3 --version" };
  const emit = vi.fn();
  const request = vi.fn(async (method: string) => {
    if (method === "thread/start") return { thread: { id: "thread-shell" }, model: "real-model" };
    if (method !== "turn/start") throw new Error(method);
    const notify = (method: string, item: object) => transport.emit("notification", { method, params: { threadId: "thread-shell", turnId: "turn-shell", item } });
    notify("item/started", { ...command, status: "inProgress" });
    notify("item/completed", { ...command, status: "completed", exitCode: 2, durationMs: 12, aggregatedOutput: "!".repeat(4500) });
    notify("item/completed", { type: "mcpToolCall", server: "unrelated", id: "foreign" });
    return { turn: { id: "turn-shell", status: "completed" } };
  });
  vi.spyOn(codexProcess, "getClient").mockResolvedValue(Object.assign(transport, { request }) as unknown as CodexClient);
  vi.spyOn(codexProcess, "getConfig").mockResolvedValue({});
  try {
    await new SessionManager().chat(endpoint, "shell-client", { prompt: "Check Python", emit });
    const steps = emit.mock.calls.map(([event]) => event).filter(({ type }) => type.startsWith("tool_"));
    expect(steps).toMatchObject([
      { type: "tool_started", id: "shell-1", server: "shell", tool: "run_command", status: "inProgress", arguments: { command: command.command } },
      { type: "tool_completed", id: "shell-1", status: "failed", durationMs: 12, summary: "!".repeat(4000), error: "Command exited with code 2" },
    ]);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
