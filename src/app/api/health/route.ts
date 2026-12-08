import { NextResponse } from "next/server";
import { checkHistoryDbHealth } from "@/lib/server/historyDb";

export const runtime = "nodejs";

export function GET() {
  try {
    checkHistoryDbHealth();
    return NextResponse.json({ ok: true, db: "ok" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ ok: false, db: "error" }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
