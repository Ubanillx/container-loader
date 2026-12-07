import type { NextRequest } from "next/server";
import { codexProcess } from "@/lib/codex/process-manager";
import { codexSessions, turnErrorMessage } from "@/lib/codex/session-manager";
import { DOCUMENT_BODY_LIMIT, parseDocumentChat } from "@/lib/codex/request";
import { isWorkbenchRequest, readJson, RequestInputError, workbenchMcpUrl } from "@/lib/server/workbenchRequest";

export const runtime = "nodejs";
export const maxDuration = 300;

const rateBuckets = new Map<string, { count: number; resets: number }>();

function allowRequest(req: NextRequest): boolean {
  const key = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const limit = Number(process.env.AI_RATE_LIMIT_PER_MIN) || 10;
  const now = Date.now();
  if (rateBuckets.size > 5000) for (const [id, bucket] of rateBuckets) if (bucket.resets <= now) rateBuckets.delete(id);
  const existing = rateBuckets.get(key);
  if (existing && existing.resets > now) return ++existing.count <= limit;
  rateBuckets.set(key, { count: 1, resets: now + 60_000 });
  return true;
}

export function GET() {
  return Response.json({ error: "Method Not Allowed" }, { status: 405, headers: { Allow: "POST" } });
}

export async function POST(req: NextRequest) {
  if (!isWorkbenchRequest(req)) return Response.json({ error: "来源不被允许" }, { status: 403 });
  if (!allowRequest(req)) return Response.json({ error: "请求过于频繁，请稍后再试" }, { status: 429 });
  try {
    const options = parseDocumentChat(await readJson(req, DOCUMENT_BODY_LIMIT));
    const mcpUrl = workbenchMcpUrl(req);
    const status = await codexProcess.getStatus(mcpUrl);
    if (!status.configured) return Response.json({ error: status.error ?? "Codex 尚未配置或登录" }, { status: 503 });
    if (options.images.length && !status.visionModel) return Response.json({ error: "当前 Codex 模型不支持图片" }, { status: 400 });
    return Response.json({ text: await codexSessions.singleRequest(mcpUrl, { ...options,
      model: options.images.length ? status.visionModel! : status.model!, signal: req.signal }) });
  } catch (error) {
    if (error instanceof RequestInputError) return Response.json({ error: error.message }, { status: error.status });
    const message = turnErrorMessage(error);
    return Response.json({ error: message }, { status: message.includes("超时") ? 504 : 502 });
  }
}
