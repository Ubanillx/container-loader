"use client";

import { ChevronDown } from "lucide-react";
import { Collapsible } from "radix-ui";
import { colorForGood } from "@/lib/colors";
import { useT } from "@/lib/i18n/useT";
import { useAppStore } from "@/lib/store";
import type { PackingResult } from "@/lib/packing/types";
import { barPercent, deriveResultMetrics, displayKg, percent } from "@/components/results/resultMetrics";

export function Hud({ result, activeContainer, isOverview = false }: { result: PackingResult; activeContainer: number; isOverview?: boolean }) {
  const { t } = useT();
  const collapsed = useAppStore((s) => s.hudCollapsed);
  const setHudCollapsed = useAppStore((s) => s.setHudCollapsed);
  const goods = useAppStore((s) => s.goods);
  const isMobile = useAppStore((s) => s.isMobile);
  const container = result.containers[activeContainer];
  if (!container) return null;

  const metrics = deriveResultMetrics(result, goods, activeContainer);
  const goodsById = new Map(goods.map((good) => [good.id, good]));
  const rows = new Map<number | string, { name: string; dim: string; count: number; color: string }>();
  const cargoContainers = isOverview ? result.containers : [container];
  const skuContainers = new Map<number | string, Set<number>>();
  for (const current of cargoContainers) for (const item of current.items) {
    const key = item.refId || item.name;
    const good = goodsById.get(item.refId);
    const row = rows.get(key) ?? {
      name: good?.name ?? item.name ?? t("viewer.hudFallbackCargo"),
      dim: (good ? [good.l, good.w, good.h] : [item.L, item.W, item.H]).map((n) => n.toLocaleString()).join(" × "),
      count: 0,
      color: colorForGood(item.refId),
    };
    row.count += item.count;
    rows.set(key, row);
    const seenIn = skuContainers.get(key) ?? new Set<number>();
    seenIn.add(current.index);
    skuContainers.set(key, seenIn);
  }
  const averageLoad = result.containers.reduce((sum, current) => sum + current.loadRate, 0) / result.containers.length;

  // Keep the breakdown out of the viewport until the user opens it.
  const toggleLabel = t(collapsed ? "viewer.breakdownHide" : "viewer.breakdownShow");
  return (
    <Collapsible.Root id="canvasHud" className="canvas-hud" open={collapsed} onOpenChange={setHudCollapsed}>
      <Collapsible.Trigger className="hud-header" aria-label={toggleLabel} title={toggleLabel}>
        <strong>{isOverview ? t("results.scopeAllCount", { n: result.containers.length.toLocaleString() })
          : isMobile ? t("viewer.overviewShort") : t("viewer.overview", { name: container.spec.name || t("viewer.hudCustom") })}</strong>
        {result._plans?.length ? <span className="hud-plan-tag">{t("viewer.hudPlan", { index: (1 + (result._planSel ?? 0)).toLocaleString() })}</span> : null}
        <ChevronDown size={13} strokeWidth={1.75} className="disclosure-chevron" aria-hidden="true" />
      </Collapsible.Trigger>
      <div className="hud-metric-row">
        <div className="hud-metric">
          <span>{isOverview ? t("results.fleetAverageLoad") : t("viewer.spaceRate")}</span>
          <strong>{percent(isOverview ? averageLoad : metrics.activeSpaceRate)}</strong>
          <div className="metric-track hud-progress" aria-hidden="true">
            <div className="metric-fill" style={{ width: barPercent(isOverview ? averageLoad : metrics.activeSpaceRate) }} />
          </div>
        </div>
        <div className="hud-metric"><span>{isOverview ? t("results.fleetLoadedLabel") : t("viewer.boxesPlaced")}</span>
          <strong>{(isOverview ? metrics.loadedBoxes : metrics.activeLoadedBoxes).toLocaleString()}</strong></div>
      </div>
      <div className="hud-weight">
        <span>{isOverview ? t("results.fleetKnownWeight") : t(metrics.activeMissingCount ? "viewer.knownWeight" : "viewer.planWeight", { kg: displayKg(metrics.activeWeight) })}</span>
        {isOverview && <strong>{displayKg(metrics.knownWeight)} kg / {displayKg(metrics.maxWeight)} kg</strong>}
      </div>
      <Collapsible.Content className="hud-cargo-list">
        {[...rows.entries()].map(([key, row]) => (
          <div key={key} className="hud-cargo-item">
            <div className="hud-cargo-title">
              <span className="sku-dot" style={{ backgroundColor: row.color }} />
              <strong title={row.name}>{row.name}</strong>
              <span>{isOverview ? t("results.skuContainerCount", { boxes: row.count.toLocaleString(), containers: (skuContainers.get(key)?.size ?? 0).toLocaleString() })
                : `${row.count.toLocaleString()} ${t("viewer.hudBoxUnit")}`}</span>
            </div>
            <div className="hud-cargo-dim">{row.dim} mm</div>
          </div>
        ))}
        {!rows.size ? t("viewer.hudNoItems") : null}
      </Collapsible.Content>
    </Collapsible.Root>
  );
}
