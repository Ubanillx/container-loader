"use client";

import { CircleCheck, CircleAlert } from "lucide-react";
import { Collapsible } from "radix-ui";
import type { PackingResult } from "@/lib/packing/types";

import { useT } from "@/lib/i18n/useT";

/** 告警列表（原 Pe 中 #warnings 段，app.deobf.js:1904-1910） */
export function collectWarnings(result: PackingResult | null, t: ReturnType<typeof useT>["t"]) {
  if (!result) return [];
  const missingWeightWarning = "部分货物未填写单重，重量与累计承重校验不完整，请装柜前补齐实测重量";
  const warnings = result.warnings.filter((warning) => warning !== missingWeightWarning);
  if (result.spec?.sameSkuStackOnly) {
    warnings.push(t("results.warnSameSku"));
  }
  for (const container of result.containers) {
    for (const warning of container.warnings) {
      if (warning === missingWeightWarning) continue;
      warnings.push(t("results.warnCntr", { index: container.index + 1 }) + warning);
    }
  }
  return warnings;
}

export function WarningsBox({ warnings, weightNotice, defaultOpen }: { warnings: string[]; weightNotice: string | null; defaultOpen?: boolean }) {
  const { t } = useT();
  return (
    <div id="warnings">
      {warnings.length ? (
        <Collapsible.Root defaultOpen={defaultOpen}>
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
