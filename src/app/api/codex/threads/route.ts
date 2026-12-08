import type { NextRequest } from "next/server";
import { codexSessions, SessionConflict, ThreadDeletionError, turnErrorMessage } from "@/lib/codex/session-manager";
import { optionalId, optionalModel, requireClientId } from "@/lib/codex/request";
import { isRecord, isWorkbenchRequest, readJson, RequestInputError, workbenchMcpUrl } from "@/lib/server/workbenchRequest";

export const runtime = "nodejs";

async function reset(req: NextRequest, create: boolean) {
  if (!isWorkbenchRequest(req)) return Response.json({ error: "Forbidden origin" }, { status: 403 });
  try {
    const body = !create && !req.body ? { clientId: req.nextUrl.searchParams.get("clientId") } : await readJson(req, 4096);
    if (!isRecord(body)) throw new RequestInputError("请求格式无效");
    if (!create && body.threadIds !== undefined) {
      if (!Array.isArray(body.threadIds) || !body.threadIds.length || body.threadIds.length > 50) throw new RequestInputError("threadIds 无效");
      const threadIds = body.threadIds.map((value) => {
        const id = optionalId(value, "threadId");
        if (!id) throw new RequestInputError("threadId 无效");
        return id;
      });
      const deleted = await codexSessions.deleteThreads(workbenchMcpUrl(req), requireClientId(body.clientId), threadIds);
      return Response.json({ deleted });
    }
    const thread = await codexSessions.reset(workbenchMcpUrl(req), requireClientId(body.clientId), create, optionalModel(body.model));
    return Response.json({ threadId: thread?.id ?? null, model: thread?.model ?? null });
  } catch (error) {
    return Response.json({ error: turnErrorMessage(error), ...(error instanceof ThreadDeletionError ? { deleted: error.deleted } : {}) }, {
      status: error instanceof RequestInputError ? error.status : error instanceof SessionConflict ? 409 : 503,
    });
  }
}

export async function GET(req: NextRequest) {
  if (!isWorkbenchRequest(req)) return Response.json({ error: "Forbidden origin" }, { status: 403 });
  try {
    const clientId = requireClientId(req.nextUrl.searchParams.get("clientId"));
    return Response.json({ threads: await codexSessions.listThreads(workbenchMcpUrl(req), clientId) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return Response.json({ error: turnErrorMessage(error) }, { status: error instanceof RequestInputError ? error.status : 503 });
  }
}

export function POST(req: NextRequest) { return reset(req, true); }
export function DELETE(req: NextRequest) { return reset(req, false); }
