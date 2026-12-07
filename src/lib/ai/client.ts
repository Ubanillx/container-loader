import type { CodexEvent, CodexStatus } from "@/lib/codex/types";
import type { WorkspaceSnapshot } from "@/lib/persistence";
export type { CodexEvent, CodexStatus, CodexToolStep } from "@/lib/codex/types";

export interface AiChatMessage {
  role: "user" | "system" | "assistant";
  content: string;
  /** 完整 dataURL（data:image/(png|jpeg|webp);base64,...），每条消息最多 1 张 */
  images?: string[];
}

export interface AiChatOptions {
  messages: AiChatMessage[];
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}

export interface AiStatus {
  configured: boolean;
  model: string | null;
  visionModel: string | null;
  runtime: "codex-app-server";
  mcpConnected: boolean;
  mcpToolCount: number;
}

/** 客户端兜底超时在请求超时之上再放宽 10s（服务端负责硬超时）。 */
const CLIENT_TIMEOUT_GRACE_MS = 10_000;
const DEFAULT_TIMEOUT_MS = 240_000;

/** 通过兼容接口执行单轮读单。 */
export async function aiChat(options: AiChatOptions): Promise<string> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs + CLIENT_TIMEOUT_GRACE_MS);

  let response: Response;
  try {
    response = await fetch("/api/ai/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: options.messages,
        temperature: options.temperature,
        maxTokens: options.maxTokens,
        timeoutMs: options.timeoutMs,
      }),
      signal: controller.signal,
      cache: "no-store",
    });
  } catch (error) {
    clearTimeout(timer);
    const err = error as Error;
    throw new Error(
      err && err.name === "AbortError"
        ? "AI 请求超时，请检查服务状态或换更小的文件"
        : "无法连接 Codex 服务：" + ((err && err.message) || String(error))
    );
  }
  clearTimeout(timer);

  let data: { text?: unknown; error?: unknown } | null = null;
  try {
    data = (await response.json()) as { text?: unknown; error?: unknown };
  } catch {
    data = null;
  }

  if (!response.ok) {
    const message =
      data && typeof data.error === "string" && data.error ? data.error : `AI 服务返回 ${response.status}`;
    throw new Error(message);
  }

  const text = data && typeof data.text === "string" ? data.text.trim() : "";
  if (!text) {
    throw new Error("Codex 未返回内容，请重试");
  }
  return text;
}

/** 读取 AI 配置状态（模型名不含密钥）。失败时抛 Error，由调用方决定降级策略。 */
export async function fetchAiStatus(): Promise<AiStatus> {
  const response = await fetch("/api/ai/status", { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`获取 AI 服务状态失败（HTTP ${response.status}）`);
  }
  const data = (await response.json()) as {
    configured?: unknown;
    model?: unknown;
    visionModel?: unknown;
    mcpConnected?: unknown;
    mcpToolCount?: unknown;
  };
  return {
    configured: Boolean(data.configured),
    model: typeof data.model === "string" && data.model ? data.model : null,
    visionModel: typeof data.visionModel === "string" && data.visionModel ? data.visionModel : null,
    runtime: "codex-app-server",
    mcpConnected: Boolean(data.mcpConnected),
    mcpToolCount: typeof data.mcpToolCount === "number" ? data.mcpToolCount : 0,
  };
}

interface CodexChatOptions {
  clientId: string;
  threadId?: string;
  prompt: string;
  model?: string;
  effort?: string;
  images?: string[];
  workspace?: WorkspaceSnapshot;
}

async function readResponse<T>(response: Response): Promise<T> {
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(typeof data?.error === "string" ? data.error : `Codex HTTP ${response.status}`);
  return data as T;
}

export async function fetchCodexStatus(signal?: AbortSignal): Promise<CodexStatus> {
  return readResponse(await fetch("/api/codex/status", { cache: "no-store", signal }));
}

export async function resetCodexThread(clientId: string, model?: string): Promise<{ threadId: string; model: string }> {
  return readResponse(await fetch("/api/codex/threads", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clientId, model }),
  }));
}

export async function interruptCodexTurn(clientId: string, threadId?: string, turnId?: string): Promise<boolean> {
  const response = await readResponse<{ interrupted: boolean }>(await fetch("/api/codex/interrupt", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clientId, threadId, turnId }),
  }));
  return response.interrupted;
}

export async function streamCodexChat(options: CodexChatOptions, onEvent: (event: CodexEvent) => void, signal?: AbortSignal): Promise<void> {
  const response = await fetch("/api/codex/chat", {
    method: "POST", headers: { "Content-Type": "application/json", Accept: "text/event-stream" }, body: JSON.stringify(options), signal,
  });
  if (!response.ok) await readResponse(response);
  if (!response.body) throw new Error("Codex stream unavailable");
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "";
  let terminal = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      pending += value;
      const frames = pending.split(/\r?\n\r?\n/);
      pending = frames.pop() ?? "";
      for (const frame of frames) {
        const data = frame.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trimStart()).join("\n");
        if (!data) continue;
        const event = JSON.parse(data) as CodexEvent;
        onEvent(event);
        if (event.type === "error" || event.type === "turn_completed") terminal = true;
      }
    }
    if (!terminal && !signal?.aborted) throw new Error("Codex stream disconnected");
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
