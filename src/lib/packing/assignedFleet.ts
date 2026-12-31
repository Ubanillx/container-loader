import { translate } from "../i18n/translate";
import { factoryOrder } from "./factoryZones";
import { solveFleet } from "./fleetSolver";
import { assignedGoods, planError } from "./loadPlan";
import { createPackingProgress, type PackingProgressObserver } from "./progress";
import type { ContainerResult, FleetOption, Goods, LoadPlan, PackingJob, PackingResult, UnplacedItem } from "./types";

/** One isolated search per booked container. Its cargo and number stay fixed even on a partial fit. */
export function solveAssignedFleet(job: PackingJob, plan: LoadPlan, options: FleetOption[], goods: Goods[],
  engine: Parameters<typeof solveFleet>[4], observe?: PackingProgressObserver): PackingResult {
  const error = planError(plan, goods, options, job.fleetMaxTotal);
  if (error) throw new Error(translate(job.lang, error));
  const shared = plan.sharedOrder && factoryOrder(goods, plan.sharedOrder);
  const containers: ContainerResult[] = [];
  const unplaced: UnplacedItem[] = [];
  const warnings: string[] = [];
  const booked = new Map<string, number>();
  let fleetCost = 0;
  let exhausted = false;
  const total = plan.loads.length;
  const progress = observe && createPackingProgress(job.lang, "fleet", ["search", "validate"], total, observe);
  progress?.start("search", progress.text("checkingFit"));
  for (const [index, load] of plan.loads.entries()) {
    const label = translate(job.lang, "results.containerNumber", { n: index + 1 });
    const option = options.find(o => o.type === load.type)!;
    const cargo = assignedGoods(goods, load);
    const spec = { ...option.spec, singleContainer: true, strictGroups: true, zonePacking: false, keepSkuTogether: false,
      groupOrder: shared ?? factoryOrder(cargo, load.order), manualGroupOrder: true, independentOrder: !shared };
    const fleet = [{ ...option, spec, maxCount: 1 }];
    progress?.update("search", label + " · " + spec.name, index / total, index);
    const local = solveFleet({ ...job, spec, goods: cargo, fleet, fleetMaxTotal: 1 }, fleet, cargo, undefined, engine);
    const container = local.containers[0] ?? { items: [], loadRate: 0, usedVol: 0, usedWeight: 0, warnings: [],
      gap: job.gap, interiorVol: spec.l * spec.w * spec.h, maxLoad: spec.maxLoad, fleetUnitCost: option.cost };
    containers.push({ ...container, spec, index });
    booked.set(spec.name, (booked.get(spec.name) ?? 0) + 1);
    fleetCost += option.cost ?? 1;
    exhausted ||= !!local.fleetBudgetExhausted;
    warnings.push(...container.warnings);
    if (local.fleetBudgetExhausted) warnings.push(label + " · " + translate(job.lang, "results.fleetBudgetLimit"));
    if (local.unplaced.length) {
      const n = local.unplaced.reduce((sum, item) => sum + item.count, 0);
      warnings.push(label + " · " + translate(job.lang, "goods.unplacedChip", { n }));
      for (const item of local.unplaced) {
        unplaced.push({ ...item, assignedContainer: index, reason: label + " · " + item.reason });
      }
    }
  }
  const message = progress?.text("containerCount", { count: total }) ?? "";
  progress?.finish("search", message, total);
  progress?.start("validate", message, 0, total);
  const spec = { ...containers[0].spec, manualGroupOrder: !!shared, groupOrder: shared };
  const quoted = containers.filter(c => c.fleetUnitCost !== undefined).length;
  if (quoted && quoted < total) warnings.push(translate(job.lang, "setup.fleetCostPartialWarn"));
  progress?.finish("validate", message, total);
  return { containers, unplaced, warnings, spec, gap: job.gap, fleetBudgetExhausted: exhausted,
    interiorVol: spec.l * spec.w * spec.h, maxLoad: spec.maxLoad, fleetCost,
    fleetBenchmark: { minContainers: total, minCost: fleetCost, costComplete: quoted === total, hasExplicitCosts: quoted > 0 },
    fleetPlan: Array.from(booked, ([type, count]) => ({ type, count })) };
}
