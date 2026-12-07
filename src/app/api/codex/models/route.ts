import type { NextRequest } from "next/server";
import { safeCodexError } from "@/lib/codex/client";
import { codexProcess } from "@/lib/codex/process-manager";
import { isWorkbenchRequest, workbenchMcpUrl } from "@/lib/server/workbenchRequest";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  if (!isWorkbenchRequest(req)) return Response.json({ error: "Forbidden origin" }, { status: 403 });
  try {
    const models = await codexProcess.listModels(workbenchMcpUrl(req));
    return Response.json({ models }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return Response.json({ error: safeCodexError(error) }, { status: 503 });
  }
}
