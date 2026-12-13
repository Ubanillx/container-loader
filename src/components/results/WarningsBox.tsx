"use client";

import { CircleCheck, CircleAlert } from "lucide-react";
import { Collapsible } from "radix-ui";
import type { Lang, PackingResult } from "@/lib/packing/types";

import { useT } from "@/lib/i18n/useT";
import { localizePackingWarning } from "@/lib/i18n/packingWarnings";
import { AUTO_QUANTITY_NOTICE } from "@/lib/packing/constants";

/** 告警列表（原 Pe 中 #warnings 段，app.deobf.js:1904-1910） */
export function collectWarnings(result: PackingResult | null, activeIndex: number, t: ReturnType<typeof useT>["t"], allContainers = false, lang: Lang = "zh-CN") {
  if (!result) return [];
  const missingWeightWarning = "部分货物未填写单重，重量与累计承重校验不完整，请装柜前补齐实测重量";
  const local = (warning: string) => localizePackingWarning(lang, warning);
  // Fleet results also copy each container's warnings to the result root.
  const containerWarnings = new Set(result.fleetPlan ? result.containers.flatMap((container) => container.warnings) : []);
  const warnings = result.warnings.filter((warning) => warning !== missingWeightWarning && warning !== AUTO_QUANTITY_NOTICE && !containerWarnings.has(warning));
  // Already translated: added by the UI, not by the engine.
  const uiWarnings = new Set<string>();
  if (result.spec?.sameSkuStackOnly) {
    const sameSku = t("results.warnSameSku");
    uiWarnings.add(sameSku);
    warnings.push(sameSku);
  }
  const scopedContainers = allContainers ? result.containers.map((container, index) => ({ container, index }))
    : result.containers[activeIndex] ? [{ container: result.containers[activeIndex], index: activeIndex }] : [];
  return [
    ...warnings.map((warning) => uiWarnings.has(warning) ? warning : t("results.warningFleetScope", { warning: local(warning) })),
    ...scopedContainers.flatMap(({ container, index }) => (container.warnings ?? [])
      .filter((warning) => warning !== missingWeightWarning)
      .map((warning) => t("results.warningContainerScope", { n: index + 1, warning: local(warning) }))),
  ];
}

export function WarningsBox({ warnings, weightNotice }: { warnings: string[]; weightNotice: string | null }) {
  const { t } = useT();
  return (
    <div id="warnings">
      {warnings.length ? (
        <Collapsible.Root defaultOpen>
          <Collapsible.Trigger className="warning-toggle">
            <CircleAlert strokeWidth={1.75} size={13} aria-hidden="true" />
            {t("results.warningsCount", { n: warnings.length.toLocaleString() })}
          </Collapsible.Trigger>
          <Collapsible.Content className="warning-items space-y-1" forceMount>
            {warnings.map((warning, idx) => (
              <div key={idx} className="warn-item"><span>{warning}</span></div>
            ))}
          </Collapsible.Content>
        </Collapsible.Root>
      ) : weightNotice ? null : (
        <div className="ok-item"><CircleCheck strokeWidth={1.75} size={13} aria-hidden="true" /> <span>{t("results.warnNone")}</span></div>
      )}
      {weightNotice && <div className="warn-item"><CircleAlert size={13} aria-hidden="true" /><span>{weightNotice}</span></div>}
    </div>
  );
}
