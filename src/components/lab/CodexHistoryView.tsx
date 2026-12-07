"use client";

import { useState } from "react";
import { History, ListChecks, MessageSquare, RefreshCw, SquarePen, Trash2, Unplug } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import type { CodexThreadSummary } from "@/lib/ai/client";
import { useT } from "@/lib/i18n/useT";

interface Props {
  threads: CodexThreadSummary[];
  activeThreadId?: string;
  loading: boolean;
  busy: boolean;
  connected: boolean;
  error: string;
  onRefresh: () => void;
  onNewThread: () => void;
  onOpenThread: (id: string) => void;
  onDeleteThreads: (ids: string[]) => void;
}

export function CodexHistoryView({ threads, activeThreadId, loading, busy, connected, error, onRefresh, onNewThread, onOpenThread, onDeleteThreads }: Props) {
  const { t, lang } = useT();
  const [managing, setManaging] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const selectedIds = threads.filter(({ id }) => selected.has(id)).map(({ id }) => id);
  const allSelected = threads.length > 0 && selectedIds.length === threads.length;
  const disabled = busy || loading || !connected;
  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  const EmptyIcon = loading ? RefreshCw : connected ? History : Unplug;
  return <section className="codex-history">
    <header className="codex-history-heading">
      <h2>{t("lab.history.title")}</h2>
      <Button variant="ghost" size="xs" title={t("lab.history.refresh")} aria-label={t("lab.history.refresh")}
        disabled={disabled} onClick={onRefresh}><RefreshCw size={16} className={loading ? "codex-history-spinner" : undefined} aria-hidden="true" /></Button>
    </header>
    {error && <p className="codex-history-error codex-error" role="alert">{error}</p>}
    {threads.length > 0 ? <>
      <div className="codex-history-manage">
        {managing ? <div className="codex-history-selection">
          <Checkbox ariaLabel={t("lab.history.selectAll")} checked={allSelected} disabled={disabled}
            onCheckedChange={() => setSelected(allSelected ? new Set() : new Set(threads.map(({ id }) => id)))} />
          <span>{t("lab.history.selected", { n: selectedIds.length })}</span>
        </div> : <span>{t("lab.history.count", { n: threads.length })}</span>}
        <div className="codex-history-actions">
          {managing && selectedIds.length > 0 && <Button variant="ghost" size="xs" className="codex-history-delete" disabled={disabled}
            onClick={() => onDeleteThreads(selectedIds)}><Trash2 size={14} aria-hidden="true" />{t("lab.history.deleteCount", { n: selectedIds.length })}</Button>}
          <Button variant="ghost" size="xs" disabled={disabled} onClick={() => { setManaging(!managing); setSelected(new Set()); }}>
            <ListChecks size={14} aria-hidden="true" />{t(managing ? "lab.history.cancel" : "lab.history.manage")}
          </Button>
        </div>
      </div>
      <ul className="codex-history-list nice-scroll" aria-label={t("lab.history.title")} aria-busy={loading}>
        {threads.map((thread) => {
          const title = thread.name || thread.preview || t("lab.history.untitled");
          const updated = thread.updatedAt || thread.createdAt;
          const date = updated ? new Date(updated * 1000) : null;
          const validDate = date && Number.isFinite(date.getTime()) ? date : null;
          const active = thread.id === activeThreadId;
          return <li key={thread.id} className="codex-history-row" data-active={active || undefined}>
            {managing && <Checkbox ariaLabel={t("lab.history.selectThread", { name: title })} checked={selected.has(thread.id)} disabled={disabled} onCheckedChange={() => toggle(thread.id)} />}
            <Button variant="ghost" className="codex-history-open" disabled={disabled} aria-current={active ? "true" : undefined}
              onClick={() => managing ? toggle(thread.id) : onOpenThread(thread.id)}>
              {!managing && <MessageSquare size={16} aria-hidden="true" />}
              <span className="codex-history-copy">
                <span className="codex-history-title"><strong title={title}>{title}</strong>{active && <small>{t("lab.history.current")}</small>}</span>
                <span className="codex-history-meta">
                  <span title={thread.model ?? undefined}>{thread.model?.split("/").at(-1) ?? ""}</span>
                  {validDate && <time dateTime={validDate.toISOString()} title={validDate.toLocaleString(lang)}>
                    {validDate.toLocaleString(lang, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                  </time>}
                </span>
              </span>
            </Button>
            {!managing && <Button variant="ghost" size="xs" className="codex-history-remove codex-history-delete" disabled={disabled}
              title={t("lab.history.deleteThread", { name: title })} aria-label={t("lab.history.deleteThread", { name: title })}
              onClick={() => onDeleteThreads([thread.id])}><Trash2 size={14} aria-hidden="true" /></Button>}
          </li>;
        })}
      </ul>
    </> : <div className="codex-history-empty" role="status">
      <EmptyIcon size={28} strokeWidth={1.4} className={loading ? "codex-history-spinner" : undefined} aria-hidden="true" />
      <h3>{t(loading ? "lab.history.loading" : connected ? "lab.history.empty" : "lab.history.disconnected")}</h3>
      <p>{t(loading ? "lab.history.loadingHint" : connected ? "lab.history.emptyHint" : "lab.history.connectHint")}</p>
      {connected && !loading && <Button variant="ghost" disabled={busy} onClick={onNewThread}><SquarePen size={15} aria-hidden="true" />{t("lab.newThread")}</Button>}
    </div>}
  </section>;
}
