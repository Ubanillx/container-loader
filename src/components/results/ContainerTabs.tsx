"use client";

import { useT } from "@/lib/i18n/useT";
import { useAppStore } from "@/lib/store";

/** 柜页签 + 未装载红 chip（原 Te，app.deobf.js:1912-1935） */
export function ContainerTabs() {
  const { t } = useT();
  const result = useAppStore((s) => s.result);
  const activeContainer = useAppStore((s) => s.activeContainer);
  const setActiveContainer = useAppStore((s) => s.setActiveContainer);
  if (!result) return null;

  const unplacedCount = (result.unplaced ?? []).reduce(
    (sum, item) => sum + (Number(item.count) || 1),
    0
  );

  return (
    <div id="tabs" className="flex flex-wrap gap-2 mt-3">
      {result.containers.map((container, idx) => (
        <button
          key={idx}
          type="button"
          className={`rounded px-3 py-1 text-sm border${idx === activeContainer ? " tab-active" : " bg-white"}`}
          onClick={() => setActiveContainer(idx)}
        >
          {t("results.tab", {
            index: idx + 1,
            rate: (container.loadRate * 100).toFixed(0),
          })}
        </button>
      ))}
      {unplacedCount ? (
        <span className="rounded px-3 py-1 text-sm border border-rose-200 bg-rose-50 text-rose-700">
          {t("results.tabUnplaced", { n: unplacedCount })}
        </span>
      ) : null}
    </div>
  );
}
