"use client";

import { ArrowUpRight } from "lucide-react";
import { useT } from "@/lib/i18n/useT";
import type { PackingResult } from "@/lib/packing/types";
import { displayKg, percent } from "./resultMetrics";

export function FleetSummaryBar({ result, unplacedCount, onShowUnplaced }: {
  result: PackingResult;
  unplacedCount: number;
  onShowUnplaced: () => void;
}) {
  const { t, lang } = useT();
  const { containers, fleetBenchmark, fleetCost } = result;
  const totals = containers.reduce((totals, container) => {
    totals.boxes += container.items.reduce((sum, item) => sum + item.count, 0);
    totals.weight += container.usedWeight;
    totals.rate += container.loadRate;
    return totals;
  }, { boxes: 0, weight: 0, rate: 0 });
  return (
    <div className="fleet-summary-bar" aria-label={t("results.fleetOverview")}>
      <div className="fleet-summary-metrics">
        <strong>{t("results.fleetCount", { n: containers.length.toLocaleString(lang) })}</strong>
        <span>{t("results.guide.planned", { n: totals.boxes.toLocaleString(lang) })}</span>
        <span>{t("results.fleetWeight", { n: displayKg(totals.weight) })}</span>
        <span>{t("results.fleetAverage", { n: containers.length ? percent(totals.rate / containers.length) : "—" })}</span>
        {fleetBenchmark?.hasExplicitCosts && fleetCost !== undefined && <span>
          {t("results.fleetTotalCost")} {fleetCost.toLocaleString(lang)}
          {!fleetBenchmark.costComplete && <> · {t("results.fleetCostPartial")}</>}
        </span>}
      </div>
      {unplacedCount > 0 && <button type="button" className="result-chip result-chip-danger" onClick={onShowUnplaced}>
        {t("results.fleetUnplaced", { n: unplacedCount.toLocaleString(lang) })}<ArrowUpRight size={12} aria-hidden="true" />
      </button>}
    </div>
  );
}
