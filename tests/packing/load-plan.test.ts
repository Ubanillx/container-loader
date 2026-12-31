import { describe, expect, it } from "vitest";
import { runPackingJob } from "@/lib/packing/engine";
import { factoryOrder } from "@/lib/packing/factoryZones";
import { buildPackingJob, defaultContainer } from "@/lib/packing/job";
import { allocateQuantity, planError } from "@/lib/packing/loadPlan";
import { containerGuide, fleetGuideRoutes } from "@/lib/packing/loadingGuide";
import { autoResultInputSignature, isPackingResultExportable } from "@/lib/packing/resultSignature";
import { revalidateContainer } from "@/lib/packing/validate";
import { makeGood } from "./fixtures";

function shipment() {
  const goods = ["A", "B", "C"].map((group, i) => makeGood({ group, qty: i === 2 ? 1 : 2,
    l: 1000, w: 1000, h: 1000, allowRotate: false }));
  const [a, b, c] = goods.map(g => g.id);
  const loads = [
    { type: "40HQ", quantities: { [a]: 1, [b]: 1 }, order: ["group:A", "group:B"] },
    { type: "40HQ", quantities: { [a]: 1, [b]: 1 }, order: ["group:B", "group:A"] },
    { type: "20GP", quantities: { [c]: 1 }, order: ["group:C"] },
  ];
  return { goods, planIdx: 0, mode: "auto" as const, fleetMaxTotal: 3, fleetEnabled: true,
    fleet: [{ type: "40HQ", maxCount: 2, cost: 80 }, { type: "20GP", maxCount: 1, cost: 60 }],
    container: { ...defaultContainer, keepSkuTogether: true, groupOrder: ["group:C", "group:B", "group:A"], loadPlan: { loads } } };
}

describe("assigned containers", () => {
  it("keeps opposite pickup routes, split quantities, cabinet numbers, export and guide order", () => {
    const state = shipment();
    const { result } = runPackingJob(buildPackingJob(state, "zh-CN")!);
    expect(result.unplaced).toEqual([]);
    expect(result.fleetCost).toBe(220);
    const guides = result.containers.map((c, i) => {
      const load = state.container.loadPlan.loads[i];
      expect(c.spec.name).toBe(load.type);
      expect(c.index).toBe(i);
      expect(factoryOrder(c.items)).toEqual(load.order);
      expect(revalidateContainer(c, c.spec, 0).ok).toBe(true);
      return containerGuide(c, i, state.goods);
    });
    expect(guides.every(g => !g.blocked)).toBe(true);
    expect(fleetGuideRoutes(guides).map(r => r.guide.index)).toEqual([0, 1, 2]);
    const saved = { ...state, manual: [], result, resultInputSignature: autoResultInputSignature(state) };
    expect(isPackingResultExportable(saved)).toBe(true);
    state.container.loadPlan.loads[0].order.reverse();
    expect(isPackingResultExportable(saved)).toBe(false);
  });

  it("merges shared stages without renumbering the containers", () => {
    const state = shipment();
    const job = buildPackingJob(state, "zh-CN")!;
    job.loadPlan!.sharedOrder = ["group:C", "group:A", "group:B"];
    const { result } = runPackingJob(job);
    const routes = fleetGuideRoutes(result.containers.map((c, i) => containerGuide(c, i, state.goods)));
    expect(routes.map(r => r.steps[0].factory?.name)).toEqual(["C", "A", "A", "B", "B"]);
    expect(routes.map(r => r.guide.index)).toEqual([2, 0, 1, 0, 1]);
  });

  it("leaves rejected cargo on the assigned container even with spare capacity elsewhere", () => {
    const state = shipment();
    state.goods[2].l = 7500;
    const job = buildPackingJob(state, "zh-CN")!;
    job.loadPlan!.loads.reverse();
    const { result } = runPackingJob(job);
    expect(result.containers.map(c => c.items.length)).toEqual([0, 2, 2]);
    expect(result.unplaced).toMatchObject([{ refId: state.goods[2].id, assignedContainer: 0, count: 1 }]);
    expect(result.unplaced[0].reason).toContain("柜 1");
  });

  it("allocates a factory across product rows, preserving other assignments and rejecting mismatches", () => {
    const { goods, container: { loadPlan }, fleet } = shipment();
    const [a, b] = goods;
    b.group = a.group;
    const cleared = allocateQuantity(loadPlan.loads, 0, [a, b], 0);
    const updated = allocateQuantity(cleared, 0, [a, b], 2);
    expect(updated).toEqual(loadPlan.loads);
    expect(planError({ loads: cleared }, goods, fleet, 3)).toBe("setup.assignEmpty");
    expect(planError({ loads: updated }, goods, fleet, 2)).toBe("setup.assignStock");
    expect(planError({ loads: updated }, goods, fleet.slice(0, 1), 3)).toBe("setup.assignStock");
    updated[0].quantities[a.id] = 2;
    expect(planError({ loads: updated }, goods, fleet, 3)).toBe("setup.assignMismatch");
    goods[0].qty = "";
    expect(planError({ loads: updated }, goods, fleet, 3)).toBe("setup.assignQty");
  });
});
