"use client";

import { formatKgText } from "@/lib/format";
import { useT } from "@/lib/i18n/useT";
import { useAppStore } from "@/lib/store";
import { ContainerTabs } from "./ContainerTabs";
import { StrategyBox } from "./StrategyBox";
import { WarningsBox } from "./WarningsBox";

/** 结果汇总（原 Pe，app.deobf.js:1883-1910）：8 个 stat tile + 告警 + 柜页签 */
export function SummaryArea() {
  const { t } = useT();
  const result = useAppStore((s) => s.result);
  const calcState = useAppStore((s) => s.calcState);
  if (!result) return null;

  let units = 0;
  let totalWeight = 0;
  let totalVol = 0;
  let totalBoxes = 0;
  for (const container of result.containers) {
    units += container.items.length;
    totalWeight += container.usedWeight;
    totalVol += container.usedVol;
    for (const item of container.items) totalBoxes += item.count;
  }
  const containerCount = result.containers.length;
  const spaceRate = containerCount ? totalVol / (result.interiorVol * containerCount) : 0;
  const weightRate = containerCount ? totalWeight / (result.maxLoad * containerCount) : 0;
  const remaining = containerCount ? Math.max(0, result.maxLoad * containerCount - totalWeight) : 0;
  const unplaced = (result.unplaced ?? []).reduce(
    (sum, item) => sum + (Number(item.count) || 1),
    0
  );
  const cargoType = containerCount
    ? weightRate > spaceRate
      ? t("results.cargoWeightDense")
      : t("results.cargoVolumeDense")
    : t("results.cargoNone");
  const boxNote = totalBoxes !== units ? t("results.statTotalBoxes", { n: totalBoxes }) : "";

  return (
    <section id="summaryArea" className="tool-card">
      <div className="sec-head">
        <span className="sec-num">4</span>
        <h2>{t("results.title")}</h2>
        <span id="calcState" className="sec-hint" role="status" aria-live="polite">
          {calcState}
        </span>
      </div>

      <StrategyBox />

      <div id="summary" className="grid grid-cols-2 gap-2.5 text-sm">
        <div className="stat-tile">
          <span className="stat-label">{t("results.statContainers")}</span>
          <div className="stat-value">
            {containerCount}
            <span className="stat-unit">{t("results.statCntrUnit")}</span>
          </div>
        </div>
        <div className="stat-tile">
          <span className="stat-label">{t("results.statLoaded")}</span>
          <div className="stat-value">
            {units}
            {boxNote ? (
              <>
                {" "}
                <span className="stat-note">{boxNote}</span>
              </>
            ) : null}
          </div>
        </div>
        <div className="stat-tile">
          <span className="stat-label">{t("results.statWeight")}</span>
          <div className="stat-value">
            {formatKgText(totalWeight)}
            <span className="stat-unit">kg</span>
          </div>
        </div>
        <div className="stat-tile stat-accent">
          <span className="stat-label">{t("results.statSpace")}</span>
          <div className="stat-value">
            {(spaceRate * 100).toFixed(1)}
            <span className="stat-unit">%</span>
          </div>
        </div>
        <div className="stat-tile">
          <span className="stat-label">{t("results.statRemaining")}</span>
          <div className="stat-value">
            {formatKgText(remaining)}
            <span className="stat-unit">kg</span>
          </div>
        </div>
        <div className="stat-tile">
          <span className="stat-label">{t("results.statWeightRate")}</span>
          <div className="stat-value">
            {(weightRate * 100).toFixed(1)}
            <span className="stat-unit">%</span>
          </div>
        </div>
        <div className="stat-tile">
          <span className="stat-label">{t("results.statCargoType")}</span>
          <div className="stat-value text-base">{cargoType}</div>
        </div>
        <div className={`stat-tile${unplaced ? "" : " stat-accent"}`}>
          <span className="stat-label">{t("results.statUnplaced")}</span>
          <div className="stat-value">
            {unplaced}
            <span className="stat-unit">{t("results.statPcs")}</span>
          </div>
        </div>
      </div>

      <WarningsBox />
      <ContainerTabs />
    </section>
  );
}
