import type { NextRequest } from "next/server";
import { codexProcess } from "@/lib/codex/process-manager";
import { mcpTools } from "@/lib/mcp/tools";
import { isWorkbenchRequest, workbenchMcpUrl } from "@/lib/server/workbenchRequest";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  if (!isWorkbenchRequest(req)) return Response.json({ error: "Forbidden origin" }, { status: 403 });
  const status = await codexProcess.getStatus(workbenchMcpUrl(req));
  return Response.json({ ...status, mcpToolNames: mcpTools.map(({ name }) => name) }, { headers: { "Cache-Control": "no-store" } });
}
