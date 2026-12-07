import "server-only";

import { isClientId } from "@/lib/mcp/workspace-bridge";
import { isWorkspaceSnapshot } from "@/lib/mcp/snapshot";
import { isRecord, RequestInputError } from "@/lib/server/workbenchRequest";
import type { WorkspaceSnapshot } from "@/lib/persistence";

export const CHAT_BODY_LIMIT = 20 * 1024 * 1024;
export const DOCUMENT_BODY_LIMIT = 12 * 1024 * 1024;

export function parseImages(value: unknown, maximum = 4): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > maximum) throw new RequestInputError(`最多支持 ${maximum} 张图片`);
  for (const image of value) {
    if (typeof image !== "string" || !/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(image)) {
      throw new RequestInputError("图片仅支持 PNG、JPEG 或 WebP data URL");
    }
    const encoded = image.slice(image.indexOf(",") + 1);
    if (encoded.length % 4 !== 0) throw new RequestInputError("图片 base64 格式无效");
    if (Buffer.byteLength(encoded, "base64") > 2 * 1024 * 1024) throw new RequestInputError("单张图片不能超过 2MB", 413);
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
  const images = parseImages(value.images);
  let workspace: WorkspaceSnapshot | undefined;
  if (value.workspace !== undefined) {
    if (!isWorkspaceSnapshot(value.workspace)) throw new RequestInputError("workspace 快照无效");
    workspace = value.workspace;
  }
  return { clientId, threadId, prompt: value.prompt.trim(), model, effort, images, workspace };
}

export function parseDocumentChat(value: unknown) {
  if (!isRecord(value) || !Array.isArray(value.messages) || !value.messages.length || value.messages.length > 20) {
    throw new RequestInputError("请求格式错误：messages 必须为 1~20 条");
  }
  const images: string[] = [];
  const messages = value.messages.map((message) => {
    if (!isRecord(message) || !["user", "system", "assistant"].includes(String(message.role)) ||
      typeof message.content !== "string" || !message.content.trim() || message.content.length > 30_000) {
      throw new RequestInputError("请求格式错误：消息角色或内容无效");
    }
    const attached = parseImages(message.images, 1);
    images.push(...attached);
    return { role: String(message.role), content: message.content, imageIndex: attached.length ? images.length : null };
  });
  if (images.length > 4) throw new RequestInputError("最多支持 4 张图片");
  const timeout = typeof value.timeoutMs === "number" && Number.isFinite(value.timeoutMs) ? Math.floor(value.timeoutMs) : 240_000;
  const timeoutMs = Math.max(1_000, Math.min(timeout, 240_000));
  const prompt = messages.length === 1 && messages[0].role === "user" ? messages[0].content :
    messages.map(({ role, content, imageIndex }) => `[${role}${imageIndex ? `, image ${imageIndex}` : ""}]\n${content}`).join("\n\n");
  return { prompt, images, timeoutMs };
}
