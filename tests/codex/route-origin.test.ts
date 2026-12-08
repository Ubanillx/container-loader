import { NextRequest } from "next/server";
import { afterEach, expect, it, vi } from "vitest";
import { GET as codexStatus } from "@/app/api/codex/status/route";
import { GET as history } from "@/app/api/history/route";
import { GET as historyRecord } from "@/app/api/history/[id]/route";
import { POST as mcp } from "@/app/api/mcp/route";
import { GET as workspace } from "@/app/api/workspace/route";

vi.mock("@/lib/server/historyDb", () => ({
  sanitizeClientId: (id: string) => id,
  getWorkspaceSession: () => null,
  listHistorySummaries: () => [],
  getHistoryRecord: () => ({ id: "record" }),
}));
vi.mock("@/lib/codex/process-manager", () => ({
  codexProcess: { getStatus: async (mcpUrl: string) => ({ mcpUrl }) },
}));

afterEach(() => vi.unstubAllEnvs());

it.each([
  { path: "/api/workspace", handle: workspace },
  { path: "/api/history", handle: history },
  { path: "/api/history/record", handle: (req: NextRequest) => historyRecord(req, { params: Promise.resolve({ id: "record" }) }) },
  { path: "/api/codex/status", handle: codexStatus },
  { path: "/api/mcp", method: "POST", handle: mcp },
])("applies the server-side allowlist to $path", async ({ path, method, handle }) => {
  vi.stubEnv("CONTAINER_LOADER_TRUST_PROXY", "false");
  vi.stubEnv("CONTAINER_LOADER_ALLOWED_ORIGINS", "https://other.example, https://allowed.example:443");
  const send = (origin: string) => handle(new NextRequest(`http://localhost:3000${path}`, {
    method,
    headers: {
      host: "localhost:3000",
      origin,
      "x-forwarded-host": "blocked.example",
      "x-forwarded-proto": "https",
      "content-type": "application/json",
    },
    body: method === "POST" ? JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }) : undefined,
  }));

  const allowed = await send("https://allowed.example");
  expect(allowed.status).toBe(200);
  expect(allowed.headers.has("access-control-allow-origin")).toBe(false);
  expect((await send("https://blocked.example")).status).toBe(403);
});
