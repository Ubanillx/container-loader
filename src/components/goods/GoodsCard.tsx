"use client";

import { Boxes, MousePointer2, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { SelectField } from "@/components/ui/SelectField";
import { Switch } from "@/components/ui/Switch";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { colorForGood } from "@/lib/colors";

/**
 * 单张货物卡（旧版 B()，app.deobf.js:190-205；联动 app:387-485）。
 * 保留旧版字段联动，常用字段常驻，装载规则、托盘和运输标志分节。
 */
import { useT } from "@/lib/i18n/useT";
import { dimLabel, dimToDisplay } from "@/lib/format";
import { useAppStore } from "@/lib/store";
import { useLayoutStore } from "@/lib/layoutStore";
import { palletLayoutForGood } from "@/lib/packing/pallet";
import { canUseSlipSheet } from "@/lib/packing/slipSheets";
import { palletPreviewSources, selectFeasiblePalletSpec } from "@/lib/packing/palletPreview";
import { canPairWedge, goodVolume, isWedgeGood, validLShapeCutout, validWedgeHeight } from "@/lib/packing/wedge";
import type { Unit } from "@/lib/packing/types";
import {
  applyGoodsCheckbox,
  applyGoodsName,
  applyGoodsNumber,
  applyGoodsPriority,
  applyGoodsShape,
  scheduleFieldRecompute,
  scheduleTheoryRecompute,
  syncPalletGood,
  useNumberDraft,
} from "@/lib/goodsReducer";
import { HandlingMarks, HandlingMarksSummary } from "./HandlingMarks";
import { effectiveOrientationCodes, ORIENTATION_CODES } from "@/lib/packing/orientation";
import { OrientationPicker } from "./OrientationPicker";
import { PalletSettings } from "./PalletSettings";
import { ShapeParamHelp } from "./ShapeParamHelp";
import { SkuSection } from "./SkuSection";
import { FactoryInput } from "./FactoryDialog";

/** 卡片数字输入（尺寸字段按单位换算显示；draft 保留 cm 小数录入过程） */
function NumberField({
  field,
  label,
  value,
  unit,
  dim = false,
  dimSuffix = false,
  step,
  placeholder,
  title,
  missing = false,
  invalid = false,
  onCommit,
}: {
  field: string;
  label: string;
  value: number | "";
  unit: Unit;
  dim?: boolean;
  dimSuffix?: boolean;
  step?: string;
  placeholder?: string;
  title?: string;
  missing?: boolean;
  invalid?: boolean;
  onCommit: (raw: string) => void;
}) {
  const display = dim && step === "any" && typeof value === "number"
    ? Number((value / (unit === "cm" ? 10 : 1)).toPrecision(12))
    : dim ? (typeof value === "number" && value > 0 ? dimToDisplay(value, unit) : "") : value;
  const draft = useNumberDraft(display);
  const stateClass = invalid ? "field-input-invalid" : missing ? "weight-input-missing" : undefined;
  const input = (
    <input
      data-f={field}
      aria-label={dim && !dimSuffix ? dimLabel(label, unit) : undefined}
      className={stateClass}
      aria-invalid={invalid || missing || undefined}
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
  if (dim && !dimSuffix) return input;
  if (dimSuffix) {
    return (
      <label className={`dim-sub-field field-${field} flex flex-col gap-0.5`} title={title}>
        <span>{label}</span>
        <span className={`dim-sub-box${invalid ? " is-invalid" : missing ? " is-missing" : ""}`}>
          {input}
          <span className="dim-unit" aria-hidden="true">{unit}</span>
        </span>
      </label>
    );
  }
  return (
    <label className={`number-field field-${field} flex flex-col gap-0.5`} title={title}>
      <span>{label}</span>
      {input}
    </label>
  );
}

export function GoodsCard({ id }: { id: number }) {
  const { t, lang } = useT();
  const unit = useAppStore((s) => s.unit);
  const good = useAppStore((s) => s.goods.find((g) => g.id === id));
  const fleet = useAppStore((s) => s.fleet);
  const container = useAppStore((s) => s.container);
  const mode = useAppStore((s) => s.mode);
  const result = useAppStore((s) => s.result);
  const activeContainer = useAppStore((s) => s.activeContainer);
  const computing = useAppStore((s) => s.computing);
  const openSlipSheet = useAppStore((s) => s.openSlipSheet);
  const updateGoods = useAppStore((s) => s.updateGoods);
  const removeGoods = useAppStore((s) => s.removeGoods);
  const sections = useLayoutStore((s) => s.skuSections);
  const [palletDismissed, setPalletDismissed] = useState(false);
  const [sheetsCollapsed, setSheetsCollapsed] = useState(false);
  const wedgePallet = useMemo(() => good?.isPallet && isWedgeGood(good)
    ? selectFeasiblePalletSpec(good, palletPreviewSources(mode, fleet, container), container).wedgePlan : null, [good, mode, fleet, container]);

  if (!good) return null;

  const handleNumber = (field: string) => (raw: string) => {
    const value = parseFloat(raw) || 0;
    scheduleFieldRecompute(id, field);
    updateGoods(id, (g) => applyGoodsNumber(g, field, value, unit));
  };

  const handleCheckbox = (field: string, checked: boolean) => {
    updateGoods(id, (g) => applyGoodsCheckbox(g, field, checked));
    if (good.isPallet) syncPalletGood(id);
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
  const hasBoxes = (container: NonNullable<typeof result>["containers"][number]) =>
    container.items.some((item) => item.refId === id && canUseSlipSheet(item));
  const sheetContainer = result?.containers[activeContainer] && hasBoxes(result.containers[activeContainer])
    ? activeContainer : result?.containers.findIndex(hasBoxes) ?? -1;
  const sheetCount = result?.containers[sheetContainer]?.slipSheets?.length ?? 0;
  const sheetSummary = sheetContainer < 0 ? t("sheet.afterCompute") : [
    t("results.containerNumber", { n: sheetContainer + 1 }),
    sheetCount ? t("sheet.existing", { n: sheetCount }) : t("sheet.none"),
  ].join(" · ");
  const wedge = isWedgeGood(good);
  const lShape = good.shape === "l_shaped";
  const palletLayout = good.isPallet ? (wedge ? wedgePallet?.layout ?? null : palletLayoutForGood(good)) : null;
  const validHeight = validWedgeHeight(good);
  const highLabel = t(wedge && !lShape ? "goods.dimH1" : "goods.dimH");
  const l2Empty = good.l2 === undefined || good.l2 === 0;
  const l2Invalid = lShape && !l2Empty && !validLShapeCutout(good.l2, good.l);
  const h2Empty = lShape || good.shape === "trapezoid" ? good.h2 === undefined || good.h2 === 0 : good.h2 === undefined;
  const h2Invalid = lShape
    ? !h2Empty && !validLShapeCutout(good.h2, good.h)
    : wedge && !h2Empty && !validHeight;
  const hasRangeError = l2Invalid || h2Invalid;
  const selectedOrientations = good.isPallet ? [] : effectiveOrientationCodes(good);
  const orientationSummary = selectedOrientations.length === 1
    ? t("goods.orientSummaryLocked", { code: selectedOrientations[0] })
    : selectedOrientations.length > 1 && t("goods.orientSummaryCount", { n: selectedOrientations.length, total: ORIENTATION_CODES.length });
  const rulesSummary = [
    good.priority !== 2 && `${t("goods.priority")} ${good.priority}`,
    orientationSummary,
    good.isPallet && (good.doNotRoll ? t("goods.orientationLocked") : !good.allowRotate && t("goods.rotationOff")),
    good.maxTopWeight > 0 && t("goods.topWeightSummary", { n: good.maxTopWeight.toLocaleString(lang) }),
    good.maxLayers > 0 && t("goods.layersSummary", { n: good.maxLayers.toLocaleString(lang) }),
  ].filter(Boolean);
  const ruleLabel = rulesSummary.length ? rulesSummary.join(" · ") : t("goods.sectionDefault");
  const palletSummary = palletLayout && palletLayout.n > 0 && good.palletResolvedLayers > 0
    ? `${[good.palletL, good.palletW].map((value) => dimToDisplay(value, unit).toLocaleString(lang)).join("×")} ${unit} · ${t("goods.palletLayerSummary", { n: (wedgePallet?.perLayer ?? palletLayout.n).toLocaleString(lang) })}`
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
        <div className="sku-shape">
          <SegmentedControl value={good.shape ?? "box"} ariaLabel={t("goods.shape")} listClassName="sku-shape-control"
            items={(["box", "triangle", "trapezoid", "l_shaped"] as const).map((value) => ({ value, label: t(`goods.shape.${value}`) }))}
            onValueChange={(shape) => {
              if (shape === (good.shape ?? "box")) return;
              updateGoods(id, (g) => applyGoodsShape(g, shape));
              if (good.isPallet) syncPalletGood(id);
              scheduleTheoryRecompute();
            }} />
          <ShapeParamHelp activeShape={good.shape} />
        </div>
        <fieldset className="dim-group">
          <legend>{t("goods.dimL")} × {t("goods.dimW")} × {highLabel}</legend>
          <div className="dim-composite">
            <NumberField field="l" label={t("goods.dimL")} value={good.l} unit={unit} dim step={dimStep} placeholder={t("goods.dimPlaceholder")} missing={!(good.l > 0)} onCommit={handleNumber("l")} />
            <span aria-hidden="true">×</span>
            <NumberField field="w" label={t("goods.dimW")} value={good.w} unit={unit} dim step={dimStep} placeholder={t("goods.dimPlaceholder")} missing={!(good.w > 0)} onCommit={handleNumber("w")} />
            <span aria-hidden="true">×</span>
            <NumberField field="h" label={highLabel} value={good.h} unit={unit} dim step={dimStep} placeholder={t("goods.dimPlaceholder")} missing={!(good.h > 0)} onCommit={handleNumber("h")} />
            <span className="dim-unit" aria-hidden="true">{unit}</span>
          </div>
          {lShape && (
            <div className="dim-extra-grid dim-extra-2">
              <NumberField
                field="l2"
                label={t("goods.dimL2Label")}
                value={l2Empty ? "" : good.l2 ?? ""}
                unit={unit}
                dim
                dimSuffix
                step="any"
                placeholder={t("goods.dimPlaceholder")}
                missing={l2Empty}
                invalid={l2Invalid}
                onCommit={handleNumber("l2")}
              />
              <NumberField
                field="h2"
                label={t("goods.dimCutoutHLabel")}
                value={h2Empty ? "" : good.h2 ?? ""}
                unit={unit}
                dim
                dimSuffix
                step="any"
                placeholder={t("goods.dimPlaceholder")}
                missing={h2Empty}
                invalid={h2Invalid}
                onCommit={handleNumber("h2")}
              />
            </div>
          )}
          {wedge && !lShape && (
            <div className="dim-extra-grid dim-extra-1">
              <NumberField
                field="h2"
                label={t("goods.dimH2Label")}
                value={good.shape === "triangle" ? (good.h2 ?? 0) : (h2Empty ? "" : good.h2 ?? "")}
                unit={unit}
                dim
                dimSuffix
                step="any"
                placeholder={good.shape === "triangle" ? "0" : t("goods.dimPlaceholder")}
                missing={good.shape === "trapezoid" && h2Empty}
                invalid={h2Invalid}
                onCommit={handleNumber("h2")}
              />
            </div>
          )}
          {lShape && (
            <p className={`wedge-hint${hasRangeError ? " is-error" : ""}`}>
              {validHeight && good.l > 0 && good.w > 0 && good.h > 0
                ? `${(goodVolume(good) / 1e9).toLocaleString(lang, { maximumFractionDigits: 4 })} m³ · ${t("goods.lShapeFormula")} · ${t(canPairWedge(good) ? "goods.lShapePairOn" : "goods.lShapePairOff")}`
                : t("goods.lShapeRange")}
            </p>
          )}
          {wedge && !lShape && (
            <p className={`wedge-hint${hasRangeError ? " is-error" : ""}`}>
              {validHeight && good.l > 0 && good.w > 0 && good.h > 0
                ? `${(goodVolume(good) / 1e9).toLocaleString(lang, { maximumFractionDigits: 4 })} m³ · ${t(canPairWedge(good) ? "goods.wedgeSlopePair" : "goods.wedgeSlope")}`
                : t(good.shape === "triangle" ? "goods.wedgeTriangleRange" : "goods.wedgeTrapezoidRange")}
            </p>
          )}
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

      {mode === "auto" && <FactoryInput value={good.group ?? ""} onChange={(value) => {
        updateGoods(id, g => { g.group = value; });
        scheduleTheoryRecompute();
      }} />}
      <SkuSection title={t("goods.sectionRules")} open={sections.rules} onOpenChange={(open) => setSection("rules", open)}
        summary={!sections.rules && <span title={ruleLabel}>{ruleLabel}</span>}>
        <div className="opt-row sku-options sku-rules-stack">
          <OrientationPicker good={good} />
          <div className="sku-rules-fields">
            <label className="sku-rule-field field-priority flex flex-col gap-0.5">
              <span>{t("goods.priority")}</span>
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
            <NumberField
              field="maxTopWeight"
              label={t("goods.maxTop")}
              title={t("goods.maxTopTitle")}
              placeholder={t("goods.unlimitedPlaceholder")}
              value={good.maxTopWeight}
              unit={unit}
              onCommit={handleNumber("maxTopWeight")}
            />
            <NumberField
              field="maxLayers"
              label={t("goods.maxLayers")}
              title={t("goods.maxLayersTitle")}
              placeholder={t("goods.unlimitedPlaceholder")}
              value={good.maxLayers}
              unit={unit}
              onCommit={handleNumber("maxLayers")}
            />
          </div>
          <div className="sku-rules-toggles">
            <label className={`sku-rule-toggle${good.doNotRoll ? " is-disabled" : ""}`} title={t("goods.rotateTitle")}>
              <span>{t("goods.allowRotate")}</span>
              <Switch
                dataF="allowRotate"
                checked={good.allowRotate && !good.doNotRoll}
                disabled={good.doNotRoll}
                onCheckedChange={(checked) => handleCheckbox("allowRotate", checked)}
              />
            </label>
            {wedge && (
              <label className={`sku-rule-toggle${good.doNotRoll ? " is-disabled" : ""}`}>
                <span>{t("goods.allowWedgePair")}</span>
                <Switch
                  dataF="allowWedgePair"
                  checked={canPairWedge(good)}
                  disabled={good.doNotRoll}
                  onCheckedChange={(checked) => handleCheckbox("allowWedgePair", checked)}
                />
              </label>
            )}
          </div>
        </div>
      </SkuSection>

      <SkuSection title={t("goods.sectionPallet")} open={palletOpen} disabled={!good.isPallet}
        summary={good.isPallet && (!palletOpen || !palletLayout?.n || !good.palletResolvedLayers) && palletSummary}
        onOpenChange={(open) => setPalletDismissed(!open)}
        action={<Switch dataF="isPallet" ariaLabel={t("goods.isPallet")} checked={good.isPallet} onCheckedChange={handlePalletToggle} />}>
        <PalletSettings good={good} wedgePlan={wedgePallet} />
      </SkuSection>
      {!good.isPallet && <SkuSection title={t("sheet.title")} open={sheetContainer >= 0 && !sheetsCollapsed}
        disabled={sheetContainer < 0} onOpenChange={(open) => setSheetsCollapsed(!open)} summary={sheetSummary}>
        <div className="sku-slip-sheet">
          <Button size="xs" disabled={computing} onClick={() => openSlipSheet(sheetContainer, "batch")}>
            <Boxes size={16} aria-hidden="true" />{t("sheet.batch")}
          </Button>
          <Button size="xs" disabled={computing} onClick={() => openSlipSheet(sheetContainer, "manual")}>
            <MousePointer2 size={16} aria-hidden="true" />{t("sheet.manual")}
          </Button>
        </div>
      </SkuSection>}
      <SkuSection title={t("goods.handlingMarksLabel")} open={sections.marks} onOpenChange={(open) => setSection("marks", open)}
        summary={!sections.marks && <HandlingMarksSummary good={good} />}>
        <HandlingMarks good={good} />
      </SkuSection>
    </div>
  );
}
