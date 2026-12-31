"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { useT } from "@/lib/i18n/useT";
import { factoryKey, factoryOrder } from "@/lib/packing/factoryZones";
import { useAppStore } from "@/lib/store";

export function FactoryOrder() {
  const { t } = useT();
  const goods = useAppStore(s => s.goods);
  const requested = useAppStore(s => s.container.groupOrder);
  const assigned = useAppStore(s => !!s.container.loadPlan);
  const patch = useAppStore(s => s.patchContainer);
  const order = factoryOrder(goods, requested);
  const enabled = Boolean(requested?.length);
  const names = new Map(goods.map(g => [factoryKey(g), g.group?.trim() || g.name]));
  if (assigned || (!enabled && order.length < 2)) return null;

  return <div className="col-span-2 grid gap-2 min-w-0">
    <label className="lab-row">
      <Checkbox checked={enabled} onCheckedChange={checked => patch({ groupOrder: checked ? order : undefined })} />
      <span className="text-xs font-medium">{t("goods.factoryOrder")}</span>
    </label>
    {enabled && <>
      <p className="help-pop-desc">{t("goods.factoryOrderHint")}</p>
      <FactoryOrderList order={order} names={names} onChange={groupOrder => patch({ groupOrder })} />
    </>}
  </div>;
}

export function FactoryOrderList({ order, names, counts, onChange }: {
  order: string[]; names: Map<string, string>; counts?: Map<string, number>; onChange: (next: string[]) => void;
}) {
  const { t } = useT();
  function move(from: number, to: number) {
    const next = [...order];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
  }
  return <ol className="max-h-[32dvh] overflow-auto divide-y divide-[var(--border-soft)]">
    {order.map((key, i) => {
      const name = names.get(key)!;
      const earlier = t("goods.loadEarlier", { name });
      const later = t("goods.loadLater", { name });
      return <li key={key} className="flex items-center gap-2 py-1">
        <span className="w-5 text-center text-[var(--muted)]">{i + 1}</span>
        <span className="flex-1 truncate" title={name}>{name}</span>
        {counts && <span className="text-[var(--muted)]">{counts.get(key)}</span>}
        {key.startsWith("sku:") && <span className="sku-tag">{t("goods.noGroup")}</span>}
        <Button size="xs" disabled={!i} title={earlier} aria-label={earlier} onClick={() => move(i, i - 1)}><ArrowUp size={14} /></Button>
        <Button size="xs" disabled={i === order.length - 1} title={later} aria-label={later} onClick={() => move(i, i + 1)}><ArrowDown size={14} /></Button>
      </li>;
    })}
  </ol>;
}
