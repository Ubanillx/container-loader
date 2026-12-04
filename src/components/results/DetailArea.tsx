"use client";

import { useT } from "@/lib/i18n/useT";
import { useAppStore } from "@/lib/store";
import { aggregateUnplaced, DetailTable } from "./DetailTable";

/**
 * 货物明细（原 He / Re，app.deobf.js:1936-1978）。
 * >20 行自动折叠由 compute 在结果落库时初始化（store.detailCollapsed）。
 */
export function DetailArea() {
  const { t } = useT();
  const result = useAppStore((s) => s.result);
  const activeContainer = useAppStore((s) => s.activeContainer);
  const detailCollapsed = useAppStore((s) => s.detailCollapsed);
  const isMobile = useAppStore((s) => s.isMobile);
  const selection = useAppStore((s) => s.selection);
  const setActiveContainer = useAppStore((s) => s.setActiveContainer);
  const setDetailCollapsed = useAppStore((s) => s.setDetailCollapsed);
  const setMobilePanel = useAppStore((s) => s.setMobilePanel);
  const requestFocus = useAppStore((s) => s.requestFocus);
  const setSelection = useAppStore((s) => s.setSelection);

  if (!result) return null;

  const container = result.containers[activeContainer];
  const unplacedGroups = aggregateUnplaced(result);
  const rowCount = (container ? container.items.length : 0) + unplacedGroups.length;

  const locate = (itemIdx: number) => {
    // 旧版 gt()：qe=idx → 重绘明细/3D → 浮层；移动端先切「3D 预览」页签
    setSelection({ containerIdx: activeContainer, itemIdx });
    if (isMobile) {
      setMobilePanel("preview");
    }
    requestFocus({ containerIdx: activeContainer, itemIdx });
  };

  return (
    <section id="detailArea" className="tool-card">
      <div className="sec-head">
        <span className="sec-num">5</span>
        <h2>{t("results.detailTitle")}</h2>
        <span id="detailHint" className="sec-hint">
          {isMobile ? t("results.detailHintTap") : t("results.detailHintDouble")}
        </span>
        <button
          id="btnDetailToggle"
          type="button"
          className="btn btn-soft btn-xs ml-auto"
          aria-expanded={!detailCollapsed}
          onClick={() => setDetailCollapsed(!detailCollapsed)}
        >
          {detailCollapsed ? t("results.expandDetail") : t("results.collapseDetail")}
        </button>
      </div>
      <p className="table-swipe-hint m-only">{t("results.swipeHint")}</p>
      {detailCollapsed ? (
        <div
          id="detailCollapsedSummary"
          className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-semibold text-slate-600"
        >
          {t("results.collapsedPrefix")}
          {container ? t("results.collapsedCntr", { index: activeContainer + 1 }) : ""}
          {rowCount}
          {t("results.collapsedCount", { n: rowCount })}
        </div>
      ) : null}
      <DetailTable
        result={result}
        container={container}
        activeContainer={activeContainer}
        selection={selection}
        collapsed={detailCollapsed}
        onActivateRow={(itemIdx) => {
          // 桌面端单击不定位（保真：只有 dblclick 生效）
          if (!isMobile) return;
          setActiveContainer(activeContainer);
          locate(itemIdx);
        }}
        onActivateRowDouble={(itemIdx) => {
          if (isMobile) return;
          locate(itemIdx);
        }}
      />
    </section>
  );
}
