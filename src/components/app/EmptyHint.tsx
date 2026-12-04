"use client";

import { useT } from "@/lib/i18n/useT";

const STEPS = ["empty.stepContainer", "empty.stepCargo", "empty.stepCalculate"] as const;

/** 3D 区空状态（对应原版 #emptyHint，生成方案后隐藏） */
export function EmptyHint({ noPlacement = false }: { noPlacement?: boolean }) {
  const { t } = useT();
  return (
    <div id="emptyHint" className="empty-hint">
      <svg className="empty-blueprint" viewBox="0 0 140 86" width="140" height="86" aria-hidden="true" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path className="blueprint-guides" d="M9 29v39m-3-36 6-6m-6 40 6-6M17 68l85 16M15 65l4 6m81 10 4 5m8-7 24-14m-26 11 4 6m20-20 4 6" />
        <path className="blueprint-top" d="M18 30 43 15l80 16-25 15Z" />
        <path className="blueprint-side" d="M18 30v27l80 16V46Z" />
        <path className="blueprint-door" d="m98 46 25-15v27L98 73Z" />
        <path className="blueprint-ribs" d="m23 35 70 14M23 53l70 14M27 37v15m7-14v15m7-13v15m7-14v15m7-14v15m7-13v15m7-14v15m7-13v15m7-14v15m7-14v15M48 19l65 13M39 24l65 13M30 29l65 13" />
        <path className="blueprint-door-detail" d="m102 48 17-10v18l-17 10Zm8.5-5v18m-4-16v18m8-23v18m-9-4 3-1.8m4-2.5 3-1.8" />
      </svg>
      <div className="empty-title">{t(noPlacement ? "empty.noPlacement" : "empty.title")}</div>
      {noPlacement ? null : (
        <ol className="empty-steps">
          {STEPS.map((step, index) => <li key={step}><span aria-hidden="true">{index + 1}</span>{t(step)}</li>)}
        </ol>
      )}
    </div>
  );
}
