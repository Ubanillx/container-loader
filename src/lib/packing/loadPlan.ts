import { factoryOrder, followsFactoryOrder } from "./factoryZones";
import type { AssignedLoad, Goods, LoadPlan, PackingResult } from "./types";

type Stock = { type: string; maxCount: number | null };

export function assignedGoods(goods: Goods[], load: AssignedLoad) {
  return goods.flatMap(g => load.quantities[g.id] > 0 ? [{ ...g, qty: load.quantities[g.id] }] : []);
}

export function planError(plan: LoadPlan, goods: Goods[], fleet: Stock[], limit?: number | null) {
  if (!goods.length || goods.some(g => !Number.isSafeInteger(g.qty) || Number(g.qty) <= 0)) return "setup.assignQty";
  if (!plan.loads.length || plan.loads.length > (limit ?? Infinity)) return "setup.assignStock";
  const stock = new Map(fleet.map(option => [option.type, option.maxCount ?? Infinity]));
  const remaining = new Map(goods.map(g => [g.id, Number(g.qty)]));
  for (const load of plan.loads) {
    const available = stock.get(load.type);
    if (!available) return "setup.assignStock";
    stock.set(load.type, available - 1);
    let total = 0;
    for (const [key, qty] of Object.entries(load.quantities)) {
      const id = Number(key);
      const left = remaining.get(id);
      if (left === undefined || String(id) !== key || !Number.isSafeInteger(qty) || qty < 0 || qty > left) return "setup.assignMismatch";
      remaining.set(id, left - qty);
      total += qty;
    }
    if (!total) return "setup.assignEmpty";
  }
  if ([...remaining.values()].some(n => n !== 0)) return "setup.assignMismatch";
}

/** Change a factory total without moving any quantities allocated to other containers. */
export function allocateQuantity(loads: AssignedLoad[], index: number, rows: Goods[], value: number) {
  const load = loads[index];
  const quantities = { ...load.quantities };
  let change = value - rows.reduce((sum, g) => sum + (quantities[g.id] ?? 0), 0);
  // Decrease from the last SKU first, preserving any earlier manual assignments.
  for (const g of change < 0 ? [...rows].reverse() : rows) {
    if (!change) break;
    const current = quantities[g.id] ?? 0;
    const remaining = Number(g.qty) - loads.reduce((sum, slot) => sum + (slot.quantities[g.id] ?? 0), 0);
    const delta = change < 0 ? Math.max(change, -current) : Math.min(change, Math.max(0, remaining));
    if (current + delta) quantities[g.id] = current + delta;
    else delete quantities[g.id];
    change -= delta;
  }
  return loads.map((slot, i) => i === index ? { ...slot, quantities } : slot);
}

export function matchesLoadPlan(plan: LoadPlan, goods: Goods[], result: PackingResult) {
  if (result.containers.length !== plan.loads.length || !!result.spec.manualGroupOrder !== !!plan.sharedOrder) return false;
  const shared = plan.sharedOrder && factoryOrder(goods, plan.sharedOrder);
  return result.containers.every(({ items, spec }, i) => {
    const load = plan.loads[i];
    const order = shared ?? factoryOrder(assignedGoods(goods, load), load.order);
    if (!spec.manualGroupOrder || !spec.strictGroups || !!spec.independentOrder !== !shared ||
        order.length !== spec.groupOrder?.length || order.some((key, j) => spec.groupOrder?.[j] !== key)) return false;
    const remaining = { ...load.quantities };
    for (const item of items) {
      if (!(remaining[item.refId] >= item.count)) return false;
      remaining[item.refId] -= item.count;
    }
    return followsFactoryOrder(items, order);
  });
}
