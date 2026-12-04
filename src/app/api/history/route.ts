import { NextResponse, type NextRequest } from "next/server";
import {
  clearUnpinnedHistory,
  createHistoryRecord,
  listHistorySummaries,
  sanitizeClientId,
} from "@/lib/server/historyDb";
import { isOriginAllowed } from "@/lib/server/requestOrigin";

export const runtime = "nodejs";

const MAX_BODY_BYTES = 8 * 1024 * 1024;

export async function GET(req: NextRequest) {
  if (!isOriginAllowed(req)) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  }
  try {
    const clientId = sanitizeClientId(req.nextUrl.searchParams.get("clientId"));
    const q = req.nextUrl.searchParams.get("q") || undefined;
    const limit = Number(req.nextUrl.searchParams.get("limit")) || 60;
    const items = listHistorySummaries(clientId, q, limit);
    return NextResponse.json({ items, storage: "sqlite" });
  } catch (err) {
    return NextResponse.json(
      { error: "Database unavailable", detail: err instanceof Error ? err.message : String(err) },
      { status: 503 }
    );
  }
}

export async function POST(req: NextRequest) {
  if (!isOriginAllowed(req)) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  }
  try {
    const text = await req.text();
    if (text.length > MAX_BODY_BYTES) {
      return NextResponse.json({ error: "Payload too large" }, { status: 413 });
    }
    const body = JSON.parse(text) as Record<string, unknown>;
    const item = createHistoryRecord({
      id: typeof body.id === "string" ? body.id : undefined,
      clientId: sanitizeClientId(typeof body.clientId === "string" ? body.clientId : undefined),
      title: typeof body.title === "string" ? body.title : "",
      pinned: Boolean(body.pinned),
      mode: body.mode === "manual" ? "manual" : "auto",
      containerName: typeof body.containerName === "string" ? body.containerName : "40HQ",
      skuCount: Number(body.skuCount) || 0,
      boxCount: Number(body.boxCount) || 0,
      containerCount: Number(body.containerCount) || 0,
      fillRate: Number(body.fillRate) || 0,
      totalWeightKg: Number(body.totalWeightKg) || 0,
      createdAt: Number(body.createdAt) || undefined,
      payload: body.payload ?? null,
    });
    return NextResponse.json({ item, storage: "sqlite" }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: "Failed to save history", detail: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  if (!isOriginAllowed(req)) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  }
  try {
    const clientId = sanitizeClientId(req.nextUrl.searchParams.get("clientId"));
    const deleted = clearUnpinnedHistory(clientId);
    return NextResponse.json({ deleted });
  } catch (err) {
    return NextResponse.json(
      { error: "Failed to clear history", detail: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
