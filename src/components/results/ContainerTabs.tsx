"use client";

import { useT } from "@/lib/i18n/useT";
import { useAppStore } from "@/lib/store";

/** 柜页签 + 未装载红 chip（原 Te，app.deobf.js:1912-1935） */
export function ContainerTabs() {
  const { t } = useT();
  const result = useAppStore((s) => s.result);
  const activeContainer = useAppStore((s) => s.activeContainer);
  const setActiveContainer = useAppStore((s) => s.setActiveContainer);
  const containers = result?.containers ?? [];
  const unplacedCount = (result?.unplaced ?? []).reduce(
    (sum, item) => sum + (Number(item.count) || 1),
    0
  );

  return (
    <div id="tabs" className="dock-scope">
      {containers.length === 1 && <span className="dock-scope-single">
        {t("results.scopeSingle", { name: containers[0].spec.name || t("viewer.hudCustom"), i: 1, n: 1 })}
      </span>}
      {containers.length > 1 && containers.map((container, idx) => (
        <button
          key={idx}
          type="button"
          aria-pressed={idx === activeContainer}
          className={idx === activeContainer ? "tab-active" : undefined}
          onClick={() => setActiveContainer(idx)}
        >
          {result?.fleetPlan ? `${container.spec.name} · ` : ""}{t("results.tab", {
            index: (idx + 1).toLocaleString(),
            rate: (container.loadRate * 100).toFixed(1),
          })}
        </button>
      ))}
      {unplacedCount ? (
        <span className="unplaced-chip rounded-[3px]">
          {t("results.tabUnplaced", { n: unplacedCount.toLocaleString() })}
        </span>
      ) : null}
    </div>
  );
}
