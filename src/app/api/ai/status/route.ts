import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function GET() {
  const model = (process.env.AI_MODEL || "").trim() || null;
  const visionModel = (process.env.AI_VISION_MODEL || "").trim() || null;
  const baseUrl = (process.env.AI_BASE_URL || "").trim();
  return NextResponse.json({
    configured: Boolean(baseUrl && model),
    model,
    visionModel,
  });
}
