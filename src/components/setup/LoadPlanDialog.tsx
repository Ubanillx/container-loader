"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, Columns3, Plus, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { FactoryOrderList } from "@/components/goods/FactoryOrder";
import { Button } from "@/components/ui/Button";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { SelectField } from "@/components/ui/SelectField";
import { runAutoCompute } from "@/lib/compute";
import { getFleetDimensions, validateFleetConfig } from "@/lib/fleetConfig";
import { useT } from "@/lib/i18n/useT";
import { factoryKey, factoryOrder } from "@/lib/packing/factoryZones";
import { packingContainerSpec } from "@/lib/packing/job";
import { allocateQuantity, assignedGoods, planError } from "@/lib/packing/loadPlan";
import { syncPalletQuantity } from "@/lib/packing/pallet";
import type { AssignedLoad, Goods, LoadPlan } from "@/lib/packing/types";
import { goodVolume } from "@/lib/packing/wedge";
import { useAppStore, type ContainerFormState, type FleetConfig } from "@/lib/store";

function emptyLoad(type: string): AssignedLoad {
  return { type, quantities: {}, order: [] };
}

function initialLoads(saved: LoadPlan | undefined, goods: Goods[], fleet: FleetConfig[], limit: number | null) {
  if (saved) return saved.loads.map(load => ({ ...load,
    quantities: Object.fromEntries(assignedGoods(goods, load).map(g => [g.id, g.qty])),
  }));
  // Start with one column per type for large or unlimited stock. The user can add more.
  const stock = fleet.reduce((n, option) => n + (option.maxCount ?? 1), 0);
  const loads: AssignedLoad[] = [];
  for (const option of fleet) {
    const initial = stock > 12 ? 1 : option.maxCount ?? 1;
    for (let i = 0; i < initial && loads.length < (limit ?? Infinity); i++) loads.push(emptyLoad(option.type));
  }
  return loads;
}

function loadMetrics(cargo: Goods[], option: FleetConfig | undefined, container: ContainerFormState) {
  if (!option || !getFleetDimensions(option)) return;
  const spec = packingContainerSpec(container, 1, option);
  let volume = 0;
  let kg = 0;
  for (const g of cargo) {
    const qty = Number(g.qty);
    volume += goodVolume(g) * qty;
    kg += g.weight * qty;
    if (g.isPallet) {
      const pallet = { ...g };
      syncPalletQuantity(pallet, spec);
      if (pallet.perPallet > 0) kg += Math.ceil(qty / pallet.perPallet) * g.palletWeight;
    }
  }
  const rate = volume / (spec.l * spec.w * spec.h);
  return { volume: volume / 1e9, rate, kg, over: rate > 1 || kg * 1000 > spec.maxLoad };
}

export function LoadPlanDialog() {
  const { t } = useT();
  const saved = useAppStore(s => s.container.loadPlan);
  const computing = useAppStore(s => s.computing);
  const [open, setOpen] = useState(false);
  return <Dialog.Root open={open} onOpenChange={setOpen}>
    <Dialog.Trigger asChild>
      <Button variant="soft" size="xs" disabled={computing} className="allocation-trigger" aria-pressed={!!saved}>
        <Columns3 size={14} />{t("setup.assign")}{saved && <span>{saved.loads.length}</span>}
      </Button>
    </Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="workspace-dialog-overlay" />
      <Dialog.Content className="workspace-dialog allocation-dialog">
        <header className="workspace-dialog-head">
          <Dialog.Title>{t("setup.assignTitle")}</Dialog.Title>
          <Dialog.Close asChild><Button size="xs" variant="ghost" aria-label={t("app.closeDialog")}><X size={16} /></Button></Dialog.Close>
        </header>
        <LoadPlanEditor close={() => setOpen(false)} />
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

function LoadPlanEditor({ close }: { close: () => void }) {
  const { t, lang } = useT();
  const goods = useAppStore(s => s.goods);
  const fleet = useAppStore(s => s.fleet);
  const limit = useAppStore(s => s.fleetMaxTotal);
  const container = useAppStore(s => s.container);
  const patch = useAppStore(s => s.patchContainer);
  const saved = container.loadPlan;
  const [loads, setLoads] = useState(() => initialLoads(saved, goods, fleet, limit));
  const [shared, setShared] = useState(!!saved?.sharedOrder);
  const [sequence, setSequence] = useState(() => factoryOrder(goods, saved?.sharedOrder ?? container.groupOrder));
  const [expanded, setExpanded] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const names = new Map(goods.map(g => [factoryKey(g), g.group?.trim() || g.name]));
  const groups = factoryOrder(goods).map(key => ({ key, rows: goods.filter(g => factoryKey(g) === key) }));
  const slots = loads.map((load, i) => {
    const option = fleet.find(o => o.type === load.type);
    const cargo = assignedGoods(goods, load);
    const order = factoryOrder(cargo, load.order);
    const title = t("results.containerNumber", { n: i + 1 }) + " · " + (option?.name || load.type);
    const counts = new Map<string, number>();
    for (const g of cargo) {
      const key = factoryKey(g);
      counts.set(key, (counts.get(key) ?? 0) + g.qty);
    }
    return { load, title, counts, order, metrics: loadMetrics(cargo, option, container) };
  });
  const plan: LoadPlan = { loads: slots.map(({ load, order }) => ({ ...load, order })),
    ...(shared && { sharedOrder: sequence }) };
  const error = validateFleetConfig(fleet, limit, container.cgap) ? planError(plan, goods, fleet, limit) : "setup.assignStock";
  const total = goods.reduce((sum, g) => sum + Number(g.qty), 0);
  const quantities = (rows: Goods[]) => loads.map(load => rows.reduce((sum, g) => sum + (load.quantities[g.id] ?? 0), 0));
  const totals = quantities(goods);
  const pending = total - totals.reduce((a, b) => a + b, 0);
  const available = (option: FleetConfig) => loads.filter(load => load.type === option.type).length < (option.maxCount ?? Infinity);

  function changeType(index: number, type: string) {
    const option = fleet.find(o => o.type === type);
    if (!option) return;
    // If all units of this type are booked, swap the two cabinet types, keeping cargo by number.
    const swap = available(option) ? -1 : loads.findIndex(load => load.type === type);
    setLoads(loads.map((load, i) => {
      if (i === index) return { ...load, type };
      if (i === swap) return { ...load, type: loads[index].type };
      return load;
    }));
    setNotice("");
  }

  function save(calculate: boolean) {
    if (error) return;
    patch({ loadPlan: plan });
    close();
    if (calculate) {
      useAppStore.getState().setPlanIdx(0);
      runAutoCompute();
    }
  }

  function renderRow(key: string, label: string, rows: Goods[], detail = false) {
    const values = quantities(rows);
    const qty = rows.reduce((sum, g) => sum + Number(g.qty), 0);
    const left = qty - values.reduce((a, b) => a + b, 0);
    const show = expanded.includes(key);
    return <tr key={key} className={detail ? "allocation-detail" : undefined}>
      <th scope="row">{rows.length > 1 ? <button type="button" aria-expanded={show}
        onClick={() => setExpanded(show ? expanded.filter(k => k !== key) : [...expanded, key])}>
        {show ? <ChevronDown size={14} /> : <ChevronRight size={14} />}{label}
      </button> : label}
        {rows.length === 1 && <small title={rows[0].name}>{rows[0].l} × {rows[0].w} × {rows[0].h} mm</small>}
      </th>
      <td>{qty}</td>
      {values.map((value, i) => {
        const max = Math.max(0, left + value);
        return <td key={i}><input type="number" inputMode="numeric" min={0} max={max} step={1} placeholder="0"
          aria-label={label + " · " + slots[i].title} value={value || ""} onFocus={e => e.currentTarget.select()}
          onChange={e => {
            const next = Number(e.target.value);
            if (next < 0 || (next > max && next >= value) || !Number.isSafeInteger(next)) {
              setNotice(t("setup.assignMax", { n: max }));
              return;
            }
            setNotice("");
            setLoads(allocateQuantity(loads, i, rows, next));
          }} /></td>;
      })}
      <td className={left ? "allocation-pending" : "allocation-done"}>{left}</td>
    </tr>;
  }

  return <>
    <div className="allocation-body">
      <div className="allocation-actions">
        <strong>{t("setup.assignAdd")}</strong>
        {fleet.map(o => <Button size="xs" key={o.type} disabled={loads.length >= (limit ?? Infinity) || !available(o)}
          onClick={() => { setLoads([...loads, emptyLoad(o.type)]); setNotice(""); }}>
          <Plus size={13} />{o.name || o.type}
        </Button>)}
        {saved && <Button className="ml-auto" variant="ghost" size="xs" onClick={() => { patch({ loadPlan: undefined }); close(); }}>{t("setup.assignAuto")}</Button>}
      </div>
      <Dialog.Description className="help-pop-desc">{t("setup.assignHint")}</Dialog.Description>
      <div className="allocation-grid">
        <table>
          <thead><tr><th>{t("goods.factory")}</th><th>{t("goods.qty")}</th>
            {slots.map(({ title, load }, i) => <th key={i}><div className="allocation-type">
              {t("results.containerNumber", { n: i + 1 })}
              <SelectField variant="compact" ariaLabel={title} value={load.type} onValueChange={type => changeType(i, type)}
                placeholder={load.type} options={fleet.map(o => ({ value: o.type, label: o.name || o.type }))} />
              <Button size="xs" variant="ghost" aria-label={t("setup.assignRemove", { n: i + 1 })}
                onClick={() => { setLoads(loads.filter((_, j) => i !== j)); setNotice(""); }}><X size={13} /></Button>
            </div></th>)}
            <th>{t("setup.assignLeft")}</th></tr></thead>
          <tbody>{groups.flatMap(({ key, rows }) => [renderRow(key, names.get(key)!, rows),
            ...(expanded.includes(key) ? rows.map(g => renderRow("detail:" + g.id, g.name, [g], true)) : [])])}</tbody>
          <tfoot>
            <tr><th>{t("setup.assignTotal")}</th><td>{total}</td>{totals.map((n, i) => <td key={i}>{n}</td>)}<td>{pending}</td></tr>
            <tr><th colSpan={2}>{t("setup.assignMetrics")}</th>
              {slots.map(({ metrics: m }, i) => <td key={i} className={m?.over ? "allocation-pending" : undefined}>
                {m && <>{m.volume.toFixed(2)} m³ · {(m.rate * 100).toFixed(1)}%<br />{m.kg.toLocaleString(lang, { maximumFractionDigits: 2 })} kg</>}
              </td>)}<td /></tr>
          </tfoot>
        </table>
      </div>
      <div className="allocation-actions">
        <SegmentedControl ariaLabel={t("goods.factoryOrder")} value={shared ? "shared" : "local"}
          onValueChange={v => setShared(v === "shared")} items={[
            { value: "local", label: t("setup.assignRoute") }, { value: "shared", label: t("setup.assignShared") },
          ]} />
        <span className="help-pop-desc">{t(shared ? "goods.factoryOrderHint" : "setup.assignDirection")}</span>
      </div>
      {shared ? <FactoryOrderList order={sequence} names={names} onChange={setSequence} /> :
        <div className="allocation-routes">
          {slots.map(({ title, counts, order }, i) => <section key={i}>
            <h3>{title}</h3>
            {!order.length && <p className="help-pop-desc">{t("setup.assignEmptyRoute")}</p>}
            <FactoryOrderList order={order} names={names} counts={counts}
              onChange={next => setLoads(loads.map((load, j) => i === j ? { ...load, order: next } : load))} />
          </section>)}
        </div>}
    </div>
    <footer className="allocation-actions allocation-footer">
      <span role="status" className={notice || error ? "allocation-pending" : "allocation-done"}>
        {notice || (error ? t(error) : t("setup.assignReady", { n: total }))}
      </span>
      <Dialog.Close asChild><Button size="sm" variant="ghost">{t("common.cancel")}</Button></Dialog.Close>
      <Button size="sm" disabled={!!error} onClick={() => save(false)}>{t("setup.assignSave")}</Button>
      <Button size="sm" variant="primary" disabled={!!error} onClick={() => save(true)}>{t("setup.assignStart")}</Button>
    </footer>
  </>;
}
