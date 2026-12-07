import type { NextRequest } from "next/server";
import { codexSessions } from "@/lib/codex/session-manager";
import { optionalId } from "@/lib/codex/request";
import { isRecord, isWorkbenchRequest, readJson, RequestInputError } from "@/lib/server/workbenchRequest";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  if (!isWorkbenchRequest(req)) return Response.json({ error: "Forbidden origin" }, { status: 403 });
  try {
    const body = await readJson(req, 4096);
    if (!isRecord(body)) throw new RequestInputError("请求格式无效");
    const clientId = optionalId(body.clientId, "clientId");
    const threadId = optionalId(body.threadId, "threadId");
    const turnId = optionalId(body.turnId, "turnId");
    if (!clientId && !threadId) throw new RequestInputError("必须提供 threadId 或 clientId");
    return Response.json({ interrupted: codexSessions.interrupt(clientId, threadId, turnId) });
  } catch (error) {
    return Response.json({ error: error instanceof RequestInputError ? error.message : "停止 Codex 失败" }, { status: error instanceof RequestInputError ? error.status : 500 });
  }
}
