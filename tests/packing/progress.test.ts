import { describe, expect, it } from "vitest";
import { packFleet, runPackingJob } from "@/lib/packing/engine";
import type { FleetOption, PackingJob, PackingProgress, PackingStepId } from "@/lib/packing/types";
import { containerSpec, makeGood, makeJob } from "./fixtures";

const option = (type: string, cost?: number): FleetOption => ({
  type, cost, maxCount: 99, spec: containerSpec(type, { balanceLength: true }),
});

function collect(job: PackingJob) {
  const events: PackingProgress[] = [];
  const output = runPackingJob(job, (event) => events.push(event));
  return { ...output, events };
}

function expectTrace(events: PackingProgress[], mode: "single" | "fleet", ids: PackingStepId[]) {
  const last = events.at(-1)!;
  expect(last).toMatchObject({ mode, phase: "done", ratio: 1, stepId: "validate" });
  expect(last.steps?.map(({ id }) => id)).toEqual(ids);
  for (const step of last.steps!) {
    expect(step.detail).toBeTruthy();
    if (step.status === "skipped") continue;
    expect(step.status).toBe("done");
    expect(step.durationMs).toBeGreaterThanOrEqual(0);
    expect(events.some(({ steps }) => steps?.some(({ id, status }) => id === step.id && status === "active"))).toBe(true);
  }
  expect([...new Set(events.map(({ stepId }) => stepId))]).toEqual(ids);
  for (const event of events) {
    expect(event.steps?.filter(({ status }) => status === "active").length).toBeLessThanOrEqual(1);
    if (event.ratio !== null) {
      expect(event.ratio).toBeGreaterThanOrEqual(0);
      expect(event.ratio).toBeLessThanOrEqual(1);
    }
  }
  if (process.env.PACKING_PROGRESS_TRACE === "1") {
    console.info(mode, JSON.stringify(last.steps), JSON.stringify(last.metrics));
  }
  return last;
}

const fullWidth = { h: 2000, w: 2200, allowRotate: false, doNotStack: true };
const heavyCargo = () => [
  makeGood({ ...fullWidth, l: 3540, weight: 600, qty: 1 }),
  makeGood({ ...fullWidth, l: 2950, weight: 500, qty: 1 }),
  makeGood({ ...fullWidth, l: 1770, weight: 10000, qty: 1 }),
  makeGood({ ...fullWidth, l: 1180, weight: 9000, qty: 3 }),
];
const largeCargo = () => [
  makeGood({ l: 600, w: 400, h: 400, weight: 12, qty: 1200 }),
  makeGood({ l: 500, w: 500, h: 450, weight: 15, qty: 900 }),
  makeGood({ l: 800, w: 600, h: 500, weight: 25, qty: 500 }),
  makeGood({ l: 400, w: 300, h: 300, weight: 6, qty: 1500 }),
  makeGood({ l: 1000, w: 700, h: 600, weight: 40, qty: 250 }),
];

describe("packing progress", () => {
  it("reports the baseline and open-ended search for a 38.1t mixed shipment", () => {
    const fleet = [option("20GP", 100)];
    const job = { ...makeJob(heavyCargo(), fleet[0].spec, { order: "inside" }), fleet };
    const { result, goods, events } = collect(job);
    const last = expectTrace(events, "fleet", ["prepare", "baseline", "search", "consolidate", "validate"]);
    expect(last.steps).toContainEqual(expect.objectContaining({ id: "prepare", detail: "4 SKU · 6 件" }));
    expect(last.steps).toContainEqual(expect.objectContaining({ id: "consolidate", status: "skipped", detail: "已达理论下界" }));
    expect(events).toContainEqual(expect.objectContaining({ stepId: "search", ratio: null }));
    expect(last.metrics).toMatchObject({ bestContainers: 2, bestCost: 200, placedUnits: 6, totalUnits: 6, hasExplicitCosts: true });
    expect({ result, goods }).toEqual(runPackingJob(job));
  });

  it("reports baseline progress as each available type finishes its trial", () => {
    const fleet = [option("20GP", 100), option("40GP", 150), option("40HQ", 160)];
    const job = { ...makeJob([makeGood({ qty: 3 })], fleet[0].spec, { lang: "en" }), fleet };
    const events: PackingProgress[] = [];
    packFleet(job, (event) => events.push(event));
    const firstBaseline = events.find(({ stepId }) => stepId === "baseline")!;
    const finishedTypes = events.filter(({ stepId, ratio, steps }) => stepId === "baseline" &&
      ratio! > firstBaseline.ratio! && steps?.some(({ id, status }) => id === "baseline" && status === "active"));
    expect(finishedTypes.map(({ steps }) => steps?.find(({ id }) => id === "baseline")?.detail)).toEqual([
      "20GP (1/3)", "40GP (2/3)", "40GP (2/3)", "40HQ (3/3)", "40HQ (3/3)",
    ]);
    expect([...new Set(finishedTypes.map(({ ratio }) => ratio))]).toEqual([4 / 15, 1 / 3, 2 / 5]);
    expect(events.at(-1)?.steps).toContainEqual(expect.objectContaining({ id: "consolidate", status: "skipped", detail: "Consolidation unnecessary" }));
  });

  it("inserts recovery when the 495.45 m³ shipment runs out of search time", () => {
    const fleet = [option("20GP", 2000), option("40GP", 2500), option("40HQ", 2600)];
    const job = { ...makeJob(largeCargo(), fleet[0].spec, { order: "inside", timeBudgetMs: 100 }), fleet };
    const { result, events } = collect(job);
    const last = expectTrace(events, "fleet", ["prepare", "baseline", "search", "recovery", "consolidate", "validate"]);
    const firstRecovery = events.findIndex(({ stepId }) => stepId === "recovery");
    expect(events.slice(0, firstRecovery).every(({ steps }) => !steps?.some(({ id }) => id === "recovery"))).toBe(true);
    expect(events[firstRecovery].ratio).toBeNull();
    expect(last.steps).toContainEqual(expect.objectContaining({ id: "prepare", detail: "5 SKU · 4,350 件" }));
    expect(last.steps?.find(({ id }) => id === "recovery")?.detail).toMatch(/已补 [1-9]\d* 柜 · 剩 0 件/);
    expect(last.metrics).toMatchObject({ placedUnits: 4350, totalUnits: 4350 });
    expect(result.fleetBudgetExhausted).toBe(true);
    expect(result.unplaced).toEqual([]);
  }, 35_000);

  it("reports actual consolidation when a complete plan can still be improved", () => {
    const fleet = [option("20GP", 100)];
    const job = { ...makeJob([makeGood({ ...fullWidth, l: 3300, qty: 3 })], fleet[0].spec), fleet };
    const { result, events } = collect(job);
    const last = expectTrace(events, "fleet", ["prepare", "baseline", "search", "consolidate", "validate"]);
    expect(last.steps).toContainEqual(expect.objectContaining({ id: "consolidate", status: "done" }));
    expect(events.some(({ steps }) => steps?.some(({ detail }) => detail?.startsWith("尝试回装末")))).toBe(true);
    expect(result).toEqual(runPackingJob(job).result);
  });

  it.each([false, true])("reports all four single-container orders with auto quantity %s", (auto) => {
    const good = makeGood({ l: 1500, w: 1000, h: 900, qty: auto ? "" : 5 });
    const job = makeJob([good], containerSpec("20GP", { singleContainer: true }), { order: "inside" });
    const { events, ...output } = collect(job);
    const ids: PackingStepId[] = auto ? ["prepare", "auto", "search", "validate"] : ["prepare", "search", "validate"];
    const last = expectTrace(events, "single", ids);
    expect(last).toMatchObject({ completed: 4, total: 4 });
    const comparisons = events.filter(({ steps }) => steps?.some(({ id, status }) => id === "search" && status === "active"));
    expect(comparisons.map(({ completed }) => completed)).toEqual([0, 1, 2, 3]);
    expect(comparisons.map(({ steps }) => steps?.find(({ id }) => id === "search")?.detail?.split(" · ")[0])).toEqual([
      "1/4 从里到外", "2/4 从下到上", "3/4 靠门优先", "4/4 靠侧优先",
    ]);
    expect(comparisons[1].steps?.find(({ id }) => id === "search")?.detail).toContain("最优装载率");
    expect(output).toEqual(runPackingJob(job));
  });

  it("keeps published snapshots isolated from each other and from the solver", () => {
    const job = makeJob([makeGood({ qty: 5 })], containerSpec("20GP"));
    const observed: PackingProgress[] = [];
    const output = runPackingJob(job, (event) => {
      observed.push(structuredClone(event));
      event.steps?.splice(0);
      if (event.metrics) event.metrics.trials = -1;
      throw new Error("observer failed");
    });
    expect(observed[0].steps?.[0]).toMatchObject({ id: "prepare", status: "active" });
    expect(observed.at(-1)?.steps?.[0]).toMatchObject({ id: "prepare", status: "done" });
    expect(observed.at(-1)?.metrics?.trials).toBe(4);
    expect(output).toEqual(runPackingJob(job));
  });
});
