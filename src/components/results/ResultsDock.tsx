"use client";

import { useMemo } from "react";
import { Collapsible, Tabs } from "radix-ui";
import { useT } from "@/lib/i18n/useT";
import { type DockTab, useLayoutStore } from "@/lib/layoutStore";
import { buildLoadingGuide } from "@/lib/packing/loadingGuide";
import { useAppStore } from "@/lib/store";
import { DetailArea } from "./DetailArea";
import { countDetailRows } from "./DetailTable";
import { DockHeader } from "./DockHeader";
import { LoadingGuide } from "./LoadingGuide";
import { deriveResultMetrics } from "./resultMetrics";
import { StrategyBox } from "./StrategyBox";
import { SummaryArea } from "./SummaryArea";
import { UnplacedList } from "./UnplacedList";
import type { deriveSkuDistribution } from "./skuDistribution";
import { collectWarnings, WarningsBox } from "./WarningsBox";

export function ResultsDock({ collapsed, maximized, canExpand, distribution, unplacedTarget, onToggle, onToggleMax, onSelectGood, onEditGood }: {
  collapsed: boolean;
  maximized: boolean;
  canExpand: boolean;
  distribution: ReturnType<typeof deriveSkuDistribution>;
  unplacedTarget: { id: number | null } | null;
  onToggle: () => void;
  onToggleMax: () => void;
  onSelectGood: (id: number) => void;
  onEditGood: (id: number) => void;
}) {
  const { t, lang } = useT();
  const tab = useLayoutStore((s) => s.dockTab);
  const isMobile = useAppStore((s) => s.isMobile);
  const result = useAppStore((s) => s.result);
  const goods = useAppStore((s) => s.goods);
  const packOrder = useAppStore((s) => s.container.packOrder);
  const activeContainer = useAppStore((s) => s.activeContainer);
  const isOverview = useAppStore((s) => s.viewScope === "all" && (s.result?.containers.length ?? 0) > 1);
  const detailCollapsed = useAppStore((s) => s.detailCollapsed);
  const metrics = deriveResultMetrics(result, goods, activeContainer);
  const warnings = collectWarnings(result, activeContainer, t, isOverview, lang);
  const weightIssue = metrics.resultWeightOutdated ? t("results.weightRecalculate") : metrics.missingCount > 0
    ? t("results.missingWeightStatus", { n: metrics.missingCount.toLocaleString(lang) }) : null;
  const weightNotice = weightIssue ? t("results.warningFleetScope", { warning: weightIssue }) : null;
  const active = result?.containers[activeContainer];
  const guideOrder = result?.wonOrder ?? packOrder;
  const guides = useMemo(() => {
    const forContainer = (container: NonNullable<typeof active>, index: number) => ({
      container, index, steps: buildLoadingGuide(container, guideOrder, goods),
    });
    return isOverview && result ? result.containers.map(forContainer) : active ? [forContainer(active, activeContainer)] : [];
  }, [active, activeContainer, goods, guideOrder, isOverview, result]);
  const counts = {
    summary: 0,
    // Only steps the crew can follow are shown, so a warned plan must not advertise them.
    guide: guides.reduce((sum, { steps }) => sum + (steps[0]?.accessWarning ? 0 : steps.length), 0),
    detail: isOverview ? (result?.containers.reduce((sum, container) => sum + countDetailRows(container, detailCollapsed || isMobile), 0) ?? 0)
      : countDetailRows(active, detailCollapsed || isMobile),
    unplaced: distribution.unplacedCount,
    warnings: warnings.length + Number(Boolean(weightNotice)),
    strategy: result?.orderComparison?.length || result?._plans?.length || 0,
  };

  return (
    <Collapsible.Root id="evidenceDock" open={!collapsed} onOpenChange={onToggle} hidden={!result && !isMobile}>
      <Tabs.Root className="dock-tabs" value={tab} onValueChange={(next) => useLayoutStore.setState({ dockTab: next as DockTab })}>
        <DockHeader tab={tab} collapsed={collapsed} maximized={maximized} canExpand={canExpand} counts={counts} metrics={metrics}
          guideWarned={guides.some(({ steps }) => steps[0]?.accessWarning)} onToggle={onToggle} onToggleMax={onToggleMax} />
        <Collapsible.Content id="rightCol" className="evidence-content" data-overview={Boolean(active && tab === "detail")} forceMount hidden={collapsed && !isMobile}
          role={isMobile ? "tabpanel" : undefined} aria-labelledby={isMobile ? "mTab-result" : undefined}>
          {result && (tab !== "summary" || active) ? null : <p className="empty-result">{t("empty.title")}</p>}
          {active && tab === "detail" && <SummaryArea metrics={metrics} isOverview={isOverview} compact />}
          <Tabs.Content className="dock-pane dock-pane-summary" value="summary" forceMount>
            {active && tab === "summary" ? <SummaryArea metrics={metrics} isOverview={isOverview} /> : null}
          </Tabs.Content>
          <Tabs.Content className="dock-pane dock-pane-guide" value="guide"
            role={isMobile ? "region" : undefined} aria-label={isMobile ? t("results.guide.title") : undefined}>
            <LoadingGuide guides={guides} lang={lang} />
          </Tabs.Content>
          <Tabs.Content className="dock-pane dock-pane-detail" value="detail" forceMount
            role={isMobile ? "region" : undefined} aria-label={isMobile ? t("results.detailTitle") : undefined}>
            <DetailArea onSelectGood={onSelectGood} />
          </Tabs.Content>
          <Tabs.Content className="dock-pane dock-pane-unplaced" value="unplaced" forceMount>
            <UnplacedList skus={distribution.skus} target={unplacedTarget} onEditGood={onEditGood} />
          </Tabs.Content>
          <Tabs.Content className="dock-pane dock-pane-warnings" value="warnings" forceMount
            role={isMobile ? "region" : undefined} aria-label={isMobile ? t("results.tabWarnings", { n: counts.warnings }) : undefined}>
            <WarningsBox warnings={warnings} weightNotice={weightNotice} />
          </Tabs.Content>
          <Tabs.Content className="dock-pane dock-pane-strategy" value="strategy" forceMount
            role={isMobile ? "region" : undefined} aria-label={isMobile ? t("results.tabStrategy", { n: counts.strategy }) : undefined}>
            <StrategyBox orderTieSummary={metrics.orderTieSummary} />
          </Tabs.Content>
        </Collapsible.Content>
      </Tabs.Root>
    </Collapsible.Root>
  );
}
