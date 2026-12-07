import "server-only";

import { isRecord } from "@/lib/server/workbenchRequest";
import { callMcpTool, currentWorkspaceResource, mcpTools } from "./tools";

const resource = { uri: "container-loader://workspace/current", name: "Current Container Loader workspace", mimeType: "application/json" };
const protocolVersions = ["2025-06-18", "2025-03-26"];

export function rpcError(id: string | number | null, code: number, message: string) {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

export async function handleMcpMessage(message: unknown, boundClientId?: string) {
  if (!isRecord(message) || message.jsonrpc !== "2.0" || typeof message.method !== "string" ||
    (message.id !== undefined && typeof message.id !== "string" && typeof message.id !== "number")) {
    return rpcError(null, -32600, "Invalid Request");
  }
  const { id, method } = message;
  // MCP notifications are acknowledged by the HTTP transport without a JSON-RPC response.
  if (id === undefined) return null;
  const params = message.params ?? {};
  if (!isRecord(params)) return rpcError(id, -32602, "Invalid params");
  const result = (value: object) => ({ jsonrpc: "2.0", id, result: value });
  switch (method) {
    case "initialize": {
      if (typeof params.protocolVersion !== "string" || !isRecord(params.capabilities) || !isRecord(params.clientInfo)) return rpcError(id, -32602, "Invalid initialize params");
      const protocolVersion = protocolVersions.find((version) => version === params.protocolVersion) ?? protocolVersions[0];
      return result({ protocolVersion, capabilities: { tools: {}, resources: {} }, serverInfo: { name: "container_loader", version: "1.0.0" } });
    }
    case "ping": return result({});
    case "tools/list": return result({ tools: mcpTools });
    case "tools/call":
      return typeof params.name === "string" && (params.arguments === undefined || isRecord(params.arguments))
        ? result(await callMcpTool(params.name, params.arguments ?? {}, boundClientId)) : rpcError(id, -32602, "Invalid tool params");
    case "resources/list": return result({ resources: [resource] });
    case "resources/templates/list": return result({ resourceTemplates: [] });
    case "resources/read": {
      if (params.uri !== resource.uri) return rpcError(id, -32002, "Resource not found");
      try {
        return result({ contents: [{ uri: resource.uri, mimeType: resource.mimeType, text: JSON.stringify(currentWorkspaceResource(boundClientId)) }] });
      } catch (error) {
        return rpcError(id, -32002, error instanceof Error ? error.message : "Workspace unavailable");
      }
    }
    default: return rpcError(id, -32601, "Method not found");
  }
}
