"use client";

import { useT } from "@/lib/i18n/useT";
import { useAppStore, type MobilePanel } from "@/lib/store";

const PANELS: MobilePanel[] = ["setup", "preview", "result"];

/** 移动端页签（对应原版 #mTabs） */
export function MobileTabs() {
  const { t } = useT();
  const panel = useAppStore((s) => s.mobilePanel);
  const setPanel = useAppStore((s) => s.setMobilePanel);
  const labels: Record<MobilePanel, string> = {
    setup: t("app.tabSetup"),
    preview: t("app.tabPreview"),
    result: t("app.tabResult"),
  };
  return (
    <nav id="mTabs" className="m-tabs" role="tablist" aria-label={t("app.tabsAria")}>
      {PANELS.map((p) => (
        <button
          key={p}
          type="button"
          className={`m-tab${panel === p ? " is-active" : ""}`}
          data-panel={p}
          role="tab"
          aria-selected={panel === p}
          onClick={() => setPanel(p)}
        >
          {labels[p]}
        </button>
      ))}
    </nav>
  );
}
