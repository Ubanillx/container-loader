import type { NextRequest } from "next/server";
import { isWorkbenchRequest } from "@/lib/server/workbenchRequest";
import { getWorkspaceReplay, isClientId, subscribeWorkspaceEvents } from "@/lib/mcp/workspace-bridge";
import type { WorkspaceEvent } from "@/lib/mcp/events";

export const runtime = "nodejs";

export function GET(req: NextRequest) {
  if (!isWorkbenchRequest(req)) return Response.json({ error: "Forbidden origin" }, { status: 403 });
  const clientId = req.nextUrl.searchParams.get("clientId");
  if (!isClientId(clientId)) return Response.json({ error: "Invalid clientId" }, { status: 400 });
  const encoder = new TextEncoder();
  let close = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const send = (event: WorkspaceEvent) => {
        const hasId = event.type === "workspace_sync" || event.persisted === true;
        if (!closed) controller.enqueue(encoder.encode(`${hasId ? `id: ${event.updatedAt}\n` : ""}event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`));
      };
      const unsubscribe = subscribeWorkspaceEvents(clientId, send, true);
      const heartbeat = setInterval(() => controller.enqueue(encoder.encode(": heartbeat\n\n")), 15_000);
      heartbeat.unref();
      close = () => {
        if (closed) return;
        closed = true;
        unsubscribe();
        clearInterval(heartbeat);
        req.signal.removeEventListener("abort", close);
        try { controller.close(); } catch { /* The stream has already been canceled. */ }
      };
      req.signal.addEventListener("abort", close, { once: true });
      if (req.signal.aborted) return close();
      controller.enqueue(encoder.encode(": connected\n\n"));
      const cursor = Math.max(Number(req.headers.get("last-event-id")) || 0, Number(req.nextUrl.searchParams.get("since")) || 0);
      try {
        const replay = getWorkspaceReplay(clientId, cursor);
        if (replay) send(replay);
      } catch {
        // Keep the stream open while the local store is unavailable.
      }
    },
    cancel() { close(); },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" } });
}
