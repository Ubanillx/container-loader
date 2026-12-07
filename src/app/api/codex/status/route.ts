import type { NextRequest } from "next/server";
import { codexProcess } from "@/lib/codex/process-manager";
import { isWorkbenchRequest, workbenchMcpUrl } from "@/lib/server/workbenchRequest";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  if (!isWorkbenchRequest(req)) return Response.json({ error: "Forbidden origin" }, { status: 403 });
  return Response.json(await codexProcess.getStatus(workbenchMcpUrl(req)), { headers: { "Cache-Control": "no-store" } });
}
