import type { NextRequest } from "next/server";

export function isTrustProxyEnabled(): boolean {
  const value = process.env.CONTAINER_LOADER_TRUST_PROXY?.trim().toLowerCase();
  return value === "true" || value === "1";
}

/**
 * Matches loopback and private Docker bridge peer addresses (RFC 1918 IPv4 / ULA & link-local IPv6).
 * Used to distinguish direct host-loopback traffic NAT'd through Docker's port publisher from public peers.
 */
export function isPrivateBridgeAddress(address: string | undefined | null): boolean {
  if (!address) return false;
  const cleaned = address.trim().replace(/^::ffff:/i, "");
  if (cleaned === "::1" || /^f[cd][0-9a-f]{2}:/i.test(cleaned) || /^fe[89ab][0-9a-f]:/i.test(cleaned)) {
    return true;
  }
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(cleaned);
  if (!match) return false;
  const octets = match.slice(1).map(Number);
  if (octets.some((octet) => octet > 255)) return false;
  const [a, b] = octets;
  return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/**
 * 以请求头推导「浏览器访问本站所用的源」。
 * 注意：`next start` 的 Node 运行时把 `req.nextUrl.origin` 固定为
 * `http(s)://localhost:<port>`（不读 Host/X-Forwarded-Host），自托管经域名或
 * LAN IP 访问时需要读取 Host。启用可信代理时优先使用代理覆盖后的转发头。
 */
export function requestOrigin(req: NextRequest): string {
  const trustProxy = isTrustProxyEnabled();
  const proto =
    (trustProxy && firstHeader(req.headers.get("x-forwarded-proto"))) ||
    req.nextUrl.protocol.replace(/:$/, "");
  const host =
    (trustProxy && firstHeader(req.headers.get("x-forwarded-host"))) ||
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
export function isOriginAllowed(req: NextRequest, extraOrigins = allowedOriginsFromEnv()): boolean {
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

export function allowedOriginsFromEnv(): string[] {
  return extraOriginsFromEnv(process.env.CONTAINER_LOADER_ALLOWED_ORIGINS);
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
