import { afterEach, expect, it, vi } from "vitest";
import { streamCodexChat } from "@/lib/ai/client";
import { parseCodexChat } from "@/lib/codex/request";

afterEach(() => vi.unstubAllGlobals());

it.each(["low", "medium", "high"])("sends %s reasoning through the chat request", async (effort) => {
  const event = { type: "turn_completed", threadId: "thread-1", turnId: "turn-1", status: "completed" };
  const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(`data: ${JSON.stringify(event)}\n\n`));
  vi.stubGlobal("fetch", fetch);
  const onEvent = vi.fn();

  await streamCodexChat({ clientId: "workbench-test", prompt: "Read the workbench", effort }, onEvent);

  const [url, init] = fetch.mock.calls[0];
  expect(url).toBe("/api/codex/chat");
  expect(parseCodexChat(JSON.parse(String(init?.body))).effort).toBe(effort);
  expect(onEvent).toHaveBeenCalledWith(event);
});
