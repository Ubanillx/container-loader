import type { CodexEvent, CodexHistoryTurn, CodexStatus, CodexThreadSummary } from "@/lib/codex/types";
import type { WorkspaceSnapshot } from "@/lib/persistence";
import type { UploadedFile } from "./file-types";
export type { CodexEvent, CodexHistoryTurn, CodexStatus, CodexThreadSummary, CodexToolStep } from "@/lib/codex/types";

export class CodexHttpError extends Error {
  constructor(message: string, readonly status: number, readonly deleted: string[] = []) { super(message); }
}

interface CodexChatOptions {
  clientId: string;
  threadId?: string;
  prompt: string;
  model?: string;
  effort?: string;
  images?: string[];
  fileIds?: string[];
  imagePreviews?: Record<string, string>;
  attachment?: { name: string; content: string };
  workspace?: WorkspaceSnapshot;
}

async function readResponse<T>(response: Response): Promise<T> {
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new CodexHttpError(typeof data?.error === "string" ? data.error : `Codex HTTP ${response.status}`, response.status,
    Array.isArray(data?.deleted) ? data.deleted.filter((id: unknown) => typeof id === "string") : []);
  return data as T;
}

export async function fetchCodexStatus(signal?: AbortSignal): Promise<CodexStatus> {
  return readResponse(await fetch("/api/codex/status", { cache: "no-store", signal }));
}

export async function uploadCodexFile(clientId: string, file: File): Promise<UploadedFile> {
  const form = new FormData();
  form.set("clientId", clientId);
  form.set("file", file);
  return readResponse(await fetch("/api/codex/files", { method: "POST", body: form }));
}

export async function deleteCodexFile(clientId: string, fileId: string): Promise<void> {
  const response = await fetch(`/api/codex/files/${encodeURIComponent(fileId)}?${new URLSearchParams({ clientId })}`, { method: "DELETE" });
  if (!response.ok && response.status !== 404) await readResponse(response);
}

export async function resetCodexThread(clientId: string, model?: string): Promise<{ threadId: string; model: string }> {
  return readResponse(await fetch("/api/codex/threads", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clientId, model }),
  }));
}

export async function fetchCodexThreads(clientId: string): Promise<CodexThreadSummary[]> {
  const result = await readResponse<{ threads: CodexThreadSummary[] }>(await fetch(`/api/codex/threads?${new URLSearchParams({ clientId })}`, { cache: "no-store" }));
  return result.threads;
}

export async function openCodexThread(clientId: string, threadId: string, model?: string): Promise<{ thread: CodexThreadSummary; turns: CodexHistoryTurn[] }> {
  const query = new URLSearchParams({ clientId, ...(model ? { model } : {}) });
  return readResponse(await fetch(`/api/codex/threads/${encodeURIComponent(threadId)}?${query}`, { cache: "no-store" }));
}

export async function deleteCodexThreads(clientId: string, threadIds: string[]): Promise<string[]> {
  const result = await readResponse<{ deleted: string[] }>(await fetch("/api/codex/threads", {
    method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clientId, threadIds }),
  }));
  return result.deleted;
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
