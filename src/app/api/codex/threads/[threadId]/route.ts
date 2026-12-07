import type { NextRequest } from "next/server";
import { optionalId, optionalModel, requireClientId } from "@/lib/codex/request";
import { codexSessions, SessionConflict, turnErrorMessage } from "@/lib/codex/session-manager";
import { isWorkbenchRequest, RequestInputError, workbenchMcpUrl } from "@/lib/server/workbenchRequest";

export const runtime = "nodejs";

async function handle(req: NextRequest, context: { params: Promise<{ threadId: string }> }, remove: boolean) {
  if (!isWorkbenchRequest(req)) return Response.json({ error: "Forbidden origin" }, { status: 403 });
  try {
    const threadId = optionalId((await context.params).threadId, "threadId");
    if (!threadId) throw new RequestInputError("threadId 无效");
    const clientId = requireClientId(req.nextUrl.searchParams.get("clientId"));
    const mcpUrl = workbenchMcpUrl(req);
    const result = remove ? { deleted: await codexSessions.deleteThreads(mcpUrl, clientId, [threadId]) }
      : await codexSessions.openThread(mcpUrl, clientId, threadId, optionalModel(req.nextUrl.searchParams.get("model") ?? undefined));
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return Response.json({ error: turnErrorMessage(error) }, {
      status: error instanceof RequestInputError ? error.status : error instanceof SessionConflict ? 409 : 503,
    });
  }
}

export function GET(req: NextRequest, context: { params: Promise<{ threadId: string }> }) { return handle(req, context, false); }
export function DELETE(req: NextRequest, context: { params: Promise<{ threadId: string }> }) { return handle(req, context, true); }
