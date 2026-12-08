import type { IncomingMessage } from "node:http";
import { isPrivateBridgeAddress, isTrustProxyEnabled } from "@/lib/server/requestOrigin";

export function normalizeIncomingRequestHeaders(request: Pick<IncomingMessage, "headers" | "socket">): void {
  const hadForwarded =
    request.headers["x-forwarded-for"] !== undefined ||
    request.headers["x-forwarded-host"] !== undefined ||
    request.headers["x-forwarded-proto"] !== undefined;
  if (!isTrustProxyEnabled()) {
    // Next.js uses X-Forwarded-Proto to construct nextUrl before route handlers run.
    delete request.headers["x-forwarded-host"];
    delete request.headers["x-forwarded-proto"];
  }
  // Direct host-loopback traffic published into Docker arrives from the bridge gateway
  // with no proxy X-Forwarded-* headers. Pre-populating loopback prevents Next.js from
  // synthesizing x-forwarded-for from the bridge peer IP (e.g. ::ffff:172.18.0.1).
  if (!hadForwarded && isPrivateBridgeAddress(request.socket?.remoteAddress)) {
    request.headers["x-forwarded-for"] = "127.0.0.1";
  }
}

export function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { subscribe } = process.getBuiltinModule("node:diagnostics_channel");
    subscribe("http.server.request.start", (message) => {
      normalizeIncomingRequestHeaders((message as { request: IncomingMessage }).request);
    });
  }
}
