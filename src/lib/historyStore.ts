"use client";

import { create } from "zustand";
import type { HistorySummary } from "@/lib/server/historyDb";

export type StorageMode = "checking" | "dual" | "local";

interface HistoryState {
  items: HistorySummary[];
  loading: boolean;
  storageMode: StorageMode;
  lastSavedAt: number | null;
  setItems: (items: HistorySummary[]) => void;
  upsertItem: (item: HistorySummary) => void;
  removeItem: (id: string) => void;
  clearUnpinned: () => void;
  setLoading: (loading: boolean) => void;
  setStorageMode: (mode: StorageMode) => void;
  setLastSavedAt: (ts: number | null) => void;
}

function sortHistory(items: HistorySummary[]): HistorySummary[] {
  return [...items].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.createdAt - a.createdAt;
  });
}

export const useHistoryStore = create<HistoryState>((set) => ({
  items: [],
  loading: false,
  storageMode: "checking",
  lastSavedAt: null,
  setItems: (items) => set({ items: sortHistory(items) }),
  upsertItem: (item) =>
    set((s) => {
      const rest = s.items.filter((x) => x.id !== item.id);
      return { items: sortHistory([item, ...rest]) };
    }),
  removeItem: (id) => set((s) => ({ items: s.items.filter((x) => x.id !== id) })),
  clearUnpinned: () => set((s) => ({ items: s.items.filter((x) => x.pinned) })),
  setLoading: (loading) => set({ loading }),
  setStorageMode: (storageMode) => set({ storageMode }),
  setLastSavedAt: (lastSavedAt) => set({ lastSavedAt }),
}));
