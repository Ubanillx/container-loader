import "server-only";

import { isUploadedFileId, MAX_DOCUMENTS, MAX_IMAGES, MAX_SCAN_PAGES, MAX_VISION_BYTES } from "@/lib/ai/file-types";
import { isClientId } from "@/lib/mcp/workspace-bridge";
import { isWorkspaceSnapshot } from "@/lib/mcp/snapshot";
import { isRecord, RequestInputError } from "@/lib/server/workbenchRequest";
import type { WorkspaceSnapshot } from "@/lib/persistence";

export const CHAT_BODY_LIMIT = 34 * 1024 * 1024;
export const MAX_ATTACHMENT_TEXT = 24_000;

function parseImages(value: unknown, maximum: number): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > maximum) throw new RequestInputError(`最多支持 ${maximum} 张图片`);
  for (const image of value) {
    if (typeof image !== "string" || !/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(image)) {
      throw new RequestInputError("图片仅支持 PNG、JPEG 或 WebP data URL");
    }
    const encoded = image.slice(image.indexOf(",") + 1);
    if (encoded.length % 4 !== 0) throw new RequestInputError("图片 base64 格式无效");
    if (Buffer.byteLength(encoded, "base64") > MAX_VISION_BYTES) throw new RequestInputError("单张图片不能超过 2 MiB", 413);
  }
  return value as string[];
}

export function optionalId(value: unknown, name: string): string | undefined {
  if (value === undefined) return;
  if (!isClientId(value)) throw new RequestInputError(`${name} 无效`);
  return value;
}

export function requireClientId(value: unknown): string {
  if (!isClientId(value)) throw new RequestInputError("clientId 无效");
  return value;
}

export function optionalModel(value: unknown): string | undefined {
  if (value === undefined) return;
  if (typeof value !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/.test(value)) throw new RequestInputError("model 无效");
  return value;
}

export function parseCodexChat(value: unknown) {
  if (!isRecord(value) || typeof value.prompt !== "string" || !value.prompt.trim() || value.prompt.length > 30_000) {
    throw new RequestInputError("prompt 必须为 1 到 30000 个字符");
  }
  const clientId = requireClientId(value.clientId);
  const threadId = optionalId(value.threadId, "threadId");
  const model = optionalModel(value.model);
  const effort = value.effort;
  if (effort !== undefined && (typeof effort !== "string" || !/^[a-z][a-z0-9_-]{0,23}$/.test(effort))) throw new RequestInputError("effort 无效");
  const { fileIds } = value;
  if (fileIds !== undefined && (!Array.isArray(fileIds) || fileIds.length > MAX_DOCUMENTS + MAX_IMAGES ||
    !fileIds.every(isUploadedFileId) || new Set(fileIds).size !== fileIds.length)) throw new RequestInputError("fileIds 无效，最多支持 6 个不同的附件 ID");
  const ids = fileIds as string[] | undefined;
  const images = parseImages(value.images, ids?.length ? MAX_DOCUMENTS * MAX_SCAN_PAGES : MAX_IMAGES);
  const imagePreviews: Record<string, string> = {};
  if (value.imagePreviews !== undefined) {
    if (!isRecord(value.imagePreviews)) throw new RequestInputError("imagePreviews 无效");
    const entries = Object.entries(value.imagePreviews);
    if (entries.length > MAX_IMAGES || entries.some(([id]) => !ids?.includes(id))) throw new RequestInputError("imagePreviews 必须对应已上传的图片");
    const previews = parseImages(entries.map(([, url]) => url), MAX_IMAGES);
    entries.forEach(([id], index) => { imagePreviews[id] = previews[index]; });
  }
  let prompt = value.prompt.trim();
  if (value.attachment !== undefined) {
    const { attachment } = value;
    if (!isRecord(attachment) || typeof attachment.name !== "string" || !attachment.name.trim() || attachment.name.length > 255 ||
      typeof attachment.content !== "string" || !attachment.content.trim() || attachment.content.length > MAX_ATTACHMENT_TEXT) {
      throw new RequestInputError("附件文件名或文本长度无效");
    }
    prompt += `\n\n[Document attachment: ${JSON.stringify(attachment.name)}]\n${attachment.content}\n[End document attachment]`;
  }
  let workspace: WorkspaceSnapshot | undefined;
  if (value.workspace !== undefined) {
    if (!isWorkspaceSnapshot(value.workspace)) throw new RequestInputError("workspace 快照无效");
    workspace = value.workspace;
  }
  return { clientId, threadId, prompt, model, effort, images, fileIds: ids, imagePreviews, workspace };
}
