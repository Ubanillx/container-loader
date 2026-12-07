"use client";

import { useEffect, useLayoutEffect } from "react";
import type { HistorySummary } from "@/lib/server/historyDb";
import { useAppStore, type ContainerFormState, type FleetConfig } from "./store";
import { useHistoryStore } from "./historyStore";
import { summarizeSnapshot } from "./workspaceSummary";
import { recomputeTheoryNow, syncAllPalletGoods, withInternalWrite } from "./goodsReducer";
import { cancelAutoCompute } from "./compute";
import { useLayoutStore } from "./layoutStore";
import type { WorkbenchCommand } from "./mcp/events";
import type { Goods, ManualBox, PackingResult, Unit } from "./packing/types";
import { containerSourceSignature, fleetOptionFromContainer, primaryContainerFields, restoreFleetConfig } from "./fleetConfig";

const CLIENT_ID_KEY = "cl-client-id-v1";
const DRAFT_KEY = "cl-workspace-draft-v1";
const IDB_NAME = "container-loader-db";
const IDB_VERSION = 1;
const STORE_WORKSPACE = "workspace";
const STORE_HISTORY = "history";
const MAX_LOCAL_HISTORY = 100;

export interface WorkspaceDraft {
  v: 1;
  updatedAt: number;
  unit: Unit;
  container: ContainerFormState;
  fleetEnabled?: boolean;
  fleet?: FleetConfig[];
  inactiveFleet?: FleetConfig[];
  manualSource?: FleetConfig | null;
  fleetMaxTotal?: number | null;
  goods: Goods[];
  goodsSeq: number;
  mode: "auto" | "manual";
  manual: ManualBox[];
  manualSeq: number;
  planIdx: number;
  activeContainer: number;
  selectedGoodId: number | null;
  detailCollapsed: boolean;
  shade: boolean;
  hudCollapsed: boolean;
}

export interface WorkspaceSnapshot extends WorkspaceDraft {
  result: PackingResult | null;
  resultSourceSignature?: string | null;
  lastAuto: PackingResult | null;
  calcState: string;
}

interface StoredHistoryEntry extends HistorySummary {
  payload: WorkspaceSnapshot;
}

let restoredDraftFlag = false;
let restoringGuard = false;
let userMutatedSinceBoot = false;
let lastAutoHistorySig = "";
let lastAutoHistoryAt = 0;
let latestRemoteRevision = 0;
let acknowledgedLocalRevision = 0;
let cancelPendingWorkspaceFlush = () => {};

export function hasSavedWorkspaceDraft(): boolean {
  if (restoredDraftFlag) return true;
  if (typeof window === "undefined") return false;
  try {
    return Boolean(window.localStorage.getItem(DRAFT_KEY));
  } catch {
    return false;
  }
}

export function withPersistenceMuted(fn: () => void): void {
  restoringGuard = true;
  try {
    fn();
  } finally {
    queueMicrotask(() => {
      restoringGuard = false;
    });
  }
}

export function getClientId(): string {
  if (typeof window === "undefined") return "default";
  try {
    let cid = window.localStorage.getItem(CLIENT_ID_KEY);
    if (!cid) {
      const match = document.cookie.match(/(?:^|;\s*)cl_cid=([a-zA-Z0-9_-]{8,64})/);
      cid = match?.[1] || (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `cl-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
      window.localStorage.setItem(CLIENT_ID_KEY, cid);
    }
    document.cookie = `cl_cid=${cid}; path=/; max-age=31536000; SameSite=Lax`;
    return cid;
  } catch {
    return "default";
  }
}

// ---------------------------------------------------------------------------
// IndexedDB helpers (non-throwing, offline-safe)
// ---------------------------------------------------------------------------

let idbPromise: Promise<IDBDatabase | null> | null = null;

function openIdb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) return Promise.resolve(null);
  if (idbPromise) return idbPromise;
  idbPromise = new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_WORKSPACE)) {
          db.createObjectStore(STORE_WORKSPACE);
        }
        if (!db.objectStoreNames.contains(STORE_HISTORY)) {
          db.createObjectStore(STORE_HISTORY, { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return idbPromise;
}

async function idbGetWorkspace(): Promise<WorkspaceSnapshot | null> {
  const db = await openIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_WORKSPACE, "readonly");
      const req = tx.objectStore(STORE_WORKSPACE).get("current");
      req.onsuccess = () => resolve((req.result as WorkspaceSnapshot | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPutWorkspace(snapshot: WorkspaceSnapshot): Promise<void> {
  const db = await openIdb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_WORKSPACE, "readwrite");
      tx.objectStore(STORE_WORKSPACE).put(snapshot, "current");
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbListHistory(): Promise<StoredHistoryEntry[]> {
  const db = await openIdb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_HISTORY, "readonly");
      const req = tx.objectStore(STORE_HISTORY).getAll();
      req.onsuccess = () => resolve((req.result as StoredHistoryEntry[]) || []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

async function idbGetHistory(id: string): Promise<StoredHistoryEntry | null> {
  const db = await openIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_HISTORY, "readonly");
      const req = tx.objectStore(STORE_HISTORY).get(id);
      req.onsuccess = () => resolve((req.result as StoredHistoryEntry | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPutHistory(entry: StoredHistoryEntry): Promise<void> {
  const db = await openIdb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_HISTORY, "readwrite");
      tx.objectStore(STORE_HISTORY).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbDeleteHistory(id: string): Promise<void> {
  const db = await openIdb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_HISTORY, "readwrite");
      tx.objectStore(STORE_HISTORY).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbClearUnpinned(): Promise<void> {
  const entries = await idbListHistory();
  const db = await openIdb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_HISTORY, "readwrite");
      const store = tx.objectStore(STORE_HISTORY);
      for (const e of entries) {
        if (!e.pinned) store.delete(e.id);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbTrimHistory(): Promise<void> {
  const entries = await idbListHistory();
  if (entries.length <= MAX_LOCAL_HISTORY) return;
  const sorted = [...entries].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.createdAt - a.createdAt;
  });
  const toDelete = sorted.slice(MAX_LOCAL_HISTORY).filter((e) => !e.pinned);
  for (const e of toDelete) {
    await idbDeleteHistory(e.id);
  }
}

// ---------------------------------------------------------------------------
// Snapshot build & apply
// ---------------------------------------------------------------------------

export function buildWorkspaceDraft(updatedAt = Date.now()): WorkspaceDraft {
  const s = useAppStore.getState();
  return {
    v: 1,
    updatedAt: Math.max(updatedAt, latestRemoteRevision + 1, acknowledgedLocalRevision + 1),
    unit: s.unit,
    container: structuredClone(s.container),
    fleetEnabled: s.fleetEnabled,
    fleet: structuredClone(s.fleet),
    inactiveFleet: structuredClone(s.inactiveFleet),
    manualSource: structuredClone(s.manualSource),
    fleetMaxTotal: s.fleetMaxTotal,
    goods: structuredClone(s.goods),
    goodsSeq: s.goodsSeq,
    mode: s.mode,
    manual: structuredClone(s.manual),
    manualSeq: s.manualSeq,
    planIdx: s.planIdx,
    activeContainer: s.activeContainer,
    selectedGoodId: s.selectedGoodId,
    detailCollapsed: s.detailCollapsed,
    shade: s.shade,
    hudCollapsed: s.hudCollapsed,
  };
}

export function buildWorkspaceSnapshot(updatedAt = Date.now()): WorkspaceSnapshot {
  const s = useAppStore.getState();
  return {
    ...buildWorkspaceDraft(updatedAt),
    result: s.result ? structuredClone(s.result) : null,
    resultSourceSignature: s.resultSourceSignature,
    lastAuto: s.lastAuto ? structuredClone(s.lastAuto) : null,
    calcState: s.calcState,
  };
}

export function getWorkspaceReplayCursor(): number {
  return Math.max(latestRemoteRevision, acknowledgedLocalRevision, readDraftFromLocalStorage()?.updatedAt ?? 0);
}

function saveDraftToLocalStorage(draft: WorkspaceDraft): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // ignore quota errors
  }
}

function readDraftFromLocalStorage(): WorkspaceDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WorkspaceDraft;
    if (!parsed || parsed.v !== 1 || !parsed.container || !Array.isArray(parsed.goods)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function snapshotContainerSource(snapshot: Partial<WorkspaceSnapshot>, fallback: ContainerFormState) {
  const container = { ...fallback, topGap: 0, strictStackLayers: false, ...snapshot.container };
  const fleet = restoreFleetConfig(container, snapshot);
  const mode = snapshot.mode === "manual" ? "manual" as const : "auto" as const;
  return {
    ...fleet,
    manualSource: snapshot.manualSource ?? (snapshot.inactiveFleet === undefined && snapshot.fleetEnabled ? fleetOptionFromContainer(container) : null),
    mode,
    container: mode === "manual" ? container : {
      ...container, ...primaryContainerFields(fleet.fleet), singleContainer: fleet.fleetMaxTotal === 1,
    },
  };
}

function snapshotResult(snapshot: Partial<WorkspaceSnapshot>, fallback: ContainerFormState) {
  return {
    result: snapshot.result ? structuredClone(snapshot.result) : null,
    lastAuto: snapshot.lastAuto ? structuredClone(snapshot.lastAuto) : null,
    calcState: typeof snapshot.calcState === "string" ? snapshot.calcState : "",
    resultSourceSignature: snapshot.result ? snapshot.resultSourceSignature ?? containerSourceSignature(snapshotContainerSource(snapshot, fallback)) : null,
  };
}

function applySnapshotToStore(snapshot: Partial<WorkspaceSnapshot>, includeResult: boolean): void {
  restoringGuard = true;
  try {
    withInternalWrite(() => {
      const current = useAppStore.getState();
      const goods = Array.isArray(snapshot.goods) ? structuredClone(snapshot.goods) : current.goods;
      const selectedGoodId =
        snapshot.selectedGoodId !== undefined && goods.some((g) => g.id === snapshot.selectedGoodId)
          ? snapshot.selectedGoodId
          : goods[0]?.id ?? null;

      useAppStore.setState({
        unit: snapshot.unit === "cm" ? "cm" : "mm",
        ...structuredClone(snapshotContainerSource(snapshot, current.container)),
        goods,
        goodsSeq: Number.isFinite(snapshot.goodsSeq) ? Math.max(snapshot.goodsSeq!, ...goods.map((g) => g.id), 0) : Math.max(...goods.map((g) => g.id), 0),
        manual: Array.isArray(snapshot.manual) ? structuredClone(snapshot.manual) : current.manual,
        manualSeq: Number.isFinite(snapshot.manualSeq) ? snapshot.manualSeq! : current.manualSeq,
        planIdx: Number.isFinite(snapshot.planIdx) ? snapshot.planIdx! : 0,
        activeContainer: Number.isSafeInteger(snapshot.activeContainer) && snapshot.activeContainer! >= 0 &&
          (!includeResult || snapshot.result?.containers[snapshot.activeContainer!]) ? snapshot.activeContainer! : 0,
        selectedGoodId,
        detailCollapsed: Boolean(snapshot.detailCollapsed),
        shade: snapshot.shade ?? true,
        hudCollapsed: Boolean(snapshot.hudCollapsed),
        selection: null,
        focus: null,
        skuFocus: null,
        ...(includeResult ? snapshotResult(snapshot, current.container) : {}),
      });
    });
    recomputeTheoryNow();
  } finally {
    // Release guard on next microtask so synchronous Zustand subscribers ignore this restore
    queueMicrotask(() => {
      restoringGuard = false;
    });
  }
}

export function applyRemoteWorkspaceSync(snapshot: WorkspaceSnapshot | undefined, uiCommands: WorkbenchCommand[] = []): void {
  withPersistenceMuted(() => {
    if (snapshot) {
      const previous = useAppStore.getState();
      const focus = uiCommands.some(({ type }) => type === "open_panel") && previous.activeContainer === snapshot.activeContainer
        ? previous.skuFocus : null;
      latestRemoteRevision = Math.max(latestRemoteRevision, snapshot.updatedAt);
      restoredDraftFlag = true;
      cancelPendingWorkspaceFlush();
      cancelAutoCompute();
      applySnapshotToStore(snapshot, true);
      syncAllPalletGoods();
      if (focus && snapshot.goods.some(({ id }) => id === focus.goodId)) useAppStore.getState().focusSkuInContainer(focus.containerIdx, focus.goodId);
    }
    const state = useAppStore.getState();
    for (const command of uiCommands) {
      switch (command.type) {
        case "select_container":
          state.setActiveContainer(command.index);
          if (state.isMobile) state.setMobilePanel("preview");
          break;
        case "focus_sku":
          state.focusSkuInContainer(command.index, command.goodId);
          useLayoutStore.setState({ dockCollapsed: false, dockTab: "detail" });
          if (state.isMobile) state.setMobilePanel("result");
          break;
        case "open_panel":
          useLayoutStore.setState({
            ...(command.leftCollapsed !== undefined ? { leftCollapsed: command.leftCollapsed } : {}),
            ...(command.dockCollapsed !== undefined || command.dockTab ? { dockCollapsed: command.dockCollapsed ?? false } : {}),
            ...(command.dockTab ? { dockTab: command.dockTab } : {}),
          });
          if (state.isMobile && (command.dockTab || command.dockCollapsed === false) && command.dockCollapsed !== true) state.setMobilePanel("result");
          else if (state.isMobile && command.leftCollapsed === false) state.setMobilePanel("setup");
          break;
        case "show_result": {
          const hasPlacement = Boolean(state.result?.containers.length);
          useLayoutStore.setState({ dockCollapsed: false, dockTab: hasPlacement ? "detail" : "unplaced" });
          if (state.isMobile) state.setMobilePanel(hasPlacement ? "preview" : "result");
          break;
        }
        case "refresh_history": void loadHistoryList(); break;
      }
    }
    if (snapshot) {
      const saved = { ...buildWorkspaceSnapshot(), updatedAt: snapshot.updatedAt };
      saveDraftToLocalStorage(saved);
      void idbPutWorkspace(saved);
      useHistoryStore.getState().setLastSavedAt(saved.updatedAt);
    }
  });
}

function toSummary(entry: StoredHistoryEntry): HistorySummary {
  return {
    id: entry.id,
    title: entry.title,
    pinned: entry.pinned,
    mode: entry.mode,
    containerName: entry.containerName,
    skuCount: entry.skuCount,
    boxCount: entry.boxCount,
    containerCount: entry.containerCount,
    fillRate: entry.fillRate,
    totalWeightKg: entry.totalWeightKg,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
  };
}

// ---------------------------------------------------------------------------
// Public History & Sync Operations
// ---------------------------------------------------------------------------

async function pushWorkspaceToServer(snapshot: WorkspaceSnapshot): Promise<boolean> {
  try {
    const res = await fetch("/api/workspace", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        clientId: getClientId(),
        updatedAt: snapshot.updatedAt,
        payload: snapshot,
      }),
    });
    if (res.ok) {
      const { updatedAt } = await res.json() as { updatedAt?: number };
      if (updatedAt === snapshot.updatedAt) acknowledgedLocalRevision = Math.max(acknowledgedLocalRevision, snapshot.updatedAt);
      useHistoryStore.getState().setStorageMode("dual");
      if (snapshot.updatedAt >= latestRemoteRevision) useHistoryStore.getState().setLastSavedAt(snapshot.updatedAt);
      return updatedAt === snapshot.updatedAt;
    }
    if (res.status === 503) {
      useHistoryStore.getState().setStorageMode("local");
    }
    return false;
  } catch {
    useHistoryStore.getState().setStorageMode("local");
    return false;
  }
}

export async function flushWorkspaceNow(beacon = false): Promise<void> {
  const snapshot = buildWorkspaceSnapshot();
  saveDraftToLocalStorage(snapshot);
  if (beacon && typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
    try {
      const payload = JSON.stringify({
        clientId: getClientId(),
        updatedAt: snapshot.updatedAt,
        payload: snapshot,
      });
      if (payload.length < 60_000) {
        navigator.sendBeacon("/api/workspace", new Blob([payload], { type: "application/json" }));
      } else {
        void fetch("/api/workspace", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: payload,
          keepalive: true,
        }).catch(() => {});
      }
    } catch {
      // ignore unload error
    }
    void idbPutWorkspace(snapshot);
    return;
  }
  await idbPutWorkspace(snapshot);
  useHistoryStore.getState().setLastSavedAt(snapshot.updatedAt);
  await pushWorkspaceToServer(snapshot);
}

export async function loadHistoryList(): Promise<void> {
  const hStore = useHistoryStore.getState();
  hStore.setLoading(true);
  try {
    const localEntries = await idbListHistory();
    const localMap = new Map<string, HistorySummary>(localEntries.map((e) => [e.id, toSummary(e)]));
    if (localMap.size > 0) {
      hStore.setItems([...localMap.values()]);
    }

    try {
      const res = await fetch(`/api/history?clientId=${encodeURIComponent(getClientId())}&limit=80`, {
        cache: "no-store",
      });
      if (res.ok) {
        const data = (await res.json()) as { items?: HistorySummary[] };
        const serverItems = Array.isArray(data.items) ? data.items : [];
        const merged = new Map<string, HistorySummary>(localMap);
        for (const item of serverItems) {
          merged.set(item.id, item);
        }
        hStore.setItems([...merged.values()]);
        hStore.setStorageMode("dual");
      } else {
        hStore.setStorageMode("local");
      }
    } catch {
      hStore.setStorageMode("local");
    }
  } finally {
    hStore.setLoading(false);
  }
}

export async function saveCurrentToHistory(customTitle?: string): Promise<HistorySummary> {
  const now = Date.now();
  const snapshot = buildWorkspaceSnapshot(now);
  const meta = summarizeSnapshot(snapshot, customTitle);
  const id =
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `hist-${now}-${Math.random().toString(36).slice(2, 8)}`;

  const entry: StoredHistoryEntry = {
    id,
    ...meta,
    pinned: false,
    createdAt: now,
    updatedAt: now,
    payload: snapshot,
  };

  useHistoryStore.getState().upsertItem(toSummary(entry));
  await idbPutHistory(entry);
  await idbTrimHistory();

  try {
    const res = await fetch("/api/history", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        clientId: getClientId(),
        ...entry,
      }),
    });
    if (res.ok) {
      useHistoryStore.getState().setStorageMode("dual");
    } else if (res.status === 503) {
      useHistoryStore.getState().setStorageMode("local");
    }
  } catch {
    useHistoryStore.getState().setStorageMode("local");
  }

  return toSummary(entry);
}

export async function restoreHistoryItem(id: string): Promise<boolean> {
  let snapshot: WorkspaceSnapshot | null = null;

  try {
    const res = await fetch(`/api/history/${encodeURIComponent(id)}?clientId=${encodeURIComponent(getClientId())}`, {
      cache: "no-store",
    });
    if (res.ok) {
      const data = (await res.json()) as { item?: StoredHistoryEntry };
      if (data.item?.payload) {
        snapshot = data.item.payload;
        void idbPutHistory(data.item);
      }
    }
  } catch {
    // fallback to IndexedDB
  }

  if (!snapshot) {
    const local = await idbGetHistory(id);
    snapshot = local?.payload ?? null;
  }

  if (!snapshot) return false;

  const refreshed: WorkspaceSnapshot = { ...snapshot, updatedAt: Date.now() };
  applySnapshotToStore(refreshed, true);
  const migrated = buildWorkspaceSnapshot(refreshed.updatedAt);
  saveDraftToLocalStorage(migrated);
  void idbPutWorkspace(migrated);
  void pushWorkspaceToServer(migrated);
  return true;
}

export async function renameHistoryItem(id: string, title: string): Promise<void> {
  const cleaned = title.trim().slice(0, 120);
  if (!cleaned) return;
  const hStore = useHistoryStore.getState();
  const existing = hStore.items.find((x) => x.id === id);
  if (existing) {
    hStore.upsertItem({ ...existing, title: cleaned, updatedAt: Date.now() });
  }
  const local = await idbGetHistory(id);
  if (local) {
    await idbPutHistory({ ...local, title: cleaned, updatedAt: Date.now() });
  }
  try {
    await fetch(`/api/history/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientId: getClientId(), title: cleaned }),
    });
  } catch {
    // local already updated
  }
}

export async function togglePinHistoryItem(id: string): Promise<void> {
  const hStore = useHistoryStore.getState();
  const existing = hStore.items.find((x) => x.id === id);
  if (!existing) return;
  const nextPinned = !existing.pinned;
  hStore.upsertItem({ ...existing, pinned: nextPinned, updatedAt: Date.now() });

  const local = await idbGetHistory(id);
  if (local) {
    await idbPutHistory({ ...local, pinned: nextPinned, updatedAt: Date.now() });
  }
  try {
    await fetch(`/api/history/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientId: getClientId(), pinned: nextPinned }),
    });
  } catch {
    // local already updated
  }
}

export async function removeHistoryItem(id: string): Promise<void> {
  useHistoryStore.getState().removeItem(id);
  await idbDeleteHistory(id);
  try {
    await fetch(`/api/history/${encodeURIComponent(id)}?clientId=${encodeURIComponent(getClientId())}`, {
      method: "DELETE",
    });
  } catch {
    // local already deleted
  }
}

export async function clearHistoryItems(): Promise<void> {
  useHistoryStore.getState().clearUnpinned();
  await idbClearUnpinned();
  try {
    await fetch(`/api/history?clientId=${encodeURIComponent(getClientId())}`, {
      method: "DELETE",
    });
  } catch {
    // local already cleared
  }
}

// ---------------------------------------------------------------------------
// React Hook: Mount once in ContainerLoaderApp
// ---------------------------------------------------------------------------

export function useWorkspacePersistence(): void {
  // 1. Synchronous pre-paint restore of draft from localStorage so F5 never flashes or triggers default seed overwrite
  useLayoutEffect(() => {
    const draft = readDraftFromLocalStorage();
    if (draft) {
      restoredDraftFlag = true;
      applySnapshotToStore(draft, false);
      useHistoryStore.getState().setLastSavedAt(draft.updatedAt);
    }
  }, []);

  // 2. Async restore of heavy 3D result from IndexedDB + SQLite reconciliation + live subscription
  useEffect(() => {
    let active = true;
    const localDraftTs = readDraftFromLocalStorage()?.updatedAt ?? 0;

    (async () => {
      // Restore full snapshot (including PackingResult) from IndexedDB
      const idbSnap = await idbGetWorkspace();
      if (active && idbSnap && !userMutatedSinceBoot && !latestRemoteRevision) {
        if (idbSnap.updatedAt >= localDraftTs) {
          restoredDraftFlag = true;
          applySnapshotToStore(idbSnap, true);
          useHistoryStore.getState().setLastSavedAt(idbSnap.updatedAt);
        } else if (idbSnap.result) {
          // Local draft had a tiny edit after last IDB flush: keep newer draft, restore cached result
          restoringGuard = true;
          try {
            const current = useAppStore.getState();
            useAppStore.setState({ ...snapshotResult(idbSnap, current.container),
              activeContainer: idbSnap.result.containers[current.activeContainer] ? current.activeContainer : 0 });
          } finally {
            queueMicrotask(() => {
              restoringGuard = false;
            });
          }
        }
      }

      const bestLocalTs = Math.max(localDraftTs, idbSnap?.updatedAt ?? 0);

      // Reconcile with Next.js SQLite server session
      try {
        const res = await fetch(`/api/workspace?clientId=${encodeURIComponent(getClientId())}`, {
          cache: "no-store",
        });
        if (res.ok && active) {
          const data = (await res.json()) as { session?: { updatedAt: number; payload?: WorkspaceSnapshot } | null };
          useHistoryStore.getState().setStorageMode("dual");
          const serverSnap = data.session?.payload;
          if (serverSnap && serverSnap.v === 1 && !userMutatedSinceBoot && data.session!.updatedAt > latestRemoteRevision) {
            if (data.session!.updatedAt > bestLocalTs) {
              restoredDraftFlag = true;
              applySnapshotToStore(serverSnap, true);
              saveDraftToLocalStorage(serverSnap);
              void idbPutWorkspace(serverSnap);
              useHistoryStore.getState().setLastSavedAt(data.session!.updatedAt);
            } else if (!useAppStore.getState().result && serverSnap.result) {
              restoringGuard = true;
              try {
                const current = useAppStore.getState();
                useAppStore.setState({ ...snapshotResult(serverSnap, current.container),
                  activeContainer: serverSnap.result.containers[current.activeContainer] ? current.activeContainer : 0 });
              } finally {
                queueMicrotask(() => {
                  restoringGuard = false;
                });
              }
              void idbPutWorkspace(buildWorkspaceSnapshot(data.session!.updatedAt));
            }
          }
        } else if (active) {
          useHistoryStore.getState().setStorageMode("local");
        }
      } catch {
        if (active) useHistoryStore.getState().setStorageMode("local");
      }

      if (active) {
        void loadHistoryList();
      }
    })();

    let draftTimer: number | null = null;
    let idbTimer: number | null = null;
    let serverTimer: number | null = null;
    const clearPending = () => {
      if (draftTimer !== null) window.clearTimeout(draftTimer);
      if (idbTimer !== null) window.clearTimeout(idbTimer);
      if (serverTimer !== null) window.clearTimeout(serverTimer);
      draftTimer = idbTimer = serverTimer = null;
    };
    cancelPendingWorkspaceFlush = clearPending;

    const unsubscribe = useAppStore.subscribe((state, prev) => {
      if (restoringGuard) return;

      const draftChanged =
        state.unit !== prev.unit ||
        state.container !== prev.container ||
        state.fleetEnabled !== prev.fleetEnabled ||
        state.fleet !== prev.fleet ||
        state.inactiveFleet !== prev.inactiveFleet ||
        state.manualSource !== prev.manualSource ||
        state.fleetMaxTotal !== prev.fleetMaxTotal ||
        state.goods !== prev.goods ||
        state.mode !== prev.mode ||
        state.manual !== prev.manual ||
        state.planIdx !== prev.planIdx ||
        state.activeContainer !== prev.activeContainer ||
        state.selectedGoodId !== prev.selectedGoodId ||
        state.detailCollapsed !== prev.detailCollapsed ||
        state.shade !== prev.shade ||
        state.hudCollapsed !== prev.hudCollapsed;

      const resultChanged = state.result !== prev.result || state.lastAuto !== prev.lastAuto ||
        state.resultSourceSignature !== prev.resultSourceSignature;

      if (!draftChanged && !resultChanged) return;
      userMutatedSinceBoot = true;

      if (draftTimer !== null) window.clearTimeout(draftTimer);
      draftTimer = window.setTimeout(() => {
        const draft = buildWorkspaceDraft();
        saveDraftToLocalStorage(draft);
        useHistoryStore.getState().setLastSavedAt(draft.updatedAt);
      }, 220);

      if (idbTimer !== null) window.clearTimeout(idbTimer);
      idbTimer = window.setTimeout(() => {
        void idbPutWorkspace(buildWorkspaceSnapshot());
      }, 450);

      if (serverTimer !== null) window.clearTimeout(serverTimer);
      serverTimer = window.setTimeout(() => {
        void pushWorkspaceToServer(buildWorkspaceSnapshot());
      }, 1100);

      // Auto-record history whenever a new calculation result lands (defer 1 microtask so detailCollapsed & calcState settle)
      if (state.result && state.result !== prev.result && !state.computing) {
        const sig = `${state.mode}|${state.container.ctype}|${state.goods.length}|${state.result.containers.length}|${state.result.containers.reduce((acc, c) => acc + c.items.length, 0)}|${state.planIdx}`;
        const now = Date.now();
        // Two fleet runs can place the same number of items using entirely different stock.
        if (state.result.fleetPlan || sig !== lastAutoHistorySig || now - lastAutoHistoryAt > 3000) {
          lastAutoHistorySig = state.result.fleetPlan ? "" : sig;
          lastAutoHistoryAt = now;
          queueMicrotask(() => {
            void flushWorkspaceNow(false);
            void saveCurrentToHistory();
          });
        }
      }
    });

    const onPageHide = () => {
      if (!userMutatedSinceBoot) return;
      void flushWorkspaceNow(true);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden" && userMutatedSinceBoot) {
        void flushWorkspaceNow(true);
      }
    };

    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      active = false;
      unsubscribe();
      clearPending();
      cancelPendingWorkspaceFlush = () => {};
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);
}
