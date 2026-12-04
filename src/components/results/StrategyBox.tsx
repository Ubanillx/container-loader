"use client";

import { runAutoCompute } from "@/lib/compute";
import { useT } from "@/lib/i18n/useT";
import { useAppStore } from "@/lib/store";
import type { PackOrder } from "@/lib/packing/types";

const ORDER_LABEL_KEYS: Record<PackOrder, string> = {
  bottom: "results.orderBottom",
  inside: "results.orderInside",
  door: "results.orderDoor",
  side: "results.orderSide",
};

/** 顺序对比 + 同规格网格排布方案（原 Ie，app.deobf.js:1843-1881） */
export function StrategyBox() {
  const { t } = useT();
  const result = useAppStore((s) => s.result);
  const setPlanIdx = useAppStore((s) => s.setPlanIdx);

  if (!result) return null;
  const comparison = result.orderComparison ?? [];
  const plans = result._plans ?? [];
  const hasComparison = comparison.length >= 2;
  const hasPlans = plans.length > 1;
  if (!hasComparison && !hasPlans) return null;

  return (
    <div id="strategyBox" className="mb-3">
      {hasComparison ? (
        <>
          <div className="strategy-title">
            {t("results.strategyTitle", { n: comparison.length })}
          </div>
          {comparison.map((row) => {
            const won = row.order === result.wonOrder;
            return (
              <div key={row.order} className={`strategy-row${won ? " strategy-win" : ""}`}>
                <span className="strategy-name">
                  {t(ORDER_LABEL_KEYS[row.order])}
                  {won ? <span className="strategy-badge">{t("results.strategyAdopted")}</span> : null}
                </span>
                <span className="strategy-meta">
                  {t("results.strategyMeta", {
                    containers: row.containers,
                    rate: (row.loadRate * 100).toFixed(0),
                  })}
                  {row.balance
                    ? t("results.strategyHeaviest", { pct: (row.balance * 100).toFixed(0) })
                    : ""}
                  {row.unplaced ? t("results.strategyUnplaced", { count: row.unplaced }) : ""}
                </span>
              </div>
            );
          })}
        </>
      ) : null}
      {hasPlans ? (
        <>
          <div className="strategy-title" style={{ marginTop: 8 }}>
            {t("results.planTitle")}
          </div>
          {plans.map((plan, idx) => {
            const active = idx === (Number(result._planSel) | 0);
            return (
              <div
                key={idx}
                className={`strategy-row plan-row${active ? " strategy-win" : ""}`}
                style={{ cursor: "pointer" }}
                onClick={() => {
                  // 旧版：window.__clPlanIdx = idx; ye()（方案索引 + 重算）
                  setPlanIdx(idx);
                  runAutoCompute();
                }}
              >
                <div className="plan-row-main">
                  <div className="plan-row-head">
                    <span className="strategy-name font-semibold">
                      {t("results.planName", { index: idx + 1 })}
                      {idx === 0 ? (
                        <span className="strategy-badge">{t("results.planRecommended")}</span>
                      ) : null}
                      {active ? (
                        <span className="strategy-badge">{t("results.planActive")}</span>
                      ) : null}
                    </span>
                    <span className="strategy-meta font-bold text-blue-600 dark:text-blue-400">
                      {t("results.planLoadRate", { rate: (plan.loadRate * 100).toFixed(1) })}
                    </span>
                  </div>
                  <div className="plan-row-desc">
                    <b>{plan.total}</b>
                    {t("results.planUnit")} · {plan.desc}
                  </div>
                </div>
              </div>
            );
          })}
        </>
      ) : null}
    </div>
  );
}
