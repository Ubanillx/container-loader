import { NextResponse, type NextRequest } from "next/server";
import { getWorkspaceSession, sanitizeClientId, saveWorkspaceSession } from "@/lib/server/historyDb";
import { isOriginAllowed } from "@/lib/server/requestOrigin";
import { markWorkspaceActive } from "@/lib/mcp/workspace-bridge";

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
    const saved = saveWorkspaceSession(clientId, updatedAt, body.payload ?? null);
    markWorkspaceActive(clientId);
    return NextResponse.json({ updatedAt: saved.updatedAt, storage: "sqlite" });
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
