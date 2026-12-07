import type { NextRequest } from "next/server";
import { codexProcess } from "@/lib/codex/process-manager";
import { isWorkbenchRequest, workbenchMcpUrl } from "@/lib/server/workbenchRequest";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  if (!isWorkbenchRequest(req)) return Response.json({ error: "来源不被允许" }, { status: 403 });
  const { configured, model, visionModel, runtime: engine, mcpConnected, mcpToolCount } = await codexProcess.getStatus(workbenchMcpUrl(req));
  return Response.json({ configured, model, visionModel, runtime: engine, mcpConnected, mcpToolCount }, { headers: { "Cache-Control": "no-store" } });
}
