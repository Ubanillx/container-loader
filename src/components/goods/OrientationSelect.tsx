"use client";

/**
 * 摆放朝向下拉（旧版 E()，app.deobf.js:154-210）。
 * - 托货不显示（旧版返回空串）；
 * - 禁止翻滚时 disabled，只显示「按录入朝向锁定」；
 * - 其余为 auto + buildOrientationOptions 的唯一朝向列表。
 */
import { useT } from "@/lib/i18n/useT";
import { useAppStore } from "@/lib/store";
import { dimToDisplay } from "@/lib/format";
import type { Goods } from "@/lib/packing/types";
import { buildOrientationOptions } from "@/lib/packing/orientation";
import { applyGoodsOrientation, scheduleTheoryRecompute } from "@/lib/goodsReducer";

export function OrientationSelect({ good }: { good: Goods }) {
  const { t, lang } = useT();
  const unit = useAppStore((s) => s.unit);
  const updateGoods = useAppStore((s) => s.updateGoods);

  if (good.isPallet) return null;

  const wrapTitle = t("goods.orientationTitle");

  if (good.doNotRoll) {
    return (
      <label className="flex items-center gap-1" data-role="orientation-wrap" title={wrapTitle}>
        {t("goods.orientation")}
        <select data-f="orientation" disabled value="auto">
          <option value="auto">{t("goods.orientationLocked")}</option>
        </select>
      </label>
    );
  }

  const options = buildOrientationOptions(good, lang);
  // 旧版 option 文本形式：`400×300×300 mm（长沿柜长、高朝上）`；
  // 尺寸随单位换算、单位后缀固定拼接（buildOrientationOptions 只提供 mm 数值与方位文案）。
  const formatLabel = (label: string, dims: [number, number, number]): string => {
    const converted = dims.map((dim) => dimToDisplay(dim, unit)).join("×");
    return label.replace(/^\d+(?:\.\d+)?×\d+(?:\.\d+)?×\d+(?:\.\d+)?/, `${converted} ${unit}`);
  };
  const selected =
    good.orientation === "auto" || !options.some((option) => option.value === good.orientation)
      ? "auto"
      : good.orientation;

  return (
    <label className="flex items-center gap-1" data-role="orientation-wrap" title={wrapTitle}>
      {t("goods.orientation")}
      <select
        data-f="orientation"
        value={selected}
        onChange={(e) => {
          const value = e.target.value;
          updateGoods(good.id, (g) => applyGoodsOrientation(g, value));
          scheduleTheoryRecompute();
        }}
      >
        <option value="auto">{t("goods.orientationAuto")}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {formatLabel(option.label, option.dims)}
          </option>
        ))}
      </select>
    </label>
  );
}
