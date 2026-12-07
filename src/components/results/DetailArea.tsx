"use client";

import { useT } from "@/lib/i18n/useT";
import { useAppStore } from "@/lib/store";
import { DetailTable } from "./DetailTable";

/**
 * 货物明细（原 He / Re，app.deobf.js:1936-1978）。
 * >20 行自动折叠由 compute 在结果落库时初始化（store.detailCollapsed）。
 */
export function DetailArea({ onSelectGood }: { onSelectGood: (id: number) => void }) {
  const { t } = useT();
  const result = useAppStore((s) => s.result);
  const activeContainer = useAppStore((s) => s.activeContainer);
  const isOverview = useAppStore((s) => s.viewScope === "all" && (s.result?.containers.length ?? 0) > 1);
  const detailCollapsed = useAppStore((s) => s.detailCollapsed);
  const isMobile = useAppStore((s) => s.isMobile);
  const selection = useAppStore((s) => s.selection);
  const setMobilePanel = useAppStore((s) => s.setMobilePanel);
  const requestFocus = useAppStore((s) => s.requestFocus);
  const setSelection = useAppStore((s) => s.setSelection);

  const container = result?.containers[activeContainer];
  const selectGood = (id: number) => {
    if (useAppStore.getState().goods.some((good) => good.id === id)) onSelectGood(id);
  };

  const locate = (itemIdx: number, containerIdx = activeContainer) => {
    // 旧版 gt()：qe=idx → 重绘明细/3D → 浮层；移动端先切「3D 预览」页签
    setSelection({ containerIdx, itemIdx });
    if (isMobile) {
      setMobilePanel("preview");
    }
    requestFocus({ containerIdx, itemIdx });
  };

  return (
    <section id="detailArea" className="tool-card">
      <div className="sec-head">
        <h2>{t("results.detailTitle")}</h2>
      </div>
      {(isOverview ? result?.containers.some(({ items }) => items.length) : container?.items.length) ? <DetailTable
        container={container}
        containers={result?.containers}
        overview={isOverview}
        activeContainer={activeContainer}
        selection={selection}
        collapsed={detailCollapsed}
        onSelectGood={selectGood}
        onLocate={locate}
        isMobile={isMobile}
      /> : <p className="result-empty">{t("empty.noPlacement")}</p>}
    </section>
  );
}
