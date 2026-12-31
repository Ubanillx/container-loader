"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDownUp, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { FactoryOrderList } from "@/components/goods/FactoryOrder";
import { Button } from "@/components/ui/Button";
import { useT } from "@/lib/i18n/useT";
import { runPackingJob, type PackingHandle } from "@/lib/packing/client";
import { factoryKey, factoryOrder, mergeContainerOrder } from "@/lib/packing/factoryZones";
import { buildPackingJob } from "@/lib/packing/job";
import { isPackingResultExportable } from "@/lib/packing/resultSignature";
import { selectExportEnabled, useAppStore } from "@/lib/store";

export function ContainerOrder({ index }: { index: number }) {
  const { t, lang } = useT();
  const result = useAppStore(s => s.result);
  const goods = useAppStore(s => s.goods);
  const enabled = useAppStore(selectExportEnabled);
  const assigned = useAppStore(s => !!s.container.loadPlan);
  const [draft, setDraft] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const handle = useRef<PackingHandle | null>(null);
  useEffect(() => () => handle.current?.cancel(), []);
  if (!result || result.manual || !enabled || assigned) return null;
  const current = factoryOrder(result.containers[index].items);
  if (current.length < 2) return null;
  const names = new Map(goods.map(g => [factoryKey(g), g.group?.trim() || g.name]));
  const merged = draft && mergeContainerOrder(result, goods, index, draft);
  const changed = draft?.some((key, i) => key !== current[i]);

  function openChange(open: boolean) {
    handle.current?.cancel();
    setDraft(open ? current : null);
    setError("");
    setBusy(false);
  }

  function apply() {
    if (!draft || !result || !merged || busy) return;
    const job = buildPackingJob(useAppStore.getState(), lang);
    if (!job) return setError(t("results.orderFailed"));
    setBusy(true);
    setError("");
    handle.current = runPackingJob({ result, job, index, order: draft }, {
      onResult(next) {
        const state = useAppStore.getState();
        if (state.result !== result || !selectExportEnabled(state) || !isPackingResultExportable({ ...state, result: next })) {
          setBusy(false);
          setError(t("results.orderFailed"));
          return;
        }
        useAppStore.setState({ result: next, lastAuto: next, selection: null, focus: null, skuFocus: null, slipSheetDraft: null });
        openChange(false);
      },
      onError(message) {
        setBusy(false);
        const reasons = ["otherLayout", "orderSheets", "orderNoFit", "orderConflict"] as const;
        const reason = reasons.find(key => key === message) ?? "orderFailed";
        setError(t(`results.${reason}`));
      },
    });
  }

  return <Dialog.Root open={!!draft} onOpenChange={openChange}>
    <Dialog.Trigger asChild>
      <Button size="xs" variant="soft"><ArrowDownUp size={13} />{t("results.localOrder")}</Button>
    </Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="workspace-dialog-overlay" />
      <Dialog.Content className="workspace-dialog" style={{ width: "min(440px, 94vw)" }}>
        <header className="workspace-dialog-head">
          <Dialog.Title>{t("results.containerNumber", { n: index + 1 })} · {t("goods.factoryOrder")}</Dialog.Title>
          <Dialog.Close asChild><Button size="xs" variant="ghost" aria-label={t("app.closeDialog")}><X size={15} /></Button></Dialog.Close>
        </header>
        <div className="p-3 grid grid-cols-1 gap-3 overflow-auto">
          <Dialog.Description className="help-pop-desc">{t("results.localOrderHint")}</Dialog.Description>
          <fieldset disabled={busy} className="min-w-0">
            <FactoryOrderList order={draft ?? current} names={names} onChange={next => { setDraft(next); setError(""); }} />
          </fieldset>
          {merged && <div className="text-xs break-words" aria-live="polite">
            <p className="help-pop-desc mb-1">{t("results.orderPreview")}</p>
            {merged.map(key => names.get(key)).join(" → ")}
          </div>}
          {(!merged || error) && <p className="text-xs text-[var(--danger)]" role="alert">{error || t("results.orderConflict")}</p>}
          <div className="flex gap-2 justify-end">
            <Dialog.Close asChild><Button size="sm">{t("common.cancel")}</Button></Dialog.Close>
            <Button size="sm" variant="primary" disabled={!changed || !merged || busy} onClick={apply}>
              {t(busy ? "results.orderBusy" : "results.orderApply")}
            </Button>
          </div>
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
