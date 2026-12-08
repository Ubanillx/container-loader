"use client";

import { useEffect, useState } from "react";
import { applyRemoteWorkspaceSync, getClientId, getWorkspaceReplayCursor, loadHistoryList } from "@/lib/persistence";
import type { WorkspaceEvent } from "./events";

let latestRevision = 0;
const recentCommands = new Set<string>();
const listeners = new Set<(event: WorkspaceEvent) => void>();

export function acceptWorkspaceEvent(event: WorkspaceEvent): void {
  if (event.clientId !== getClientId()) return;
  if (event.type === "workspace_sync") {
    if (event.updatedAt <= latestRevision) return;
    latestRevision = event.updatedAt;
  } else {
    const key = `${event.updatedAt}:${event.sourceTool}`;
    if (recentCommands.has(key)) return;
    recentCommands.add(key);
    if (recentCommands.size > 32) recentCommands.delete(recentCommands.values().next().value!);
  }
  applyRemoteWorkspaceSync(event.type === "workspace_sync" ? event.snapshot : undefined, event.uiCommands,
    event.type === "workspace_sync" && event.restoreSnapshot);
  for (const listener of listeners) listener(event);
}

export function useMcpWorkbenchSync(onWorkspaceEvent: (event: WorkspaceEvent) => void): WorkspaceEvent | null {
  const [toast, setToast] = useState<WorkspaceEvent | null>(null);
  useEffect(() => {
    const feed = new EventSource(`/api/mcp/events?clientId=${encodeURIComponent(getClientId())}&since=${getWorkspaceReplayCursor()}`);
    let hasOpened = false;
    feed.addEventListener("open", () => {
      if (hasOpened) void loadHistoryList();
      hasOpened = true;
    });
    const onEvent = (event: MessageEvent<string>) => {
      try { acceptWorkspaceEvent(JSON.parse(event.data) as WorkspaceEvent); }
      catch { /* A malformed event cannot block the native workbench. */ }
    };
    const receive = (event: WorkspaceEvent) => { setToast(event); onWorkspaceEvent(event); };
    listeners.add(receive);
    feed.addEventListener("workspace_sync", onEvent);
    feed.addEventListener("ui_command", onEvent);
    return () => { feed.close(); listeners.delete(receive); };
  }, [onWorkspaceEvent]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(timer);
  }, [toast]);
  return toast;
}
