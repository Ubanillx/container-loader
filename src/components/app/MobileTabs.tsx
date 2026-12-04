"use client";

import { SegmentedControl } from "@/components/ui/SegmentedControl";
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
  const paneIds = { setup: "leftCol", preview: "midCol", result: "rightCol" };
  return (
    <SegmentedControl
      id="mTabs"
      asNav
      listClassName="m-tabs"
      activeClassName="is-active"
      ariaLabel={t("app.tabsAria")}
      value={panel}
      onValueChange={setPanel}
      items={PANELS.map((value) => ({
        value,
        id: `mTab-${value}`,
        dataPanel: value,
        controls: paneIds[value],
        label: labels[value],
        className: "m-tab",
      }))}
    />
  );
}
