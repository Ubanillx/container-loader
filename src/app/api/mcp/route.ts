import type { NextRequest } from "next/server";
import { handleMcpMessage, rpcError } from "@/lib/mcp/protocol";
import { isWorkbenchRequest, readJson, RequestInputError } from "@/lib/server/workbenchRequest";
import { resolveCodexMcpScope } from "@/lib/mcp/scope";

export const runtime = "nodejs";

export function GET() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}

export async function POST(req: NextRequest) {
  if (!isWorkbenchRequest(req)) return Response.json(rpcError(null, -32000, "Forbidden origin"), { status: 403 });
  const scope = resolveCodexMcpScope(req.headers.get("x-container-loader-scope"));
  if (scope === false) return Response.json(rpcError(null, -32000, "Invalid workspace scope"), { status: 403 });
  if (req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return Response.json(rpcError(null, -32600, "Expected application/json"), { status: 415 });
  }
  const version = req.headers.get("mcp-protocol-version");
  if (version !== null && version !== "2025-06-18" && version !== "2025-03-26") {
    return Response.json(rpcError(null, -32600, "Unsupported MCP protocol version"), { status: 400 });
  }
  try {
    // A 6 MiB workbook uses 8 MiB in Base64 before JSON framing or accompanying text.
    const body = await readJson(req, 10 * 1024 * 1024);
    const reply = await handleMcpMessage(body, scope ?? undefined);
    return reply === null ? new Response(null, { status: 202 }) : Response.json(reply);
  } catch (error) {
    const status = error instanceof RequestInputError ? error.status : 500;
    return Response.json(rpcError(null, status === 400 ? -32700 : -32000, status === 400 ? "Parse error" : "MCP request failed"), { status });
  }
}
