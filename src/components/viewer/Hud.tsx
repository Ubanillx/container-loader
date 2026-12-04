"use client";

import { colorForGood } from "@/lib/colors";
import { useT } from "@/lib/i18n/useT";
import { useAppStore } from "@/lib/store";
import type { PackingResult } from "@/lib/packing/types";

/**
 * 3D 右上角信息板（对应旧版 canvasHud 渲染，app.deobf.js:3036-3112）。
 * 柜型 badge / 第 x/y 柜 / 装载率 / 方案 tag / SKU 色点 + 名称数量尺寸列表 / 折叠按钮。
 * 折叠态存 store.hudCollapsed（旧版全局 pt）；HUD 折叠时点击整卡展开（保真）。
 */
export function Hud({ result, activeContainer }: { result: PackingResult; activeContainer: number }) {
  const { t } = useT();
  const collapsed = useAppStore((s) => s.hudCollapsed);
  const setHudCollapsed = useAppStore((s) => s.setHudCollapsed);
  const goods = useAppStore((s) => s.goods);

  const container = result.containers[activeContainer];
  if (!container) return null;

  const spec = result.spec;
  const badge = spec.name || t("viewer.hudCustom");
  const dims = spec.l + "×" + spec.w + "×" + spec.h + " mm";
  const indexText =
    result.containers.length > 1
      ? t("viewer.hudCntrOf", { index: activeContainer + 1, total: result.containers.length })
      : t("viewer.hudCntrSingle");
  const loadRate = (container.loadRate * 100).toFixed(1) + "%";
  const planTag =
    result._plans && result._plans.length > 1
      ? t("viewer.hudPlan", { index: 1 + (result._planSel ?? 0) })
      : "";

  // 按 SKU（refId）聚合；名称/色点与卡片一致（旧版 HUD 按名称聚合，属有意修复）
  const rows = new Map<string, { name: string; dim: string; count: number; color: string }>();
  let totalBoxes = 0;
  for (const item of container.items) {
    const refId = Number(item.refId) || 0;
    const key = String(refId || item.name || "");
    const name = item.name || (refId ? "SKU " + refId : t("viewer.hudFallbackCargo"));
    const count = item.count || 1;
    totalBoxes += count;
    let row = rows.get(key);
    if (!row) {
      const good = goods.find((g) => g.id === refId) ?? goods.find((g) => g.name === name);
      row = {
        name,
        dim: good
          ? good.l + "×" + good.w + "×" + good.h + " mm"
          : item.L + "×" + item.W + "×" + item.H + " mm",
        count: 0,
        color: colorForGood(refId),
      };
      rows.set(key, row);
    }
    row.count += count;
  }
  const cargoRows = [...rows.values()].map((row) => (
    <div className="hud-cargo-item" key={row.name + "|" + row.color}>
      <div className="hud-cargo-title">
        <span className="hud-cargo-dot" style={{ background: row.color }} />
        <span className="hud-cargo-name" title={row.name}>
          {row.name}
        </span>
        <span className="hud-cargo-qty">
          {row.count.toLocaleString()} {t("viewer.hudBoxUnit")}
        </span>
      </div>
      <div className="hud-cargo-dim">{row.dim}</div>
    </div>
  ));

  const toggleLabel = collapsed ? t("viewer.hudExpand") : t("viewer.hudCollapse");

  return (
    <div
      id="canvasHud"
      className={"canvas-hud" + (collapsed ? " is-collapsed" : "")}
      title={collapsed ? t("viewer.hudClickExpand") : undefined}
      onClick={collapsed ? () => setHudCollapsed(false) : undefined}
    >
      <div className="hud-header">
        <div className="hud-title-wrap">
          <span className="hud-cntr-badge">{badge}</span>
          <span className="hud-cntr-idx">{indexText}</span>
          <span className="hud-mini-rate">{loadRate}</span>
        </div>
        <div className="hud-actions">
          {planTag ? <span className="hud-plan-tag">{planTag}</span> : null}
          <button
            type="button"
            className="hud-toggle-btn"
            title={toggleLabel}
            aria-label={toggleLabel}
            onClick={(event) => {
              event.stopPropagation();
              setHudCollapsed(!collapsed);
            }}
          >
            <svg
              className="hud-toggle-icon"
              viewBox="0 0 16 16"
              width="12"
              height="12"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <polyline points="4 10 8 6 12 10" />
            </svg>
          </button>
        </div>
      </div>
      <div className="hud-body">
        <div className="hud-dim-sub">{dims}</div>
        <div className="hud-metric-row">
          <div className="hud-metric">
            <span className="hud-metric-label">{t("viewer.hudLoadRate")}</span>
            <span className="hud-metric-val hud-accent">{loadRate}</span>
          </div>
          <div className="hud-metric">
            <span className="hud-metric-label">{t("viewer.hudBoxes")}</span>
            <span className="hud-metric-val">
              {totalBoxes.toLocaleString()}
              <span className="hud-unit">{t("viewer.hudBoxUnit")}</span>
            </span>
          </div>
        </div>
        <div className="hud-divider" />
        <div className="hud-cargo-sec">
          <div className="hud-cargo-head">{t("viewer.hudCargo")}</div>
          <div className="hud-cargo-list">
            {cargoRows.length ? cargoRows : <div className="hud-cargo-dim">{t("viewer.hudNoItems")}</div>}
          </div>
        </div>
      </div>
    </div>
  );
}
