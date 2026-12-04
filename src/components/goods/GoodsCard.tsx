"use client";

/**
 * 单张货物卡（旧版 B()，app.deobf.js:190-205；联动 app:387-485）。
 * 结构逐块对照旧版：色点 + 名称/删除、长宽高、数量/单重/顶承重/限层、
 * 打托盘/顺序/允许旋转/朝向、托盘参数 + 规划预览、运输标志。
 */
import { useEffect } from "react";
import { useT } from "@/lib/i18n/useT";
import { colorForGood } from "@/lib/colors";
import { dimLabel, dimToDisplay } from "@/lib/format";
import { useAppStore } from "@/lib/store";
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
import { HandlingMarks } from "./HandlingMarks";
import { OrientationSelect } from "./OrientationSelect";
import { PalletSettings } from "./PalletSettings";

/** 卡片数字输入（尺寸字段按单位换算显示；draft 保留 cm 小数录入过程） */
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
  unit: Unit;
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

export function GoodsCard({ id }: { id: number }) {
  const { t } = useT();
  const unit = useAppStore((s) => s.unit);
  const good = useAppStore((s) => s.goods.find((g) => g.id === id));
  const updateGoods = useAppStore((s) => s.updateGoods);
  const removeGoods = useAppStore((s) => s.removeGoods);

  // 旧版 B() 对托货立即渲染 H()：新卡片/导入后首次挂载补一次托盘预览
  useEffect(() => {
    const current = useAppStore.getState().goods.find((g) => g.id === id);
    if (current?.isPallet) syncPalletGood(id);
  }, [id]);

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
    updateGoods(id, (g) => {
      g.isPallet = checked;
    });
    if (checked) syncPalletGood(id);
    scheduleTheoryRecompute();
  };

  const dimStep = unit === "cm" ? "0.1" : "1";

  return (
    <div className={`good-card${good.isPallet ? " pallet-on" : ""}`} data-id={good.id}>
      <div className="flex items-center justify-between mb-2.5 gap-2">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <span className="w-3 h-3 rounded-sm shrink-0" style={{ background: colorForGood(good.id) }} />
          <input
            data-f="name"
            className="font-semibold flex-1 min-w-0"
            value={good.name}
            onChange={(e) => {
              const value = e.target.value;
              updateGoods(id, (g) => applyGoodsName(g, value));
              scheduleTheoryRecompute();
            }}
          />
        </div>
        <button
          data-act="del"
          className="card-del"
          onClick={() => {
            removeGoods(id);
            scheduleTheoryRecompute(0);
          }}
        >
          {t("common.delete")}
        </button>
      </div>

      {/* 第一组：长 × 宽 × 高 3 列同行 */}
      <div className="dim-group grid grid-cols-3 gap-2">
        <NumberField
          field="l"
          label={dimLabel(t("goods.dimL"), unit)}
          value={good.l}
          unit={unit}
          dim
          min={0}
          step={dimStep}
          onCommit={handleNumber("l")}
        />
        <NumberField
          field="w"
          label={dimLabel(t("goods.dimW"), unit)}
          value={good.w}
          unit={unit}
          dim
          min={0}
          step={dimStep}
          onCommit={handleNumber("w")}
        />
        <NumberField
          field="h"
          label={dimLabel(t("goods.dimH"), unit)}
          value={good.h}
          unit={unit}
          dim
          min={0}
          step={dimStep}
          onCommit={handleNumber("h")}
        />
      </div>

      {/* 第二组：数量与单重、承重与层数 */}
      <div className="grid grid-cols-2 gap-2">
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
          onCommit={handleNumber("weight")}
        />
        <NumberField
          field="maxTopWeight"
          label={t("goods.maxTop")}
          value={good.maxTopWeight}
          unit={unit}
          onCommit={handleNumber("maxTopWeight")}
        />
        <NumberField
          field="maxLayers"
          label={t("goods.maxLayers")}
          value={good.maxLayers}
          unit={unit}
          onCommit={handleNumber("maxLayers")}
        />
      </div>

      <div className="opt-row flex flex-wrap items-center gap-1.5 mt-2.5">
        <label className="flex items-center gap-1">
          {t("goods.isPallet")}
          <input
            data-f="isPallet"
            type="checkbox"
            checked={good.isPallet}
            onChange={(e) => handlePalletToggle(e.target.checked)}
          />
        </label>
        <label className="flex items-center gap-1">
          {t("goods.priority")}
          <select
            data-f="priority"
            value={good.priority}
            onChange={(e) => {
              const value = Number(e.target.value);
              updateGoods(id, (g) => applyGoodsPriority(g, value));
              scheduleTheoryRecompute();
            }}
          >
            <option value="1">{t("goods.priority1")}</option>
            <option value="2">{t("goods.priority2")}</option>
            <option value="3">{t("goods.priority3")}</option>
          </select>
        </label>
        <label className={`flex items-center gap-1${good.doNotRoll ? " is-disabled" : ""}`} title={t("goods.rotateTitle")}>
          {t("goods.allowRotate")}
          <input
            data-f="allowRotate"
            type="checkbox"
            checked={good.allowRotate && !good.doNotRoll}
            disabled={good.doNotRoll}
            onChange={(e) => handleCheckbox("allowRotate", e.target.checked)}
          />
        </label>
        <OrientationSelect good={good} />
      </div>

      <PalletSettings good={good} />
      <HandlingMarks good={good} />
    </div>
  );
}
