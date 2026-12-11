"use client";

import { Check, ChevronDown } from "lucide-react";
import { Collapsible } from "radix-ui";
import { runAutoCompute } from "@/lib/compute";
import { useT } from "@/lib/i18n/useT";
import { isOrderComparisonRow, isPlanOption } from "@/lib/mcp/snapshot";
import { useAppStore } from "@/lib/store";
import type { PackOrder } from "@/lib/packing/types";
import { deriveResultMetrics, percent } from "./resultMetrics";

const ORDER_LABEL_KEYS: Record<PackOrder, string> = {
  bottom: "results.orderBottom",
  inside: "results.orderInside",
  door: "results.orderDoor",
  side: "results.orderSide",
};

const signed = (n: number, digits = 0) => n.toLocaleString(undefined, {
  signDisplay: "exceptZero", minimumFractionDigits: digits, maximumFractionDigits: digits,
});

export function StrategyBox({ orderTieSummary }: {
  orderTieSummary: ReturnType<typeof deriveResultMetrics>["orderTieSummary"];
}) {
  const { t } = useT();
  const result = useAppStore((s) => s.result);
  const computing = useAppStore((s) => s.computing);
  const mode = useAppStore((s) => s.mode);
  const plans = Array.isArray(result?._plans) && result._plans.every(isPlanOption) ? result._plans : [];
  const orders = Array.isArray(result?.orderComparison) ? result.orderComparison.filter(isOrderComparisonRow) : [];
  const baseline = plans[0];
  const hasPlans = plans.length > 1 && baseline !== undefined;
  const adopted = orders.find((row) => row.order === result?.wonOrder);
  const ranked = adopted ? [adopted, ...orders.filter((row) => row !== adopted)] : [];
  const tie = orderTieSummary;

  return (
    <div id="strategyBox">
      {hasPlans || baseline?.loadable !== undefined ? (
        <div className="strategy-grid">
          {plans.map((plan, idx) => {
            const active = idx === (result?._planSel ?? 0);
            const change = plan.total - baseline.total;
            const recommended = plan.recommended ?? idx === 0;
            return (
              <button key={idx} type="button" className="plan-card" aria-pressed={active} disabled={mode !== "auto" || computing}
                title={plan.desc} onClick={() => runAutoCompute({ selectedPlanIndex: idx })}>
                <span className="plan-card-line">
                  <strong>{t("results.planName", { index: (idx + 1).toLocaleString() })}{recommended ? ` · ${t("results.planRecommended")}` : ""}</strong>
                  <strong>{percent(plan.loadRate)}</strong>
                </span>
                <span className="plan-card-meta">
                  <span>{plan.total.toLocaleString()}{t("results.planUnit")}</span>
                  <span>{idx === 0 ? t("results.planBaseline") : t("results.planDelta", {
                    count: signed(change), rate: signed((plan.loadRate - baseline.loadRate) * 100, 1),
                  })}</span>
                </span>
                <span className="plan-description">{plan.desc}</span>
                {plan.loadable === false && <span className="plan-access-warning">{t("results.planAccessWarning")}</span>}
              </button>
            );
          })}
        </div>
      ) : null}
      {tie ? (
        <div className="order-summary">
          <Check size={13} strokeWidth={1.75} aria-hidden="true" />
          <span>{tie.tied === tie.count && adopted ? t("results.ordersEqual", {
            n: tie.count.toLocaleString(), rate: percent(adopted.loadRate), order: t(ORDER_LABEL_KEYS[tie.order]),
          }) : t("results.adoptedOrder", { order: t(ORDER_LABEL_KEYS[tie.order]), n: tie.count.toLocaleString() })}</span>
        </div>
      ) : null}
      {ranked.length > 1 ? (
        <Collapsible.Root className="order-options">
          <Collapsible.Trigger className="order-trigger"><ChevronDown className="disclosure-chevron" size={13} aria-hidden="true" />{t("results.compareOrders", { n: ranked.length.toLocaleString() })}</Collapsible.Trigger>
          <Collapsible.Content className="order-comparison" forceMount>{ranked.map((row) => <div className="order-comparison-row" key={row.order}>
            <span>{t(ORDER_LABEL_KEYS[row.order])}</span><span>{percent(row.loadRate)}</span>
            <span>{t("results.orderCounts", { containers: row.containers.toLocaleString(), unplaced: row.unplaced.toLocaleString() })}</span>
          </div>)}</Collapsible.Content>
        </Collapsible.Root>
      ) : null}
    </div>
  );
}
