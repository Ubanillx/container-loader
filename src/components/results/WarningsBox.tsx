"use client";

import { useT } from "@/lib/i18n/useT";
import { useAppStore } from "@/lib/store";

/** 告警列表（原 Pe 中 #warnings 段，app.deobf.js:1904-1910） */
export function WarningsBox() {
  const { t } = useT();
  const result = useAppStore((s) => s.result);
  if (!result) return null;

  const warnings = [...result.warnings];
  if (result.spec?.sameSkuStackOnly) {
    warnings.push(t("results.warnSameSku"));
  }
  for (const container of result.containers) {
    for (const warning of container.warnings) {
      warnings.push(t("results.warnCntr", { index: container.index + 1 }) + warning);
    }
  }

  return (
    <div id="warnings" className="mt-3 space-y-1.5 text-sm">
      {warnings.length ? (
        warnings.map((warning, idx) => (
          <div key={idx} className="warn-item">
            {warning}
          </div>
        ))
      ) : (
        <div className="ok-item">{t("results.warnNone")}</div>
      )}
    </div>
  );
}
