import type { CodexEvent, CodexStatus } from "@/lib/codex/types";
import type { WorkspaceSnapshot } from "@/lib/persistence";
export type { CodexEvent, CodexStatus, CodexToolStep } from "@/lib/codex/types";

interface CodexChatOptions {
  clientId: string;
  threadId?: string;
  prompt: string;
  model?: string;
  effort?: string;
  images?: string[];
  attachment?: { name: string; content: string };
  workspace?: WorkspaceSnapshot;
}

async function readResponse<T>(response: Response): Promise<T> {
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(typeof data?.error === "string" ? data.error : `Codex HTTP ${response.status}`);
  return data as T;
}

export async function fetchCodexStatus(signal?: AbortSignal): Promise<CodexStatus> {
  return readResponse(await fetch("/api/codex/status", { cache: "no-store", signal }));
}

export async function resetCodexThread(clientId: string, model?: string): Promise<{ threadId: string; model: string }> {
  return readResponse(await fetch("/api/codex/threads", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clientId, model }),
  }));
}

export async function interruptCodexTurn(clientId: string, threadId?: string, turnId?: string): Promise<boolean> {
  const response = await readResponse<{ interrupted: boolean }>(await fetch("/api/codex/interrupt", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clientId, threadId, turnId }),
  }));
  return response.interrupted;
}

export async function streamCodexChat(options: CodexChatOptions, onEvent: (event: CodexEvent) => void, signal?: AbortSignal): Promise<void> {
  const response = await fetch("/api/codex/chat", {
    method: "POST", headers: { "Content-Type": "application/json", Accept: "text/event-stream" }, body: JSON.stringify(options), signal,
  });
  if (!response.ok) await readResponse(response);
  if (!response.body) throw new Error("Codex stream unavailable");
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "";
  let terminal = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      pending += value;
      const frames = pending.split(/\r?\n\r?\n/);
      pending = frames.pop() ?? "";
      for (const frame of frames) {
        const data = frame.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trimStart()).join("\n");
        if (!data) continue;
        const event = JSON.parse(data) as CodexEvent;
        onEvent(event);
        if (event.type === "error" || event.type === "turn_completed") terminal = true;
      }
    }
    if (!terminal && !signal?.aborted) throw new Error("Codex stream disconnected");
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
