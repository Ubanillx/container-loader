import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 300;

const BODY_CAP_BYTES = 12 * 1024 * 1024;
const IMAGE_ITEM_CAP_BYTES = 2 * 1024 * 1024;
const IMAGES_TOTAL_CAP_BYTES = 8 * 1024 * 1024;
const MAX_IMAGES_TOTAL = 4;
const MAX_TOKENS_CAP = 4000;
const UPSTREAM_TIMEOUT_CAP_MS = 240000;

interface ClientMessage {
  role: "user" | "system" | "assistant";
  content: string;
  images?: string[];
}

interface ChatRequestBody {
  messages?: unknown;
  temperature?: unknown;
  maxTokens?: unknown;
  timeoutMs?: unknown;
}

// ---- 固定窗口限流（进程内；serverless 每次冷启动独立，README 已注明局限） ----
const RATE_WINDOW_MS = 60_000;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function rateLimit(ip: string, limitPerMin: number): boolean {
  const now = Date.now();
  if (rateBuckets.size > 5000) {
    for (const [k, v] of rateBuckets) if (v.resetAt <= now) rateBuckets.delete(k);
  }
  const bucket = rateBuckets.get(ip);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  bucket.count += 1;
  return bucket.count <= limitPerMin;
}

function clientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "unknown";
}

function originAllowed(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  const referer = req.headers.get("referer");
  const selfOrigin = req.nextUrl.origin;
  const extra = (process.env.AI_ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const candidate = origin || (referer ? safeOrigin(referer) : null);
  // 非浏览器请求（curl 等无 Origin/Referer）放行，仍计入限流
  if (!candidate) return true;
  if (candidate === selfOrigin) return true;
  return extra.includes(candidate);
}

function safeOrigin(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

async function readBodyWithCap(req: Request, cap: number): Promise<string | null> {
  const declared = req.headers.get("content-length");
  if (declared && Number(declared) > cap) return null;
  const reader = req.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > cap) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

const DATA_URL_RE = /^data:image\/(png|jpeg|webp);base64,/;

function decodeBytes(base64: string): number {
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}

function validateBody(body: ChatRequestBody):
  | { ok: true; messages: ClientMessage[]; temperature: number; maxTokens: number; timeoutMs: number }
  | { ok: false; status: number; error: string } {
  const raw = body.messages;
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 20) {
    return { ok: false, status: 400, error: "请求格式错误：messages 必须为 1~20 条" };
  }
  const messages: ClientMessage[] = [];
  let imageCount = 0;
  let imageBytes = 0;
  for (const item of raw) {
    if (!item || typeof item !== "object") {
      return { ok: false, status: 400, error: "请求格式错误：消息结构无效" };
    }
    const m = item as Record<string, unknown>;
    const role = m.role;
    if (role !== "user" && role !== "system" && role !== "assistant") {
      return { ok: false, status: 400, error: "请求格式错误：role 不受支持" };
    }
    const content = m.content;
    if (typeof content !== "string" || content.length === 0 || content.length > 30000) {
      return { ok: false, status: 400, error: "请求格式错误：content 长度无效" };
    }
    let images: string[] | undefined;
    if (m.images !== undefined) {
      if (!Array.isArray(m.images) || m.images.length > 1) {
        return { ok: false, status: 400, error: "请求格式错误：每条消息最多 1 张图片" };
      }
      images = m.images as string[];
      for (const img of images) {
        if (typeof img !== "string" || !DATA_URL_RE.test(img)) {
          return { ok: false, status: 400, error: "图片仅支持 data:image/(png|jpeg|webp);base64 格式" };
        }
        const bytes = decodeBytes(img.split(",")[1] || "");
        if (bytes > IMAGE_ITEM_CAP_BYTES) {
          return { ok: false, status: 413, error: "单张图片超过 2MB 上限，请压缩后重试" };
        }
        imageBytes += bytes;
        imageCount += 1;
        if (imageCount > MAX_IMAGES_TOTAL) {
          return { ok: false, status: 400, error: "图片总数超过 4 张上限" };
        }
        if (imageBytes > IMAGES_TOTAL_CAP_BYTES) {
          return { ok: false, status: 413, error: "图片总大小超过 8MB 上限" };
        }
      }
    }
    messages.push({ role, content, images });
  }
  const temperature = clampNumber(body.temperature, 0, 2, 0.2);
  const maxTokensRaw = Number(body.maxTokens ?? 800);
  const maxTokens = Number.isFinite(maxTokensRaw) ? Math.min(Math.max(1, Math.floor(maxTokensRaw)), MAX_TOKENS_CAP) : 800;
  const timeoutRaw = Number(body.timeoutMs ?? UPSTREAM_TIMEOUT_CAP_MS);
  const timeoutMs = Number.isFinite(timeoutRaw)
    ? Math.min(Math.max(1000, Math.floor(timeoutRaw)), UPSTREAM_TIMEOUT_CAP_MS)
    : UPSTREAM_TIMEOUT_CAP_MS;
  return { ok: true, messages, temperature, maxTokens, timeoutMs };
}

function clampNumber(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}

export async function GET() {
  return NextResponse.json({ error: "Method Not Allowed" }, { status: 405, headers: { Allow: "POST" } });
}

export async function POST(req: NextRequest) {
  const baseUrl = (process.env.AI_BASE_URL || "").trim();
  const apiKey = (process.env.AI_API_KEY || "").trim();
  const textModel = (process.env.AI_MODEL || "").trim();
  const visionModel = (process.env.AI_VISION_MODEL || "").trim();
  if (!baseUrl || !textModel) {
    return NextResponse.json(
      { error: "AI 服务未配置：请在 .env 设置 AI_BASE_URL 与 AI_MODEL" },
      { status: 503 }
    );
  }

  if (!originAllowed(req)) {
    return NextResponse.json({ error: "来源不被允许" }, { status: 403 });
  }

  const limit = Number(process.env.AI_RATE_LIMIT_PER_MIN) || 10;
  if (!rateLimit(clientIp(req), limit)) {
    return NextResponse.json({ error: "请求过于频繁，请稍后再试" }, { status: 429 });
  }

  const bodyText = await readBodyWithCap(req, BODY_CAP_BYTES);
  if (bodyText === null) {
    return NextResponse.json({ error: "请求体超过 12MB 上限" }, { status: 413 });
  }

  let parsed: ChatRequestBody;
  try {
    parsed = JSON.parse(bodyText) as ChatRequestBody;
  } catch {
    return NextResponse.json({ error: "请求格式错误：非法 JSON" }, { status: 400 });
  }

  const validated = validateBody(parsed);
  if (!validated.ok) {
    return NextResponse.json({ error: validated.error }, { status: validated.status });
  }

  const hasImages = validated.messages.some((m) => m.images && m.images.length > 0);
  const model = hasImages ? visionModel || textModel : textModel;

  const upstreamMessages = validated.messages.map((m) => {
    if (m.images && m.images.length > 0) {
      return {
        role: m.role,
        content: [
          { type: "text", text: m.content },
          ...m.images.map((url) => ({ type: "image_url", image_url: { url } })),
        ],
      };
    }
    return { role: m.role, content: m.content };
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), validated.timeoutMs);
  try {
    const upstream = await fetch(`${baseUrl.replace(/\/+$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({
        model,
        messages: upstreamMessages,
        temperature: validated.temperature,
        max_tokens: validated.maxTokens,
        stream: false,
      }),
      signal: controller.signal,
      cache: "no-store",
    });
    if (!upstream.ok) {
      return NextResponse.json({ error: `AI 服务返回错误（HTTP ${upstream.status}）` }, { status: 502 });
    }
    const data = (await upstream.json().catch(() => null)) as
      | { choices?: { message?: { content?: unknown } }[] }
      | null;
    const content = data?.choices?.[0]?.message?.content;
    let text = "";
    if (typeof content === "string") {
      text = content;
    } else if (Array.isArray(content)) {
      text = content
        .map((part) => (part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string" ? (part as { text: string }).text : ""))
        .join("");
    }
    if (!text.trim()) {
      return NextResponse.json({ error: "AI 上游返回为空" }, { status: 502 });
    }
    return NextResponse.json({ text });
  } catch (e) {
    if ((e as Error).name === "AbortError") {
      return NextResponse.json({ error: "AI 请求超时，请稍后重试" }, { status: 504 });
    }
    return NextResponse.json({ error: "无法连接 AI 服务，请检查服务状态与网络" }, { status: 502 });
  } finally {
    clearTimeout(timer);
  }
}
