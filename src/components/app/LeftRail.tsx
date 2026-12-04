"use client";

import { Layers, PanelLeftOpen, TriangleAlert } from "lucide-react";
import { deriveResultMetrics } from "@/components/results/resultMetrics";
import { Button } from "@/components/ui/Button";
import { colorForGood } from "@/lib/colors";
import { useT } from "@/lib/i18n/useT";
import { useAppStore } from "@/lib/store";

export function LeftRail({ onExpand, onSelectGood, onEditWeight }: {
  onExpand: () => void;
  onSelectGood: (id: number) => void;
  onEditWeight: (id: number) => void;
}) {
  const { t, lang } = useT();
  const goods = useAppStore((state) => state.goods);
  const { missingWeightGoods } = deriveResultMetrics(null, goods);
  const count = goods.length.toLocaleString(lang);
  const missing = missingWeightGoods.length.toLocaleString(lang);
  const warning = t("results.missingWeightStatus", { n: missing });
  return (
    <div className="left-rail">
      <Button variant="ghost" size="xs" className="workspace-icon" data-left-expand="" onClick={onExpand}
        aria-label={t("layout.leftExpand")} title={t("layout.leftExpand")} aria-controls="leftCol" aria-expanded={false}>
        <PanelLeftOpen size={16} aria-hidden="true" />
      </Button>
      <span className="rail-count" title={t("layout.railSkuCount", { n: count })}>
        <Layers size={15} aria-hidden="true" /><span className="sr-only">{t("layout.railSkuCount", { n: count })}</span>
        <span className="rail-badge" aria-hidden="true">{count}</span>
      </span>
      {missingWeightGoods.length > 0 && (
        <button className="rail-weight" type="button" title={warning} aria-label={warning}
          onClick={() => onEditWeight(missingWeightGoods[0].id)}>
          <TriangleAlert size={14} aria-hidden="true" />{missing}
        </button>
      )}
      <div className="rail-skus">
        {goods.slice(0, 12).map((good) => (
          <button key={good.id} type="button" title={good.name} aria-label={good.name} onClick={() => onSelectGood(good.id)}>
            <span style={{ backgroundColor: colorForGood(good.id) }} />
          </button>
        ))}
      </div>
    </div>
  );
}
