import type { NextRequest } from "next/server";
import { codexSessions, turnErrorMessage } from "@/lib/codex/session-manager";
import { CHAT_BODY_LIMIT, parseCodexChat } from "@/lib/codex/request";
import type { CodexEvent } from "@/lib/codex/types";
import { markWorkspaceActive, subscribeWorkspaceEvents, writeWorkspace } from "@/lib/mcp/workspace-bridge";
import { isWorkbenchRequest, readJson, RequestInputError, workbenchMcpUrl } from "@/lib/server/workbenchRequest";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  if (!isWorkbenchRequest(req)) return Response.json({ error: "Forbidden origin" }, { status: 403 });
  let input: ReturnType<typeof parseCodexChat>;
  try {
    input = parseCodexChat(await readJson(req, CHAT_BODY_LIMIT));
  } catch (error) {
    return Response.json({ error: error instanceof RequestInputError ? error.message : "请求格式无效" }, { status: error instanceof RequestInputError ? error.status : 400 });
  }
  const mcpUrl = workbenchMcpUrl(req);
  const encoder = new TextEncoder();
  const stop = new AbortController();
  let close = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const emit = (event: CodexEvent) => {
        if (!closed) controller.enqueue(encoder.encode(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`));
      };
      const unsubscribe = subscribeWorkspaceEvents(input.clientId, emit);
      const heartbeat = setInterval(() => controller.enqueue(encoder.encode(": heartbeat\n\n")), 15_000);
      heartbeat.unref();
      close = () => {
        if (closed) return;
        closed = true;
        stop.abort();
        clearInterval(heartbeat);
        unsubscribe();
        req.signal.removeEventListener("abort", close);
        try { controller.close(); } catch { /* Stream cancellation already closed the controller. */ }
      };
      req.signal.addEventListener("abort", close, { once: true });
      if (req.signal.aborted) return close();
      controller.enqueue(encoder.encode(": connected\n\n"));
      void codexSessions.chat(mcpUrl, input.clientId, { ...input, signal: stop.signal, emit, prepare: () => {
        markWorkspaceActive(input.clientId);
        if (input.workspace) writeWorkspace(input.clientId, input.workspace);
      } }).catch((error) => emit({ type: "error", error: turnErrorMessage(error) })).finally(close);
    },
    cancel() { close(); },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" } });
}
