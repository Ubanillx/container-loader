import "server-only";

import { EventEmitter } from "node:events";
import { getWorkspaceSession, saveWorkspaceSession, withHistoryTransaction } from "@/lib/server/historyDb";
import { RequestInputError } from "@/lib/server/workbenchRequest";
import type { WorkspaceSnapshot } from "@/lib/persistence";
import { isViewSelection, type WorkspaceEvent } from "./events";

interface Bridge {
  clients: Map<string, { bus: EventEmitter; connections: number }>;
  mutations?: Map<string, Promise<unknown>>;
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

export async function serializeWorkspaceMutation<T>(clientId: string, run: () => Promise<T>): Promise<T> {
  const mutations = bridge.mutations ??= new Map();
  const pending = (mutations.get(clientId) ?? Promise.resolve()).then(run, run);
  mutations.set(clientId, pending);
  try {
    return await pending;
  } finally {
    if (mutations.get(clientId) === pending) mutations.delete(clientId);
  }
}

export function markWorkspaceActive(clientId: string): void {
  const client = bridge.clients.get(clientId);
  if (!client?.connections) return;
  bridge.clients.delete(clientId);
  bridge.clients.set(clientId, client);
  bridge.lastActiveClientId = clientId;
}

export function readWorkspaceState(clientId: string): { snapshot: WorkspaceSnapshot | null; revision: number } {
  const row = getWorkspaceSession(clientId);
  if (!row) return { snapshot: null, revision: 0 };
  const snapshot = row.payload as WorkspaceSnapshot | null;
  return { revision: row.updatedAt, snapshot: snapshot?.v === 1 && snapshot.container && Array.isArray(snapshot.goods)
    ? { ...snapshot, updatedAt: row.updatedAt } : null };
}

export const readWorkspace = (clientId: string) => readWorkspaceState(clientId).snapshot;

export type EventMeta = Pick<WorkspaceEvent, "uiCommands" | "sourceTool" | "summary"> & { restoreSnapshot?: boolean };
const displayFields = ["unit", "shade", "hudCollapsed", "detailCollapsed"] as const;
type DisplayField = typeof displayFields[number];
export type StoredToolSnapshot = WorkspaceSnapshot & {
  mcpEvent?: EventMeta;
  mcpReplay?: { revision: number; event: EventMeta };
  mcpDisplayRevisions?: Partial<Record<DisplayField, number>>;
  mcpSelectionRevisions?: { activeContainer?: number; selectedGoodId?: number };
  mcpPresentationBase?: number;
};

type WriteOptions = { expectedUpdatedAt: number; updatedAt?: number; commitHistory?: () => void };

function staleWorkspace() {
  return new RequestInputError("工作台已收到更新，请等待同步后重试", 409);
}

export function isStoredPresentation(snapshot?: StoredToolSnapshot | null): boolean {
  const event = snapshot?.mcpEvent;
  return Boolean(event && !event.restoreSnapshot && Array.isArray(event.uiCommands) && isViewSelection(event.uiCommands) &&
    (snapshot.mcpPresentationBase !== undefined || !event.uiCommands.some(({ type }) => type === "refresh_history")));
}

function persistWorkspace(clientId: string, snapshot: WorkspaceSnapshot, meta?: EventMeta, options?: WriteOptions, presentation = false) {
  const persist = () => {
    const previous = getWorkspaceSession(clientId);
    const revision = previous?.updatedAt ?? 0;
    if (options ? revision !== options.expectedUpdatedAt : !meta && revision > snapshot.updatedAt) throw staleWorkspace();
    const updatedAt = options?.updatedAt ?? Math.max(Date.now(), revision + 1);
    const prior = previous?.payload as StoredToolSnapshot | undefined;
    // A view selection can follow a calculation the browser missed while disconnected.
    const viewOnly = meta && !meta.restoreSnapshot && isViewSelection(meta.uiCommands);
    const replay = viewOnly ? prior?.mcpReplay ?? (
      prior?.mcpEvent && !isStoredPresentation(prior)
        ? { revision: prior.updatedAt, event: prior.mcpEvent } : undefined
    ) : undefined;
    const payload = presentation && prior?.v === 1 && prior.container && Array.isArray(prior.goods)
      ? { ...prior, ...workspaceDisplay(snapshot), activeContainer: snapshot.activeContainer, selectedGoodId: snapshot.selectedGoodId, updatedAt }
      : { ...snapshot, updatedAt } as StoredToolSnapshot;
    delete payload.mcpEvent;
    delete payload.mcpReplay;
    delete payload.mcpDisplayRevisions;
    delete payload.mcpSelectionRevisions;
    delete payload.mcpPresentationBase;
    const displayRevisions = viewOnly ? { ...prior?.mcpDisplayRevisions } : undefined;
    const selectionRevisions = viewOnly ? { ...prior?.mcpSelectionRevisions } : undefined;
    if (displayRevisions && selectionRevisions) {
      for (const command of meta!.uiCommands) {
        if (command.type === "workspace_settings") {
          for (const field of displayFields) {
            if (command.patch[field] !== undefined) displayRevisions[field] = updatedAt;
          }
          if (command.patch.selectedGoodId !== undefined) selectionRevisions.selectedGoodId = updatedAt;
        } else if (command.type === "select_container" && command.index !== undefined) {
          selectionRevisions.activeContainer = updatedAt;
        } else if (command.type === "focus_sku") {
          selectionRevisions.activeContainer = updatedAt;
          selectionRevisions.selectedGoodId = updatedAt;
        }
      }
    }
    const write = saveWorkspaceSession(clientId, updatedAt, meta ? { ...payload, mcpEvent: meta, mcpReplay: replay,
      mcpDisplayRevisions: displayRevisions, mcpSelectionRevisions: selectionRevisions,
      ...(presentation ? { mcpPresentationBase: revision } : {}) } : payload,
    options?.expectedUpdatedAt ?? revision);
    if (!write.accepted) throw staleWorkspace();
    options?.commitHistory?.();
    return payload;
  };
  return options?.commitHistory ? withHistoryTransaction(persist) : persist();
}

export function writeWorkspace(clientId: string, snapshot: WorkspaceSnapshot, meta?: EventMeta, options?: WriteOptions): WorkspaceSnapshot {
  const payload = persistWorkspace(clientId, snapshot, meta, options);
  if (meta) bridge.clients.get(clientId)?.bus.emit("event", { type: "workspace_sync", clientId, updatedAt: payload.updatedAt, snapshot: payload, ...meta } satisfies WorkspaceEvent);
  return payload;
}

function workspaceDisplay(snapshot: WorkspaceSnapshot) {
  const { unit, shade, hudCollapsed, detailCollapsed } = snapshot;
  return { unit, shade, hudCollapsed, detailCollapsed };
}

export function workspaceDisplaySince(snapshot: StoredToolSnapshot, revision?: number): Partial<Pick<WorkspaceSnapshot, DisplayField>> {
  const display: Partial<Pick<WorkspaceSnapshot, DisplayField>> = workspaceDisplay(snapshot);
  if (snapshot.mcpDisplayRevisions && revision !== undefined) {
    for (const field of displayFields) {
      if ((snapshot.mcpDisplayRevisions[field] ?? 0) <= revision) delete display[field];
    }
  }
  return display;
}

export function getWorkspaceReplay(clientId: string, lastEventId: number): WorkspaceEvent | null {
  const saved = readWorkspace(clientId) as StoredToolSnapshot | null;
  if (!saved?.mcpEvent || saved.updatedAt <= lastEventId) return null;
  const { mcpEvent, mcpReplay, mcpPresentationBase, mcpSelectionRevisions, ...snapshot } = saved;
  delete snapshot.mcpDisplayRevisions;
  const uiCommands = [...mcpEvent.uiCommands];
  const missedData = mcpReplay && lastEventId < mcpReplay.revision;
  const presentation = isStoredPresentation(saved);
  const missedBatchPresentation = mcpEvent.sourceTool === "run_batch_operations" && presentation &&
    (missedData || lastEventId < (mcpPresentationBase ?? saved.updatedAt));
  if (missedBatchPresentation || mcpEvent.sourceTool === "focus_sku" || mcpEvent.sourceTool === "select_container" || mcpEvent.sourceTool === "set_workspace_settings") {
    const patch: Partial<Pick<WorkspaceSnapshot, DisplayField | "selectedGoodId">> = missedData
      ? workspaceDisplay(snapshot)
      : workspaceDisplaySince(saved, lastEventId);
    const hasContainerSelect = uiCommands.some((command) =>
      command.type === "focus_sku" || (command.type === "select_container" && command.index !== undefined));
    if (!missedData && (mcpSelectionRevisions?.activeContainer ?? 0) > lastEventId && !hasContainerSelect) {
      uiCommands.push({ type: "select_container", index: snapshot.activeContainer });
    }
    const hasGoodSelect = uiCommands.some((command) =>
      command.type === "focus_sku" || (command.type === "workspace_settings" && command.patch.selectedGoodId !== undefined));
    if (!missedData && (mcpSelectionRevisions?.selectedGoodId ?? 0) > lastEventId && !hasGoodSelect) {
      patch.selectedGoodId = snapshot.selectedGoodId;
    }
    if (Object.keys(patch).length > 0) {
      const settingsIndex = uiCommands.findIndex(({ type }) => type === "workspace_settings");
      const settings = uiCommands[settingsIndex];
      if (settings?.type === "workspace_settings") uiCommands[settingsIndex] = { ...settings, patch: { ...patch, ...settings.patch } };
      else uiCommands.push({ type: "workspace_settings", patch });
    }
  }
  if (missedData) {
    return { type: "workspace_sync", clientId, updatedAt: snapshot.updatedAt, snapshot, ...mcpEvent, restoreSnapshot: true,
      uiCommands: [...mcpReplay.event.uiCommands, ...uiCommands] };
  }
  return { type: "workspace_sync", clientId, updatedAt: snapshot.updatedAt, snapshot, ...mcpEvent, uiCommands,
    ...(!presentation && isViewSelection(uiCommands) ? { restoreSnapshot: true } : {}) };
}

export function publishWorkspaceCommand(clientId: string, meta: EventMeta, commit?: WriteOptions & { snapshot?: WorkspaceSnapshot; emit?: boolean }): number | undefined {
  let revision: number | undefined;
  if (commit?.snapshot) {
    revision = persistWorkspace(clientId, commit.snapshot, meta, commit, true).updatedAt;
  } else if (commit?.commitHistory) {
    withHistoryTransaction(() => {
      if (readWorkspaceState(clientId).revision !== commit.expectedUpdatedAt) throw staleWorkspace();
      commit.commitHistory!();
    });
  }
  if (commit?.emit === false || !meta.uiCommands.length) return revision;
  const updatedAt = revision ?? (bridge.lastCommandAt = Math.max(Date.now(), (bridge.lastCommandAt ?? 0) + 1));
  bridge.clients.get(clientId)?.bus.emit("event", {
    type: "ui_command", clientId, updatedAt, ...meta, ...(revision !== undefined ? { persisted: true } : {}),
  } satisfies WorkspaceEvent);
  return revision;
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
