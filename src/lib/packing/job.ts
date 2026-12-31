import { getFleetDimensions, validateFleetConfig } from "@/lib/fleetConfig";
import { kgToGrams, num } from "@/lib/format";
import type { ContainerFormState, FleetConfig } from "@/lib/store";
import { DEFAULT_FLEET_TIME_BUDGET_MS, DEFAULT_TIME_BUDGET_MS } from "./constants";
import { autoResultInputSignature } from "./resultSignature";
import { factoryOrder, hasMultipleFactories } from "./factoryZones";
import type { ContainerSpec, Goods, Lang, PackingJob, PackingResult } from "./types";

export const defaultContainer: ContainerFormState = {
  ctype: "40HQ", cl: 12060, cw: 2340, ch: 2690, cm: 28690, cdw: 2340, cdh: 2585, cgap: 0,
  advOpen: false, balanceLength: true, packOrder: "inside", sameSkuStackOnly: false, uniformOrientation: false,
  zonePacking: false, zoneOverlapMode: "auto", zoneOverlapLen: 0, noLooseOnPallet: false, singleContainer: false,
  topGap: 0, strictStackLayers: false, keepSkuTogether: false, strictGroups: false,
};

export function packingContainerSpec(c: ContainerFormState, fleetMaxTotal: number | null, source?: FleetConfig): ContainerSpec {
  const topGap = num(c.topGap ?? 0);
  const dimensions = source && getFleetDimensions(source);
  return {
    name: c.ctype, l: num(c.cl), w: num(c.cw), h: num(c.ch), maxLoad: kgToGrams(c.cm), doorW: num(c.cdw), doorH: num(c.cdh),
    sameSkuStackOnly: c.sameSkuStackOnly, uniformOrientation: c.uniformOrientation, zonePacking: c.zonePacking && !c.strictGroups,
    ...(c.strictGroups && { strictGroups: true }),
    ...(c.strictGroups && c.groupOrder?.length ? { groupOrder: c.groupOrder, manualGroupOrder: true } : {}),
    ...(c.keepSkuTogether && { keepSkuTogether: true }),
    zoneOverlap: c.zoneOverlapMode === "custom" ? num(c.zoneOverlapLen) : 0, noLooseOnPallet: c.noLooseOnPallet,
    singleContainer: fleetMaxTotal === 1, balanceLength: c.balanceLength,
    ...(topGap > 0 ? { topGap } : {}),
    ...(c.strictStackLayers === true ? { strictStackLayers: true } : {}),
    ...(source && dimensions && { ...dimensions, name: source.name?.trim() || source.type,
      maxLoad: kgToGrams(dimensions.maxLoad), singleContainer: true }),
  };
}

/**
 * A plain recompute carries no card choice: it must resolve the default
 * recommendation, which is not necessarily index 0. Only an explicit card click
 * keeps a specific card, and that also wins inside the engine.
 */
export function recomputePlanIndex(statePlanIdx: number, selectedPlanIndex?: number): number {
  return selectedPlanIndex === undefined ? 0 : statePlanIdx;
}

export function buildPackingJob(state: {
  container: ContainerFormState; fleet: FleetConfig[]; fleetEnabled: boolean; fleetMaxTotal: number | null;
  goods: Goods[]; planIdx: number; mode?: "manual" | "auto";
  result?: PackingResult | null; resultInputSignature?: string | null;
}, lang: Lang, selectedPlanIndex?: number): PackingJob | null {
  const { container: c, fleetMaxTotal } = state;
  if (!validateFleetConfig(state.fleet, fleetMaxTotal, c.cgap)) return null;
  const requestedTopGap = c.topGap ?? 0;
  const topGap = num(requestedTopGap);
  const validHeight = (height: number) => requestedTopGap < height && topGap < height;
  if (!Number.isFinite(requestedTopGap) || requestedTopGap < 0 ||
    state.fleet.some((option) => !validHeight(getFleetDimensions(option)!.h)) ||
    ((state.mode === "manual" || !state.fleetEnabled) && !validHeight(c.ch))) return null;
  const strictStackLayers = c.strictStackLayers === true;
  const groupOrder = Array.isArray(c.groupOrder) && c.groupOrder.length ? factoryOrder(state.goods, c.groupOrder) : undefined;
  const settings = { ...c, groupOrder, strictGroups: !!groupOrder || c.strictGroups || hasMultipleFactories(state.goods) };
  const spec = packingContainerSpec(settings, fleetMaxTotal);
  const loadPlan = state.mode === "manual" ? undefined : c.loadPlan;
  const fleet = state.fleetEnabled || loadPlan ? state.fleet.map((option) => ({
    ...option,
    maxCount: option.maxCount ?? Number.MAX_SAFE_INTEGER,
    spec: packingContainerSpec(settings, fleetMaxTotal, option),
  })) : undefined;
  const goods = structuredClone(state.goods);
  const priorAuto = state.result?.autoFilled;
  // A card switch reuses the original empty quantity. The form already shows
  // the previous estimate, so only do this for an unchanged result with verified plan metadata.
  if (selectedPlanIndex !== undefined && goods.length === 1 && priorAuto?.name === goods[0].name &&
    priorAuto.qty === Number(goods[0].qty) && state.result?._plans?.[selectedPlanIndex]?.loadable !== undefined &&
    state.resultInputSignature === autoResultInputSignature({ ...state, mode: state.mode ?? "auto" })) {
    goods[0].qty = "";
  }
  return {
    goods, spec: fleet?.[0].spec ?? spec, palletCartonRules: true,
    ...(loadPlan && { loadPlan: structuredClone(loadPlan) }),
    gap: num(c.cgap), order: c.packOrder, sameSkuStackOnly: c.sameSkuStackOnly, uniformOrientation: c.uniformOrientation,
    topGap, strictStackLayers, lang, planIndex: selectedPlanIndex ?? state.planIdx,
    ...(selectedPlanIndex !== undefined && { explicitPlanSelection: true }),
    timeBudgetMs: fleet ? DEFAULT_FLEET_TIME_BUDGET_MS : DEFAULT_TIME_BUDGET_MS, fleet,
    fleetMaxTotal: fleet ? fleetMaxTotal ?? undefined : undefined,
  };
}
