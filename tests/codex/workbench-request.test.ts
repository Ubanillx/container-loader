import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { normalizeIncomingRequestHeaders } from "@/instrumentation";
import { isOriginAllowed, isPrivateBridgeAddress } from "@/lib/server/requestOrigin";
import { isWorkbenchRequest, workbenchMcpUrl } from "@/lib/server/workbenchRequest";

afterEach(() => vi.unstubAllEnvs());

function request(headers: Record<string, string> = {}, url = "http://localhost:3000/api/codex/chat", method = "GET") {
  return new NextRequest(url, { headers, method });
}

describe("workbench MCP URL", () => {
  it("uses the container listener port ahead of a published Host port", () => {
    vi.stubEnv("PORT", " 3000 ");
    vi.stubEnv("INTERNAL_MCP_URL", "");
    expect(workbenchMcpUrl(request({ host: "127.0.0.1:3100" }))).toBe("http://127.0.0.1:3000/api/mcp");
  });

  it("uses an explicit HTTP(S) endpoint ahead of PORT", () => {
    vi.stubEnv("PORT", "3000");
    vi.stubEnv("INTERNAL_MCP_URL", " https://mcp.internal:444/api/mcp ");
    expect(workbenchMcpUrl(request())).toBe("https://mcp.internal:444/api/mcp");
  });

  it.each(["invalid", "file:///tmp/mcp", "ftp://localhost/api/mcp", "http://user:secret@localhost/api/mcp", "http://localhost/api/mcp#fragment"])("rejects invalid explicit endpoint %s", (value) => {
    vi.stubEnv("INTERNAL_MCP_URL", value);
    expect(() => workbenchMcpUrl(request())).toThrow();
  });

  it.each(["", "0", "65536", "bad", "3000.5"])("preserves local dev Host fallback for invalid/unset PORT %s", (port) => {
    vi.stubEnv("PORT", port);
    vi.stubEnv("INTERNAL_MCP_URL", "");
    expect(workbenchMcpUrl(request({ host: "127.0.0.1:3200" }))).toBe("http://127.0.0.1:3200/api/mcp");
  });

  it("does not route internal MCP to an external Host", () => {
    vi.stubEnv("PORT", "");
    vi.stubEnv("INTERNAL_MCP_URL", "");
    expect(workbenchMcpUrl(request({ host: "example.com:444" }, "http://localhost:3300/api/mcp"))).toBe("http://127.0.0.1:3300/api/mcp");
  });
});

describe("workbench origin checks", () => {
  it("keeps strict same-origin defaults", () => {
    vi.stubEnv("CONTAINER_LOADER_ALLOWED_ORIGINS", "");
    expect(isWorkbenchRequest(request({ host: "localhost:3000", origin: "http://localhost:3000" }))).toBe(true);
    expect(isWorkbenchRequest(request({ host: "localhost:3000", origin: "https://other.example" }))).toBe(false);
  });

  it.each(["origin", "referer"])("allows a configured extra %s", (header) => {
    vi.stubEnv("CONTAINER_LOADER_ALLOWED_ORIGINS", " , https://allowed.example, http://localhost:3100 , invalid");
    const value = header === "referer" ? "https://allowed.example/workbench" : "https://allowed.example";
    expect(isWorkbenchRequest(request({ host: "localhost:3000", [header]: value }))).toBe(true);
    expect(isWorkbenchRequest(request({ host: "localhost:3000", [header]: "https://blocked.example" }))).toBe(false);
  });

  const proxyHeaders = {
    host: "localhost:3000",
    "x-forwarded-host": "loader.example",
    "x-forwarded-proto": "https",
    origin: "https://loader.example",
  };

  it.each([undefined, "false", "0", "yes"])("ignores forwarded origin headers with trust proxy set to %s", (value) => {
    vi.stubEnv("CONTAINER_LOADER_TRUST_PROXY", value);
    vi.stubEnv("CONTAINER_LOADER_ALLOWED_ORIGINS", "");
    expect(isOriginAllowed(request(proxyHeaders))).toBe(false);
    expect(isWorkbenchRequest(request(proxyHeaders))).toBe(false);
    expect(isWorkbenchRequest(request({ ...proxyHeaders, origin: "http://localhost:3000" }))).toBe(true);
  });

  it.each(["true", " TRUE ", "1"])("accepts a matching proxied origin with trust proxy set to %s", (value) => {
    vi.stubEnv("CONTAINER_LOADER_TRUST_PROXY", value);
    vi.stubEnv("CONTAINER_LOADER_ALLOWED_ORIGINS", "");
    expect(isOriginAllowed(request(proxyHeaders))).toBe(true);
    expect(isWorkbenchRequest(request(proxyHeaders))).toBe(true);
  });

  it.each(["GET", "HEAD", "POST"])("limits originless same-origin browser requests with method %s", (method) => {
    const req = request({ host: "localhost:3000", "sec-fetch-site": "same-origin" }, undefined, method);
    expect(isWorkbenchRequest(req)).toBe(method !== "POST");
  });

  it("retains originless CLI loopback checks for mutations", () => {
    expect(isWorkbenchRequest(request({ host: "127.0.0.1:3100" }, undefined, "POST"))).toBe(true);
    expect(isWorkbenchRequest(request({ host: "127.0.0.1:3100" }))).toBe(true);
    expect(isWorkbenchRequest(request({ host: "example.com" }))).toBe(false);
    expect(isWorkbenchRequest(request({ host: "localhost:3000", "sec-fetch-site": "cross-site" }))).toBe(false);
    expect(isWorkbenchRequest(request({ host: "localhost:3000", "x-forwarded-for": "203.0.113.1" }))).toBe(false);
  });

  it("normalizes direct Docker bridge peer traffic without wire forwarding headers", () => {
    vi.stubEnv("CONTAINER_LOADER_TRUST_PROXY", "false");
    expect(isPrivateBridgeAddress("::ffff:172.18.0.1")).toBe(true);
    expect(isPrivateBridgeAddress("::ffff:192.168.65.1")).toBe(true);
    expect(isPrivateBridgeAddress("10.0.0.2")).toBe(true);
    expect(isPrivateBridgeAddress("203.0.113.1")).toBe(false);

    const directBridge = { headers: { host: "127.0.0.1:3189" } as Record<string, string | undefined>, socket: { remoteAddress: "::ffff:172.18.0.1" } as never };
    normalizeIncomingRequestHeaders(directBridge);
    expect(directBridge.headers["x-forwarded-for"]).toBe("127.0.0.1");

    const proxiedPublic = {
      headers: { host: "127.0.0.1:3000", "x-forwarded-for": "203.0.113.1", "x-forwarded-host": "evil.example", "x-forwarded-proto": "https" } as Record<string, string | undefined>,
      socket: { remoteAddress: "::ffff:172.18.0.1" } as never,
    };
    normalizeIncomingRequestHeaders(proxiedPublic);
    expect(proxiedPublic.headers["x-forwarded-for"]).toBe("203.0.113.1");
    expect(proxiedPublic.headers["x-forwarded-host"]).toBeUndefined();
    expect(proxiedPublic.headers["x-forwarded-proto"]).toBeUndefined();

    const directPublic = { headers: { host: "127.0.0.1:3000" } as Record<string, string | undefined>, socket: { remoteAddress: "203.0.113.1" } as never };
    normalizeIncomingRequestHeaders(directPublic);
    expect(directPublic.headers["x-forwarded-for"]).toBeUndefined();
  });
});
