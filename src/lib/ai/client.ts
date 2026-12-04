/**
 * AI 代理客户端（只调用本站 /api/ai/*，密钥与上游地址仅存服务端）。
 * 契约见 docs/contracts.md §5：请求 {messages,temperature?,maxTokens?,timeoutMs?}，
 * 响应 {text} 或 {error}（中文）。
 */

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
}

/** 客户端兜底超时在请求超时之上再放宽 10s（服务端负责硬超时）。 */
const CLIENT_TIMEOUT_GRACE_MS = 10_000;
const DEFAULT_TIMEOUT_MS = 240_000;

/** 调用 AI 聊天代理，返回模型文本；服务端 {error} 与网络异常均抛 Error（中文）。 */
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
        : "无法连接 AI 服务：" + ((err && err.message) || String(error)) + "（注意跨域与 HTTPS 限制）"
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
    throw new Error("AI 未返回内容（可能思考占满输出上限，请重试）");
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
  };
  return {
    configured: Boolean(data.configured),
    model: typeof data.model === "string" && data.model ? data.model : null,
    visionModel: typeof data.visionModel === "string" && data.visionModel ? data.visionModel : null,
  };
}
