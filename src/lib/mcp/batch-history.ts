import "server-only";

import { clearUnpinnedHistory, createHistoryRecord, deleteHistoryRecord, getHistoryRecord, HISTORY_RETENTION_MESSAGE,
  listAllHistorySummaries, MAX_HISTORY_PER_CLIENT, patchHistorySummary, PINNED_HISTORY_LIMIT_MESSAGE, prepareHistoryRecord,
  updateHistoryRecord, type CreateHistoryInput, type HistoryPatch } from "@/lib/server/historyDb";

export function historyOperations(clientId: string) {
  return {
    create: (input: Omit<CreateHistoryInput, "clientId">) => createHistoryRecord({ ...input, clientId }),
    update: (id: string, patch: HistoryPatch) => updateHistoryRecord(clientId, id, patch),
    remove: (id: string) => deleteHistoryRecord(clientId, id),
    clear: () => clearUnpinnedHistory(clientId),
    get: (id: string) => getHistoryRecord(clientId, id),
  };
}

export function stageHistory(clientId: string): ReturnType<typeof historyOperations> & { commit: () => void } {
  const baseline = listAllHistorySummaries(clientId);
  const entries = new Map(baseline.map((item) => [item.id, item]));
  const writes: Array<() => unknown> = [];
  const created = new Map<string, unknown>();

  return {
    create(input) {
      const prepared = prepareHistoryRecord({ ...input, clientId });
      const existing = entries.get(prepared.id);
      const item = existing ? { ...prepared, createdAt: existing.createdAt } : prepared;
      if (!existing && !item.pinned && [...entries.values()].filter(({ pinned }) => pinned).length >= MAX_HISTORY_PER_CLIENT) {
        throw new Error(PINNED_HISTORY_LIMIT_MESSAGE);
      }
      const candidates = new Map(entries).set(item.id, item);
      const ordered = [...candidates.values()].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt - a.createdAt);
      const removed = ordered.slice(MAX_HISTORY_PER_CLIENT).filter(({ pinned }) => !pinned);
      if (removed.some(({ id }) => id === item.id)) throw new Error(HISTORY_RETENTION_MESSAGE);
      entries.set(item.id, item);
      created.set(item.id, input.payload);
      for (const entry of removed) entries.delete(entry.id);
      writes.push(() => createHistoryRecord({ ...input, clientId, id: item.id, createdAt: prepared.createdAt }));
      return item;
    },
    update(id, patch) {
      const existing = entries.get(id);
      if (!existing) return null;
      const item = patchHistorySummary(existing, patch, Date.now());
      entries.set(id, item);
      writes.push(() => updateHistoryRecord(clientId, id, patch, item.updatedAt));
      return item;
    },
    remove(id) {
      if (!entries.delete(id)) return false;
      writes.push(() => deleteHistoryRecord(clientId, id));
      return true;
    },
    clear() {
      const ids = [...entries.values()].filter((item) => !item.pinned).map(({ id }) => id);
      for (const id of ids) entries.delete(id);
      writes.push(() => clearUnpinnedHistory(clientId));
      return ids;
    },
    get(id) {
      const item = entries.get(id);
      if (!item) return null;
      if (created.has(id)) return { ...item, payload: created.get(id) };
      const record = getHistoryRecord(clientId, id);
      return record && { ...item, payload: record.payload };
    },
    commit() {
      if (JSON.stringify(listAllHistorySummaries(clientId)) !== JSON.stringify(baseline)) {
        throw new Error("工作台历史已变化，请重新读取后重试");
      }
      for (const write of writes) write();
    },
  };
}
