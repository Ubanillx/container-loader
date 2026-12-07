"use client";

import { useT } from "@/lib/i18n/useT";
import { useAppStore } from "@/lib/store";
import { ArrowUpRight } from "lucide-react";
import { BALANCE_LIMIT, barPercent, type deriveResultMetrics, describeCg, displayKg } from "./resultMetrics";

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

export function SummaryArea({ metrics, isOverview = false, compact = false }: { metrics: ReturnType<typeof deriveResultMetrics>; isOverview?: boolean; compact?: boolean }) {
  const { t, lang } = useT();
  const result = useAppStore((s) => s.result);
  const activeContainer = useAppStore((s) => s.activeContainer);
  const setActiveContainer = useAppStore((s) => s.setActiveContainer);
  const missing = metrics.activeMissingCount > 0;
  const stale = metrics.activeWeightOutdated;
  const active = result?.containers[activeContainer];
  const fleetBenchmark = result?.fleetBenchmark;
  const fleetCost = fleetBenchmark?.hasExplicitCosts ? result?.fleetCost : undefined;
  if (result?.containers.length && isOverview) {
    const containers = result.containers;
    const averageLoad = containers.reduce((sum, container) => sum + container.loadRate, 0) / containers.length;
    const totalUnits = containers.reduce((sum, container) => sum + container.items.length, 0);
    const totalBoxes = containers.reduce((sum, container) => sum + container.items.reduce((n, item) => n + item.count, 0), 0);
    const stats = [
      [t("results.fleetKnownWeight"), `${displayKg(metrics.knownWeight)} kg`, t("results.limitNote", { n: displayKg(metrics.maxWeight) })],
      [t("results.fleetRemaining"), metrics.remainingWeight === null ? "—" : `${displayKg(metrics.remainingWeight)} kg`, undefined],
      [t("results.fleetAverageLoad"), `${(averageLoad * 100).toFixed(1)}%`, undefined],
      [t("results.fleetLoadedLabel"), totalBoxes.toLocaleString(lang), `${totalUnits.toLocaleString(lang)} ${t("results.statLoaded")}`],
    ];
    const shownStats = compact ? stats.slice(0, 2) : stats;
    if (fleetCost !== undefined && fleetBenchmark) {
      const lowerBound = t("results.fleetCostBound", { n: fleetBenchmark.minCost.toLocaleString(lang) });
      shownStats.push([t("results.fleetTotalCost"), fleetCost.toLocaleString(lang),
        fleetBenchmark.costComplete ? lowerBound : `${t("results.fleetCostPartial")} · ${lowerBound}`]);
    }
    return <section id="summaryArea" className={`tool-card fleet-summary${compact ? " fleet-summary-compact" : ""}`}>
      <div className="fleet-kpis">
        {shownStats.map(([label, value, note]) => <div className="stat-tile" key={label}>
          <span className="stat-label">{label}</span><strong className="stat-value">{value}</strong>{note ? <span className="stat-note">{note}</span> : null}
        </div>)}
      </div>
      <div className="fleet-matrix">
        {!compact && <>
          <h3>{t("results.fleetPerContainer")}</h3>
          <div className="fleet-matrix-head" aria-hidden="true">
            <span>{t("results.detailContainer")}{fleetCost !== undefined && <small className="fleet-matrix-cost">{t("results.fleetContainerCost")}</small>}</span>
            <span>{t("results.xlsSumLoadRate")}</span><span />
            <span>{t("results.loadedQuantity")}</span><span>{t("results.knownWeight")}</span>
            <span>{t("results.fleetBalance")}</span><span>{t("results.fleetWarningCount")}</span><span />
          </div>
        </>}
        {containers.map((container, index) => <button type="button" className="fleet-matrix-row" key={index}
          onClick={() => setActiveContainer(index)} title={t("results.fleetViewContainer")}>
          <span>{t("results.containerNumber", { n: (index + 1).toLocaleString(lang) })} · {container.spec.name || t("viewer.hudCustom")}
            {!compact && fleetCost !== undefined && <small className="fleet-matrix-cost">{container.fleetUnitCost?.toLocaleString(lang) ?? t("results.fleetCostMissing")}</small>}
          </span>
          <span className="metric-track"><span className="metric-fill" style={{ width: barPercent(container.loadRate) }} /></span>
          <strong>{(container.loadRate * 100).toFixed(1)}%</strong>
          {!compact && <span>{container.items.reduce((sum, item) => sum + item.count, 0).toLocaleString(lang)} {t("viewer.hudBoxUnit")}</span>}
          {!compact && <span>{displayKg(container.usedWeight)} / {displayKg(container.maxLoad ?? container.spec.maxLoad)} kg</span>}
          {!compact && <span>{container.weightBalance ? `${(Math.max(container.weightBalance.lengthRatio, container.weightBalance.widthRatio) * 100).toFixed(1)}% · ${Math.round(container.weightBalance.cg.x - container.spec.l / 2).toLocaleString(lang)} / ${Math.round(container.weightBalance.cg.y - container.spec.w / 2).toLocaleString(lang)} mm` : "—"}</span>}
          {!compact && <span>{container.warnings.length.toLocaleString(lang)}</span>}
          {!compact && <ArrowUpRight size={14} aria-hidden="true" />}
        </button>)}
      </div>
    </section>;
  }
  const balance = active?.weightBalance;
  const cg = active && balance && metrics.activeWeight > 0 ? describeCg(balance, active.spec, lang) : null;
  // 柜队方案里各柜型不同，限重必须取当前柜自己的 spec，不能用结果顶层的基准柜型
  const maxWeight = active ? active.maxLoad ?? active.spec.maxLoad : 0;
  const pending = stale ? t("results.weightRecalculate") : t("results.weightPending", { n: metrics.activeMissingCount.toLocaleString() });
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
    ...(fleetCost !== undefined && fleetBenchmark ? [{
      label: t("results.fleetTotalCost"),
      value: fleetCost.toLocaleString(lang),
      note: fleetBenchmark.costComplete
        ? t("results.fleetCostBound", { n: fleetBenchmark.minCost.toLocaleString(lang) })
        : `${t("results.fleetCostPartial")} · ${t("results.fleetCostBound", { n: fleetBenchmark.minCost.toLocaleString(lang) })}`,
    }] : []),
  ];

  return (
    <section id="summaryArea" className="tool-card">
      <div id="summary" style={tiles.length > 2 ? { gridTemplateColumns: `repeat(${tiles.length}, minmax(0, 1fr))` } : undefined}>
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
    </section>
  );
}
