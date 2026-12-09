import "server-only";

import { switchPackingMode } from "@/lib/fleetConfig";
import { createGoods } from "@/lib/goods";
import type { Lang, PackingResult } from "@/lib/packing/types";
import { withPackingBudget } from "@/lib/packing/validate";
import { getPackingPoolStats, runPackingBatchInPool, type PoolOutput } from "@/lib/server/packingPool";
import { isRecord } from "@/lib/server/workbenchRequest";
import { patchGood, type GoodPatch } from "./cargo-input";
import { applyAutoPacking, configureFleetState, findGood, normalizeWorkspace, palletPreview, prepareAutoPacking,
  type FleetConfiguration, type NormalizedWorkspace } from "./packing-state";
import { validate } from "./schema";
import { emptyWorkspace } from "./snapshot";
import { writeWorkspace } from "./workspace-bridge";

type Schema = Parameters<typeof validate>[0];
type RankBy = "containers" | "cost" | "loadRate" | "unplaced";
type Scenario = FleetConfiguration & {
  id: string;
  label?: string;
  goods?: GoodPatch[];
  goodPatches?: Array<{ id?: number; name?: string; patch: GoodPatch }>;
  planIndex?: number;
};
type ScenarioBatch = {
  scenarios: unknown[];
  lang?: Lang;
  maxConcurrency?: number;
  timeBudgetMs?: number;
  rankBy?: RankBy;
  applyBest?: boolean;
  applyScenarioId?: string;
};

export function scenarioUsesWorkspace(input: ScenarioBatch, scenarioSchema: Schema) {
  return input.scenarios.some((scenario) =>
    isRecord(scenario) && (scenario.goods === undefined || scenario.fleet === undefined) && !validate(scenarioSchema, scenario));
}

function prepareScenario(base: NormalizedWorkspace, scenario: Scenario, lang: Lang, timeBudgetMs: number) {
  const { id, label, goods: supplied, goodPatches, planIndex, ...fleetConfiguration } = scenario;
  let goodsSeq = base.goodsSeq;
  const goods = supplied ? supplied.map((good) => patchGood(createGoods(++goodsSeq), good)) : [...base.goods];
  for (const { id, name, patch } of goodPatches ?? []) {
    const target = findGood({ goods }, id, name);
    goods[goods.indexOf(target)] = patchGood(target, patch);
  }
  const state = configureFleetState({ ...base, ...switchPackingMode(base, "auto"), goods, goodsSeq,
    ...(supplied ? { selectedGoodId: goods[0]?.id ?? null, manual: [] } : {}),
  }, fleetConfiguration, false);
  state.goods = withPackingBudget(10_000, () => goods.map((good) => palletPreview(good, state)));
  const prepared = prepareAutoPacking(state, lang, planIndex);
  return { id, label, ...prepared, job: { ...prepared.job, timeBudgetMs } };
}

function metrics(result: PackingResult) {
  const containerCount = result.containers.length;
  const averageLoadRate = containerCount ? result.containers.reduce((sum, container) => sum + container.loadRate, 0) / containerCount : 0;
  const unplacedCount = result.unplaced.reduce((sum, item) => sum + item.count, 0);
  // The fleet engine uses a unit-cost fallback for its search. Rank only actual, fully quoted costs.
  const costComplete = result.fleetCost !== undefined && result.containers.every(({ fleetUnitCost }) => fleetUnitCost !== undefined);
  return { containerCount, averageLoadRate, unplacedCount, fleetCost: costComplete ? result.fleetCost! : null, costComplete };
}

type Metrics = ReturnType<typeof metrics>;
function compareCost(a: Metrics, b: Metrics) {
  return Number(b.costComplete) - Number(a.costComplete) || (a.fleetCost ?? 0) - (b.fleetCost ?? 0);
}

function compareScenarios(a: Metrics, b: Metrics, rankBy: RankBy) {
  const containers = a.containerCount - b.containerCount;
  const rate = b.averageLoadRate - a.averageLoadRate;
  const cost = compareCost(a, b);
  const primary = rankBy === "containers" ? containers : rankBy === "cost" ? cost : rankBy === "loadRate" ? rate : 0;
  return a.unplacedCount - b.unplacedCount || primary || containers || cost || rate;
}

export async function runBatchScenarios(input: ScenarioBatch, schema: Schema, workspace?: NormalizedWorkspace,
  destination?: { clientId: string; revision: number; display?: Pick<NormalizedWorkspace, "unit" | "shade" | "hudCollapsed"> }) {
  const start = performance.now();
  const { scenarios, applyScenarioId, applyBest, lang = "zh-CN", timeBudgetMs = 8000, rankBy = "containers" } = input;
  const ids = scenarios.flatMap((scenario) => isRecord(scenario) && typeof scenario.id === "string" ? [scenario.id] : []);
  if (new Set(ids).size !== ids.length) throw new Error("方案 ID 必须唯一");
  if (applyScenarioId !== undefined && !ids.includes(applyScenarioId)) throw new Error(`未找到要应用的方案：${applyScenarioId}`);

  type Success = Metrics & { index: number; id: string; label?: string; ok: true; threadId: number; durationMs: number;
    usedWorker: boolean; budgetExhausted: boolean; fleetPlan?: PackingResult["fleetPlan"]; warnings: string[]; selectedPlanIndex?: number };
  type Failure = { index: number; id?: string; label?: string; ok: false; error: string };
  const results: Array<Success | Failure> = new Array(scenarios.length);
  const valid: Array<ReturnType<typeof prepareScenario> & { index: number }> = [];
  const defaults = normalizeWorkspace(emptyWorkspace());
  for (const [index, scenario] of scenarios.entries()) {
    try {
      const error = validate(schema, scenario, `scenarios[${index}]`);
      if (error) throw new Error(error);
      const input = scenario as Scenario;
      const base = input.goods && input.fleet ? defaults : workspace ?? defaults;
      valid.push({ index, ...prepareScenario(base, input, lang, timeBudgetMs) });
    } catch (error) {
      results[index] = { index, id: isRecord(scenario) && typeof scenario.id === "string" ? scenario.id : undefined,
        label: isRecord(scenario) && typeof scenario.label === "string" ? scenario.label : undefined,
        ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }
  const { size, usedWorker } = getPackingPoolStats();
  const concurrencyUsed = Math.min(valid.length, usedWorker ? Math.min(size, input.maxConcurrency ?? size) : 1);
  const outputs = await runPackingBatchInPool(valid.map(({ job }) => job), { maxConcurrency: concurrencyUsed });
  const packed = new Map<number, { state: NormalizedWorkspace; output: PoolOutput }>();
  for (const [position, outcome] of outputs.entries()) {
    const { index, id, label, state } = valid[position];
    if (outcome.status === "rejected") {
      results[index] = { index, id, label, ok: false, error: outcome.reason instanceof Error ? outcome.reason.message : String(outcome.reason) };
      continue;
    }
    const { result, threadId, durationMs, usedWorker } = outcome.value;
    results[index] = { index, id, label, ok: true, ...metrics(result), threadId, durationMs, usedWorker,
      budgetExhausted: Boolean(result.budgetExhausted || result.fleetBudgetExhausted), fleetPlan: result.fleetPlan,
      warnings: result.warnings, selectedPlanIndex: result._planSel };
    if (applyBest || applyScenarioId === id) packed.set(index, { state, output: outcome.value });
  }

  const ranked = results.filter((scenario): scenario is Success => scenario.ok)
    .sort((a, b) => compareScenarios(a, b, rankBy) || a.index - b.index);
  const best = ranked[0];
  const selected = applyBest ? best : ranked.find(({ id }) => id === applyScenarioId);
  if (applyBest || applyScenarioId !== undefined) {
    if (!selected || !destination) {
      const failed = results.find((scenario): scenario is Failure => !scenario.ok && scenario.id === applyScenarioId);
      throw new Error(applyBest ? "没有可应用的成功方案" : `方案「${applyScenarioId}」未成功，无法应用${failed ? `：${failed.error}` : ""}`);
    }
    const { state, output } = packed.get(selected.index)!;
    const goods = output.goods.map((good, index) => {
      if (!good.isPallet) return good;
      const { perPallet, palletResolvedLayers, palletLayerNote } = state.goods[index];
      return { ...good, perPallet, palletResolvedLayers, palletLayerNote };
    });
    writeWorkspace(destination.clientId, applyAutoPacking({ ...state, ...destination.display }, { ...output, goods }), {
      sourceTool: "batch_pack_scenarios", summary: `应用装柜方案「${selected.label ?? selected.id}」`, uiCommands: [{ type: "show_result" }],
    }, { expectedUpdatedAt: destination.revision });
  }
  const ranking = ranked.map(({ id, unplacedCount, containerCount, fleetCost, costComplete, averageLoadRate }, index) =>
    ({ rank: index + 1, id, unplacedCount, containerCount, fleetCost, costComplete, averageLoadRate }));
  return { totalScenarios: scenarios.length, succeededCount: ranked.length, failedCount: scenarios.length - ranked.length,
    concurrencyUsed, workerThreadCount: new Set(ranked.filter(({ usedWorker }) => usedWorker).map(({ threadId }) => threadId)).size,
    wallTimeMs: performance.now() - start, rankBy, bestScenarioId: best?.id ?? null, appliedScenarioId: selected?.id ?? null,
    scenarios: results, ranking };
}
