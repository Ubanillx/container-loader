"use client";

import { useT } from "@/lib/i18n/useT";
import { useAppStore } from "@/lib/store";
import { BALANCE_LIMIT, barPercent, type deriveResultMetrics, describeCg, displayKg, percent } from "./resultMetrics";

function BalanceRow({ label, first, second, ratio }: { label: string; first: number; second: number; ratio: number }) {
  return (
    <div className="balance-row">
      <span>{label}</span>
      <div className="balance-bar" data-imbalanced={ratio > BALANCE_LIMIT} data-heavier-side={first >= second ? "first" : "second"} aria-hidden="true">
        <span style={{ width: barPercent(first + second > 0 ? first / (first + second) : 0.5) }} />
      </div>
      <strong>{displayKg(first)} / {displayKg(second)} kg</strong>
    </div>
  );
}

function CgFootprintSvg({ x, y, warning }: { x: number; y: number; warning: boolean }) {
  const { t } = useT();
  const dotX = 5 + Math.min(1, Math.max(0, x)) * 108;
  const dotY = 5 + Math.min(1, Math.max(0, y)) * 36;

  return (
    <figure className="cg-footprint" data-warning={warning}>
      <svg width="118" height="46" viewBox="0 0 118 46" role="img" aria-label={t("results.cgKnown")}>
        <rect className="cg-outline" x="5" y="5" width="108" height="36" rx="2" />
        <path className="cg-crosshair" d="M59 5v36 M5 23h108" />
        <rect className="cg-safe-zone" x="48.2" y="19.4" width="21.6" height="7.2" rx="2" />
        <path className="cg-door" d="M113 8v12l-3 3 3 3v12" />
        {warning ? <circle className="cg-halo" cx={dotX} cy={dotY} r="5" /> : null}
        <circle className="cg-dot" cx={dotX} cy={dotY} r="2.8" />
      </svg>
    </figure>
  );
}

export function SummaryArea({ metrics }: { metrics: ReturnType<typeof deriveResultMetrics> }) {
  const { t, lang } = useT();
  const result = useAppStore((s) => s.result);
  const activeContainer = useAppStore((s) => s.activeContainer);
  const missing = metrics.missingCount > 0;
  const stale = metrics.resultWeightOutdated;
  const active = result?.containers[activeContainer];
  const balance = active?.weightBalance;
  const cg = active && balance && metrics.activeWeight > 0 ? describeCg(balance, active.spec, lang) : null;
  // 柜队方案里各柜型不同，限重必须取当前柜自己的 spec，不能用结果顶层的基准柜型
  const maxWeight = active ? active.maxLoad ?? active.spec.maxLoad : 0;
  const pending = stale ? t("results.weightRecalculate") : t("results.weightPending", { n: metrics.missingCount.toLocaleString() });
  const tiles = [
    {
      label: t("results.knownWeight"),
      value: active ? `${displayKg(metrics.activeWeight)} kg` : "—",
      note: maxWeight > 0 ? t("results.limitNote", { n: displayKg(maxWeight) }) : undefined,
      progress: maxWeight > 0 ? barPercent(metrics.activeWeight / maxWeight) : null,
    },
    {
      label: t("results.payloadRemaining"),
      value: missing || stale || !maxWeight ? "—" : `${displayKg(Math.max(0, maxWeight - metrics.activeWeight))} kg`,
      note: stale || missing ? pending : undefined,
    },
  ];

  return (
    <section id="summaryArea" className="tool-card">
      {result?.fleetPlan && <p className="fleet-summary">{result.containers.length ? t("results.fleetSummary", {
        plan: result.fleetPlan.map((entry) => `${entry.count}×${entry.type}`).join(" + "),
        count: result.containers.length,
        rate: (result.containers.reduce((sum, container) => sum + container.loadRate, 0) / result.containers.length * 100).toFixed(1),
      }) : t("results.fleetNoLoad")}</p>}
      <div id="summary">
        {tiles.map((tile) => (
          <div className="stat-tile" key={tile.label}>
            <span className="stat-label">{tile.label}</span>
            <strong className="stat-value">{tile.value}</strong>
            {tile.note ? <span className="stat-note">{tile.note}</span> : null}
            {tile.progress ? (
              <div className="metric-track payload-progress" aria-hidden="true">
                <div className="metric-fill" style={{ width: tile.progress }} />
              </div>
            ) : null}
          </div>
        ))}
      </div>
      <div className="weight-distribution">
        <div className="cg-summary">
          {cg && <CgFootprintSvg x={cg.x} y={cg.y} warning={Boolean(cg.note)} />}
          <div className="cg-reading">
            <span>{t("results.cgOffset")}</span>
            <strong>{stale ? "—" : metrics.cgOffsetText ?? "—"}</strong>
            {!stale && cg?.note && <span className="stat-warning">{t(cg.note.key, cg.note.params)}</span>}
          </div>
        </div>
        {balance && metrics.activeWeight > 0 ? (
          <div className="balance-rows">
            <BalanceRow label={t("results.balanceLength")} first={balance.innerWeight} second={balance.doorWeight} ratio={balance.lengthRatio} />
            <BalanceRow label={t("results.balanceWidth")} first={balance.leftWeight} second={balance.rightWeight} ratio={balance.widthRatio} />
          </div>
        ) : null}
      </div>
      {result ? (
        <div className="mobile-load-metrics">
          <span>{t("results.statContainers")} <strong>{result.containers.length.toLocaleString()}</strong></span>
          <span>{t("results.statSpace")} <strong>{percent(metrics.spaceRate)}</strong></span>
          <span>{t("goods.boxCount", { n: metrics.loadedBoxes.toLocaleString() })}</span>
        </div>
      ) : null}
    </section>
  );
}
