"use client";

/**
 * 托盘参数 + 规划预览（旧版 H()，app.deobf.js:342-370）。
 *
 * - 每层/每托/层数/进叉方向字段；perPallet 可改（perPalletManual 反算层数）；
 * - note 文案与颜色：含「已调整」为琥珀，否则绿色；无解/层数为 0 为红色；
 * - 有效时显示 palletPlanText 描述 + 俯视 SVG + A/B 朝向图例。
 */
import { useT } from "@/lib/i18n/useT";
import { useAppStore } from "@/lib/store";
import type { Goods } from "@/lib/packing/types";
import { dimLabel, dimToDisplay } from "@/lib/format";
import { palletLayoutForGood, palletPlanText, type wedgePalletPlan } from "@/lib/packing/pallet";
import { isWedgeGood } from "@/lib/packing/wedge";
import { PalletPlanSvg } from "@/components/ui/PalletPlanSvg";
import { SelectField } from "@/components/ui/SelectField";
import {
  applyGoodsNumber,
  applyGoodsPalletFace,
  scheduleFieldRecompute,
  scheduleTheoryRecompute,
  syncPalletGood,
  useNumberDraft,
} from "@/lib/goodsReducer";

const AUTO_PALLET_FACE = "__auto__";

/** 编号输入（dim/kg 单位换算由调用方决定；draft 保留录入过程文本） */
function NumberField({
  field,
  label,
  value,
  unit,
  dim = false,
  min,
  step,
  placeholder,
  onCommit,
}: {
  field: string;
  label: string;
  value: number | "";
  unit: "mm" | "cm";
  dim?: boolean;
  min?: number;
  step?: string;
  placeholder?: string;
  onCommit: (raw: string) => void;
}) {
  const display = dim && value !== "" ? dimToDisplay(value, unit) : value;
  const draft = useNumberDraft(display);
  return (
    <label className="flex flex-col gap-0.5">
      {label}
      <input
        data-f={field}
        type="number"
        min={min}
        step={step}
        placeholder={placeholder}
        value={draft.value}
        onChange={(e) => {
          draft.onChange(e.target.value);
          onCommit(e.target.value);
        }}
        onBlur={draft.onBlur}
      />
    </label>
  );
}

export function PalletSettings({ good, wedgePlan }: { good: Goods; wedgePlan: ReturnType<typeof wedgePalletPlan> }) {
  const { t } = useT();
  const unit = useAppStore((s) => s.unit);
  const updateGoods = useAppStore((s) => s.updateGoods);

  const handleNumber = (field: string) => (raw: string) => {
    const value = parseFloat(raw) || 0;
    scheduleFieldRecompute(good.id, field);
    updateGoods(good.id, (g) => applyGoodsNumber(g, field, value, unit));
  };

  const wedge = isWedgeGood(good);
  const layout = good.isPallet
    ? (wedge ? wedgePlan?.layout ?? null : palletLayoutForGood(good))
    : null;
  const validLayout = layout && layout.n > 0 && good.palletResolvedLayers > 0 ? layout : null;
  const note = wedge ? "" : good.palletLayerNote || "";
  const noteColor = note.includes("已调整") ? "text-amber-600" : "text-emerald-600";

  return (
    <div className="pallet-settings" data-role="pallet-settings">
      <div className="mark-k mt-0">{t("goods.palletSettings")}</div>

      <div className="grid grid-cols-3 gap-2 mb-2">
        <NumberField
          field="palletL"
          label={dimLabel(t("goods.palletL"), unit)}
          value={good.palletL}
          unit={unit}
          dim
          min={0}
          step="1"
          onCommit={handleNumber("palletL")}
        />
        <NumberField
          field="palletW"
          label={dimLabel(t("goods.palletW"), unit)}
          value={good.palletW}
          unit={unit}
          dim
          min={0}
          step="1"
          onCommit={handleNumber("palletW")}
        />
        <NumberField
          field="palletH"
          label={dimLabel(t("goods.palletH"), unit)}
          value={good.palletH}
          unit={unit}
          dim
          min={0}
          step="1"
          onCommit={handleNumber("palletH")}
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-0.5">
          {t("goods.palletPerLayer")}
          <input
            data-f="palletPerLayer"
            type="number"
            min={1}
            placeholder={t("common.auto")}
            value={good.palletPerLayer > 0 ? good.palletPerLayer : ""}
            onChange={(e) => handleNumber("palletPerLayer")(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-0.5">
          {t("goods.palletLayers")}
          <input
            data-f="palletLayers"
            type="number"
            min={1}
            placeholder={t("common.auto")}
            value={good.palletLayers > 0 ? good.palletLayers : ""}
            onChange={(e) => handleNumber("palletLayers")(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-0.5">
          {t("goods.perPallet")}
          <input
            data-f="perPallet"
            type="number"
            min={1}
            placeholder={t("common.auto")}
            value={good.perPallet ?? ""}
            onChange={(e) => handleNumber("perPallet")(e.target.value)}
          />
        </label>
        <NumberField
          field="palletMaxLoad"
          label={t("goods.palletMaxLoad")}
          value={good.palletMaxLoad}
          unit={unit}
          onCommit={handleNumber("palletMaxLoad")}
        />
        <NumberField field="palletWeight" label={t("goods.palletWeight")} value={good.palletWeight} unit={unit} onCommit={handleNumber("palletWeight")} />
        <label className="flex flex-col gap-0.5">
          {t("goods.forkEntry")}
          <SelectField
            dataF="palletFace"
            value={good.palletFace || AUTO_PALLET_FACE}
            onValueChange={(value) => {
              updateGoods(good.id, (g) => applyGoodsPalletFace(g, value === AUTO_PALLET_FACE ? "" : value));
              syncPalletGood(good.id);
              scheduleTheoryRecompute();
            }}
            options={[
              { value: AUTO_PALLET_FACE, label: t("goods.forkAuto") },
              { value: "long", label: t("goods.forkLong") },
              { value: "short", label: t("goods.forkShort") },
            ]}
          />
        </label>
      </div>

      <div className="pallet-plan mt-2" data-role="pallet-plan">
        {!good.isPallet ? null : !validLayout ? (
          <div className="text-[11px] text-rose-500 italic px-2 py-1">
            {t("goods.palletPlanPrefix")}
            {note || t("goods.palletPlanFallback")}
          </div>
        ) : (
          <>
            <div className={`text-[11px] ${noteColor} mb-1`}>{note}</div>
            <div className="text-[11px] text-[var(--copy)] mb-1">
              <b>{t("goods.palletPlanTitle")}</b> · {wedgePlan ? t(wedgePlan.paired ? "goods.wedgePalletPaired" : "goods.wedgePalletLoose", {
                boxes: wedgePlan.perPallet, layers: wedgePlan.layers, perLayer: wedgePlan.perLayer,
              }) : palletPlanText(good)}
            </div>
            <div className="border border-[var(--border)] bg-[var(--surface)] p-2">
              <PalletPlanSvg layout={validLayout} palletL={good.palletL} palletW={good.palletW} size={220} />
            </div>
            <div className="flex items-center gap-3 text-[10px] text-[var(--muted)] mt-1">
              <span className="inline-flex items-center gap-1">
                <span
                  className="inline-block w-3 h-3 rounded-[2px]"
                  style={{ background: "#fef3c7", border: "1px solid #d97706" }}
                />
                {t("goods.palletLegendA", { dims: `${validLayout.oA[0]}×${validLayout.oA[1]}` })}
              </span>
              {validLayout.rB > 0 && validLayout.oB ? (
                <span className="inline-flex items-center gap-1">
                  <span
                    className="inline-block w-3 h-3 rounded-[2px]"
                    style={{ background: "#dbeafe", border: "1px solid #2563eb" }}
                  />
                  {t("goods.palletLegendB", { dims: `${validLayout.oB[0]}×${validLayout.oB[1]}` })}
                </span>
              ) : null}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
