"use client";

import { ArrowUpToLine, Ban, Lock, PanelTop, RectangleHorizontal, RectangleVertical, RotateCcw } from "lucide-react";
import { Checkbox } from "radix-ui";
import { useT } from "@/lib/i18n/useT";
import { useAppStore } from "@/lib/store";
import type { Goods } from "@/lib/packing/types";
import { applyGoodsCheckbox, scheduleTheoryRecompute, syncPalletGood } from "@/lib/goodsReducer";

function getMarks(good: Goods) {
  const uprightLocked = good.thisWayUp || good.doNotRoll;

  return [
    { field: "thisWayUp", key: "markThisWayUp", Icon: ArrowUpToLine, checked: uprightLocked, locked: good.doNotRoll },
    { field: "doNotStack", key: "markDoNotStack", Icon: Ban, checked: good.doNotStack },
    { field: "doNotRoll", key: "markDoNotRoll", Icon: RotateCcw, checked: good.doNotRoll },
    { field: "noSideLay", key: "markNoSideLay", Icon: RectangleHorizontal, checked: good.noSideLay || uprightLocked, locked: uprightLocked },
    { field: "noStand", key: "markNoStand", Icon: RectangleVertical, checked: good.noStand || uprightLocked, locked: uprightLocked },
    { field: "sideTopOnly", key: "markSideTop", Icon: PanelTop, checked: good.sideTopOnly && !good.doNotRoll, locked: good.doNotRoll },
  ];
}

export function HandlingMarksSummary({ good }: { good: Goods }) {
  const { t, lang } = useT();
  const checked = getMarks(good).filter((mark) => mark.checked);
  if (!checked.length) return t("goods.marksNone");
  return <>
    {checked.map(({ key, Icon }) => <Icon key={key} size={14} aria-hidden="true" />)}
    <span>{t("goods.marksActive", { n: checked.length.toLocaleString(lang) })}</span>
  </>;
}

export function HandlingMarks({ good }: { good: Goods }) {
  const { t } = useT();
  const updateGoods = useAppStore((s) => s.updateGoods);

  return (
      <div className="handling-marks" role="group" aria-label={t("goods.handlingMarksLabel")}>
        {getMarks(good).map(({ field, key, Icon, checked, locked }) => (
          <Checkbox.Root key={field} className="handling-mark" data-f={field} checked={checked} disabled={locked}
            title={locked ? t(checked ? "goods.markLockedOnTitle" : "goods.markLockedOffTitle", {
              mark: t(good.doNotRoll ? "goods.markDoNotRoll" : "goods.markThisWayUp"),
            }) : t(`goods.${key}Title`)} onCheckedChange={(next) => {
              updateGoods(good.id, (g) => applyGoodsCheckbox(g, field, next === true));
              if (good.isPallet) syncPalletGood(good.id);
              scheduleTheoryRecompute();
            }}>
            <Icon size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>{t(`goods.${key}`)}</span>
            {locked ? <Lock size={11} strokeWidth={1.75} aria-hidden="true" /> : null}
          </Checkbox.Root>
        ))}
      </div>
  );
}
