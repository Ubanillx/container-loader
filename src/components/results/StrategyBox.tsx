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

export function StrategyBox({ orderTieSummary, stale = false }: {
  orderTieSummary: ReturnType<typeof deriveResultMetrics>["orderTieSummary"];
  stale?: boolean;
}) {
  const { t, lang } = useT();
  const result = useAppStore((s) => s.result);
  const computing = useAppStore((s) => s.computing);
  const mode = useAppStore((s) => s.mode);
  const goods = useAppStore((s) => s.goods);
  const fleet = useAppStore((s) => s.fleet);
  const limit = useAppStore((s) => s.fleetMaxTotal);
  const source = fleet.length === 1 ? fleet[0] : undefined;
  const available = Math.min(source?.maxCount ?? Infinity, limit ?? Infinity);
  const demand = goods.reduce((sum, good) => sum + Number(good.qty), 0);
  const plans = Array.isArray(result?._plans) && result._plans.every(isPlanOption) ? result._plans : [];
  const orders = Array.isArray(result?.orderComparison) ? result.orderComparison.filter(isOrderComparisonRow) : [];
  const baseline = plans[0];
  const hasPlans = plans.length > 1 && baseline !== undefined;
  const adopted = orders.find((row) => row.order === result?.wonOrder);
  const ranked = adopted ? [adopted, ...orders.filter((row) => row !== adopted)] : [];
  const tie = orderTieSummary;
  if (stale) return <p className="guide-alert">{t("results.guide.stale")}</p>;

  return (
    <div id="strategyBox">
      {hasPlans || baseline?.loadable !== undefined ? (
        <div className="strategy-grid">
          {plans.map((plan, idx) => {
            const active = idx === (result?._planSel ?? 0);
            const change = plan.total - baseline.total;
            const recommended = plan.recommended ?? idx === 0;
            const autoFill = Boolean(result?.autoFilled && goods.length === 1);
            const quantity = autoFill ? plan.total : demand;
            const count = plan.total ? Math.min(available, Math.ceil(quantity / plan.total)) : 0;
            const remaining = Math.max(0, quantity - plan.total * count);
            return (
              <button key={idx} type="button" className="plan-card" aria-pressed={active} disabled={mode !== "auto" || computing}
                title={plan.desc} onClick={() => runAutoCompute({ selectedPlanIndex: idx })}>
                <span className="plan-card-line">
                  <strong>{t("results.planName", { index: (idx + 1).toLocaleString(lang) })}{recommended ? ` · ${t("results.planRecommended")}` : ""}</strong>
                  {active && <span className="plan-selected"><Check size={12} />{t("results.planActive")}</span>}
                </span>
                <span className="plan-card-capacity">
                  <strong>{plan.total.toLocaleString(lang)}{t("results.planUnit")}</strong>
                  <strong>{percent(plan.loadRate)}</strong>
                </span>
                <span className="plan-card-meta">
                  <span>{plan.desc}</span>
                  <span>{idx === 0 ? t("results.planBaseline") : t("results.planDelta", {
                    count: signed(change), rate: signed((plan.loadRate - baseline.loadRate) * 100, 1),
                  })}</span>
                </span>
                {source && quantity > 0 && <span className="plan-allocation">
                  {autoFill ? t("results.guide.autoFill", { n: plan.total }) : remaining ? t("results.guide.remaining", { n: remaining })
                    : count === 1 ? t("results.guide.single", { n: quantity }) : t("results.guide.allocation", { n: count, last: quantity - (count - 1) * plan.total })}
                  {source.cost !== undefined && count > 0 && ` · ${t("results.guide.budget", { n: (source.cost * count).toLocaleString(lang) })}`}
                </span>}
                {plan.loadable === true && <span className="plan-verified">{t("results.guide.verified")}
                  {plan.liftCount !== undefined && ` · ${plan.liftCount ? t("results.guide.lifts", { n: plan.liftCount }) : t("results.guide.direct")}`}
                </span>}
                {plan.loadable === false && <span className="plan-access-warning">
                  {t(plan.orderLoadable ? "results.guide.partialVerified" : "results.planAccessWarning")}
                </span>}
              </button>
            );
          })}
        </div>
      ) : null}
      {result?.autoFilled && <p className="plan-estimate">{t("results.guide.autoNote")}</p>}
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
            <span className={row.loadable === false ? "plan-access-warning" : "plan-verified"}>
              {row.loadable !== undefined && t(row.loadable ? "results.guide.verified" : "results.guide.review")}
            </span>
            <span>{t("results.orderCounts", { containers: row.containers.toLocaleString(), unplaced: row.unplaced.toLocaleString() })}</span>
          </div>)}</Collapsible.Content>
        </Collapsible.Root>
      ) : null}
    </div>
  );
}
