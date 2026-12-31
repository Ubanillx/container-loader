"use client";

import { useId, useState } from "react";
import { Factory, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { useAppStore } from "@/lib/store";
import { useT } from "@/lib/i18n/useT";
import { scheduleTheoryRecompute } from "@/lib/goodsReducer";
import { FactoryOrder } from "./FactoryOrder";

export function FactoryInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useT();
  const id = useId();
  const goods = useAppStore(s => s.goods);
  const groups = new Set(goods.map(g => g.group?.trim()).filter(Boolean));
  return <label className="fld flex flex-col gap-1 mt-2">
    {t("goods.factory")}
    <input list={id} data-f="group" value={value} placeholder={t("goods.groupHint")}
      onChange={event => onChange(event.target.value)} onBlur={() => { if (value !== value.trim()) onChange(value.trim()); }} />
    <datalist id={id}>{[...groups].map(group => <option key={group} value={group} />)}</datalist>
  </label>;
}

export function FactoryDialog() {
  const { t } = useT();
  const goods = useAppStore(s => s.goods);
  const mode = useAppStore(s => s.mode);
  const [selected, setSelected] = useState<number[]>([]);
  const [name, setName] = useState("");
  if (!goods.length || mode !== "auto") return null;
  function apply(group: string) {
    const store = useAppStore.getState();
    store.setGoods(store.goods.map(g => selected.includes(g.id) ? { ...g, group } : g));
    scheduleTheoryRecompute();
  }
  return <Dialog.Root onOpenChange={() => { setSelected([]); setName(""); }}>
    <Dialog.Trigger asChild>
      <Button size="xs" variant="ghost" title={t("goods.assignGroup")}><Factory size={13} />{t("goods.groupButton")}</Button>
    </Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="workspace-dialog-overlay" />
      <Dialog.Content className="workspace-dialog" style={{ width: "min(420px, 94vw)" }}>
        <header className="workspace-dialog-head">
          <Dialog.Title>{t("goods.assignGroup")}</Dialog.Title>
          <Dialog.Close asChild><Button size="xs" variant="ghost" aria-label={t("app.closeDialog")}><X size={15} /></Button></Dialog.Close>
        </header>
        <div className="p-3 grid grid-cols-1 gap-2">
          <Dialog.Description className="help-pop-desc">{t("setup.strictGroupsHint")}</Dialog.Description>
          <div><FactoryOrder /></div>
          <div className="max-h-[45dvh] overflow-auto">
            {goods.map(g => <label key={g.id} className="flex items-center gap-2 py-2 cursor-pointer">
              <Checkbox checked={selected.includes(g.id)} ariaLabel={g.name} onCheckedChange={checked =>
                setSelected(ids => checked ? [...ids, g.id] : ids.filter(id => id !== g.id))} />
              <span className="flex-1 truncate" title={g.name}>{g.name}</span>
              <span className="sku-tag max-w-1/2 truncate" title={g.group}>{g.group || t("goods.noGroup")}</span>
            </label>)}
          </div>
          <FactoryInput value={name} onChange={setName} />
          <div className="flex gap-2 justify-end">
            <Dialog.Close asChild><Button disabled={!selected.length} size="sm" onClick={() => apply("")}>{t("goods.clearGroup")}</Button></Dialog.Close>
            <Dialog.Close asChild><Button disabled={!selected.length || !name.trim()} variant="primary" size="sm" onClick={() => apply(name.trim())}>
              {t("goods.assignGroup")} ({selected.length})
            </Button></Dialog.Close>
          </div>
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
