import "server-only";

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { isClientId } from "./workspace-bridge";

const host = globalThis as typeof globalThis & { containerLoaderMcpSecret?: Buffer };
const secret = host.containerLoaderMcpSecret ??= randomBytes(32);

export function codexMcpScope(clientId: string): string {
  return `${clientId}.${createHmac("sha256", secret).update(clientId).digest("hex")}`;
}

export function resolveCodexMcpScope(value: string | null): string | null | false {
  if (value === null) return null;
  const [clientId] = value.split(".", 1);
  if (!isClientId(clientId)) return false;
  const expected = Buffer.from(codexMcpScope(clientId));
  const actual = Buffer.from(value);
  return actual.length === expected.length && timingSafeEqual(actual, expected) ? clientId : false;
}
