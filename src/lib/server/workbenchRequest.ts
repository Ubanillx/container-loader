import "server-only";

import type { NextRequest } from "next/server";
import { allowedOriginsFromEnv, isOriginAllowed } from "./requestOrigin";

function loopback(host: string): boolean {
  return /^(?:localhost|127(?:\.\d{1,3}){3}|\[?::1\]?|::ffff:127\.0\.0\.1)$/i.test(host);
}

export function isWorkbenchRequest(req: NextRequest): boolean {
  const source = req.headers.get("origin") || req.headers.get("referer");
  if (source) {
    return URL.canParse(source) && isOriginAllowed(req, allowedOriginsFromEnv());
  }
  if (req.headers.get("sec-fetch-site") === "same-origin") {
    return req.method === "GET" || req.method === "HEAD";
  }
  if (req.headers.has("sec-fetch-site")) return false;
  try {
    const host = new URL(`http://${req.headers.get("host") ?? req.nextUrl.host}`).hostname;
    const forwarded = req.headers.get("x-forwarded-for")?.split(",").map((address) => address.trim());
    return loopback(host) && (!forwarded || forwarded.every(loopback));
  } catch {
    return false;
  }
}

export function workbenchMcpUrl(req: NextRequest): string {
  const internal = process.env.INTERNAL_MCP_URL?.trim();
  if (internal) {
    const url = new URL(internal);
    if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password || url.hash) {
      throw new Error("INTERNAL_MCP_URL must be an HTTP(S) URL without credentials or a fragment");
    }
    return url.toString();
  }
  const configuredPort = process.env.PORT?.trim();
  if (configuredPort && /^[0-9]+$/.test(configuredPort) && Number(configuredPort) >= 1 && Number(configuredPort) <= 65535) {
    return `http://127.0.0.1:${configuredPort}/api/mcp`;
  }
  // nextUrl reflects the listening port behind a proxy. A direct loopback Host
  // also preserves the actual port when Next runs with a wildcard bind address.
  const local = new URL(req.nextUrl.origin);
  const host = req.headers.get("host");
  if (host) {
    const direct = new URL(`http://${host}`);
    if (loopback(direct.hostname) && direct.port) local.port = direct.port;
  }
  const port = local.port || (local.protocol === "https:" ? "443" : "80");
  return `http://127.0.0.1:${port}/api/mcp`;
}

export class RequestInputError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

export async function readRequestBytes(req: Request, limit: number) {
  if (Number(req.headers.get("content-length")) > limit) throw new RequestInputError("请求体过大", 413);
  const reader = req.body?.getReader();
  if (!reader) throw new RequestInputError("请求体不能为空");
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) {
        await reader.cancel().catch(() => {});
        throw new RequestInputError("请求体过大", 413);
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks);
  } finally {
    reader.releaseLock();
  }
}

export async function readJson(req: Request, limit: number): Promise<unknown> {
  try {
    return JSON.parse((await readRequestBytes(req, limit)).toString("utf8")) as unknown;
  } catch (error) {
    if (error instanceof RequestInputError) throw error;
    throw new RequestInputError("请求格式错误：非法 JSON");
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
