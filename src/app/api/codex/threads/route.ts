import type { NextRequest } from "next/server";
import { codexSessions, SessionConflict, turnErrorMessage } from "@/lib/codex/session-manager";
import { optionalModel, requireClientId } from "@/lib/codex/request";
import { isRecord, isWorkbenchRequest, readJson, RequestInputError, workbenchMcpUrl } from "@/lib/server/workbenchRequest";

export const runtime = "nodejs";

async function reset(req: NextRequest, create: boolean) {
  if (!isWorkbenchRequest(req)) return Response.json({ error: "Forbidden origin" }, { status: 403 });
  try {
    const body = !create && !req.body ? { clientId: req.nextUrl.searchParams.get("clientId") } : await readJson(req, 4096);
    if (!isRecord(body)) throw new RequestInputError("请求格式无效");
    const thread = await codexSessions.reset(workbenchMcpUrl(req), requireClientId(body.clientId), create, optionalModel(body.model));
    return Response.json({ threadId: thread?.id ?? null, model: thread?.model ?? null });
  } catch (error) {
    return Response.json({ error: error instanceof RequestInputError ? error.message : turnErrorMessage(error) }, {
      status: error instanceof RequestInputError ? error.status : error instanceof SessionConflict ? 409 : 503,
    });
  }
}

export function POST(req: NextRequest) { return reset(req, true); }
export function DELETE(req: NextRequest) { return reset(req, false); }
