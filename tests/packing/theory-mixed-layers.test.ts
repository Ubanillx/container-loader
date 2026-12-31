import { describe, expect, it } from "vitest";
import { buildItems, pack, runPackingJob } from "@/lib/packing/engine";
import { theoryCapacity } from "@/lib/packing/theory";
import { buildPackingJob, defaultContainer, packingContainerSpec, recomputePlanIndex } from "@/lib/packing/job";
import { classifyUnplacedReason } from "@/lib/packing/unplacedReason";
import { hasPackingZones } from "@/lib/packing/zones";
import { fleetOptionFromContainer } from "@/lib/fleetConfig";
import { applyHandlingMarks } from "@/lib/packing/orientation";
import { loaderSequence } from "@/lib/packing/loadingGuideRoute";
import { buildLoadingGuide } from "@/lib/packing/loadingGuide";
import { autoResultInputSignature } from "@/lib/packing/resultSignature";
import { revalidateContainer, withPackingBudget } from "@/lib/packing/validate";
import { ORIENTATION_CODES, type Goods, type PackOrder } from "@/lib/packing/types";
import { containerSpec, makeGood, makeJob } from "./fixtures";

const spec = { name: "40HQ", l: 12060, w: 2340, h: 2690, doorW: 2340, doorH: 2585,
  maxLoad: 28690000, balanceLength: true };

function mixedGood(qty: Goods["qty"] = 146): Goods {
  return applyHandlingMarks(makeGood({ id: 146, name: "1440×760×450", l: 1440, w: 760, h: 450,
    weight: 34.5, qty, allowRotate: true, thisWayUp: false,
    allowedOrientations: [...ORIENTATION_CODES], maxLayers: 0, maxTopWeight: 0, doNotStack: false,
    sideTopOnly: false, isPallet: false }));
}

describe("混层理论容量与实装共用候选", () => {
  for (const qty of [131, 132, 146]) {
    it(`${qty} 箱通过正常任务入口完整装入一个柜`, () => {
      const { result } = runPackingJob(makeJob([mixedGood(qty)], spec, { order: "inside" }));
      expect(result.containers).toHaveLength(1);
      expect(result.containers[0].items).toHaveLength(qty);
      expect(result.unplaced).toEqual([]);
      expect(result.rejectedOrders).toEqual([]);
      expect(revalidateContainer(result.containers[0], spec, 0).ok).toBe(true);
    });
  }

  for (const order of ["bottom", "inside", "door", "side"] as PackOrder[]) {
    it(`${order} 单柜入口装入 146 箱，逐层结构保持安全`, () => {
      const singleSpec = { ...spec, singleContainer: true };
      const items = buildItems([mixedGood()], { ...singleSpec, gap: 0 });
      const result = pack(items, singleSpec, 0, order);
      expect(result.containers).toHaveLength(1);
      expect(result.unplaced).toEqual([]);
      expect(result.containers[0].items).toHaveLength(146);
      expect(revalidateContainer(result.containers[0], singleSpec, 0)).toMatchObject({ ok: true, errors: [] });
      const levels = new Map<number, number>();
      for (const item of result.containers[0].items) levels.set(item.z, (levels.get(item.z) ?? 0) + 1);
      expect([...levels.entries()]).toEqual([[0, 80], [1440, 42], [2200, 24]]);
      expect(Math.max(...result.containers[0].items.map((item) => item.z + item.H))).toBe(2650);
    });
  }

  it("空数量和 0 使用可执行的 144 箱方案，保留 146／144／138 菜单", () => {
    for (const qty of ["", 0] as const) {
      const { result, goods } = runPackingJob(makeJob([mixedGood(qty)], spec, { order: "inside" }));
      expect(result.autoFilled?.qty).toBe(144);
      expect(result._planSel).toBe(1);
      expect(result._plans?.map(({ total, loadable, recommended }) => [total, loadable, recommended]))
        .toEqual([[146, false, false], [144, true, true], [138, true, false]]);
      expect(result.containers).toHaveLength(1);
      const [container] = result.containers;
      expect(container.items).toHaveLength(144);
      expect(result.unplaced).toEqual([]);
      expect(loaderSequence(container.items, container.spec)).toHaveLength(144);
      const steps = buildLoadingGuide(container, "inside", goods);
      expect(steps.at(-1)?.cumulative).toBe(144);
      const firstTop = steps.findIndex(step => step.zFrom === 2200);
      const lastBase = steps.findLastIndex(step => step.zFrom === 0);
      expect(firstTop).toBeGreaterThan(0);
      expect(firstTop).toBeLessThan(lastBase);
      expect(steps.some(({ accessWarning }) => accessWarning)).toBe(false);
    }
  });

  it("按实际工作台的六朝向生成门端留位，逐箱复核装入路径、支撑和承重", () => {
    const good = mixedGood(0);
    delete good.allowedOrientations;
    const { result, goods } = runPackingJob({ ...makeJob([good], spec, { order: "inside" }), palletCartonRules: true });
    const [container] = result.containers;
    expect(result._plans?.map((plan) => plan.liftCount)).toEqual([undefined, 22, 0]);
    expect(container.usedWeight).toBe(4968000);
    const steps = buildLoadingGuide(container, "inside", goods);
    const positions = steps.flatMap((step) => step.positions);
    expect(positions).toHaveLength(144);
    expect(positions.filter((p) => p.z === 2200 && p.L === 760 && p.W === 1440)).toHaveLength(1);
    const prior: typeof container.items = [];
    for (const position of positions) {
      const { x, y, z, L, W, H } = position;
      const doorZ = Math.min(z, spec.doorH - H);
      const blocked = prior.some((b) => b.y < y + W && b.y + b.W > y && b.z < z + H &&
        ((b.x + b.L > spec.l - L && b.z + b.H > doorZ) || (b.x + b.L > x && b.z + b.H > z)));
      expect(blocked).toBe(false);
      prior.push(container.items.find((b) => b.x === x && b.y === y && b.z === z)!);
      expect(revalidateContainer({ items: prior }, spec, 0).ok).toBe(true);
    }
    expect(new Set(prior).size).toBe(container.items.length);
  });

  it("固定需求可选低举升方案，139–144 箱优先使用已验证的单柜布局", () => {
    for (const qty of [138, 139, 140, 141, 142, 143, 144]) {
      const { result } = runPackingJob({ ...makeJob([mixedGood(qty)], spec), palletCartonRules: true });
      expect(result._planSel).toBe(qty === 138 ? 2 : 1);
      expect(result.containers).toHaveLength(1);
      expect(loaderSequence(result.containers[0].items, spec)).toHaveLength(qty);
    }
  });

  it("固定 143 箱显式选择大容量卡，在相同装量下优先验证过入柜路径的顺序", () => {
    const good = mixedGood(143);
    delete good.allowedOrientations;
    const job = makeJob([good], spec, { order: "door" });
    const { result } = runPackingJob({ ...job, palletCartonRules: true, explicitPlanSelection: true });
    expect(result._planSel).toBe(0);
    expect(result._plans?.[0]).toMatchObject({ total: 146, loadable: false, orderLoadable: true });
    expect(result.orderComparison?.find((row) => row.order === "door")?.loadable).toBe(false);
    expect(result.orderComparison?.find((row) => row.order === result.wonOrder)?.loadable).toBe(true);
    expect(loaderSequence(result.containers[0].items, spec)).toHaveLength(143);
  });

  it("柜门调整遵守缩放后的尺寸、批准朝向和实际门高", () => {
    const scaled = { ...spec, l: spec.l / 2, w: spec.w / 2, h: spec.h / 2, doorH: spec.doorH / 2, doorW: spec.doorW / 2 };
    const small = { ...mixedGood(0), l: 720, w: 380, h: 225 };
    expect(runPackingJob(makeJob([small], scaled)).result.autoFilled?.qty).toBe(144);
    expect(runPackingJob(makeJob([small], { ...scaled, doorH: scaled.h })).result.autoFilled?.qty).toBe(146);
    const restricted = { ...small, allowedOrientations: ORIENTATION_CODES.filter((code) => code !== "WLH") };
    const { result } = runPackingJob(makeJob([restricted], scaled));
    expect(result.containers[0].items.some((b) => b.W === 720 && b.L === 380)).toBe(false);
    expect(loaderSequence(result.containers[0].items, scaled)).toHaveLength(result.autoFilled!.qty);
  });

  it("单柜源柜队入口采用同一个 144 箱推荐方案", () => {
    const container = { ...defaultContainer, ctype: "custom" };
    const job = buildPackingJob({ container, goods: [mixedGood("")], planIdx: 0,
      fleet: [fleetOptionFromContainer(container)], fleetEnabled: true, fleetMaxTotal: 1 }, "zh-CN")!;
    const { result } = runPackingJob(job);
    expect(result.autoFilled?.qty).toBe(144);
    expect(result._planSel).toBe(1);
    expect(result._plans?.find(({ recommended }) => recommended)?.total).toBe(144);
    expect(result.containers).toHaveLength(1);
    expect(loaderSequence(result.containers[0].items, result.containers[0].spec)).toHaveLength(144);
  });

  it("自动填数后显式选择方案 1 仍得到 146 箱，说明书只显示通道警告", () => {
    const container = { ...defaultContainer };
    const state = { container, goods: [mixedGood("")], planIdx: 0, mode: "auto" as const,
      fleet: [fleetOptionFromContainer(container)], fleetEnabled: false, fleetMaxTotal: null };
    const automatic = runPackingJob(buildPackingJob(state, "zh-CN")!);
    const current = { ...state, goods: automatic.goods, result: automatic.result, planIdx: 1 };
    const selected = buildPackingJob({ ...current, resultInputSignature: autoResultInputSignature(current) }, "zh-CN", 0)!;
    expect(selected.goods[0].qty).toBe("");
    const { result, goods } = runPackingJob(selected);
    expect(result._planSel).toBe(0);
    expect(result._plans).toEqual(automatic.result._plans);
    expect(result.containers).toHaveLength(1);
    const [loaded] = result.containers;
    expect(loaded.items).toHaveLength(146);
    expect(loaderSequence(loaded.items, loaded.spec)).toBeNull();
    const steps = buildLoadingGuide(loaded, "inside", goods);
    expect(steps[0]?.accessWarning).toBe(true);
    expect(steps.filter(({ accessWarning }) => !accessWarning)).toHaveLength(0);
  });

  it("手填 146 箱仍默认显示 146 箱明细并保留通道警告", () => {
    const { result, goods } = runPackingJob(makeJob([mixedGood(146)], spec, { order: "inside" }));
    const [container] = result.containers;
    expect(result._planSel).toBe(0);
    expect(result._plans?.find(({ recommended }) => recommended)?.total).toBe(144);
    expect(container.items).toHaveLength(146);
    expect(buildLoadingGuide(container, "inside", goods)[0]?.accessWarning).toBe(true);
  });

  it("只允许平放时仍推荐首个方案，完整装入 120 箱", () => {
    const good: Goods = { ...mixedGood(120), thisWayUp: true, allowedOrientations: ["LWH", "WLH"] };
    const { result } = runPackingJob(makeJob([good], spec, { order: "inside" }));
    const [container] = result.containers;
    expect(result._planSel).toBe(0);
    expect(result._plans?.[0].total).toBe(120);
    expect(container.items).toHaveLength(120);
    expect(loaderSequence(container.items, container.spec)).toHaveLength(120);
  });

  it("相同输入的完整任务输出确定一致", () => {
    const job = makeJob([mixedGood("")], spec, { order: "inside" });
    expect(runPackingJob(structuredClone(job))).toEqual(runPackingJob(structuredClone(job)));
  });

  it("普通 600×400×400 箱型保持已有容量与完整装载", () => {
    const good = applyHandlingMarks(makeGood({ id: 600, l: 600, w: 400, h: 400, weight: 10, qty: 660 }));
    expect(theoryCapacity(spec, 0, good)?.total).toBeGreaterThanOrEqual(660);
    const { result } = runPackingJob(makeJob([good], spec));
    expect(result.containers).toHaveLength(1);
    expect(result.containers[0].items).toHaveLength(660);
    expect(result.unplaced).toEqual([]);
  });

  it("混层候选遵守顶部预留、水平间隙、禁止堆叠和层数上限", () => {
    const limited = { ...spec, topGap: 100, strictStackLayers: true, singleContainer: true };
    for (const patch of [{}, { maxLayers: 2 }, { doNotStack: true }, { maxTopWeight: 35 }]) {
      const good = mixedGood();
      applyHandlingMarks(Object.assign(good, patch));
      const items = buildItems([good], { ...limited, gap: 5 });
      const result = pack(items, limited, 5, "bottom");
      for (const container of result.containers) {
        expect(revalidateContainer(container, limited, 5)).toMatchObject({ ok: true, errors: [] });
      }
      if (patch.doNotStack) expect(result.containers[0].items.every((item) => item.z === 0)).toBe(true);
    }
  });

  it("候选缓存命中时仍执行现有时间预算检查", () => {
    theoryCapacity(spec, 0, mixedGood());
    expect(() => withPackingBudget(-1, () => theoryCapacity(spec, 0, mixedGood()))).toThrow(/时间预算/);
  });

  it("限重截短混层仍遵守承重，自动填数采用可确认入柜的 144 箱", () => {
    const limited = { ...spec, maxLoad: 5002500 };
    expect(theoryCapacity(limited, 0, mixedGood())?.total).toBe(144);
    for (const qty of [0, 145, 146] as const) {
      const explicit = qty === 146;
      const { result } = runPackingJob({ ...makeJob([mixedGood(qty)], limited), explicitPlanSelection: explicit });
      expect(result.containers.map(({ items }) => items.length)).toEqual(qty === 146 ? [145, 1] : [qty || 144]);
      if (qty === 0) expect(result.autoFilled?.qty).toBe(144);
      const first = result.containers[0];
      expect(revalidateContainer(first, limited, 0)).toMatchObject({ ok: true, usedWeight: (qty ? 145 : 144) * 34500 });
    }
  });

  it("限重恰好允许 139–144 箱时，门端调整后只裁剪多余箱数", () => {
    for (let qty = 139; qty <= 144; qty++) {
      const limited = { ...spec, maxLoad: qty * 34500 };
      const { result } = runPackingJob({ ...makeJob([mixedGood(0)], limited), palletCartonRules: true });
      expect(theoryCapacity(limited, 0, mixedGood())?.total).toBe(qty);
      expect(result.autoFilled?.qty).toBe(qty);
      expect(result.containers[0].usedWeight).toBe(limited.maxLoad);
      expect(loaderSequence(result.containers[0].items, limited)).toHaveLength(qty);
    }
  });

  it("散货理论与自动填数都受 2,000 kg 限重约束", () => {
    const limited = { ...spec, maxLoad: 2000000 };
    expect(theoryCapacity(limited, 0, mixedGood())?.total).toBe(57);
    expect(runPackingJob(makeJob([mixedGood(0)], limited)).result.autoFilled?.qty).toBe(57);
  });

  it.each([57, 100])("新版均匀网格菜单按限重显示 %i 箱及对应装载率", (qty) => {
    const limited = { ...spec, maxLoad: qty * 34500 };
    const { result } = runPackingJob({ ...makeJob([mixedGood(0)], limited), palletCartonRules: true });
    expect(result._plans?.map(({ total }) => total)).toEqual([qty, qty, qty]);
    for (const plan of result._plans ?? []) expect(plan.loadRate).toBeCloseTo(result.containers[0].loadRate, 10);
  });

  it("固定直立大箱自动数量只采用可执行的均匀网格", () => {
    const limits = { ...spec, balanceLength: false };
    const good = makeGood({ l: 2010, w: 2340, h: 1320, qty: 0, weight: 900, doNotRoll: true });
    expect(theoryCapacity(limits, 0, good)).toMatchObject({ total: 12, loadable: false });
    const { result } = runPackingJob({ ...makeJob([good], limits, { order: "inside", planIndex: 2 }), palletCartonRules: true });
    const [container] = result.containers;
    expect(result.autoFilled?.qty).toBe(11);
    expect(result._plans?.[result._planSel ?? 0]).toMatchObject({ total: 11, loadable: true, recommended: true });
    expect(loaderSequence(container.items, limits)).toHaveLength(11);
    expect(revalidateContainer(container, limits, 0).ok).toBe(true);
  });

  it("异形箱混层后优先采用已验证的门端留位，保留散放布局", () => {
    const good = makeGood({ shape: "l_shaped", l: 600, w: 400, h: 400, l2: 300, h2: 200, qty: 0 });
    expect(theoryCapacity(spec, 0, good)).toMatchObject({ total: 946, layerCounts: [220, 220, 220, 146, 140] });
    const { result } = runPackingJob({ ...makeJob([good], spec, { order: "inside" }), palletCartonRules: true });
    const [container] = result.containers;
    expect(result.autoFilled?.qty).toBe(946);
    expect(result._plans?.map(({ total, loadable, recommended }) => [total, loadable, recommended])).toEqual([
      [952, false, false], [946, true, true], [110, true, false],
    ]);
    expect(loaderSequence(container.items, spec)).toHaveLength(946);
    expect(revalidateContainer(container, spec, 0).ok).toBe(true);
  });

  it("完整混层候选无法确认时，密集小箱仍能自动采用已验证的子集", () => {
    const limits = { ...containerSpec("45HQ"), balanceLength: true };
    const good = { ...mixedGood(0), l: 250, w: 200, h: 150, weight: 0.1 };
    const { result } = runPackingJob({ ...makeJob([good], limits, { order: "inside" }), palletCartonRules: true });
    const [container] = result.containers;
    expect(result.autoFilled?.qty).toBeGreaterThanOrEqual(1000);
    expect(loaderSequence(container.items, limits)).toHaveLength(result.autoFilled!.qty);
    expect(revalidateContainer(container, limits, 0).ok).toBe(true);
  });

  it("新版单货号在没有实际分区时仍按纵向配重放置", () => {
    const zone = { ...spec, zonePacking: true };
    const { result } = runPackingJob({ ...makeJob([mixedGood(1)], zone), palletCartonRules: true });
    const [container] = result.containers;
    expect(container.weightBalance).toMatchObject({ cg: { x: spec.l / 2 }, lengthRatio: 0.5 });
    expect(container.warnings.some((warning) => warning.includes("纵向重量分布不均"))).toBe(false);
    expect(revalidateContainer(container, zone, 0).ok).toBe(true);
  });

  it("分区开关开启时单 SKU 仍推荐 144 箱，固定 146 箱保留明细", () => {
    const zoned = { ...spec, zonePacking: true };
    expect(theoryCapacity(zoned, 0, mixedGood())?.total).toBe(144);
    for (const qty of [0, 146] as const) {
      const { result } = runPackingJob(makeJob([mixedGood(qty)], zoned));
      if (qty === 0) expect(result.autoFilled?.qty).toBe(144);
      expect(result.containers.map(({ items }) => items.length)).toEqual([qty || 144]);
    }
  });

  it("同组散货仍走混层，不同组保留分区坐标", () => {
    const zoned = { ...spec, zonePacking: true, singleContainer: true };
    const first = { ...mixedGood(73), group: "A" };
    const second = { ...first, id: first.id + 1, group: "A" };
    const same = runPackingJob(makeJob([first, second], zoned)).result;
    expect(same.containers[0].items).toHaveLength(146);
    expect(same.containers[0].items.some((item) => item._zoneIdx !== undefined)).toBe(false);
    const distinct = [first, { ...second, group: "B" }];
    expect(hasPackingZones(zoned, distinct)).toBe(true);
    expect(theoryCapacity(zoned, 0, first, true)?.total).toBeLessThan(146);
    const split = runPackingJob(makeJob(distinct, zoned)).result;
    expect(new Set(split.containers[0].items.map((item) => item._zoneIdx))).toEqual(new Set([0, 1]));
  });

  it("理论卡与单柜及单柜源任务采用相同柜门、限重和分区设置", () => {
    const container = { ...defaultContainer, zonePacking: true, cm: 5002.5, topGap: 20, strictStackLayers: true };
    const custom = { ...container, cdw: 2200, ctype: "custom" as const };
    const fleet = [fleetOptionFromContainer(custom)];
    for (const fleetEnabled of [false, true]) {
      const state = { container, goods: [mixedGood(146)], planIdx: 0, fleet, fleetEnabled, fleetMaxTotal: 1 };
      const job = buildPackingJob(state, "zh-CN");
      expect(job?.spec).toEqual(packingContainerSpec(container, 1, fleetEnabled ? fleet[0] : undefined));
      expect(job?.spec).toMatchObject({ zonePacking: true, doorW: fleetEnabled ? 2200 : 2340, maxLoad: 5002500, topGap: 20 });
    }
  });

  it("混层容量返回已确认入柜的 144 箱和真实逐层数量", () => {
    expect(theoryCapacity(spec, 0, mixedGood())).toMatchObject({ total: 144, layers: 3,
      layerCounts: [80, 42, 22], loadable: true });
  });

  it("固定 127 和 132 箱时，切换方案 2 或 3 都可装完且菜单不跳回旧网格", () => {
    const single = { ...spec, singleContainer: true };
    for (const planIndex of [1, 2]) {
      for (const qty of [127, 132]) {
        const { result } = runPackingJob(makeJob([mixedGood(qty)], single, { planIndex }));
        expect(result._planSel).toBe(planIndex);
        expect(result._plans?.map(({ total }) => total)).toEqual([146, 144, 138]);
        expect(result.unplaced).toEqual([]);
        expect(result.containers[0].items).toHaveLength(qty);
      }
    }
  });

  it("限重拦住的未装箱写明超出多少重量，而不是只说容量不足", () => {
    const container = { ...defaultContainer, ctype: "CUSTOM" as const, cl: spec.l, cw: spec.w, ch: spec.h,
      cdw: spec.doorW, cdh: spec.doorH, cm: 5002.5, cgap: 0, packOrder: "inside" as const, balanceLength: true };
    const state = { container, fleet: [fleetOptionFromContainer(container)], fleetEnabled: false, fleetMaxTotal: 1,
      goods: [mixedGood(146)], planIdx: 0, mode: "auto" as const, result: null, resultInputSignature: null };
    // Explicit card 1 carries the 146-box plan; the 5,002.5 kg limit stops it at 145.
    const { result } = runPackingJob(buildPackingJob(state, "zh-CN", 0)!);
    expect(result.containers[0].items).toHaveLength(145);
    expect(result.unplaced).toHaveLength(1);
    expect(result.unplaced[0].reason).toContain("5,002.5");
    expect(result.unplaced[0].reason).toContain("34.5");
    expect(classifyUnplacedReason(result.unplaced[0])).toBe("exceeds_weight");
  });

  it("超重不足 0.1 kg 时也要写出真实差值，不能显示 0 kg", () => {
    // 34.37 kg × 146 = 5,018.02 kg against a 5,018 kg limit: 0.02 kg over.
    const container = { ...defaultContainer, ctype: "CUSTOM" as const, cl: spec.l, cw: spec.w, ch: spec.h,
      cdw: spec.doorW, cdh: spec.doorH, cm: 5018, cgap: 0, packOrder: "inside" as const, balanceLength: true };
    const good = { ...mixedGood(146), weight: 34.37 };
    const state = { container, fleet: [fleetOptionFromContainer(container)], fleetEnabled: false, fleetMaxTotal: 1,
      goods: [good], planIdx: 0, mode: "auto" as const, result: null, resultInputSignature: null };
    const { result } = runPackingJob(buildPackingJob(state, "zh-CN", 0)!);
    expect(result.unplaced).toHaveLength(1);
    expect(result.unplaced[0].reason).toContain("0.02 kg");
    expect(result.unplaced[0].reason).not.toContain("超出 0 kg");
  });

  it("极大重量也不丢一克精度", () => {
    // Grams stay inside the safe-integer range here; dividing them by 1000 in
    // floating point used to shift the printed difference by a gram.
    const container = { ...defaultContainer, ctype: "CUSTOM" as const, cl: spec.l, cw: spec.w, ch: spec.h,
      cdw: spec.doorW, cdh: spec.doorH, cm: 8800000000000.021, cgap: 0, packOrder: "inside" as const, balanceLength: true };
    const good = { ...mixedGood(2), weight: 8800000000000.002 };
    const state = { container, fleet: [fleetOptionFromContainer(container)], fleetEnabled: false, fleetMaxTotal: 1,
      goods: [good], planIdx: 0, mode: "auto" as const, result: null, resultInputSignature: null };
    const { result } = runPackingJob(buildPackingJob(state, "zh-CN")!);
    expect(result.unplaced).toHaveLength(1);
    expect(result.unplaced[0].reason).toContain("8,799,999,999,999.983 kg");
  });

  it("超重不足 10 克时也要写出克级差值，不能显示 0 kg", () => {
    const container = { ...defaultContainer, ctype: "CUSTOM" as const, cl: spec.l, cw: spec.w, ch: spec.h,
      cdw: spec.doorW, cdh: spec.doorH, cm: 5036.999, cgap: 0, packOrder: "inside" as const, balanceLength: true };
    const state = { container, fleet: [fleetOptionFromContainer(container)], fleetEnabled: false, fleetMaxTotal: 1,
      goods: [mixedGood(146)], planIdx: 0, mode: "auto" as const, result: null, resultInputSignature: null };
    const { result } = runPackingJob(buildPackingJob(state, "zh-CN", 0)!);
    expect(result.unplaced).toHaveLength(1);
    expect(result.unplaced[0].reason).toContain("0.001 kg");
    expect(result.unplaced[0].reason).not.toContain("超出 0 kg");
  });

  it("重量不是瓶颈时，未装原因不报限重", () => {
    const container = { ...defaultContainer, ctype: "CUSTOM" as const, cl: spec.l, cw: spec.w, ch: spec.h,
      cdw: spec.doorW, cdh: spec.doorH, cm: 5002.5, cgap: 0, packOrder: "inside" as const, balanceLength: true };
    const state = { container, fleet: [fleetOptionFromContainer(container)], fleetEnabled: false, fleetMaxTotal: 1,
      goods: [mixedGood(146)], planIdx: 0, mode: "auto" as const, result: null, resultInputSignature: null };
    // The default recommendation holds 144 boxes, so weight still has headroom.
    const { result } = runPackingJob(buildPackingJob(state, "zh-CN")!);
    expect(result.unplaced.length).toBeGreaterThan(0);
    expect(result.unplaced[0].reason).toBe("限定单柜：当前方案容量不足");
  });

  it("普通重算不带上次点过的方案卡，与 MCP 默认入口得到同一答案", () => {
    // Carrying the previously selected card into a plain recompute made the web
    // answer differ from the MCP one. Only an explicit card click keeps a card.
    const container = { ...defaultContainer, ctype: "CUSTOM" as const, cl: spec.l, cw: spec.w, ch: spec.h,
      cdw: spec.doorW, cdh: spec.doorH, cm: 28690, cgap: 0, packOrder: "inside" as const, balanceLength: true };
    const state = { container, fleet: [fleetOptionFromContainer(container)], fleetEnabled: false, fleetMaxTotal: 1,
      goods: [mixedGood(146)], planIdx: 1, mode: "auto" as const, result: null, resultInputSignature: null };
    const run = (planIdx: number, selected?: number) => runPackingJob(
      buildPackingJob({ ...state, planIdx }, "zh-CN", selected)!).result;
    expect(recomputePlanIndex(1, undefined)).toBe(0);
    expect(recomputePlanIndex(1, 2)).toBe(1);
    const reuse = run(recomputePlanIndex(1, undefined));
    const mcpDefault = run(0);
    expect(reuse._planSel).toBe(mcpDefault._planSel);
    expect(reuse.containers.map(({ items }) => items.length)).toEqual(mcpDefault.containers.map(({ items }) => items.length));
    expect(reuse.containers[0].items).toHaveLength(146);
    // An explicit card click still honours that card.
    expect(run(2, 2)._planSel).toBe(2);
    expect(run(2, 2).containers[0].items).toHaveLength(138);
  });
});
