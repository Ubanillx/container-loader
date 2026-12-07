"use client";

import { Check, Circle, Loader2, Minus } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { cancelAutoCompute } from "@/lib/compute";
import { useT } from "@/lib/i18n/useT";
import { packingStepKey } from "@/lib/packing/progress";
import type { PackingProgress, PackingStep } from "@/lib/packing/types";
import { useAppStore } from "@/lib/store";

const SHOW_DELAY_MS = 180;
const FADE_OUT_MS = 150;
const ELAPSED_INTERVAL_MS = 100;
const STEP_ICON = { pending: Circle, active: Loader2, done: Check, skipped: Minus };

function restoreTriggerFocus(container: HTMLElement | null) {
  const active = document.activeElement;
  if (!active || (container && !container.contains(active))) return;
  const target = [document.getElementById("btnCalc"), document.getElementById("mBtnCalc")]
    .find((el): el is HTMLElement => Boolean(el && el.getClientRects().length));
  if (target) target.focus({ preventScroll: true });
  else if (active instanceof HTMLElement) active.blur();
}

export function ComputingOverlay() {
  const { lang, t } = useT();
  const startedAt = useAppStore((s) => s.computeStartedAt);
  const progress = useAppStore((s) => s.progress);
  const [shownStart, setShownStart] = useState<number | null>(null);
  const [lastVisible, setLastVisible] = useState<{ progress: PackingProgress | null; elapsed: number } | null>(null);
  const [tick, setTick] = useState(0);
  const overlayRef = useRef<HTMLDivElement>(null);
  const leaveAtRef = useRef<number | null>(null);
  const integers = useMemo(() => new Intl.NumberFormat(lang), [lang]);
  const seconds = useMemo(() => new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }), [lang]);
  const costs = useMemo(() => new Intl.NumberFormat(lang, { maximumFractionDigits: 3 }), [lang]);

  useEffect(() => {
    if (startedAt === null) return;

    let interval: number | undefined;
    let unsubscribe: (() => void) | undefined;
    const show = window.setTimeout(() => {
      if (useAppStore.getState().computeStartedAt !== startedAt) return;
      leaveAtRef.current = null;
      unsubscribe = useAppStore.subscribe((state, previous) => {
        if (state.computeStartedAt !== startedAt || state.progress?.phase === "done") {
          const snapshot = state.progress?.phase === "done" ? state.progress : previous.progress;
          setLastVisible({ progress: snapshot, elapsed: performance.now() - startedAt });
          if (leaveAtRef.current === null) leaveAtRef.current = performance.now();
          if (state.computeStartedAt !== startedAt) unsubscribe?.();
        }
      });
      setTick(performance.now());
      setShownStart(startedAt);
      interval = window.setInterval(() => setTick(performance.now()), ELAPSED_INTERVAL_MS);
    }, Math.max(0, SHOW_DELAY_MS - (performance.now() - startedAt)));

    return () => {
      window.clearTimeout(show);
      window.clearInterval(interval);
      unsubscribe?.();
    };
  }, [startedAt]);

  const leaving = shownStart !== null && (shownStart !== startedAt || progress?.phase === "done");
  useEffect(() => {
    if (!leaving) return;
    restoreTriggerFocus(overlayRef.current);
    const leaveStart = leaveAtRef.current ?? performance.now();
    leaveAtRef.current = leaveStart;
    const remaining = Math.max(0, FADE_OUT_MS - (performance.now() - leaveStart));
    const timer = window.setTimeout(() => {
      leaveAtRef.current = null;
      setShownStart(null);
    }, remaining);
    return () => window.clearTimeout(timer);
  }, [leaving, startedAt]);

  if (shownStart === null) return null;
  if (leaving && !lastVisible && !progress) return null;
  const data = leaving ? lastVisible?.progress ?? progress : progress;
  const elapsed = leaving ? lastVisible?.elapsed ?? Math.max(0, tick - shownStart) : Math.max(0, tick - shownStart);
  const step = data?.steps?.find(({ status }) => status === "active") ?? data?.steps?.find(({ id }) => id === data.stepId);
  const title = step ? t(packingStepKey(step.id, data?.mode)) : t("calc.preparing");
  const ratio = data?.ratio === undefined && data && data.total > 0 ? data.completed / data.total : data?.ratio;
  const percent = ratio == null ? undefined : Math.floor(Math.max(0, Math.min(1, ratio)) * 100);
  const metrics = data?.metrics;
  let summary: string | undefined;
  if (metrics?.bestContainers !== undefined) {
    const count = integers.format(metrics.bestContainers);
    const plan = metrics.hasExplicitCosts && metrics.bestCost !== undefined
      ? t("calc.fleetCost", { count, cost: costs.format(metrics.bestCost) })
      : t("calc.containerCount", { count });
    summary = t("calc.bestPlan", { plan });
  }

  const handleCancel = () => {
    restoreTriggerFocus(overlayRef.current);
    cancelAutoCompute();
  };

  return (
    <div ref={overlayRef} className="calc-overlay" data-phase={leaving ? "leaving" : "active"} aria-hidden={leaving || undefined} inert={leaving}>
      <section className="calc-card" aria-label={t("action.calculating")}>
        <header className="calc-head">
          <Loader2 className="calc-spinner" size={14} aria-hidden="true" />
          <strong className="calc-title" title={title}>{title}</strong>
          <span className="calc-elapsed" aria-label={t("calc.elapsed", { time: seconds.format(elapsed / 1000) })}>
            {seconds.format(elapsed / 1000)} s
          </span>
          <Button variant="ghost" size="xs" className="calc-cancel" aria-label={t("action.cancel")} onClick={handleCancel}>
            {t("common.cancel")}
          </Button>
        </header>
        {summary && <p className="calc-summary">{summary}</p>}
        <div className="calc-meter" role="progressbar" aria-label={title} aria-valuenow={percent}>
          <div className="calc-track" aria-hidden="true">
            <span className={percent === undefined ? "calc-fill is-indeterminate" : "calc-fill"}
              style={percent === undefined ? undefined : { width: `${percent}%` }} />
          </div>
          {percent !== undefined && <span className="calc-percent" aria-hidden="true">{percent}%</span>}
        </div>
        {data?.steps?.length ? <ol className="calc-steps" role="list">
          {data.steps.map((item) => <StepRow key={item.id} item={item} name={t(packingStepKey(item.id, data.mode))}
            status={t(`calc.status.${item.status}`)} />)}
        </ol> : null}
      </section>
    </div>
  );
}

function StepRow({ item, name, status }: { item: PackingStep; name: string; status: string }) {
  const Icon = STEP_ICON[item.status];
  return (
    <li className="calc-step" data-status={item.status} aria-current={item.status === "active" ? "step" : undefined}>
      <Icon size={item.status === "pending" ? 6 : 12} className={item.status === "active" ? "calc-spinner" : undefined} aria-hidden="true" />
      <span className="sr-only">{status} </span>
      <span className="calc-step-name">{name}</span>
      {item.detail && <span className="calc-step-detail" title={item.detail}>{item.detail}</span>}
      {item.durationMs !== undefined && <span className="calc-step-time">{item.durationMs} ms</span>}
    </li>
  );
}
