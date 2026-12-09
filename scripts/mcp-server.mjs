import { createInterface } from "node:readline";

function positiveInteger(raw, fallback) {
  const value = Number(raw?.trim() || NaN);
  return Number.isSafeInteger(value) ? value : fallback;
}

const url = process.env.CONTAINER_LOADER_MCP_URL || "http://127.0.0.1:3000/api/mcp";
const concurrency = Math.max(1, Math.min(32, positiveInteger(process.env.CONTAINER_LOADER_MCP_CONCURRENCY, 8)));
const timeoutMs = Math.max(1, Math.min(2_147_483_647, positiveInteger(process.env.CONTAINER_LOADER_MCP_TIMEOUT_MS, 120_000)));
const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
const inFlight = new Set();
let protocolVersion;

function parseJson(raw) {
  return JSON.parse(raw, (key, value, context) => {
    if (key === "id" && typeof value === "number" && !Number.isSafeInteger(value) && context?.source && /^-?\d+$/.test(context.source)) {
      return BigInt(context.source);
    }
    return value;
  });
}

function stringifyJson(value) {
  return JSON.stringify(value, (_key, item) => typeof item === "bigint" ? JSON.rawJSON(item.toString()) : item);
}

function send(message) {
  return new Promise((resolve, reject) => {
    process.stdout.write(`${stringifyJson(message)}\n`, (error) => error ? reject(error) : resolve());
  });
}

function rpcError(id, code, message) {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

function isValidNotification(item) {
  return item !== null && typeof item === "object" && !Array.isArray(item) &&
    item.jsonrpc === "2.0" && typeof item.method === "string" && !Object.hasOwn(item, "id");
}

function isNotificationOnly(request) {
  if (Array.isArray(request)) return request.length > 0 && request.length <= 32 && request.every(isValidNotification);
  return isValidNotification(request);
}

function initialization(request) {
  const entries = Array.isArray(request) ? request : [request];
  return entries.find((item) => item?.method === "initialize" && item.id !== undefined);
}

function isResponse(message) {
  if (message?.jsonrpc !== "2.0" || (message.id !== null && typeof message.id !== "string" && typeof message.id !== "number" && typeof message.id !== "bigint")) return false;
  const hasResult = Object.hasOwn(message, "result");
  const hasError = Object.hasOwn(message, "error");
  return hasResult !== hasError && (hasResult || (Number.isInteger(message.error?.code) && typeof message.error.message === "string"));
}

function correlate(request, body, message = "Invalid or missing JSON-RPC response") {
  const isBatch = Array.isArray(request);
  const entries = isBatch ? request : [request];
  const fail = (id) => rpcError(id, -32000, `Container Loader MCP unavailable: ${message}`);
  if (isBatch && (entries.length === 0 || entries.length > 32) && entries.every((item) => item?.id === undefined)) {
    return rpcError(null, -32600, "Invalid Request");
  }
  const responses = isBatch ? (Array.isArray(body) ? body : []) : [body];
  const byId = new Map();
  for (const response of responses.filter(isResponse)) {
    if (!byId.has(response.id)) byId.set(response.id, []);
    byId.get(response.id).push(response);
  }
  const replies = [];
  for (const item of entries) {
    if (item?.id !== undefined) replies.push(byId.get(item.id)?.shift() ?? fail(item.id));
    else if (!isValidNotification(item)) {
      const unmatched = byId.get(null)?.[0];
      if (unmatched?.error?.code === -32600) replies.push(byId.get(null).shift());
      else if (body === undefined) replies.push(rpcError(null, -32600, "Invalid Request"));
    }
  }
  return replies.length ? (isBatch ? replies : replies[0]) : undefined;
}

async function dispatch(request, rawBody, initialize) {
  let message;
  try {
    const reply = await fetch(url, {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream",
        ...(protocolVersion ? { "MCP-Protocol-Version": protocolVersion } : {}) },
      body: rawBody, signal: AbortSignal.timeout(timeoutMs),
    });
    if (!reply.ok || reply.status === 202) {
      // Only valid notifications can be acknowledged silently with HTTP 202.
      if (reply.status === 202 && isNotificationOnly(request)) return;
      await reply.body?.cancel();
      throw new Error(`HTTP ${reply.status}`);
    }
    if (!reply.headers.get("content-type")?.includes("application/json")) {
      await reply.body?.cancel();
      throw new Error(`Expected JSON response (HTTP ${reply.status})`);
    }
    message = correlate(request, parseJson(await reply.text()));
    if (initialize) {
      const response = Array.isArray(message) ? message.find((item) => item?.id === initialize.id) : message;
      if (typeof response?.result?.protocolVersion === "string") protocolVersion = response.result.protocolVersion;
    }
  } catch (error) {
    message = correlate(request, undefined, error.message);
  }
  if (message !== undefined) await send(message);
}

for await (const line of lines) {
  if (!line.trim()) continue;
  let request;
  try {
    request = parseJson(line);
  } catch {
    await send(rpcError(null, -32700, "Parse error"));
    continue;
  }
  const initialize = initialization(request);
  const task = dispatch(request, line, initialize).finally(() => inFlight.delete(task));
  inFlight.add(task);
  if (initialize || inFlight.size >= concurrency) {
    lines.pause();
    await (initialize ? task : Promise.race(inFlight));
    lines.resume();
  }
}

await Promise.all(inFlight);
