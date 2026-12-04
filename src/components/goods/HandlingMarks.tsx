"use client";

/**
 * 运输限制标志（6 项；「允许旋转」按旧版位于卡片第一行选项组）。
 * 勾选/禁用态与旧版 app.deobf.js:199 的 mark-on / is-disabled 规则逐条一致。
 */
import { useT } from "@/lib/i18n/useT";
import { useAppStore } from "@/lib/store";
import type { Goods } from "@/lib/packing/types";
import { applyGoodsCheckbox, scheduleTheoryRecompute } from "@/lib/goodsReducer";

export function HandlingMarks({ good }: { good: Goods }) {
  const { t } = useT();
  const updateGoods = useAppStore((s) => s.updateGoods);

  const toggle = (field: string, checked: boolean) => {
    updateGoods(good.id, (g) => applyGoodsCheckbox(g, field, checked));
    scheduleTheoryRecompute();
  };

  const uprightLocked = good.thisWayUp || good.doNotRoll;
  const noSideLayActive = good.noSideLay || uprightLocked;
  const noStandActive = good.noStand || uprightLocked;
  const sideTopActive = good.sideTopOnly && !good.doNotRoll;

  return (
    <>
      <div className="mark-k">{t("goods.marksTitle")}</div>
      <div className="opt-row flex flex-wrap items-center gap-1.5">
        <label
          className={`flex items-center gap-1${good.thisWayUp ? " mark-on" : ""}${good.doNotRoll ? " is-disabled" : ""}`}
          title={t("goods.markThisWayUpTitle")}
        >
          <input
            data-f="thisWayUp"
            type="checkbox"
            checked={good.thisWayUp}
            disabled={good.doNotRoll}
            onChange={(e) => toggle("thisWayUp", e.target.checked)}
          />
          {t("goods.markThisWayUp")}
        </label>
        <label
          className={`flex items-center gap-1${good.doNotStack ? " mark-on" : ""}`}
          title={t("goods.markDoNotStackTitle")}
        >
          <input
            data-f="doNotStack"
            type="checkbox"
            checked={good.doNotStack}
            onChange={(e) => toggle("doNotStack", e.target.checked)}
          />
          {t("goods.markDoNotStack")}
        </label>
        <label
          className={`flex items-center gap-1${good.doNotRoll ? " mark-on" : ""}`}
          title={t("goods.markDoNotRollTitle")}
        >
          <input
            data-f="doNotRoll"
            type="checkbox"
            checked={good.doNotRoll}
            onChange={(e) => toggle("doNotRoll", e.target.checked)}
          />
          {t("goods.markDoNotRoll")}
        </label>
        <label
          className={`flex items-center gap-1${noSideLayActive ? " mark-on" : ""}${uprightLocked ? " is-disabled" : ""}`}
          title={t("goods.markNoSideLayTitle")}
        >
          <input
            data-f="noSideLay"
            type="checkbox"
            checked={noSideLayActive}
            disabled={uprightLocked}
            onChange={(e) => toggle("noSideLay", e.target.checked)}
          />
          {t("goods.markNoSideLay")}
        </label>
        <label
          className={`flex items-center gap-1${noStandActive ? " mark-on" : ""}${uprightLocked ? " is-disabled" : ""}`}
          title={t("goods.markNoStandTitle")}
        >
          <input
            data-f="noStand"
            type="checkbox"
            checked={noStandActive}
            disabled={uprightLocked}
            onChange={(e) => toggle("noStand", e.target.checked)}
          />
          {t("goods.markNoStand")}
        </label>
        <label
          className={`flex items-center gap-1${sideTopActive ? " mark-on" : ""}${good.doNotRoll ? " is-disabled" : ""}`}
          title={t("goods.markSideTopTitle")}
        >
          <input
            data-f="sideTopOnly"
            type="checkbox"
            checked={sideTopActive}
            disabled={good.doNotRoll}
            onChange={(e) => toggle("sideTopOnly", e.target.checked)}
          />
          {t("goods.markSideTop")}
        </label>
      </div>
    </>
  );
}
