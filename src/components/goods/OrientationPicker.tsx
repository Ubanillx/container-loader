"use client";

import { useId } from "react";
import { Check, LockKeyhole } from "lucide-react";
import { Checkbox as RadixCheckbox } from "radix-ui";
import { dimToDisplay } from "@/lib/format";
import { applyGoodsOrientationCodes, scheduleTheoryRecompute } from "@/lib/goodsReducer";
import { useT } from "@/lib/i18n/useT";
import { fitsStraight, recoveryMessage, recoveryShortfall, tiltEntries } from "@/lib/packing/tiltLoading";
import { packingContainerSpec } from "@/lib/packing/job";
import { effectiveOrientationCodes, ORIENTATION_CODES, orientationDims, type OrientationCode } from "@/lib/packing/orientation";
import type { Goods } from "@/lib/packing/types";
import { useAppStore } from "@/lib/store";
import { OrientationThumb } from "./OrientationThumb";

const presets = [
  { label: "goods.orientAll", codes: ORIENTATION_CODES },
  { label: "goods.orientFlat", codes: ["LWH", "WLH"] },
  { label: "goods.orientForward", codes: ["LWH"] },
] as const;

export function OrientationPicker({ good }: { good: Goods }) {
  const { t, lang } = useT();
  const id = useId();
  const unit = useAppStore((s) => s.unit);
  const container = useAppStore((s) => s.container);
  const source = useAppStore((s) => s.fleetEnabled && s.fleet.length === 1 ? s.fleet[0] : undefined);
  const spec = packingContainerSpec(container, null, source);
  const updateGoods = useAppStore((s) => s.updateGoods);

  if (good.isPallet) return null;

  const selected = effectiveOrientationCodes(good);
  const locked = !!good.doNotRoll;
  const update = (codes: readonly OrientationCode[]) => {
    if (!codes.length) return;
    updateGoods(good.id, (draft) => applyGoodsOrientationCodes(draft, codes));
    scheduleTheoryRecompute();
  };
  const hasDims = [good.l, good.w, good.h].every((n) => Number.isFinite(n) && n > 0);

  return (
    <div className="orient-picker" role="group" aria-labelledby={id} data-role="orientation-wrap">
      <div className="orient-head">
        <div className="orient-title">
          <span id={id}>{t("goods.orientation")}</span>
          <span className="orient-count" aria-live="polite">{locked ? t("goods.orientLocked") : `${selected.length}/${ORIENTATION_CODES.length}`}</span>
        </div>
        <div className="orient-presets">
          {presets.map(({ label, codes }) => {
            const active = codes.length === selected.length && codes.every((code, index) => code === selected[index]);
            return (
              <button key={label} type="button" disabled={locked} data-active={active} aria-pressed={active} onClick={() => !locked && update(codes)}>
                {t(label)}
              </button>
            );
          })}
        </div>
      </div>
      {locked && (
        <div className="orient-lock">
          <LockKeyhole size={13} aria-hidden="true" />
          <span>{t("goods.orientLockHint")}</span>
          <button type="button" onClick={() => update(ORIENTATION_CODES)}>{t("goods.orientUnlock")}</button>
        </div>
      )}
      <div className="orient-grid">
        {ORIENTATION_CODES.map((code) => {
          const checked = selected.includes(code);
          const last = checked && selected.length === 1;
          const dims = orientationDims(code, good.l, good.w, good.h);
          const [, w, h] = dims;
          const overDoor = hasDims && spec.w > 0 && spec.h > 0 && !fitsStraight(spec, w, h);
          const canTilt = overDoor && tiltEntries(spec, ...dims).length > 0;
          const shortage = overDoor && (!good.shape || good.shape === "box") && recoveryShortfall(spec, ...dims);
          const hint = shortage ? recoveryMessage(lang, shortage) : t(canTilt ? "goods.orientTiltHint" : "goods.orientOverDoorHint");
          const topOnly = !locked && good.sideTopOnly && code[2] === "W";
          const dimensions = hasDims ? `${dims.map((dim) => dimToDisplay(dim, unit)).join("×")} ${unit}` : "—";
          return (
            <RadixCheckbox.Root key={code} className="orient-card" data-orientation={code} checked={checked}
              disabled={locked} aria-disabled={locked || last} aria-labelledby={`${id}-${code}`} aria-describedby={`${id}-${code}-dims`}
              onCheckedChange={(next) => update(next ? [...selected, code] : selected.filter((value) => value !== code))}>
              <OrientationThumb good={good} code={code} />
              <span className="orient-card-label" id={`${id}-${code}`}>{t(`goods.orient.${code}`)}</span>
              <span className="orient-check" aria-hidden="true">
                <RadixCheckbox.Indicator><Check size={10} strokeWidth={2.5} /></RadixCheckbox.Indicator>
              </span>
              <span className="orient-meta" id={`${id}-${code}-dims`}>
                <span className="orient-dims">{dimensions}</span>
                {topOnly && <span className="orient-tag">{t("goods.orientTopOnly")}</span>}
                {overDoor && <span className="orient-tag" data-warn={!canTilt} title={hint} aria-label={hint}>
                  {t(shortage ? "results.recoveryTag" : canTilt ? "goods.orientTilt" : "goods.orientOverDoor")}
                </span>}
              </span>
            </RadixCheckbox.Root>
          );
        })}
      </div>
    </div>
  );
}
