import type { NextRequest } from "next/server";
import { isUploadedFileId } from "@/lib/ai/file-types";
import { requireClientId } from "@/lib/codex/request";
import { deleteUploadedFile, getUploadedFile, readUploadedFileBytes } from "@/lib/server/uploadedFiles";
import { isWorkbenchRequest, RequestInputError } from "@/lib/server/workbenchRequest";

export const runtime = "nodejs";

type Context = { params: Promise<{ fileId: string }> };

async function withFile(req: NextRequest, ctx: Context, handle: (clientId: string, fileId: string) => Response) {
  if (!isWorkbenchRequest(req)) return Response.json({ error: "Forbidden origin" }, { status: 403 });
  try {
    const clientId = requireClientId(req.nextUrl.searchParams.get("clientId"));
    const { fileId } = await ctx.params;
    if (!isUploadedFileId(fileId)) throw new RequestInputError("fileId 无效");
    return handle(clientId, fileId);
  } catch (error) {
    return Response.json({ error: error instanceof RequestInputError ? error.message : "无法访问附件" },
      { status: error instanceof RequestInputError ? error.status : 500 });
  }
}

export function GET(req: NextRequest, ctx: Context) {
  return withFile(req, ctx, (clientId, fileId) => {
    const record = getUploadedFile(clientId, fileId);
    if (!record) throw new RequestInputError("附件不存在或已过期", 404);
    const filename = encodeURIComponent(record.name).replace(/['()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
    return new Response(Uint8Array.from(readUploadedFileBytes(record)), { headers: {
      "Content-Type": record.mimeType, "Content-Length": String(record.sizeBytes), "X-Content-Type-Options": "nosniff",
      "Content-Disposition": `attachment; filename*=UTF-8''${filename}`, "Cache-Control": "no-store",
    } });
  });
}

export function DELETE(req: NextRequest, ctx: Context) {
  return withFile(req, ctx, (clientId, fileId) => {
    if (!deleteUploadedFile(clientId, fileId)) throw new RequestInputError("附件不存在或已过期", 404);
    return new Response(null, { status: 204 });
  });
}
