"use client";

import type { ReactNode } from "react";
import { TriangleAlert } from "lucide-react";
import { AiLabPanel } from "@/components/lab/AiLabPanel";
import { HistoryPanel } from "@/components/history/HistoryPanel";
import { deriveResultMetrics } from "@/components/results/resultMetrics";
import { MobileTabs } from "./MobileTabs";
import { TopmaxLogo } from "./TopmaxLogo";
import { useT } from "@/lib/i18n/useT";
import { useAppStore } from "@/lib/store";

export function WorkspaceHeader({ setup, actions, onEditWeight }: {
  setup: ReactNode;
  actions: ReactNode;
  onEditWeight: (id: number) => void;
}) {
  const { t } = useT();
  const goods = useAppStore((s) => s.goods);
  const { missingWeightGoods } = deriveResultMetrics(null, goods);
  const firstMissing = missingWeightGoods[0];
  const warning = t("results.missingWeightStatus", { n: missingWeightGoods.length.toLocaleString() });

  return (
    <header className="workspace-header">
      <h1 className="workspace-brand" title={t("app.title")}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="brand-icon-img" src="/brand/topmax-icon.ico" alt="" width={26} height={26} />
        <TopmaxLogo className="brand-wordmark" />
        <span className="sr-only">{t("app.workspaceTitle")}</span>
      </h1>
      {setup}
      <MobileTabs />
      {firstMissing ? (
        <button className="weight-pill" type="button" onClick={() => onEditWeight(firstMissing.id)} title={warning} aria-label={warning}>
          <TriangleAlert size={13} strokeWidth={1.75} aria-hidden="true" />
          <span className="weight-pill-label">{warning}</span>
          <span className="weight-pill-count">{missingWeightGoods.length.toLocaleString()}</span>
        </button>
      ) : null}
      {actions}
      <div className="workspace-utilities">
        <HistoryPanel />
        <AiLabPanel />
      </div>
    </header>
  );
}
