"use client";

import { useEffect, useLayoutEffect } from "react";
import type { HistorySummary } from "@/lib/server/historyDb";
import { useAppStore, type ContainerFormState, type FleetConfig } from "./store";
import { useHistoryStore } from "./historyStore";
import { summarizeSnapshot } from "./workspaceSummary";
import { recomputeTheoryNow, syncAllPalletGoods, withInternalWrite } from "./goodsReducer";
import { cancelAutoCompute } from "./compute";
import { useLayoutStore } from "./layoutStore";
import { cancelManualCompute, hideManualValidation, syncManualValidationSnapshot } from "./manual";
import { isViewSelection, type WorkbenchCommand } from "./mcp/events";
import { isWorkspaceSnapshot, reconcileSnapshotSequences } from "./mcp/snapshot";
import type { Goods, ManualBox, PackingResult, Unit } from "./packing/types";
import { manualPlanSignature, type ManualValidation } from "./packing/manual";
import { fleetOptionFromContainer, primaryContainerFields, restoreFleetConfig } from "./fleetConfig";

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
  manualValidation?: ManualValidation | null;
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
  resultInputSignature?: string | null;
  lastAuto: PackingResult | null;
  calcState: string;
}

interface StoredHistoryEntry extends HistorySummary {
  payload: WorkspaceSnapshot;
  synced?: boolean;
}

let restoredDraftFlag = false;
let restoringGuard = false;
let hasDirtyLocalDraft = false;
let latestLocalDraftRevision = 0;
let lastAutoHistorySig = "";
let lastAutoHistoryAt = 0;
let latestRemoteRevision = 0;
let latestHydratedRevision = 0;
let lastConfirmedServerRevision = 0;
let pendingServerReconciliation = 0;
let hasFullSnapshot = false;
let hasHydratedFromServer = false;
let pendingPresentation: WorkbenchCommand[] = [];
let acknowledgedLocalRevision = 0;
let cancelPendingWorkspaceFlush = () => {};
let scheduleWorkspaceFlush = () => {};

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
  const manualValidation = s.manualValidation && s.manualValidation.signature !== manualPlanSignature(s) ? null : s.manualValidation;
  return {
    v: 1,
    updatedAt: Math.max(updatedAt, latestLocalDraftRevision, lastConfirmedServerRevision + 1),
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
    manualValidation,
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
    resultInputSignature: s.resultInputSignature,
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
  const container = { ...fallback, topGap: 0, strictStackLayers: false, keepSkuTogether: false, strictGroups: false,
    ...snapshot.container, groupOrder: snapshot.container?.groupOrder, loadPlan: snapshot.container?.loadPlan };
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

function snapshotResult(snapshot: Partial<WorkspaceSnapshot>) {
  return {
    result: snapshot.result ? structuredClone(snapshot.result) : null,
    lastAuto: snapshot.lastAuto ? structuredClone(snapshot.lastAuto) : null,
    calcState: typeof snapshot.calcState === "string" ? snapshot.calcState : "",
    resultSourceSignature: snapshot.result ? snapshot.resultSourceSignature ?? null : null,
    resultInputSignature: snapshot.result ? snapshot.resultInputSignature : null,
  };
}

function applySnapshotToStore(snapshot: Partial<WorkspaceSnapshot>, includeResult: boolean): void {
  restoringGuard = true;
  try {
    withInternalWrite(() => {
      const current = useAppStore.getState();
      const goods = Array.isArray(snapshot.goods) ? structuredClone(snapshot.goods) : current.goods;
      const selectedGoodId =
        snapshot.selectedGoodId === null || goods.some((g) => g.id === snapshot.selectedGoodId)
          ? snapshot.selectedGoodId
          : goods[0]?.id ?? null;
      const source = structuredClone(snapshotContainerSource(snapshot, current.container));
      const manual = Array.isArray(snapshot.manual) ? structuredClone(snapshot.manual) : current.manual;
      const validation = snapshot.manualValidation;
      const manualValidation = validation && validation.signature !== manualPlanSignature({ ...source, goods, manual }) ? null : validation;

      useAppStore.setState({
        unit: snapshot.unit === "cm" ? "cm" : "mm",
        ...source,
        goods,
        goodsSeq: Number.isFinite(snapshot.goodsSeq) ? Math.max(snapshot.goodsSeq!, ...goods.map((g) => g.id), 0) : Math.max(...goods.map((g) => g.id), 0),
        manual,
        manualSeq: Math.max(Number.isFinite(snapshot.manualSeq) ? snapshot.manualSeq! : current.manualSeq, ...manual.map(({ key }) => key), 0),
        manualValidation,
        manualErrorKeys: manualValidation?.errorKeys ?? [],
        planIdx: Number.isFinite(snapshot.planIdx) ? snapshot.planIdx! : 0,
        activeContainer: Number.isSafeInteger(snapshot.activeContainer) && snapshot.activeContainer! >= 0 &&
          (!includeResult || snapshot.result?.containers[snapshot.activeContainer!]) ? snapshot.activeContainer! : 0,
        selectedGoodId,
        detailCollapsed: Boolean(snapshot.detailCollapsed),
        shade: snapshot.shade ?? true,
        hudCollapsed: Boolean(snapshot.hudCollapsed),
        selection: null,
        slipSheetDraft: null,
        focus: null,
        skuFocus: null,
        ...(includeResult && (snapshot.result?.containers.length ?? 0) <= 1 ? { viewScope: "single" } : {}),
        ...(includeResult ? snapshotResult(snapshot) : {}),
      });
      if (manualValidation) syncManualValidationSnapshot(manualValidation.errors, manualValidation.okCount);
      else hideManualValidation();
    });
    recomputeTheoryNow();
  } finally {
    // Release guard on next microtask so synchronous Zustand subscribers ignore this restore
    queueMicrotask(() => {
      restoringGuard = false;
    });
  }
}

export function applyRemoteWorkspaceSync(snapshot: WorkspaceSnapshot | undefined, uiCommands: WorkbenchCommand[] = [], restoreSnapshot = false): void {
  withPersistenceMuted(() => {
    const viewOnly = !restoreSnapshot && isViewSelection(uiCommands);
    if (snapshot) {
      latestRemoteRevision = Math.max(latestRemoteRevision, snapshot.updatedAt);
      lastConfirmedServerRevision = Math.max(lastConfirmedServerRevision, snapshot.updatedAt);
    }
    if (viewOnly && !hasHydratedFromServer) pendingPresentation.push(...uiCommands);
    if (snapshot && !viewOnly) {
      restoredDraftFlag = true;
      hasFullSnapshot = hasHydratedFromServer = true;
      latestHydratedRevision = Math.max(latestHydratedRevision, snapshot.updatedAt);
      if (snapshot.updatedAt >= pendingServerReconciliation) pendingServerReconciliation = 0;
      pendingPresentation = [];
      // A full remote replacement explicitly supersedes the previous local draft.
      latestLocalDraftRevision++;
      hasDirtyLocalDraft = false;
      cancelPendingWorkspaceFlush();
      cancelAutoCompute();
      cancelManualCompute();
      applySnapshotToStore(snapshot, true);
      syncAllPalletGoods();
    }
    const state = useAppStore.getState();
    for (const command of uiCommands) {
      switch (command.type) {
        case "select_container":
          if (command.index !== undefined) {
            if (!hasHydratedFromServer && !state.result) useAppStore.setState({ activeContainer: command.index });
            else state.setActiveContainer(command.index);
          }
          if (command.viewScope) state.setViewScope(command.viewScope);
          if (state.isMobile) state.setMobilePanel("preview");
          break;
        case "focus_sku":
          if (state.result && state.goods.some(({ id }) => id === command.goodId)) state.focusSkuInContainer(command.index, command.goodId);
          else if (!hasHydratedFromServer) useAppStore.setState({ activeContainer: command.index, selectedGoodId: command.goodId });
          useLayoutStore.setState({ dockCollapsed: false, dockTab: "detail" });
          if (state.isMobile) state.setMobilePanel("result");
          break;
        case "workspace_settings": {
          const { unit, shade, hudCollapsed, detailCollapsed, selectedGoodId } = command.patch;
          useAppStore.setState({ ...(unit !== undefined ? { unit } : {}), ...(shade !== undefined ? { shade } : {}),
            ...(hudCollapsed !== undefined ? { hudCollapsed } : {}), ...(detailCollapsed !== undefined ? { detailCollapsed } : {}) });
          if (selectedGoodId !== undefined) state.setSelectedGoodId(selectedGoodId);
          break;
        }
        case "open_panel": {
          const { dockMax, dockH, dockRestoreH } = useLayoutStore.getState();
          const dockCollapsed = command.dockMaximized === true ? false : command.dockCollapsed ?? (command.dockTab ? false : undefined);
          useLayoutStore.setState({
            ...(command.leftCollapsed !== undefined ? { leftCollapsed: command.leftCollapsed } : {}),
            ...(dockCollapsed !== undefined ? { dockCollapsed } : {}),
            ...(command.dockTab ? { dockTab: command.dockTab } : {}),
            ...(!state.isMobile && command.dockMaximized === true && !dockMax ? { dockMax: true, dockRestoreH: dockH } : {}),
            ...(!state.isMobile && command.dockMaximized === false && dockMax ? { dockMax: false, dockH: dockRestoreH, dockRestoreH: null } : {}),
          });
          if (state.isMobile && dockCollapsed === false) state.setMobilePanel("result");
          else if (state.isMobile && (command.leftCollapsed === false || command.manualTab)) state.setMobilePanel("setup");
          break;
        }
        case "manual_validation":
          if (!snapshot) {
            state.setManualErrorKeys(command.errorKeys);
            syncManualValidationSnapshot(command.errors, command.okCount);
          }
          break;
        case "clear_manual_validation":
          state.setManualErrorKeys([]);
          hideManualValidation();
          break;
        case "show_result": {
          const hasPlacement = Boolean(state.result?.containers.length);
          useLayoutStore.setState({ dockCollapsed: false, dockTab: hasPlacement ? "detail" : "unplaced" });
          if (state.isMobile) state.setMobilePanel(hasPlacement && !state.result?.manual ? "preview" : "result");
          break;
        }
        case "refresh_history": queueHistoryRefresh(command); break;
      }
    }
    if (snapshot && viewOnly && hasDirtyLocalDraft) {
      // Include the merged presentation fields even if the earlier PUT was accepted.
      markLocalDraftDirty();
      scheduleWorkspaceFlush();
    }
    if (snapshot && !viewOnly) {
      const saved = { ...buildWorkspaceSnapshot(), updatedAt: snapshot.updatedAt };
      saveDraftToLocalStorage(saved);
      void idbPutWorkspace(saved);
      useHistoryStore.getState().setLastSavedAt(saved.updatedAt);
    }
  });
}

let historyRefresh = Promise.resolve();
let historyLoadVersion = 0;
function queueHistoryRefresh(command: Extract<WorkbenchCommand, { type: "refresh_history" }>): void {
  historyLoadVersion++;
  historyRefresh = historyRefresh.catch(() => {}).then(async () => {
    if (command.deletedId) await idbDeleteHistory(command.deletedId);
    for (const id of command.deletedIds ?? []) await idbDeleteHistory(id);
    if (command.updated) {
      const local = await idbGetHistory(command.updated.id);
      if (local) await idbPutHistory({ ...local, ...command.updated });
    }
    await loadHistoryList();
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

function markLocalDraftDirty(): void {
  hasDirtyLocalDraft = true;
  latestLocalDraftRevision = Math.max(Date.now(), latestLocalDraftRevision + 1, lastConfirmedServerRevision + 1);
}

type WorkspaceSaveAck = {
  updatedAt?: number;
  accepted?: boolean;
  sourceTool?: string | null;
  modeChanged?: boolean;
  dataRevision?: number;
  display?: Partial<Pick<WorkspaceDraft, "unit" | "shade" | "hudCollapsed" | "detailCollapsed">>;
};

async function reconcileServerWorkspace(clientId: string): Promise<void> {
  const current = await fetch(`/api/workspace?clientId=${encodeURIComponent(clientId)}`, { cache: "no-store" });
  if (!current.ok || !pendingServerReconciliation) return;
  const { session } = await current.json() as { session?: { updatedAt: number; payload?: WorkspaceSnapshot } | null };
  if (pendingServerReconciliation && session && session.updatedAt >= lastConfirmedServerRevision && isWorkspaceSnapshot(session.payload)) {
    applyRemoteWorkspaceSync({ ...session.payload, updatedAt: session.updatedAt });
  }
}

async function pushWorkspaceToServer(snapshot: WorkspaceSnapshot, draftRevision: number): Promise<void> {
  if (draftRevision !== latestLocalDraftRevision || !hasDirtyLocalDraft) return;
  try {
    const clientId = getClientId();
    if (pendingServerReconciliation) {
      await reconcileServerWorkspace(clientId);
      return;
    }
    const res = await fetch("/api/workspace", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        clientId,
        updatedAt: snapshot.updatedAt,
        payload: snapshot,
        expectedUpdatedAt: lastConfirmedServerRevision,
      }),
    });
    if (res.ok) {
      const { updatedAt, accepted, sourceTool, modeChanged, dataRevision, display } = await res.json() as WorkspaceSaveAck;
      useHistoryStore.getState().setStorageMode("dual");
      if (accepted === true && updatedAt === snapshot.updatedAt) {
        lastConfirmedServerRevision = Math.max(lastConfirmedServerRevision, updatedAt);
        acknowledgedLocalRevision = Math.max(acknowledgedLocalRevision, updatedAt);
        latestHydratedRevision = Math.max(latestHydratedRevision, updatedAt);
        hasFullSnapshot = true;
        if (draftRevision === latestLocalDraftRevision && hasDirtyLocalDraft) {
          hasDirtyLocalDraft = false;
          useHistoryStore.getState().setLastSavedAt(updatedAt);
        }
      } else if (accepted === false && updatedAt !== undefined && Number.isSafeInteger(updatedAt)) {
        lastConfirmedServerRevision = Math.max(lastConfirmedServerRevision, updatedAt);
        const presentation = sourceTool === "select_container" || sourceTool === "focus_sku" ||
          (sourceTool === "set_workspace_settings" && modeChanged === false) || (sourceTool === "run_batch_operations" && display !== undefined);
        if (sourceTool === null || (presentation && (dataRevision ?? 0) <= latestHydratedRevision)) {
          const shouldMergeDisplay = updatedAt >= Math.max(latestRemoteRevision, acknowledgedLocalRevision);
          latestRemoteRevision = Math.max(latestRemoteRevision, updatedAt);
          if (shouldMergeDisplay && display) withPersistenceMuted(() => useAppStore.setState(display));
          if (hasDirtyLocalDraft) {
            cancelPendingWorkspaceFlush();
            markLocalDraftDirty();
            await flushWorkspaceNow();
          }
        } else if (updatedAt > latestHydratedRevision || (presentation && (dataRevision ?? 0) > latestHydratedRevision)) {
          pendingServerReconciliation = Math.max(pendingServerReconciliation, updatedAt);
          hasDirtyLocalDraft = false;
          cancelPendingWorkspaceFlush();
          // SSE normally applies the winning workspace. Reconcile directly if the feed missed it.
          await reconcileServerWorkspace(clientId);
        }
      }
      return;
    }
    if (res.status === 503) {
      useHistoryStore.getState().setStorageMode("local");
    }
  } catch {
    useHistoryStore.getState().setStorageMode("local");
  }
}

export async function flushWorkspaceNow(beacon = false): Promise<void> {
  const draftRevision = latestLocalDraftRevision;
  const snapshot = buildWorkspaceSnapshot();
  saveDraftToLocalStorage(snapshot);
  if (beacon && !pendingServerReconciliation && typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
    try {
      const payload = JSON.stringify({
        clientId: getClientId(),
        updatedAt: snapshot.updatedAt,
        payload: snapshot,
        expectedUpdatedAt: lastConfirmedServerRevision,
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
  await pushWorkspaceToServer(snapshot, draftRevision);
}

export async function loadHistoryList(): Promise<void> {
  const version = ++historyLoadVersion;
  const hStore = useHistoryStore.getState();
  hStore.setLoading(true);
  try {
    const localEntries = await idbListHistory();
    if (version !== historyLoadVersion) return;
    const localMap = new Map<string, HistorySummary>(localEntries.map((e) => [e.id, toSummary(e)]));
    hStore.setItems([...localMap.values()]);

    try {
      const res = await fetch(`/api/history?clientId=${encodeURIComponent(getClientId())}&limit=${MAX_LOCAL_HISTORY}&reconcile=1`, {
        cache: "no-store",
      });
      if (res.ok) {
        const data = (await res.json()) as { items?: HistorySummary[]; recordIds?: string[] };
        if (version !== historyLoadVersion) return;
        if (!Array.isArray(data.items)) return;
        const merged = new Map(data.items.map((item) => [item.id, item]));
        const serverIds = new Set(data.recordIds ?? merged.keys());
        for (const entry of localEntries) {
          if (version !== historyLoadVersion) return;
          const serverItem = merged.get(entry.id);
          if (serverItem) {
            await idbPutHistory({ ...entry, ...serverItem, synced: true });
          } else if (entry.synced === true && !serverIds.has(entry.id)) {
            await idbDeleteHistory(entry.id);
          } else {
            if (serverIds.has(entry.id) && entry.synced !== true) await idbPutHistory({ ...entry, synced: true });
            merged.set(entry.id, toSummary(entry));
          }
        }
        if (version !== historyLoadVersion) return;
        hStore.setItems([...merged.values()]);
        hStore.setStorageMode("dual");
      } else {
        hStore.setStorageMode("local");
      }
    } catch {
      hStore.setStorageMode("local");
    }
  } finally {
    if (version === historyLoadVersion) hStore.setLoading(false);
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
    synced: false,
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
      const cached = await idbGetHistory(id);
      if (cached) await idbPutHistory({ ...cached, synced: true });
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
  const local = await idbGetHistory(id);
  let snapshot = local?.synced === false ? local.payload : null;

  if (!snapshot) {
    try {
      const res = await fetch(`/api/history/${encodeURIComponent(id)}?clientId=${encodeURIComponent(getClientId())}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const data = (await res.json()) as { item?: StoredHistoryEntry };
        if (!isWorkspaceSnapshot(data.item?.payload)) return false;
        snapshot = data.item.payload;
        await idbPutHistory({ ...data.item, synced: true });
      } else if (res.status === 404 && local?.synced === true) {
        await idbDeleteHistory(id);
        useHistoryStore.getState().removeItem(id);
        return false;
      }
    } catch {
      // fallback to IndexedDB
    }
  }

  snapshot ??= local?.payload ?? null;
  if (!isWorkspaceSnapshot(snapshot)) return false;
  const refreshed = reconcileSnapshotSequences({ ...snapshot, updatedAt: Date.now() });
  applySnapshotToStore(refreshed, true);
  markLocalDraftDirty();
  void flushWorkspaceNow();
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
      if (active && idbSnap && !hasDirtyLocalDraft && !hasFullSnapshot) {
        if (idbSnap.updatedAt >= localDraftTs) {
          restoredDraftFlag = true;
          hasFullSnapshot = true;
          latestHydratedRevision = idbSnap.updatedAt;
          applySnapshotToStore(idbSnap, true);
          useHistoryStore.getState().setLastSavedAt(idbSnap.updatedAt);
        } else if (idbSnap.result) {
          // Local draft had a tiny edit after last IDB flush: keep newer draft, restore cached result
          restoringGuard = true;
          try {
            const current = useAppStore.getState();
            useAppStore.setState({ ...snapshotResult(idbSnap),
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
          if (!active) return;
          useHistoryStore.getState().setStorageMode("dual");
          const session = data.session;
          if (session && Number.isSafeInteger(session.updatedAt)) {
            lastConfirmedServerRevision = Math.max(lastConfirmedServerRevision, session.updatedAt);
          }
          const serverSnap = session?.payload;
          if (session && serverSnap?.v === 1 && !hasDirtyLocalDraft &&
              (!hasFullSnapshot || session.updatedAt > latestHydratedRevision ||
                (!hasHydratedFromServer && session.updatedAt === latestHydratedRevision))) {
            if (session.updatedAt >= bestLocalTs) {
              restoredDraftFlag = true;
              hasFullSnapshot = hasHydratedFromServer = true;
              latestHydratedRevision = session.updatedAt;
              applySnapshotToStore(serverSnap, true);
              if (session.updatedAt <= latestRemoteRevision) applyRemoteWorkspaceSync(undefined, pendingPresentation);
              pendingPresentation = [];
              const saved = { ...buildWorkspaceSnapshot(), updatedAt: Math.max(session.updatedAt, latestRemoteRevision) };
              saveDraftToLocalStorage(saved);
              void idbPutWorkspace(saved);
              useHistoryStore.getState().setLastSavedAt(saved.updatedAt);
            } else if (!useAppStore.getState().result && serverSnap.result) {
              restoringGuard = true;
              try {
                const current = useAppStore.getState();
                useAppStore.setState({ ...snapshotResult(serverSnap),
                  activeContainer: serverSnap.result.containers[current.activeContainer] ? current.activeContainer : 0 });
              } finally {
                queueMicrotask(() => {
                  restoringGuard = false;
                });
              }
              void idbPutWorkspace(buildWorkspaceSnapshot(session.updatedAt));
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
    scheduleWorkspaceFlush = () => {
      clearPending();
      draftTimer = window.setTimeout(() => {
        const draft = buildWorkspaceDraft();
        saveDraftToLocalStorage(draft);
        useHistoryStore.getState().setLastSavedAt(draft.updatedAt);
      }, 220);
      idbTimer = window.setTimeout(() => {
        void idbPutWorkspace(buildWorkspaceSnapshot());
      }, 450);
      serverTimer = window.setTimeout(() => {
        if (hasDirtyLocalDraft) void flushWorkspaceNow();
      }, 1100);
    };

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

      const resultChanged = state.result !== prev.result || state.lastAuto !== prev.lastAuto || state.manualValidation !== prev.manualValidation ||
        state.resultSourceSignature !== prev.resultSourceSignature || state.resultInputSignature !== prev.resultInputSignature;

      if (!draftChanged && !resultChanged) return;
      markLocalDraftDirty();
      scheduleWorkspaceFlush();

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
      if (!hasDirtyLocalDraft) return;
      void flushWorkspaceNow(true);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden" && hasDirtyLocalDraft) {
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
      scheduleWorkspaceFlush = () => {};
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);
}
