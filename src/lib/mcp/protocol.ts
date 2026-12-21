import "server-only";

import packageInfo from "../../../package.json";
import { isRecord } from "@/lib/server/workbenchRequest";
import { MCP_GUIDE_URI, MCP_SERVER_INSTRUCTIONS, MCP_USAGE_GUIDE } from "./guide";
import { callMcpTool, currentWorkspaceResource, mcpTools } from "./tools";

const workspaceResource = {
  uri: "container-loader://workspace/current",
  name: "Current Container Loader workspace",
  description: "当前工作台的 JSON 快照，包含货物、柜源、装柜规则、手动摆放和最近的计算结果摘要。",
  mimeType: "application/json",
};
const guideResource = {
  uri: MCP_GUIDE_URI,
  name: "Container Loader MCP Usage Guide",
  description: "4 种箱型（含三角箱/梯形箱/L型箱）填参公式与示例、6 姿态编码、托盘、纸滑托选箱、整柜批量分组与翻边设置、高级规则、手动摆放与微调操作指南",
  mimeType: "text/markdown",
};
const protocolVersions = ["2025-06-18", "2025-03-26"];

export function rpcError(id: string | number | null, code: number, message: string) {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

export async function handleMcpMessage(message: unknown, boundClientId?: string) {
  if (!Array.isArray(message)) return handleSingleMessage(message, boundClientId);
  if (message.length === 0 || message.length > 32) return rpcError(null, -32600, "Invalid Request");
  // Workspace writes are queued by clientId in callMcpTool, including writes from other HTTP requests.
  const replies = (await Promise.all(message.map((item) => handleSingleMessage(item, boundClientId))))
    .filter((reply) => reply !== null);
  return replies.length ? replies : null;
}

async function handleSingleMessage(message: unknown, boundClientId?: string) {
  if (!isRecord(message) || message.jsonrpc !== "2.0" || typeof message.method !== "string" ||
    (message.id != null && typeof message.id !== "string" && typeof message.id !== "number")) {
    return rpcError(null, -32600, "Invalid Request");
  }
  const { id, method } = message;
  const params = message.params === undefined ? {} : message.params;
  if (id === undefined) {
    if (method === "tools/call" && isRecord(params) && typeof params.name === "string" &&
      (params.arguments === undefined || isRecord(params.arguments))) {
      await callMcpTool(params.name, params.arguments ?? {}, boundClientId);
    }
    return null;
  }
  if (!isRecord(params)) return rpcError(id, -32602, "Invalid params");
  const result = (value: object) => ({ jsonrpc: "2.0", id, result: value });
  switch (method) {
    case "initialize": {
      if (typeof params.protocolVersion !== "string" || !isRecord(params.capabilities) || !isRecord(params.clientInfo)) return rpcError(id, -32602, "Invalid initialize params");
      const protocolVersion = protocolVersions.find((version) => version === params.protocolVersion) ?? protocolVersions[0];
      return result({ protocolVersion, capabilities: { tools: {}, resources: {} },
        serverInfo: { name: "container_loader", version: packageInfo.version }, instructions: MCP_SERVER_INSTRUCTIONS });
    }
    case "ping": return result({});
    case "tools/list": return result({ tools: mcpTools });
    case "tools/call":
      return typeof params.name === "string" && (params.arguments === undefined || isRecord(params.arguments))
        ? result(await callMcpTool(params.name, params.arguments ?? {}, boundClientId)) : rpcError(id, -32602, "Invalid tool params");
    case "resources/list": return result({ resources: [workspaceResource, guideResource] });
    case "resources/templates/list": return result({ resourceTemplates: [] });
    case "resources/read": {
      if (params.uri === guideResource.uri) {
        return result({ contents: [{ uri: guideResource.uri, mimeType: guideResource.mimeType, text: MCP_USAGE_GUIDE }] });
      }
      if (params.uri !== workspaceResource.uri) return rpcError(id, -32002, "Resource not found");
      try {
        return result({ contents: [{ uri: workspaceResource.uri, mimeType: workspaceResource.mimeType, text: JSON.stringify(currentWorkspaceResource(boundClientId)) }] });
      } catch (error) {
        return rpcError(id, -32002, error instanceof Error ? error.message : "Workspace unavailable");
      }
    }
    default: return rpcError(id, -32601, "Method not found");
  }
}
