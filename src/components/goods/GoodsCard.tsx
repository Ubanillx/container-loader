"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { SelectField } from "@/components/ui/SelectField";
import { Switch } from "@/components/ui/Switch";
import { colorForGood } from "@/lib/colors";

/**
 * 单张货物卡（旧版 B()，app.deobf.js:190-205；联动 app:387-485）。
 * 保留旧版字段联动，常用字段常驻，装载规则、托盘和运输标志分节。
 */
import { useT } from "@/lib/i18n/useT";
import { dimLabel, dimToDisplay } from "@/lib/format";
import { useAppStore } from "@/lib/store";
import { useLayoutStore } from "@/lib/layoutStore";
import { palletLevelLayoutUI } from "@/lib/packing/pallet";
import type { Unit } from "@/lib/packing/types";
import {
  applyGoodsCheckbox,
  applyGoodsName,
  applyGoodsNumber,
  applyGoodsPriority,
  scheduleFieldRecompute,
  scheduleTheoryRecompute,
  syncPalletGood,
  useNumberDraft,
} from "@/lib/goodsReducer";
import { HandlingMarks, HandlingMarksSummary } from "./HandlingMarks";
import { OrientationSelect } from "./OrientationSelect";
import { PalletSettings } from "./PalletSettings";
import { SkuSection } from "./SkuSection";

/** 卡片数字输入（尺寸字段按单位换算显示；draft 保留 cm 小数录入过程） */
function NumberField({
  field,
  label,
  value,
  unit,
  dim = false,
  step,
  placeholder,
  missing = false,
  onCommit,
}: {
  field: string;
  label: string;
  value: number | "";
  unit: Unit;
  dim?: boolean;
  step?: string;
  placeholder?: string;
  missing?: boolean;
  onCommit: (raw: string) => void;
}) {
  const display = dim ? (typeof value === "number" && value > 0 ? dimToDisplay(value, unit) : "") : value;
  const draft = useNumberDraft(display);
  const input = (
    <input
      data-f={field}
      aria-label={dim ? dimLabel(label, unit) : undefined}
      className={missing ? "weight-input-missing" : undefined}
      type="number"
      min={dim ? 0 : undefined}
      step={step}
      placeholder={placeholder}
      value={draft.value}
      onChange={(e) => {
        draft.onChange(e.target.value);
        onCommit(e.target.value);
      }}
      onBlur={draft.onBlur}
    />
  );
  if (dim) return input;
  return (
    <label className={`number-field field-${field} flex flex-col gap-0.5`}>
      {label}
      {input}
    </label>
  );
}

export function GoodsCard({ id }: { id: number }) {
  const { t, lang } = useT();
  const unit = useAppStore((s) => s.unit);
  const good = useAppStore((s) => s.goods.find((g) => g.id === id));
  const updateGoods = useAppStore((s) => s.updateGoods);
  const removeGoods = useAppStore((s) => s.removeGoods);
  const sections = useLayoutStore((s) => s.skuSections);
  const [palletDismissed, setPalletDismissed] = useState(false);

  if (!good) return null;

  const handleNumber = (field: string) => (raw: string) => {
    const value = parseFloat(raw) || 0;
    scheduleFieldRecompute(id, field);
    updateGoods(id, (g) => applyGoodsNumber(g, field, value, unit));
  };

  const handleCheckbox = (field: string, checked: boolean) => {
    updateGoods(id, (g) => applyGoodsCheckbox(g, field, checked));
    scheduleTheoryRecompute();
  };

  const handlePalletToggle = (checked: boolean) => {
    setPalletDismissed(false);
    updateGoods(id, (g) => {
      g.isPallet = checked;
    });
    if (checked) syncPalletGood(id);
    scheduleTheoryRecompute();
  };

  const dimStep = unit === "cm" ? "0.1" : "1";
  const palletOpen = good.isPallet && !palletDismissed;
  const palletLayout = good.isPallet ? palletLevelLayoutUI(good.palletL, good.palletW, good.l, good.w, good.palletPerLayer) : null;
  const rulesSummary = [
    good.priority !== 2 && `${t("goods.priority")} ${good.priority}`,
    good.doNotRoll ? t("goods.orientationLocked") : !good.allowRotate && t("goods.rotationOff"),
    !good.isPallet && !good.doNotRoll && good.orientation !== "auto" && t("goods.orientationFixed"),
    good.maxTopWeight > 0 && t("goods.topWeightSummary", { n: good.maxTopWeight.toLocaleString(lang) }),
    good.maxLayers > 0 && t("goods.layersSummary", { n: good.maxLayers.toLocaleString(lang) }),
  ].filter(Boolean);
  const ruleLabel = rulesSummary.length ? rulesSummary.join(" · ") : t("goods.sectionDefault");
  const palletSummary = palletLayout && palletLayout.n > 0 && good.palletResolvedLayers > 0
    ? `${[good.palletL, good.palletW].map((value) => dimToDisplay(value, unit).toLocaleString(lang)).join("×")} ${unit} · ${t("goods.palletLayerSummary", { n: palletLayout.n.toLocaleString(lang) })}`
    : <span className="stat-warning">{t("goods.palletNeedsFix")}</span>;
  const setSection = (section: "rules" | "marks", open: boolean) =>
    useLayoutStore.setState((state) => ({ skuSections: { ...state.skuSections, [section]: open } }));

  return (
    <div className={`good-card${good.isPallet ? " pallet-on" : ""}`} data-id={good.id}>
      <header className="sku-inspector-head">
        <h3 title={t("goods.editing", { name: good.name })}>
          <span className="sku-dot" style={{ backgroundColor: colorForGood(id) }} aria-hidden="true" />
          <span>{good.name}</span>
        </h3>
        <Button data-act="del" variant="ghost" size="xs" className="card-del" onClick={() => {
          removeGoods(id);
          scheduleTheoryRecompute(0);
        }}>
          <Trash2 strokeWidth={1.75} size={12} aria-hidden="true" />
          {t("common.delete")}
        </Button>
      </header>
      <div className="sku-core">
        <label className="good-name-field flex flex-col gap-0.5">
          {t("results.colName")}
          <input
            data-f="name"
            className="font-medium"
            value={good.name}
            onChange={(e) => {
              const value = e.target.value;
              updateGoods(id, (g) => applyGoodsName(g, value));
              scheduleTheoryRecompute();
            }}
          />
        </label>
        <fieldset className="dim-group">
          <legend>{t("goods.dimL")} × {t("goods.dimW")} × {t("goods.dimH")}</legend>
          <div className="dim-composite">
            <NumberField field="l" label={t("goods.dimL")} value={good.l} unit={unit} dim step={dimStep} placeholder={t("goods.dimPlaceholder")} missing={!(good.l > 0)} onCommit={handleNumber("l")} />
            <span aria-hidden="true">×</span>
            <NumberField field="w" label={t("goods.dimW")} value={good.w} unit={unit} dim step={dimStep} placeholder={t("goods.dimPlaceholder")} missing={!(good.w > 0)} onCommit={handleNumber("w")} />
            <span aria-hidden="true">×</span>
            <NumberField field="h" label={t("goods.dimH")} value={good.h} unit={unit} dim step={dimStep} placeholder={t("goods.dimPlaceholder")} missing={!(good.h > 0)} onCommit={handleNumber("h")} />
            <span className="dim-unit" aria-hidden="true">{unit}</span>
          </div>
        </fieldset>

        <NumberField
          field="qty"
          label={t("goods.qty")}
          value={good.qty}
          unit={unit}
          placeholder={t("goods.qtyPlaceholder")}
          onCommit={handleNumber("qty")}
        />
        <NumberField
          field="weight"
          label={t("goods.weight")}
          value={good.weight}
          unit={unit}
          missing={!(good.weight > 0)}
          onCommit={handleNumber("weight")}
        />
      </div>

      <SkuSection title={t("goods.sectionRules")} open={sections.rules} onOpenChange={(open) => setSection("rules", open)}
        summary={!sections.rules && <span title={ruleLabel}>{ruleLabel}</span>}>
        <div className="opt-row sku-options sku-rules-grid">
          <label className="flex items-center gap-1">
            {t("goods.priority")}
            <SelectField
              dataF="priority"
              value={String(good.priority)}
              variant="compact"
              onValueChange={(value) => {
                updateGoods(id, (g) => applyGoodsPriority(g, Number(value)));
                scheduleTheoryRecompute();
              }}
              options={[
                { value: "1", label: t("goods.priority1") },
                { value: "2", label: t("goods.priority2") },
                { value: "3", label: t("goods.priority3") },
              ]}
            />
          </label>
          <label className={`flex items-center gap-1${good.doNotRoll ? " is-disabled" : ""}`} title={t("goods.rotateTitle")}>
            {t("goods.allowRotate")}
            <Switch
              dataF="allowRotate"
              checked={good.allowRotate && !good.doNotRoll}
              disabled={good.doNotRoll}
              onCheckedChange={(checked) => handleCheckbox("allowRotate", checked)}
            />
          </label>
          <OrientationSelect good={good} />
          <NumberField field="maxTopWeight" label={t("goods.maxTop")} value={good.maxTopWeight} unit={unit} onCommit={handleNumber("maxTopWeight")} />
          <NumberField field="maxLayers" label={t("goods.maxLayers")} value={good.maxLayers} unit={unit} onCommit={handleNumber("maxLayers")} />
        </div>
      </SkuSection>

      <SkuSection title={t("goods.sectionPallet")} open={palletOpen} disabled={!good.isPallet}
        summary={good.isPallet && (!palletOpen || !palletLayout?.n || !good.palletResolvedLayers) && palletSummary}
        onOpenChange={(open) => setPalletDismissed(!open)}
        action={<Switch dataF="isPallet" ariaLabel={t("goods.isPallet")} checked={good.isPallet} onCheckedChange={handlePalletToggle} />}>
        <PalletSettings good={good} />
      </SkuSection>
      <SkuSection title={t("goods.handlingMarksLabel")} open={sections.marks} onOpenChange={(open) => setSection("marks", open)}
        summary={!sections.marks && <HandlingMarksSummary good={good} />}>
        <HandlingMarks good={good} />
      </SkuSection>
    </div>
  );
}
