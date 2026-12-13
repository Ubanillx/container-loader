import "server-only";

import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { EventEmitter } from "node:events";
import { createInterface, type Interface } from "node:readline";
import packageInfo from "../../../package.json";
import { isRecord } from "@/lib/server/workbenchRequest";
import type { InitializeResponse, RpcId, RpcNotification, RpcServerRequest } from "./types";

export class CodexRpcError extends Error {
  constructor(readonly code: number, message: string) { super(message); }
}

export function safeCodexError(error: unknown): string {
  if (!(error instanceof Error)) return "Codex App Server 请求失败";
  const message = error.message;
  if (/ENOENT/.test(message)) return "找不到 Codex CLI，请检查 CODEX_BIN 或 PATH";
  if (/401|unauthorized|authentication|login required/i.test(message)) return "Codex 登录已失效或尚未登录";
  if (/429|rate.?limit|usage limit|quota/i.test(message)) return "Codex 请求频率或用量达到上限";
  if (/timed?\s*out|timeout|超时/i.test(message)) return "Codex App Server 请求超时";
  if (error instanceof CodexRpcError) return `Codex App Server 请求失败（RPC ${error.code}）`;
  if (error instanceof CodexConnectionError) return message;
  return "Codex App Server 请求失败";
}

class CodexConnectionError extends Error {}

export class CodexClient extends EventEmitter<{
  notification: [RpcNotification]; serverRequest: [RpcServerRequest]; disconnect: [Error];
}> {
  private readonly process: ChildProcessWithoutNullStreams;
  private readonly output: Interface;
  private readonly stderr: Interface;
  private readonly pending = new Map<number, { resolve(value: unknown): void; reject(error: Error): void; timer: ReturnType<typeof setTimeout> }>();
  private nextId = 0;
  private disconnected = false;
  private handshake?: Promise<InitializeResponse>;
  private readonly recentDiagnostics: string[] = [];
  version: string | null = null;

  constructor(mcpUrl: string, command?: { bin: string; args: string[] }) {
    super();
    this.setMaxListeners(0);
    const codexBin = command?.bin ?? (process.env.CODEX_BIN || "codex");
    const mcpConfigArgs = ["-c", `mcp_servers.container_loader.url=${JSON.stringify(mcpUrl)}`, "-c", "mcp_servers.container_loader.enabled=true"];
    const args = command?.args ?? ["app-server", "--listen", "stdio://", ...mcpConfigArgs,
      "--disable", "plugins", "--disable", "apps", "--disable", "code_mode", "--disable", "codex_hooks", "--disable", "hooks", "-c", 'web_search="disabled"'];
    const env: NodeJS.ProcessEnv = { ...process.env, CODEX_INTERNAL_ORIGINATOR_OVERRIDE: "container_loader" };
    this.process = spawn(/* turbopackIgnore: true */ codexBin, args, { stdio: ["pipe", "pipe", "pipe"], windowsHide: true, env });
    this.output = createInterface({ input: this.process.stdout, crlfDelay: Infinity });
    this.stderr = createInterface({ input: this.process.stderr, crlfDelay: Infinity });
    this.output.on("line", (line) => this.receive(line));
    this.stderr.on("line", (line) => this.recordDiagnostic(line));
    this.process.on("error", (error) => this.failAll(error));
    this.process.stdin.on("error", (error) => this.failAll(error));
    this.process.stdout.on("error", (error) => this.failAll(error));
    this.process.stderr.on("error", () => {});
    this.output.on("close", () => this.failAll(new CodexConnectionError("Codex App Server 已断开")));
    this.process.on("exit", (code, signal) => this.failAll(new CodexConnectionError(`Codex App Server 已退出（${code ?? signal}）`)));
  }

  get connected() { return !this.disconnected && this.process.exitCode === null && !this.process.killed; }
  get diagnostics() { return [...this.recentDiagnostics]; }

  private recordDiagnostic(line: string) {
    // Keep diagnostic categories only. Stderr can contain provider URLs, command lines and credentials.
    const category = /mcp/i.test(line) ? "MCP 连接日志" : /auth|login|401/i.test(line) ? "身份验证日志" : /config/i.test(line) ? "配置日志"
      : /warn|error|failed|panic/i.test(line) ? "Codex 运行日志" : null;
    if (!category) return;
    this.recentDiagnostics.push(category);
    if (this.recentDiagnostics.length > 6) this.recentDiagnostics.shift();
  }

  private receive(line: string) {
    let message: unknown;
    try { message = JSON.parse(line); } catch { return; }
    if (!isRecord(message)) return;
    const { id, method, params } = message;
    if (typeof method === "string") {
      const event = { method, params: isRecord(params) ? params : undefined };
      if (typeof id === "string" || typeof id === "number") this.emit("serverRequest", { ...event, id });
      else this.emit("notification", event);
      return;
    }
    if (typeof id !== "number") return;
    const pending = this.pending.get(id);
    if (!pending) return;
    this.pending.delete(id);
    clearTimeout(pending.timer);
    if (isRecord(message.error)) pending.reject(new CodexRpcError(Number(message.error.code) || -32603, String(message.error.message ?? "RPC error")));
    else pending.resolve(message.result);
  }

  private send(message: object): void {
    if (!this.connected || !this.process.stdin.writable) throw new CodexConnectionError("Codex App Server 已断开");
    // App Server JSONL intentionally omits the JSON-RPC version field.
    this.process.stdin.write(`${JSON.stringify(message)}\n`);
  }

  request<T>(method: string, params?: object, timeoutMs = 45_000): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const id = ++this.nextId;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Codex ${method} timed out`));
      }, timeoutMs);
      this.pending.set(id, { resolve: (value) => resolve(value as T), reject, timer });
      try { this.send({ id, method, params }); }
      catch (error) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(error);
      }
    });
  }

  notify(method: string, params?: object) { this.send({ method, params }); }

  respond(id: RpcId, reply: { result: unknown } | { error: { code: number; message: string } }) {
    this.send({ id, ...reply });
  }

  initialize(): Promise<InitializeResponse> {
    return this.handshake ??= this.request<InitializeResponse>("initialize", {
      clientInfo: { name: "container_loader", title: "Container Loader", version: packageInfo.version },
      capabilities: { experimentalApi: true },
    }).then((data) => {
      this.version = data.userAgent?.match(/\bcodex(?:[-_][\w-]+)?[ /](\d+\.\d+\.\d+(?:-[a-z0-9.-]+)?)/i)?.[1] ??
        data.userAgent?.match(/\b\d+\.\d+\.\d+\b/)?.[0] ?? null;
      this.notify("initialized");
      return data;
    });
  }

  failAll(error: Error): void {
    if (this.disconnected) return;
    this.disconnected = true;
    for (const { reject, timer } of this.pending.values()) {
      clearTimeout(timer);
      reject(error);
    }
    this.pending.clear();
    this.emit("disconnect", error);
  }

  close(): void {
    this.failAll(new CodexConnectionError("Codex App Server 已关闭"));
    this.output.close();
    this.stderr.close();
    this.process.stdin.end();
    if (!this.process.killed && this.process.exitCode === null) this.process.kill();
  }
}
