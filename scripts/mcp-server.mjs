import { createInterface } from "node:readline";

const url = process.env.CONTAINER_LOADER_MCP_URL || "http://127.0.0.1:3000/api/mcp";
const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
let protocolVersion;

for await (const line of lines) {
  if (!line.trim()) continue;
  let request;
  try {
    request = JSON.parse(line);
  } catch {
    process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } })}\n`);
    continue;
  }
  try {
    const reply = await fetch(url, {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream",
        ...(protocolVersion ? { "MCP-Protocol-Version": protocolVersion } : {}) },
      body: JSON.stringify(request), signal: AbortSignal.timeout(45_000),
    });
    if (reply.status === 202) continue;
    if (!reply.headers.get("content-type")?.includes("application/json")) throw new Error(`HTTP ${reply.status}`);
    const message = await reply.json();
    if (request?.method === "initialize") protocolVersion = message.result?.protocolVersion;
    if (request?.id !== undefined) process.stdout.write(`${JSON.stringify(message)}\n`);
  } catch (error) {
    if (request?.id !== undefined) process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id: request.id, error: { code: -32000, message: `Container Loader MCP unavailable: ${error.message}` } })}\n`);
  }
}
