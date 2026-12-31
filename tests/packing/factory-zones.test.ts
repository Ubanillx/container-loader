import { describe, expect, it } from "vitest";
import { runPackingJob } from "@/lib/packing/engine";
import { buildPackingJob, defaultContainer } from "@/lib/packing/job";
import { buildLoadingGuide, containerGuide, fleetGuideRoutes } from "@/lib/packing/loadingGuide";
import { loaderSequence } from "@/lib/packing/loadingGuideRoute";
import { factoryOrder, mergeContainerOrder } from "@/lib/packing/factoryZones";
import { reorderContainer } from "@/lib/packing/reorderContainer";
import { autoResultInputSignature, isPackingResultExportable } from "@/lib/packing/resultSignature";
import { revalidateContainer } from "@/lib/packing/validate";
import { loadingGuideStepText } from "@/lib/i18n/loadingGuideText";
import { containerSpec, makeGood, makeJob } from "./fixtures";

const spec = containerSpec("40HQ", { l: 4000, w: 1000, h: 1000, doorW: 1000, doorH: 1000, keepSkuTogether: true });
const box = (qty: number, group = "") => makeGood({ l: 1000, w: 1000, h: 1000, qty, group, allowRotate: false });

describe("whole batches", () => {
  it("recombines whole batches into two loads when greedy allocation needs three", () => {
    const goods = [2, 1, 3, 2].map(q => box(q));
    const { result } = runPackingJob(makeJob(goods, spec));
    expect(result.containers).toHaveLength(2);
    expect(result.unplaced).toEqual([]);
    for (const g of goods) expect(result.containers.filter(c => c.items.some(i => i.refId === g.id))).toHaveLength(1);
  });

  it("reserves the only large container for a batch even if two smaller ones cost less", () => {
    const goods = [box(2), box(4)];
    const job = makeJob(goods, spec);
    job.fleet = [{ type: "small", spec: { ...spec, l: 2000, name: "small" }, maxCount: 3, cost: 1 },
      { type: "large", spec, maxCount: 1, cost: 5 }];
    const { result } = runPackingJob(job);
    expect(result.unplaced).toEqual([]);
    expect(result.containers.find(c => c.spec.l === 4000)?.items.map(i => i.refId)).toEqual(Array(4).fill(goods[1].id));
    expect(result.fleetCost).toBe(6);
  });

  it("splits only a proven oversized batch and preserves a full batch under a cabinet cap", () => {
    const goods = [box(6), box(2)];
    const { result } = runPackingJob(makeJob(goods, spec));
    expect(result.containers).toHaveLength(2);
    expect(result.unplaced).toEqual([]);
    expect(result.containers.filter(c => c.items.some(i => i.refId === goods[1].id))).toHaveLength(1);
    const capped = runPackingJob(makeJob([box(3), box(2)], { ...spec, singleContainer: true })).result;
    expect(capped.containers).toHaveLength(1);
    expect(capped.containers[0].items).toHaveLength(3);
    expect(capped.unplaced).toHaveLength(2);
    expect(capped.unplaced[0].reason).toContain("整批");
  });

  it("uses the single standard cabinet entry point and respects payload overflow", () => {
    const goods = [makeGood({ qty: 3, weight: 14000 }), makeGood({ qty: 2, weight: 300 })];
    const job = buildPackingJob({ goods, container: { ...defaultContainer, keepSkuTogether: true, strictGroups: true },
      fleet: [{ type: "40HQ", maxCount: null }], fleetEnabled: false, fleetMaxTotal: null, planIdx: 0 }, "zh-CN")!;
    const { result } = runPackingJob(job);
    expect(result.unplaced).toEqual([]);
    expect(result.containers).toHaveLength(2);
    expect(result.containers.filter(c => c.items.some(i => i.refId === goods[1].id))).toHaveLength(1);
  });
});

describe("strict factory zones", () => {
  const mixed = { ...spec, strictGroups: true, l: 3000, w: 2000, doorW: 2000, singleContainer: true };
  it.each(["original", "reverse", "side lane"])("assigns complete groups across two high cubes and the short cabinet (%s)", scenario => {
    const reverse = scenario === "reverse";
    const sideLane = scenario === "side lane";
    const rows = [
      [1, 1920, 760, 440, 40], [2, 570, 60, 530, sideLane ? 60 : 62], [2, 1100, 750, 2550, sideLane ? 4 : 2],
      [3, 840, 700, 830, 30], [4, 790, 680, 450, 45], [4, 1150, 640, 320, 45],
      [5, 1910, 600, 950, 15], [5, 1100, 1100, 350, 15], [5, 2070, 760, 550, 15],
      [5, 930, 80, 850, 15], [6, 455, 455, 575, 64], [7, 1275, 665, 740, 35],
      [7, 1660, 710, 425, 25], [7, 755, 710, 510, 25],
    ];
    const goods = rows.map(([group, l, w, h, qty]) => makeGood({ group: String(group), l, w, h, qty,
      thisWayUp: h === 2550 || (sideLane && h === 510), priority: h === 2550 ? 3 : 2 }));
    const groupOrder = reverse ? [7, 6, 5, 4, 3, 2, 1].map(n => "group:" + n) : undefined;
    const job = buildPackingJob({ goods, container: { ...defaultContainer, groupOrder }, fleetEnabled: true, fleetMaxTotal: 3,
      fleet: [{ type: "40HQ", maxCount: 2 }, { type: "20GP", maxCount: 1 }], planIdx: 0 }, "zh-CN")!;
    const { result } = runPackingJob(job);
    expect(result.unplaced).toEqual([]);
    expect(result.fleetBudgetExhausted).toBe(false);
    expect(result.containers.map(c => c.spec.name).sort()).toEqual(["20GP", "40HQ", "40HQ"]);
    const items = result.containers.flatMap(c => c.items);
    const totalLength = result.containers.reduce((sum, c) => sum + Math.max(...c.items.map(i => i.x + i.L))
      - Math.min(...c.items.map(i => i.x)), 0);
    if (sideLane) {
      expect(totalLength).toBeLessThanOrEqual(29530);
      expect(items.filter(i => i.refId === goods[7].id && i.y >= 1910)).toHaveLength(6);
      expect(items.filter(i => i.refId === goods[0].id && i.z === 0)).toHaveLength(9);
      expect(items.filter(i => i.refId === goods[3].id).every(i => i.L < 840)).toBe(true);
      const index = result.containers.findIndex(c => c.items.some(i => i.refId === goods[0].id));
      const order = factoryOrder(result.containers[index].items).reverse();
      const edited = reorderContainer({ job, result, index, order });
      const target = edited.containers[index];
      expect(target.items).toHaveLength(125);
      expect(factoryOrder(target.items)).toEqual(order);
      expect(revalidateContainer(target, target.spec, 0).errors).toEqual([]);
      expect(loaderSequence(target.items, target.spec)).toBeTruthy();
      expect(edited.containers.flatMap(c => c.items)).toHaveLength(433);
      expect(edited.containers.every((c, i) => i === index || c.items === result.containers[i].items)).toBe(true);
    } else expect(totalLength).toBeLessThan(29430);
    expect(items.filter(i => i.refId === goods[9].id).every(i => i.z > 0)).toBe(true);
    for (const good of goods) {
      expect(items.filter(i => i.refId === good.id)).toHaveLength(Number(good.qty));
      expect(result.containers.filter(c => c.items.some(i => i.group === good.group))).toHaveLength(1);
    }
    for (const c of result.containers) {
      if (reverse) expect(c.spec.groupOrder).toEqual(groupOrder);
      expect(revalidateContainer(c, c.spec, 0).errors).toEqual([]);
      const steps = buildLoadingGuide(c, "inside", goods);
      expect(steps.some(s => s.accessWarning)).toBe(false);
      expect(new Set(steps.flatMap(s => s.itemIndices)).size).toBe(c.items.length);
    }
  });

  it.each(["A", "B"])("fits two full cabinets by stacking the last SKU from %s on A", group => {
    const goods = [{ ...box(4, "A"), h: 600 }, { ...box(4, group), h: 400 }, box(4, "C")];
    const grouped = { ...spec, strictGroups: true };
    const job = makeJob(goods, grouped);
    job.fleet = [{ type: "40HQ", spec: grouped, maxCount: 2 }];
    const { result } = runPackingJob(job);
    expect(result.unplaced).toEqual([]);
    expect(result.containers).toHaveLength(2);
    const c = result.containers.find(c => c.items.some(i => i.refId === goods[1].id))!;
    expect(c.items.filter(i => i.refId === goods[1].id).map(i => i.z)).toEqual([600, 600, 600, 600]);
    expect(revalidateContainer(c, c.spec, 0).errors).toEqual([]);
    const steps = buildLoadingGuide(c, "inside", goods);
    expect(steps.some(step => step.accessWarning)).toBe(false);
    expect(steps.flatMap(s => s.itemIndices.map(i => c.items[i].group)))
      .toEqual(["A", "A", "A", "A", group, group, group, group]);
  });

  it.each(["normal", "sameSku", "loadLimit", "noStack"])("checks roof constraints when a floor plan also fits (%s)", mode => {
    const goods = [{ ...box(3, "A"), h: 600, maxTopWeight: mode === "loadLimit" ? 5 : 0,
      doNotStack: mode === "noStack" }, { ...box(1, "B"), h: 400 }, box(4, "C")];
    const grouped = { ...spec, strictGroups: true };
    const job = makeJob(goods, grouped, { sameSkuStackOnly: mode === "sameSku" });
    job.fleet = [{ type: "40HQ", spec: grouped, maxCount: 2 }];
    const { result } = runPackingJob(job);
    expect(result.unplaced).toEqual([]);
    const upper = result.containers.flatMap(c => c.items).find(i => i.group === "B");
    expect(upper?.z).toBe(mode === "normal" ? 600 : 0);
  });

  it.each([false, true])("locks factory order before trials despite conflicting priorities (fleet %s)", fleetEnabled => {
    const goods = [{ ...box(2, "A"), priority: 3 }, { ...box(2, "B"), priority: 1 }, box(1, " A "), box(1, "C")];
    const state = { goods, mode: "auto" as const, container: { ...defaultContainer, zonePacking: true },
      fleet: [{ type: "40HQ", maxCount: null }], fleetEnabled, fleetMaxTotal: 1, planIdx: 0 };
    const job = buildPackingJob(state, "zh-CN")!;
    expect(job.spec.strictGroups).toBe(true);
    expect(job.spec.zonePacking).toBe(false);
    const { result } = runPackingJob(job);
    expect(result.unplaced).toEqual([]);
    expect(result.containers).toHaveLength(1);
    const c = result.containers[0];
    const ordered = ["A", "A", "A", "B", "B", "C"];
    expect(c.items.map(i => i.group.trim())).toEqual(ordered);
    for (const order of ["inside", "bottom", "door", "side"] as const) {
      const steps = buildLoadingGuide(c, order, goods);
      expect(steps.some(step => step.accessWarning)).toBe(false);
      expect(steps.flatMap(step => step.itemIndices.map(i => c.items[i].group.trim()))).toEqual(ordered);
      expect(steps.filter(step => step.factory?.last).map(step => step.factory?.name)).toEqual(["A", "B", "C"]);
    }
    const saved = { ...state, result, manual: [], resultInputSignature: autoResultInputSignature(state) };
    expect(isPackingResultExportable(saved)).toBe(true);
    const legacy = { ...c, spec: { ...c.spec, strictGroups: false } };
    expect(isPackingResultExportable({ ...saved, result: { ...result, containers: [legacy] } })).toBe(false);
  });

  it("keeps named factories in the chosen order after a group is removed or added", () => {
    const goods = [box(1, "new"), box(1, "A"), box(1, "B"), box(1, " B "), box(1)];
    const container = { ...defaultContainer, groupOrder: ["group:B", "group:old", "group:B", "group:A"] };
    const job = buildPackingJob({ goods, container, fleet: [{ type: "40HQ", maxCount: 2 }],
      fleetEnabled: true, fleetMaxTotal: 2, planIdx: 0 }, "zh-CN")!;
    expect(job.spec.groupOrder).toEqual(["group:B", "group:A", "group:new", "sku:" + goods[4].id]);
  });

  it("loads a split factory across both cabinets before advancing to the next factory", () => {
    const goods = [box(1, "C"), box(6, " B "), box(1, "A")];
    const groupOrder = ["group:A", "group:B", "group:C"];
    const container = { ...defaultContainer, cl: 4000, cw: 1000, ch: 1000, cdw: 1000, cdh: 1000, groupOrder };
    const state = { goods, container, fleet: [{ type: "40HQ", maxCount: null }], mode: "auto" as const,
      fleetEnabled: false, fleetMaxTotal: null, planIdx: 0 };
    const { result } = runPackingJob(buildPackingJob(state, "zh-CN")!);
    expect(result.unplaced).toEqual([]);
    expect(result.containers).toHaveLength(2);
    const guides = result.containers.map((c, i) => containerGuide(c, i, goods));
    const routes = fleetGuideRoutes(guides);
    expect(routes.map(r => r.steps[0].factory?.stage)).toEqual([1, 2, 2, 3]);
    expect(routes.flatMap(r => r.steps.flatMap(s => s.itemIndices.map(i => r.guide.container.items[i].group.trim()))))
      .toEqual(["A", "B", "B", "B", "B", "B", "B", "C"]);
    const saved = { ...state, manual: [], result, resultInputSignature: autoResultInputSignature(state) };
    expect(isPackingResultExportable(saved)).toBe(true);
    expect(isPackingResultExportable({ ...saved, container: { ...container, groupOrder: [...groupOrder].reverse() } })).toBe(false);
    const index = result.containers.findIndex(c => c.items.some(i => i.group === "A"));
    const job = buildPackingJob(state, "zh-CN")!;
    const edited = reorderContainer({ result, job, index, order: ["group:B", "group:A"] });
    expect(edited.spec.groupOrder).toEqual(["group:B", "group:A", "group:C"]);
    expect(edited.containers[index].items.map(i => i.group.trim())).toEqual(["B", "B", "B", "A"]);
    expect(edited.containers[index].items.at(-1)!.x).toBeGreaterThan(edited.containers[index].items[0].x);
    expect(isPackingResultExportable({ ...saved, result: edited })).toBe(true);
    expect(isPackingResultExportable({ ...saved, result: edited, container: { ...container, groupOrder: [] } })).toBe(false);
    const updated = fleetGuideRoutes(edited.containers.map((c, i) => containerGuide(c, i, goods)));
    expect(updated.map(r => r.steps[0].factory?.name)).toEqual(["B", "B", "A", "C"]);
    const second = 1 - index;
    const twice = reorderContainer({ result: edited, job, index: second, order: ["group:C", "group:B"] });
    expect(twice.spec.groupOrder).toEqual(["group:C", "group:B", "group:A"]);
    expect(twice.containers[index].items).toEqual(edited.containers[index].items);
  });

  it("rejects direct and indirect cycles without changing any placements", () => {
    const goods = [box(1, "A"), box(1, "B"), box(1, "C")];
    const job = makeJob(goods, { ...spec, strictGroups: true });
    const { result } = runPackingJob(job);
    const base = result.containers[0];
    const pair = (names: string) => ({ ...base, items: base.items.filter(i => names.includes(i.group)) });
    for (const containers of [[pair("AC"), pair("AC")], [pair("AC"), pair("AB"), pair("BC")]]) {
      const input = { ...result, containers };
      const before = structuredClone(input);
      const order = ["group:C", "group:A"];
      expect(mergeContainerOrder(input, goods, 0, order)).toBeUndefined();
      expect(() => reorderContainer({ job, result: input, index: 0, order })).toThrow("orderConflict");
      expect(input).toEqual(before);
    }
  });

  it("keeps later floor cargo outside the earlier factory even in a free lane", () => {
    const goods = [box(2, "A"), box(3, "B")];
    const ordered = { ...mixed, manualGroupOrder: true, groupOrder: ["group:B", "group:A"] };
    const { result } = runPackingJob(makeJob(goods, ordered));
    expect(result.unplaced).toEqual([]);
    const c = result.containers[0];
    const front = Math.max(...c.items.filter(i => i.group === "B").map(i => i.x + i.L));
    expect(c.items.filter(i => i.group === "A").every(i => i.x >= front)).toBe(true);
    const items = c.items.map(i => i.group === "A" && i.y === 1000 ? { ...i, x: 1000 } : i);
    expect(revalidateContainer({ items }, c.spec, 0).ok).toBe(false);
  });

  it("skips a free lane when the previous factory blocks the only door approach", () => {
    const narrow = { ...mixed, l: 2000, doorW: 1000, groupOrder: ["group:A", "group:B"] };
    const goods = [{ ...box(1, "A"), l: 2000 }, box(1, "B")];
    const [a, b] = runPackingJob(makeJob(goods, mixed)).result.containers[0].items;
    const items = [{ ...a, x: 0, y: 0 }, { ...b, x: 0, y: 1000 }];
    expect(revalidateContainer({ items }, narrow, 0).errors).toEqual([]);
    expect(loaderSequence(items, narrow)).toBeNull();
    const { result } = runPackingJob(makeJob(goods, narrow));
    expect(result.containers).toHaveLength(1);
    expect(result.containers[0].items).toHaveLength(1);
    expect(result.unplaced).toHaveLength(1);
    expect(loaderSequence(result.containers[0].items, result.containers[0].spec)).toHaveLength(1);
  });

  it("fills a stepped boundary with two continuous groups and completes each in the guide", () => {
    const goods = [box(2, "A"), box(3, "B"), box(1, "A")];
    const { result } = runPackingJob(makeJob(goods, mixed, { order: "inside" }));
    expect(result.unplaced).toEqual([]);
    const c = result.containers[0];
    expect(c.items).toHaveLength(6);
    expect(new Set(c.items.filter(i => i.x === 1000).map(i => i.group))).toEqual(new Set(["A", "B"]));
    const steps = buildLoadingGuide(c, "inside", goods);
    expect(steps.flatMap(s => s.itemIndices.map(i => c.items[i].group))).toEqual(["A", "A", "A", "B", "B", "B"]);
    expect(steps.filter(s => s.factory?.last).map(s => s.factory?.total)).toEqual([3, 3]);
    expect(loadingGuideStepText("zh-CN", steps[0]).heading).toContain("阶段 1 · A");
    expect(steps.some(s => s.accessWarning)).toBe(false);
  });

  it("rejects interleaving, isolated islands and reversed group stacking during edits", () => {
    const { result } = runPackingJob(makeJob([box(2, "A"), box(2, "B")], { ...spec, strictGroups: true }));
    const c = result.containers[0];
    const [a, b] = [c.items.find(i => i.group === "A")!, c.items.find(i => i.group === "B")!];
    const valid = (items: typeof c.items) => revalidateContainer({ items }, { ...c.spec, h: 2000 }, 0).ok;
    expect(valid([{ ...a, x: 0 }, { ...b, x: 1000 }, { ...a, x: 2000 }])).toBe(false);
    expect(valid([{ ...a, x: 0 }, { ...a, x: 2000 }])).toBe(false);
    expect(valid([{ ...a, x: 0 }, { ...b, x: 0, z: 1000 }])).toBe(true);
    expect(valid([{ ...b, x: 0 }, { ...a, x: 0, z: 1000 }])).toBe(false);
    expect(valid([{ ...a, x: 0 }, { ...a, x: 0, z: 1000 }])).toBe(true);
  });

  it("keeps ungrouped SKUs apart but allows different SKUs from one factory to stack", () => {
    const tall = { ...spec, l: 1000, h: 2000, doorH: 2000, strictGroups: true, keepSkuTogether: false };
    expect(runPackingJob(makeJob([box(1), box(1)], tall)).result.containers).toHaveLength(2);
    expect(runPackingJob(makeJob([box(1, "A"), box(1, "A")], tall)).result.containers).toHaveLength(1);
  });

  it("uses consecutive roof spaces in different columns without alternating factories", () => {
    const goods = [box(1, "A"), box(2, "B"), box(1, "C")];
    const { result } = runPackingJob(makeJob(goods, { ...mixed, l: 2000, w: 1000, doorW: 1000, h: 2000, doorH: 2000 }, { order: "inside" }));
    expect(result.unplaced).toEqual([]);
    const c = result.containers[0];
    const at = (x: number) => c.items.filter(i => i.x === x).sort((a, b) => a.z - b.z).map(i => i.group);
    expect(at(0)).toEqual(["A", "B"]);
    expect(at(1000)).toEqual(["B", "C"]);
    const steps = buildLoadingGuide(c, "inside", goods);
    expect(steps.flatMap(s => s.itemIndices.map(i => c.items[i].group))).toEqual(["A", "B", "B", "C"]);
    expect(steps.some(s => s.accessWarning)).toBe(false);
    expect(steps.filter(s => s.factory?.last).map(s => s.factory?.total)).toEqual([1, 2, 1]);
  });

  it("uses the free height in a 40HQ by default and finishes the lower group first", () => {
    const goods = [makeGood({ l: 1000, w: 2200, h: 1500, qty: 12, group: "A", allowRotate: false }),
      makeGood({ l: 1000, w: 2200, h: 1000, qty: 12, group: "B", allowRotate: false })];
    const job = buildPackingJob({ goods, container: defaultContainer, fleet: [{ type: "40HQ", maxCount: null }],
      fleetEnabled: false, fleetMaxTotal: 1, planIdx: 0 }, "zh-CN")!;
    const { result } = runPackingJob(job);
    expect(result.unplaced).toEqual([]);
    const c = result.containers[0];
    expect(c.items.map(i => i.z)).toEqual([...Array(12).fill(0), ...Array(12).fill(1500)]);
    expect(buildLoadingGuide(c, "inside", goods).filter(s => s.factory?.last).map(s => s.factory?.name)).toEqual(["A", "B"]);
  });

  it("keeps a single 40HQ solution for mixed shapes when a rooftop start strands the rest of B", () => {
    const shapes = [
      makeGood({ shape: "l_shaped", l: 730, w: 690, h: 770, h2: 450, l2: 280, qty: 24, group: "A" }),
      makeGood({ shape: "trapezoid", l: 700, w: 720, h: 670, h2: 270, qty: 20, group: "A" }),
      makeGood({ l: 720, w: 550, h: 600, qty: 30, group: "B" }),
      makeGood({ l: 1100, w: 650, h: 510, qty: 15, group: "B" }),
    ];
    const goods = shapes.map(g => ({ ...g, thisWayUp: false, weight: 17, allowWedgePair: true }));
    const job = buildPackingJob({ goods, container: { ...defaultContainer, keepSkuTogether: true, cgap: 10 },
      fleet: [{ type: "40HQ", maxCount: null }], fleetEnabled: false, fleetMaxTotal: null, planIdx: 0 }, "zh-CN")!;
    const { result } = runPackingJob(job);
    expect(result.containers).toHaveLength(1);
    expect(result.unplaced).toEqual([]);
    const steps = buildLoadingGuide(result.containers[0], "inside", goods);
    expect(steps.filter(s => s.factory?.last).map(s => s.factory?.total)).toEqual([44, 45]);
  });

  it("never piles three factories or skips an intermediate group in a fleet trial", () => {
    const tall = { ...spec, strictGroups: true, l: 1000, h: 3000, doorH: 3000 };
    const goods = [box(1, "A"), box(1, "B"), box(1, "C")];
    const { result } = runPackingJob(makeJob(goods, tall));
    expect(result.unplaced).toEqual([]);
    expect(result.containers).toHaveLength(2);
    const c = result.containers.find(c => c.items.length === 2)!;
    expect(["AB", "BC"]).toContain(c.items.map(i => i.group).join(""));
    const [a, b, last] = goods.map((g, index) => ({ ...c.items[0], refId: g.id, group: g.group, z: 1000 * index }));
    expect(revalidateContainer({ items: [a, b, last] }, c.spec, 0).ok).toBe(false);
    expect(revalidateContainer({ items: [a, { ...last, z: 1000 }] }, c.spec, 0).ok).toBe(false);
  });

  it("honors load limits, no stacking, SKU-only stacking and a blocked door lift", () => {
    const tall = { ...spec, strictGroups: true, l: 1000, h: 2000, doorH: 2000 };
    const a = box(1, "A"), b = { ...box(1, "B"), weight: 15 };
    const loads = (base = a, doorH = 2000, sameSkuStackOnly = false) => {
      const { result } = runPackingJob(makeJob([base, b], { ...tall, doorH }, { sameSkuStackOnly }));
      expect(result.unplaced).toEqual([]);
      return result.containers.length;
    };
    expect(loads()).toBe(1);
    expect(loads({ ...a, maxTopWeight: 14 })).toBe(2);
    expect(loads({ ...a, doNotStack: true })).toBe(2);
    expect(loads(a, 2000, true)).toBe(2);
    expect(loads(a, 1850)).toBe(2);
  });
});
