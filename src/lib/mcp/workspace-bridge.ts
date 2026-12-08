import "server-only";

import { EventEmitter } from "node:events";
import { getWorkspaceSession, saveWorkspaceSession } from "@/lib/server/historyDb";
import { RequestInputError } from "@/lib/server/workbenchRequest";
import type { WorkspaceSnapshot } from "@/lib/persistence";
import { isViewSelection, type WorkspaceEvent } from "./events";

interface Bridge {
  clients: Map<string, { bus: EventEmitter; connections: number }>;
  lastActiveClientId?: string;
  lastCommandAt?: number;
}

const host = globalThis as typeof globalThis & { containerLoaderWorkspaceBridge?: Bridge };
const bridge: Bridge = host.containerLoaderWorkspaceBridge ??= { clients: new Map() };

export function isClientId(value: unknown): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(value);
}

export function resolveTargetClientId(clientId?: string): string {
  if (clientId !== undefined) {
    if (!isClientId(clientId)) throw new Error("clientId 无效");
    return clientId;
  }
  if (!bridge.lastActiveClientId) throw new Error("请先打开浏览器工作台，或显式传入 clientId");
  return bridge.lastActiveClientId;
}

export function markWorkspaceActive(clientId: string): void {
  const client = bridge.clients.get(clientId);
  if (!client?.connections) return;
  bridge.clients.delete(clientId);
  bridge.clients.set(clientId, client);
  bridge.lastActiveClientId = clientId;
}

export function readWorkspace(clientId: string): WorkspaceSnapshot | null {
  const snapshot = getWorkspaceSession(clientId)?.payload as WorkspaceSnapshot | undefined;
  return snapshot?.v === 1 && snapshot.container && Array.isArray(snapshot.goods) ? snapshot : null;
}

type EventMeta = Pick<WorkspaceEvent, "uiCommands" | "sourceTool" | "summary">;
export type StoredToolSnapshot = WorkspaceSnapshot & { mcpEvent?: EventMeta; mcpReplay?: { revision: number; event: EventMeta } };

export function writeWorkspace(clientId: string, snapshot: WorkspaceSnapshot, meta?: EventMeta): WorkspaceSnapshot {
  const previous = getWorkspaceSession(clientId);
  if (!meta && previous && previous.updatedAt > snapshot.updatedAt) {
    throw new RequestInputError("工作台已收到更新，请等待同步后重试", 409);
  }
  const updatedAt = Math.max(Date.now(), (previous?.updatedAt ?? 0) + 1);
  const saved = { ...snapshot, updatedAt };
  const prior = previous?.payload as StoredToolSnapshot | undefined;
  // A view selection can follow a calculation the browser missed while disconnected.
  const replay = meta && isViewSelection(meta.uiCommands) ? prior?.mcpReplay ?? (
    prior?.mcpEvent && !isViewSelection(prior.mcpEvent.uiCommands) ? { revision: prior.updatedAt, event: prior.mcpEvent } : undefined
  ) : undefined;
  const payload: StoredToolSnapshot = saved;
  delete payload.mcpEvent;
  delete payload.mcpReplay;
  saveWorkspaceSession(clientId, updatedAt, meta ? { ...payload, mcpEvent: meta, mcpReplay: replay } : payload);
  if (meta) bridge.clients.get(clientId)?.bus.emit("event", { type: "workspace_sync", clientId, updatedAt, snapshot: payload, ...meta } satisfies WorkspaceEvent);
  return payload;
}

export function getWorkspaceReplay(clientId: string, lastEventId: number): WorkspaceEvent | null {
  const saved = readWorkspace(clientId) as StoredToolSnapshot | null;
  if (!saved?.mcpEvent || saved.updatedAt <= lastEventId) return null;
  const { mcpEvent, mcpReplay, ...snapshot } = saved;
  const uiCommands = [...mcpEvent.uiCommands];
  if (mcpEvent.sourceTool === "focus_sku" || mcpEvent.sourceTool === "select_container" || mcpEvent.sourceTool === "set_workspace_settings") {
    const { unit, shade, hudCollapsed, detailCollapsed } = snapshot;
    const display = { unit, shade, hudCollapsed, detailCollapsed };
    const settingsIndex = uiCommands.findIndex(({ type }) => type === "workspace_settings");
    const settings = uiCommands[settingsIndex];
    if (settings?.type === "workspace_settings") uiCommands[settingsIndex] = { ...settings, patch: { ...settings.patch, ...display } };
    else uiCommands.push({ type: "workspace_settings", patch: display });
  }
  if (mcpReplay && lastEventId < mcpReplay.revision) {
    return { type: "workspace_sync", clientId, updatedAt: snapshot.updatedAt, snapshot, ...mcpEvent, restoreSnapshot: true,
      uiCommands: [...mcpReplay.event.uiCommands, ...uiCommands] };
  }
  return { type: "workspace_sync", clientId, updatedAt: snapshot.updatedAt, snapshot, ...mcpEvent, uiCommands };
}

export function publishWorkspaceCommand(clientId: string, meta: EventMeta): void {
  const updatedAt = bridge.lastCommandAt = Math.max(Date.now(), (bridge.lastCommandAt ?? 0) + 1);
  bridge.clients.get(clientId)?.bus.emit("event", { type: "ui_command", clientId, updatedAt, ...meta } satisfies WorkspaceEvent);
}

export function subscribeWorkspaceEvents(clientId: string, listener: (event: WorkspaceEvent) => void, active = false): () => void {
  let client = bridge.clients.get(clientId);
  if (!client) {
    client = { bus: new EventEmitter().setMaxListeners(0), connections: 0 };
    bridge.clients.set(clientId, client);
  }
  const { bus } = client;
  const callback = (event: WorkspaceEvent) => listener(event);
  bus.on("event", callback);
  if (active) {
    client.connections++;
    markWorkspaceActive(clientId);
  }
  let closed = false;
  return () => {
    if (closed) return;
    closed = true;
    bus.off("event", callback);
    if (active) client.connections--;
    if (active && bridge.lastActiveClientId === clientId && !client.connections) {
      bridge.lastActiveClientId = [...bridge.clients].reverse().find(([, value]) => value.connections > 0)?.[0];
    }
    if (!bus.listenerCount("event")) bridge.clients.delete(clientId);
  };
}
