import type { NextRequest } from "next/server";

/**
 * 以请求头推导「浏览器访问本站所用的源」。
 * 注意：`next start` 的 Node 运行时把 `req.nextUrl.origin` 固定为
 * `http(s)://localhost:<port>`（不读 Host/X-Forwarded-Host），自托管经域名或
 * LAN IP 访问时不能用它做同源判断。反向代理部署时应设置
 * X-Forwarded-Host / X-Forwarded-Proto。
 */
export function requestOrigin(req: NextRequest): string {
  const proto =
    firstHeader(req.headers.get("x-forwarded-proto")) ||
    req.nextUrl.protocol.replace(/:$/, "");
  const host =
    firstHeader(req.headers.get("x-forwarded-host")) ||
    firstHeader(req.headers.get("host")) ||
    req.nextUrl.host;
  return normalizeOrigin(`${proto}://${host}`);
}

/** 归一化为浏览器语义的 origin（URL 序列化会去掉 http:80 / https:443 默认端口） */
function normalizeOrigin(value: string): string {
  try {
    return new URL(value).origin.toLowerCase();
  } catch {
    return value.trim().toLowerCase();
  }
}

/**
 * 同源校验：
 * - 浏览器请求的 Origin（或 Referer 回退）必须与请求 Host 推导出的源一致，或命中额外白名单；
 * - 无 Origin/Referer 的非浏览器请求放行（计入限流，见各路由的 rateLimit）。
 */
export function isOriginAllowed(req: NextRequest, extraOrigins: string[] = []): boolean {
  const origin = req.headers.get("origin");
  const referer = req.headers.get("referer");
  const candidate = origin || (referer ? safeOrigin(referer) : null);
  if (!candidate) return true;
  const normalized = normalizeOrigin(candidate);
  if (normalized === normalizeOrigin(requestOrigin(req))) return true;
  return extraOrigins
    .map((item) => normalizeOrigin(item))
    .filter(Boolean)
    .includes(normalized);
}

/** 逗号分隔的环境变量源白名单 */
export function extraOriginsFromEnv(value: string | undefined): string[] {
  return (value || "").split(",");
}

function firstHeader(value: string | null): string {
  return (value || "").split(",")[0].trim();
}

function safeOrigin(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}
