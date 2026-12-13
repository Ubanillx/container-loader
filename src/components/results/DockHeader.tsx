"use client";

import { ChevronDown, ChevronUp, Maximize2, Minimize2, PanelBottomClose, PanelBottomOpen, TriangleAlert } from "lucide-react";
import { Collapsible, Tabs } from "radix-ui";
import { Button } from "@/components/ui/Button";
import { useT } from "@/lib/i18n/useT";
import type { DockTab } from "@/lib/layoutStore";
import { useAppStore } from "@/lib/store";
import { displayKg, percent } from "./resultMetrics";
import { describeCg, type deriveResultMetrics } from "./resultMetrics";

export function DockHeader({ tab, collapsed, maximized, canExpand, counts, metrics, stale, guideWarned = false, onToggle, onToggleMax }: {
  stale?: boolean;
  tab: DockTab;
  collapsed: boolean;
  maximized: boolean;
  canExpand: boolean;
  counts: Record<DockTab, number>;
  metrics: ReturnType<typeof deriveResultMetrics>;
  /** The loading guide could not verify an entry path. */
  guideWarned?: boolean;
  onToggle: () => void;
  onToggleMax: () => void;
}) {
  const { t, lang } = useT();
  const result = useAppStore((s) => s.result);
  const mobile = useAppStore((s) => s.isMobile);
  const activeContainer = useAppStore((s) => s.activeContainer);
  const isOverview = useAppStore((s) => s.viewScope === "all" && (s.result?.containers.length ?? 0) > 1);
  const detailCollapsed = useAppStore((s) => s.detailCollapsed);
  const setDetailCollapsed = useAppStore((s) => s.setDetailCollapsed);
  const active = result?.containers[activeContainer];
  const balance = active?.weightBalance;
  const note = active && balance && metrics.activeWeight && !metrics.activeWeightOutdated ? describeCg(balance, active.spec, lang)?.note : null;
  const cgText = note ? t(note.key, note.params)
    : metrics.activeWeightOutdated ? "—" : metrics.cgOffsetText ?? "—";
  const total = balance ? balance.innerWeight + balance.doorWeight : 0;
  const innerPercent = total && balance ? Math.round(balance.innerWeight / total * 100) : 0;
  const toggleLabel = t(collapsed ? "results.dockExpand" : "results.dockCollapse");
  const maxLabel = t(maximized ? "layout.dockRestore" : "layout.dockMaximize");
  const ToggleIcon = collapsed ? PanelBottomOpen : PanelBottomClose;
  const MaxIcon = maximized ? Minimize2 : Maximize2;
  const tabLabels = { summary: "results.xlsSheetSummary", guide: "results.tabGuide", detail: "results.tabDetail", unplaced: "results.tabUnplaced", warnings: "results.tabWarnings", strategy: "results.tabStrategy" } as const;
  const scope = isOverview && result ? t("results.scopeAllCount", { n: result.containers.length.toLocaleString(lang) })
    : active ? `${t("results.containerNumber", { n: (activeContainer + 1).toLocaleString(lang) })} · ${active.spec.name || t("viewer.hudCustom")}` : null;
  const averageLoad = result?.containers.length ? result.containers.reduce((sum, container) => sum + container.loadRate, 0) / result.containers.length : 0;
  const totalWeight = result?.containers.reduce((sum, container) => sum + container.usedWeight, 0) ?? 0;
  const maxWeight = result?.containers.reduce((sum, container) => sum + (container.maxLoad ?? container.spec.maxLoad), 0) ?? 0;

  return (
    <div className="dock-head" onClick={(event) => {
      if (collapsed && canExpand && !(event.target as Element).closest("button")) onToggle();
    }}>
      {scope && <div className="dock-scope" title={scope}>{scope}</div>}
      <Tabs.List className="dock-tablist" aria-label={t("results.evidenceTitle")}>
        {(Object.keys(tabLabels) as DockTab[]).map((value) => {
          const count = stale ? "—" : counts[value].toLocaleString(lang);
          const [prefix, suffix] = t(tabLabels[value]).split("{n}");
          const warning = (value === "warnings" && counts.warnings > 0) || (value === "guide" && guideWarned);
          const unplaced = value === "unplaced" && counts.unplaced > 0;
          return <Tabs.Trigger className="dock-tab" key={value} value={value} aria-label={t(tabLabels[value], { n: count })}>
            {warning && <TriangleAlert size={13} aria-hidden="true" />}
            {mobile && value !== "summary" ? t(`results.guide.tab.${value}`) : prefix.trimEnd()}
            {suffix !== undefined && (!mobile || warning || unplaced) && <span className={`dock-badge${warning ? " dock-badge-warn" : unplaced ? " dock-badge-danger" : ""}`}>{count}</span>}{suffix}
          </Tabs.Trigger>;
        })}
      </Tabs.List>
      <div className="dock-summary-bar" hidden={!collapsed}>
        {stale ? <span className="stat-warning">{t("setup.sourceStale")}</span> : <>{isOverview ? <>
          <span>{t("results.fleetAverageLoad")} {percent(averageLoad)}</span>
          <span>{t("results.fleetKnownWeight")} {displayKg(totalWeight)} / {displayKg(maxWeight)} kg</span>
        </> : <>
          <span className={note ? "stat-warning" : undefined}>{note && <TriangleAlert size={12} aria-hidden="true" />}{t("results.barCg", { text: cgText })}</span>
          <span>{t("results.barBalance", { a: total ? innerPercent : "—", b: total ? 100 - innerPercent : "—" })}</span>
        </>}
        <span className={counts.warnings ? "stat-warning" : undefined}>{counts.warnings > 0 && <TriangleAlert size={12} aria-hidden="true" />}{t("results.tabWarnings", { n: counts.warnings.toLocaleString(lang) })}</span>
        <span>{t("results.barRows", { n: counts.detail.toLocaleString(lang) })}</span>
        <span className={metrics.activeMissingCount ? "stat-warning" : undefined}>{t("results.barMissingWeight", { n: (isOverview ? metrics.missingCount : metrics.activeMissingCount).toLocaleString(lang) })}</span>
        </>}
      </div>
      <div className="dock-tools" data-tab={tab}>
        <Button id="btnDetailToggle" type="button" size="xs" variant="ghost" aria-expanded={!detailCollapsed}
          aria-controls="detailArea" onClick={() => setDetailCollapsed(!detailCollapsed)}>
          {detailCollapsed ? <ChevronDown size={12} aria-hidden="true" /> : <ChevronUp size={12} aria-hidden="true" />}
          {t(detailCollapsed ? "results.showPositions" : "results.groupPositions")}
        </Button>
        <Button variant="ghost" size="xs" className="workspace-icon dock-max" title={maxLabel} aria-label={maxLabel}
          aria-pressed={maximized} onClick={onToggleMax}><MaxIcon size={15} aria-hidden="true" /></Button>
        <Collapsible.Trigger asChild aria-controls="rightCol">
          <Button variant="ghost" size="xs" className="workspace-icon dock-collapse" title={toggleLabel} aria-label={toggleLabel} aria-disabled={!canExpand || undefined}
            {...(collapsed ? { "data-dock-expand": "" } : { "data-dock-collapse": "" })}>
            <ToggleIcon size={16} aria-hidden="true" />
          </Button>
        </Collapsible.Trigger>
      </div>
    </div>
  );
}
