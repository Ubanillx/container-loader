import { getFleetDimensions, validateFleetConfig } from "@/lib/fleetConfig";
import { kgToGrams, num } from "@/lib/format";
import type { ContainerFormState, FleetConfig } from "@/lib/store";
import { DEFAULT_FLEET_TIME_BUDGET_MS, DEFAULT_TIME_BUDGET_MS } from "./constants";
import type { Goods, Lang, PackingJob } from "./types";

export const defaultContainer: ContainerFormState = {
  ctype: "40HQ", cl: 12060, cw: 2340, ch: 2690, cm: 28690, cdw: 2340, cdh: 2585, cgap: 0,
  advOpen: false, balanceLength: true, packOrder: "inside", sameSkuStackOnly: false, uniformOrientation: false,
  zonePacking: false, zoneOverlapMode: "auto", zoneOverlapLen: 0, noLooseOnPallet: false, singleContainer: false,
  topGap: 0, strictStackLayers: false,
};

export function buildPackingJob(state: {
  container: ContainerFormState; fleet: FleetConfig[]; fleetEnabled: boolean; fleetMaxTotal: number | null;
  goods: Goods[]; planIdx: number; mode?: "manual" | "auto";
}, lang: Lang): PackingJob | null {
  const { container: c, fleetMaxTotal } = state;
  if (!validateFleetConfig(state.fleet, fleetMaxTotal, c.cgap)) return null;
  const requestedTopGap = c.topGap ?? 0;
  const topGap = num(requestedTopGap);
  const validHeight = (height: number) => requestedTopGap < height && topGap < height;
  if (!Number.isFinite(requestedTopGap) || requestedTopGap < 0 ||
    state.fleet.some((option) => !validHeight(getFleetDimensions(option)!.h)) ||
    ((state.mode === "manual" || !state.fleetEnabled) && !validHeight(c.ch))) return null;
  const strictStackLayers = c.strictStackLayers === true;
  const spec = {
    name: c.ctype, l: num(c.cl), w: num(c.cw), h: num(c.ch), maxLoad: kgToGrams(c.cm), doorW: num(c.cdw), doorH: num(c.cdh),
    sameSkuStackOnly: c.sameSkuStackOnly, uniformOrientation: c.uniformOrientation, zonePacking: c.zonePacking,
    zoneOverlap: c.zoneOverlapMode === "custom" ? num(c.zoneOverlapLen) : 0, noLooseOnPallet: c.noLooseOnPallet,
    singleContainer: fleetMaxTotal === 1, balanceLength: c.balanceLength,
    ...(topGap > 0 ? { topGap } : {}),
    ...(strictStackLayers ? { strictStackLayers } : {}),
  };
  const fleet = state.fleetEnabled ? state.fleet.map((option) => {
    const dimensions = getFleetDimensions(option)!;
    return {
      ...option,
      maxCount: option.maxCount ?? Number.MAX_SAFE_INTEGER,
      spec: { ...spec, ...dimensions, name: option.name?.trim() || option.type, maxLoad: kgToGrams(dimensions.maxLoad), singleContainer: true },
    };
  }) : undefined;
  return {
    goods: structuredClone(state.goods), spec: fleet?.[0].spec ?? spec, palletCartonRules: true,
    gap: num(c.cgap), order: c.packOrder, sameSkuStackOnly: c.sameSkuStackOnly, uniformOrientation: c.uniformOrientation,
    topGap, strictStackLayers, lang, planIndex: state.planIdx,
    timeBudgetMs: fleet ? DEFAULT_FLEET_TIME_BUDGET_MS : DEFAULT_TIME_BUDGET_MS, fleet,
    fleetMaxTotal: state.fleetEnabled ? fleetMaxTotal ?? undefined : undefined,
  };
}
