import type { NextRequest } from "next/server";
import { MAX_UPLOAD_BYTES, type UploadedFile } from "@/lib/ai/file-types";
import { requireClientId } from "@/lib/codex/request";
import { extractUploadedFileContent, saveUploadedFile } from "@/lib/server/uploadedFiles";
import { isWorkbenchRequest, readRequestBytes, RequestInputError } from "@/lib/server/workbenchRequest";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  if (!isWorkbenchRequest(req)) return Response.json({ error: "Forbidden origin" }, { status: 403 });
  const contentType = req.headers.get("content-type") ?? "";
  if (!/^multipart\/form-data\s*;/i.test(contentType)) return Response.json({ error: "Expected multipart/form-data" }, { status: 415 });
  let file: File;
  let clientId: string;
  try {
    const body = await readRequestBytes(req, MAX_UPLOAD_BYTES + 64 * 1024);
    const form = await new Response(body, { headers: { "Content-Type": contentType } }).formData();
    clientId = requireClientId(form.get("clientId"));
    const files = form.getAll("file");
    if (files.length !== 1 || !(files[0] instanceof File)) throw new RequestInputError("请上传一个二进制文件");
    file = files[0];
    if (!file.size) throw new RequestInputError("文件不能为空");
    if (file.size > MAX_UPLOAD_BYTES) throw new RequestInputError("单个文件不能超过 25 MiB", 413);
  } catch (error) {
    return Response.json({ error: error instanceof RequestInputError ? error.message : "上传请求格式无效" },
      { status: error instanceof RequestInputError ? error.status : 400 });
  }
  try {
    const record = saveUploadedFile(clientId, { name: file.name, mimeType: file.type, bytes: Buffer.from(await file.arrayBuffer()) });
    const { fileId, name, mimeType, sizeBytes, kind, sha256 } = record;
    const result: UploadedFile = { fileId, name, mimeType, sizeBytes, kind, sha256 };
    if (mimeType === "application/pdf") {
      const extracted = await extractUploadedFileContent(record).catch(() => undefined);
      if (extracted) result.scannedPdf = extracted.isScannedPdf;
    }
    return Response.json(result, { status: 201 });
  } catch (error) {
    return Response.json({ error: error instanceof RequestInputError ? error.message : "无法保存上传文件" },
      { status: error instanceof RequestInputError ? error.status : 500 });
  }
}
