import { NextResponse, type NextRequest } from "next/server";
import {
  deleteHistoryRecord,
  getHistoryRecord,
  sanitizeClientId,
  updateHistoryRecord,
} from "@/lib/server/historyDb";
import { isOriginAllowed } from "@/lib/server/requestOrigin";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, context: RouteContext) {
  if (!isOriginAllowed(req)) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  }
  try {
    const { id } = await context.params;
    const clientId = sanitizeClientId(req.nextUrl.searchParams.get("clientId"));
    const item = getHistoryRecord(clientId, id);
    if (!item) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ item });
  } catch (err) {
    return NextResponse.json(
      { error: "Failed to load history", detail: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest, context: RouteContext) {
  if (!isOriginAllowed(req)) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  }
  try {
    const { id } = await context.params;
    const body = (await req.json()) as Record<string, unknown>;
    const clientId = sanitizeClientId(typeof body.clientId === "string" ? body.clientId : undefined);
    const item = updateHistoryRecord(clientId, id, {
      title: typeof body.title === "string" ? body.title : undefined,
      pinned: typeof body.pinned === "boolean" ? body.pinned : undefined,
    });
    if (!item) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ item });
  } catch (err) {
    return NextResponse.json(
      { error: "Failed to update history", detail: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest, context: RouteContext) {
  if (!isOriginAllowed(req)) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  }
  try {
    const { id } = await context.params;
    const clientId = sanitizeClientId(req.nextUrl.searchParams.get("clientId"));
    const deleted = deleteHistoryRecord(clientId, id);
    if (!deleted) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return NextResponse.json(
      { error: "Failed to delete history", detail: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
