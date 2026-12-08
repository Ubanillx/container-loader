import { NextResponse, type NextRequest } from "next/server";
import { getWorkspaceSession, sanitizeClientId, saveWorkspaceSession } from "@/lib/server/historyDb";
import { isOriginAllowed } from "@/lib/server/requestOrigin";
import { isViewSelection } from "@/lib/mcp/events";
import { markWorkspaceActive, type StoredToolSnapshot } from "@/lib/mcp/workspace-bridge";

export const runtime = "nodejs";

const MAX_BODY_BYTES = 8 * 1024 * 1024;

export async function GET(req: NextRequest) {
  if (!isOriginAllowed(req)) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  }
  try {
    const clientId = sanitizeClientId(req.nextUrl.searchParams.get("clientId"));
    const session = getWorkspaceSession(clientId);
    return NextResponse.json({ session, storage: "sqlite" });
  } catch (err) {
    return NextResponse.json(
      { error: "Database unavailable", detail: err instanceof Error ? err.message : String(err) },
      { status: 503 }
    );
  }
}

async function handleSave(req: NextRequest) {
  if (!isOriginAllowed(req)) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  }
  try {
    const text = await req.text();
    if (text.length > MAX_BODY_BYTES) {
      return NextResponse.json({ error: "Payload too large" }, { status: 413 });
    }
    const body = JSON.parse(text) as Record<string, unknown>;
    const clientId = sanitizeClientId(typeof body.clientId === "string" ? body.clientId : undefined);
    const updatedAt = Number(body.updatedAt) || Date.now();
    const expectedUpdatedAt = typeof body.expectedUpdatedAt === "number" && Number.isSafeInteger(body.expectedUpdatedAt)
      ? body.expectedUpdatedAt : undefined;
    const saved = saveWorkspaceSession(clientId, updatedAt, body.payload ?? null, expectedUpdatedAt);
    markWorkspaceActive(clientId);
    const accepted = saved.accepted && saved.updatedAt === updatedAt;
    const payload = saved.payload as StoredToolSnapshot | null;
    const sourceTool = payload?.mcpEvent?.sourceTool ?? null;
    const presentation = !accepted && payload?.mcpEvent && Array.isArray(payload.mcpEvent.uiCommands) && isViewSelection(payload.mcpEvent.uiCommands);
    const display = !accepted && payload && (presentation || sourceTool === "set_workspace_settings") ? { unit: payload.unit, shade: payload.shade,
      hudCollapsed: payload.hudCollapsed, detailCollapsed: payload.detailCollapsed } : undefined;
    return NextResponse.json({ updatedAt: saved.updatedAt, accepted, sourceTool, storage: "sqlite",
      display, ...(sourceTool === "set_workspace_settings" && !accepted ? { modeChanged: !presentation } : {}),
      ...(presentation ? { dataRevision: payload.mcpReplay?.revision } : {}) });
  } catch (err) {
    return NextResponse.json(
      { error: "Failed to save workspace", detail: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  return handleSave(req);
}

/** Supports navigator.sendBeacon (which always sends POST) on pagehide */
export async function POST(req: NextRequest) {
  return handleSave(req);
}
