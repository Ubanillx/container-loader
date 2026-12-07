"use client";

import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/Button";
import { colorForGood } from "@/lib/colors";
import { useT } from "@/lib/i18n/useT";
import { useAppStore } from "@/lib/store";
import type { SkuDistribution } from "./skuDistribution";

export function UnplacedList({ skus, target, onEditGood }: {
  skus: Map<number, SkuDistribution>;
  target: { id: number | null } | null;
  onEditGood: (id: number) => void;
}) {
  const { t, lang } = useT();
  const goods = useAppStore((s) => s.goods);
  const selectedGood = useAppStore((s) => s.selectedGoodId);
  const list = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!target) return;
    const frame = requestAnimationFrame(() => {
      const root = list.current;
      const row = target.id === null ? null : root?.querySelector<HTMLElement>(`[data-unplaced-sku="${target.id}"]`);
      const element = row ?? root;
      if (element?.getClientRects().length) {
        element.focus({ preventScroll: true });
        element.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [target]);
  const unplaced = [...skus].filter(([, sku]) => sku.unplaced > 0);
  const goodsById = new Map(goods.map((good) => [good.id, good]));
  return (
    <section className="unplaced-list" ref={list} tabIndex={-1} aria-label={t("results.unplacedList")}>
      {unplaced.length ? <ul>{unplaced.map(([id, sku]) => {
        const good = goodsById.get(id);
        const name = good?.name ?? sku.name;
        return <li key={id} data-unplaced-sku={id} data-active={selectedGood === id} tabIndex={-1}>
          <div className="unplaced-sku-heading">
            <span className="sku-dot" style={{ backgroundColor: colorForGood(id) }} aria-hidden="true" />
            <strong>{name}</strong><span className="result-chip result-chip-danger">{t("goods.unplacedChip", { n: sku.unplaced.toLocaleString(lang) })}</span>
          </div>
          <ul className="unplaced-reasons">{sku.reasonDetails.map((detail) => <li key={`${detail.code}:${detail.reason}`}>
            <span className={`unplaced-code-tag is-${detail.code}`}>{t(`results.unplacedCode.${detail.code}`)}</span>
            {sku.reasonDetails.length > 1 && <span className="unplaced-reason-count">{t("goods.boxCount", { n: detail.count.toLocaleString(lang) })} · </span>}
            <span>{detail.reason || t("results.unplacedNoReason")}</span>
          </li>)}</ul>
          {good && <Button size="xs" variant="ghost" onClick={() => onEditGood(id)} aria-label={t("results.editSkuName", { name })}>{t("results.editSku")}</Button>}
        </li>;
      })}</ul> : <p className="result-empty">{t("results.unplacedNone")}</p>}
    </section>
  );
}
