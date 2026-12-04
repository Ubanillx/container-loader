import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 30;

/**
 * 反馈代理（契约 §5 / 原 app.deobf.js:4350-4396）。
 * 客户端已拼接「联系方式 / 来源页面 / 提交时间」并 slice(0,4900)；
 * 服务端只做 Origin/限流/长度校验，然后转发上游。
 */
const DEFAULT_FEEDBACK_URL = "https://api.neutemu.com/store/contact";
const DEFAULT_FEEDBACK_KEY =
  "pk_753f3340a946d40fd45b7ff1b5a6900e9fa1bc46c197be1463487182aca47fdc";
const MAX_TEXT_LENGTH = 4900;
const BODY_CAP_BYTES = 64 * 1024;
const EMAIL_RE = /^[^ @]+@[^ @]+[.][^ @]+$/;
const UPSTREAM_TIMEOUT_MS = 15000;
const FALLBACK_MESSAGE = "提交未成功，请稍后重试";

// ---- 固定窗口限流（进程内；serverless 每次冷启动独立） ----
const RATE_WINDOW_MS = 60_000;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function rateLimit(ip: string, limitPerMin: number): boolean {
  const now = Date.now();
  if (rateBuckets.size > 5000) {
    for (const [key, bucket] of rateBuckets) {
      if (bucket.resetAt <= now) rateBuckets.delete(key);
    }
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
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "unknown";
}

function originAllowed(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  const referer = req.headers.get("referer");
  const candidate = origin || (referer ? safeOrigin(referer) : null);
  // 非浏览器请求（curl 等无 Origin/Referer）放行，仍计入限流
  if (!candidate) return true;
  return candidate === req.nextUrl.origin;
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

interface FeedbackBody {
  text?: unknown;
  email?: unknown;
  page?: unknown;
}

function normalizeEmail(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const email = raw.trim();
  if (email.length <= 160 && EMAIL_RE.test(email)) return email.toLowerCase();
  return "";
}

function validateBody(body: FeedbackBody):
  | { ok: true; text: string; email: string }
  | { ok: false; status: number; message: string } {
  if (typeof body.text !== "string" || body.text.length === 0) {
    return { ok: false, status: 400, message: "反馈内容不能为空" };
  }
  if (body.text.length > MAX_TEXT_LENGTH) {
    return { ok: false, status: 400, message: "反馈内容过长（上限 4900 字符）" };
  }
  return { ok: true, text: body.text, email: normalizeEmail(body.email) };
}

export async function GET() {
  return NextResponse.json(
    { success: false, message: FALLBACK_MESSAGE },
    { status: 405, headers: { Allow: "POST" } }
  );
}

export async function POST(req: NextRequest) {
  if (!originAllowed(req)) {
    return NextResponse.json({ success: false, message: "来源不被允许" }, { status: 403 });
  }

  const limit = Number(process.env.FEEDBACK_RATE_LIMIT_PER_MIN) || 5;
  if (!rateLimit(clientIp(req), limit)) {
    return NextResponse.json(
      { success: false, message: "提交过于频繁，请稍后再试" },
      { status: 429 }
    );
  }

  const bodyText = await readBodyWithCap(req, BODY_CAP_BYTES);
  if (bodyText === null) {
    return NextResponse.json(
      { success: false, message: "请求体过大" },
      { status: 413 }
    );
  }

  let parsed: FeedbackBody;
  try {
    parsed = JSON.parse(bodyText) as FeedbackBody;
  } catch {
    return NextResponse.json(
      { success: false, message: "请求格式错误" },
      { status: 400 }
    );
  }

  const validated = validateBody(parsed);
  if (!validated.ok) {
    return NextResponse.json(
      { success: false, message: validated.message },
      { status: validated.status }
    );
  }

  const upstreamUrl = (process.env.FEEDBACK_API_URL || DEFAULT_FEEDBACK_URL).trim();
  const apiKey = (process.env.FEEDBACK_API_KEY || DEFAULT_FEEDBACK_KEY).trim();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const upstream = await fetch(upstreamUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-publishable-api-key": apiKey,
      },
      body: JSON.stringify({
        name: "装柜计算器用户",
        email: validated.email,
        company: "",
        topic: "装柜计算器需求反馈",
        message: validated.text,
        website: "",
      }),
      signal: controller.signal,
      cache: "no-store",
    });

    const data = (await upstream.json().catch(() => null)) as
      | { success?: unknown; message?: unknown }
      | null;

    if (!upstream.ok || !data) {
      return NextResponse.json({ success: false, message: FALLBACK_MESSAGE });
    }
    if (data.success === true) {
      return NextResponse.json({
        success: true,
        message: typeof data.message === "string" ? data.message : "",
      });
    }
    return NextResponse.json({
      success: false,
      message:
        typeof data.message === "string" && data.message ? data.message : FALLBACK_MESSAGE,
    });
  } catch {
    return NextResponse.json({ success: false, message: FALLBACK_MESSAGE });
  } finally {
    clearTimeout(timer);
  }
}
