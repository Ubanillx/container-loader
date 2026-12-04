"use client";

import { useMemo, useState } from "react";
import { BookmarkPlus, Check, Database, HardDrive, History, Pencil, Pin, RotateCcw, Search, Trash2, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { Button } from "@/components/ui/Button";
import { useHistoryStore } from "@/lib/historyStore";
import {
  clearHistoryItems,
  loadHistoryList,
  removeHistoryItem,
  renameHistoryItem,
  restoreHistoryItem,
  saveCurrentToHistory,
  togglePinHistoryItem,
} from "@/lib/persistence";
import { useT } from "@/lib/i18n/useT";

function formatRecordTime(ts: number, lang: string, justNowLabel: string): string {
  if (!ts) return "";
  const diff = Date.now() - ts;
  if (diff >= 0 && diff < 45_000) return justNowLabel;
  const d = new Date(ts);
  const now = new Date();
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()) {
    return `${hh}:${mm}`;
  }
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  const da = String(d.getDate()).padStart(2, "0");
  return lang === "en" ? `${mo}/${da} ${hh}:${mm}` : `${mo}-${da} ${hh}:${mm}`;
}

export function HistoryPanel() {
  const { t, lang } = useT();
  const items = useHistoryStore((s) => s.items);
  const loading = useHistoryStore((s) => s.loading);
  const storageMode = useHistoryStore((s) => s.storageMode);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (pinnedOnly && !item.pinned) return false;
      if (!q) return true;
      return item.title.toLowerCase().includes(q) || item.containerName.toLowerCase().includes(q);
    });
  }, [items, query, pinnedOnly]);

  const unpinnedCount = useMemo(() => items.filter((item) => !item.pinned).length, [items]);

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) {
      setEditingId(null);
      void loadHistoryList();
    }
  };

  const handleSaveCurrent = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await saveCurrentToHistory();
    } finally {
      setSaving(false);
    }
  };

  const handleRestore = async (id: string) => {
    if (busyId) return;
    setBusyId(id);
    try {
      const ok = await restoreHistoryItem(id);
      if (ok) setOpen(false);
    } finally {
      setBusyId(null);
    }
  };

  const commitRename = async (id: string) => {
    const next = draftTitle.trim();
    setEditingId(null);
    if (next) await renameHistoryItem(id, next);
  };

  const syncLabel =
    storageMode === "dual"
      ? t("history.syncDual")
      : storageMode === "local"
        ? t("history.syncLocal")
        : t("history.syncChecking");

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Trigger asChild>
        <Button
          id="btnHistory"
          className="workspace-icon history-trigger"
          variant="ghost"
          size="xs"
          title={t("history.title")}
          aria-label={t("history.title")}
        >
          <History size={15} strokeWidth={1.75} aria-hidden="true" />
          {items.length > 0 ? <span className="history-count-dot">{items.length > 99 ? "99+" : items.length}</span> : null}
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="workspace-dialog-overlay" />
        <Dialog.Content
          id="historyDrawer"
          className="history-drawer"
          aria-describedby={undefined}
          onCloseAutoFocus={(event) => event.preventDefault()}
        >
          <header className="history-drawer-head">
            <div className="history-drawer-title">
              <History size={15} strokeWidth={1.9} aria-hidden="true" />
              <Dialog.Title>{t("history.title")}</Dialog.Title>
              <span className={`history-sync-chip${storageMode === "dual" ? " is-dual" : ""}`} title={t("history.syncHint")}>
                {storageMode === "dual" ? <Database size={11} aria-hidden="true" /> : <HardDrive size={11} aria-hidden="true" />}
                <span>{syncLabel}</span>
              </span>
            </div>
            <Dialog.Close asChild>
              <Button size="xs" variant="ghost" className="workspace-icon" aria-label={t("app.closeDialog")}>
                <X size={15} strokeWidth={1.75} aria-hidden="true" />
              </Button>
            </Dialog.Close>
          </header>

          <div className="history-toolbar">
            <div className="history-search">
              <Search size={13} aria-hidden="true" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("history.searchPlaceholder")}
                aria-label={t("history.searchPlaceholder")}
              />
              {query ? (
                <button type="button" className="history-search-clear" onClick={() => setQuery("")} aria-label={t("common.clear")}>
                  <X size={12} aria-hidden="true" />
                </button>
              ) : null}
            </div>
            <div className="history-toolbar-row">
              <div className="history-filter" role="group" aria-label={t("history.title")}>
                <button type="button" className={!pinnedOnly ? "is-active" : undefined} onClick={() => setPinnedOnly(false)}>
                  {t("history.filterAll")} ({items.length})
                </button>
                <button type="button" className={pinnedOnly ? "is-active" : undefined} onClick={() => setPinnedOnly(true)}>
                  {t("history.filterPinned")} ({items.length - unpinnedCount})
                </button>
              </div>
              <Button
                id="btnSaveHistory"
                type="button"
                size="xs"
                className="btn-add-soft"
                disabled={saving}
                onClick={handleSaveCurrent}
              >
                <BookmarkPlus size={13} strokeWidth={1.85} aria-hidden="true" />
                <span>{t("history.saveCurrent")}</span>
              </Button>
            </div>
          </div>

          <div className="history-list nice-scroll">
            {loading && !items.length ? (
              <div className="history-empty">{t("history.loading")}</div>
            ) : !filtered.length ? (
              <div className="history-empty">
                <History size={22} strokeWidth={1.5} aria-hidden="true" />
                <strong>{query || pinnedOnly ? t("history.noMatch") : t("history.emptyTitle")}</strong>
                <p>{t("history.emptyDesc")}</p>
              </div>
            ) : (
              filtered.map((item) => {
                const editing = editingId === item.id;
                return (
                  <article key={item.id} className={`history-card${item.pinned ? " is-pinned" : ""}`}>
                    <div className="history-card-top">
                      <button
                        type="button"
                        className={`history-pin${item.pinned ? " is-active" : ""}`}
                        title={t(item.pinned ? "history.unpin" : "history.pin")}
                        aria-label={t(item.pinned ? "history.unpin" : "history.pin")}
                        onClick={() => void togglePinHistoryItem(item.id)}
                      >
                        <Pin size={12} strokeWidth={1.8} aria-hidden="true" />
                      </button>
                      {editing ? (
                        <form
                          className="history-rename-form"
                          onSubmit={(e) => {
                            e.preventDefault();
                            void commitRename(item.id);
                          }}
                        >
                          <input
                            type="text"
                            value={draftTitle}
                            autoFocus
                            onChange={(e) => setDraftTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Escape") setEditingId(null);
                            }}
                          />
                          <button type="submit" aria-label={t("history.confirmRename")}>
                            <Check size={13} aria-hidden="true" />
                          </button>
                        </form>
                      ) : (
                        <h4 className="history-card-title" title={item.title}>{item.title}</h4>
                      )}
                      <time className="history-card-time">{formatRecordTime(item.createdAt, lang, t("history.justNow"))}</time>
                    </div>

                    <div className="history-card-meta">
                      <span className="history-badge">{item.containerName}</span>
                      <span>{t(item.mode === "manual" ? "action.manual" : "action.auto")}</span>
                      <span>· {item.skuCount} SKU</span>
                      <span>· {t("goods.boxCount", { n: item.boxCount.toLocaleString() })}</span>
                      {item.containerCount > 0 ? (
                        <span>· {t("history.fillRate", { pct: `${item.fillRate.toFixed(1)}%` })}</span>
                      ) : null}
                      {item.totalWeightKg > 0 ? <span>· {item.totalWeightKg.toLocaleString()} kg</span> : null}
                    </div>

                    <div className="history-card-actions">
                      <Button
                        type="button"
                        size="xs"
                        className="history-restore-btn"
                        disabled={busyId === item.id}
                        onClick={() => void handleRestore(item.id)}
                      >
                        <RotateCcw size={12} strokeWidth={1.85} aria-hidden="true" />
                        <span>{t("history.restore")}</span>
                      </Button>
                      <button
                        type="button"
                        className="history-action-icon"
                        title={t("history.rename")}
                        aria-label={t("history.rename")}
                        onClick={() => {
                          setEditingId(item.id);
                          setDraftTitle(item.title);
                        }}
                      >
                        <Pencil size={12} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="history-action-icon is-danger"
                        title={t("common.delete")}
                        aria-label={t("common.delete")}
                        onClick={() => void removeHistoryItem(item.id)}
                      >
                        <Trash2 size={12} aria-hidden="true" />
                      </button>
                    </div>
                  </article>
                );
              })
            )}
          </div>

          <footer className="history-drawer-foot">
            <span>{t("history.countSummary", { n: items.length.toLocaleString() })}</span>
            {unpinnedCount > 0 ? (
              <Button type="button" size="xs" variant="ghost" className="btn-clear" onClick={() => void clearHistoryItems()}>
                {t("history.clearUnpinned")}
              </Button>
            ) : null}
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
