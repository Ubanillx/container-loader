import { CONTAINER_TYPES } from "./goods";
import { num } from "./format";
import type { ContainerFormState, FleetConfig, FleetDimensions } from "./store";

export const STANDARD_CONTAINER_TYPES = ["20GP", "40GP", "40HQ", "45HQ"] as const;

export function isStandardContainer(type: string) {
  return STANDARD_CONTAINER_TYPES.some((standard) => standard === type);
}

export function fleetOptionFromContainer(container: ContainerFormState): FleetConfig {
  const { cl, cw, ch, cm, cdw, cdh } = container;
  return { type: container.ctype, maxCount: null, dimensions: { l: cl, w: cw, h: ch, maxLoad: cm, doorW: cdw, doorH: cdh } };
}

export function primaryContainerFields(fleet: FleetConfig[]): Partial<ContainerFormState> {
  const option = fleet[0];
  const dimensions = option && getFleetDimensions(option);
  if (!dimensions) return {};
  const { l, w, h, maxLoad, doorW, doorH } = dimensions;
  return { ctype: isStandardContainer(option.type) ? option.type : "CUSTOM", cl: l, cw: w, ch: h, cm: maxLoad, cdw: doorW, cdh: doorH };
}

export function switchPackingMode(state: {
  mode: "auto" | "manual";
  container: ContainerFormState;
  fleet: FleetConfig[];
  fleetMaxTotal: number | null;
  manualSource?: FleetConfig | null;
}, mode: "auto" | "manual") {
  if (mode === state.mode) return {};
  const source = mode === "auto" ? state.fleet : state.manualSource ? [state.manualSource] : [];
  return {
    mode,
    manualSource: state.mode === "manual" ? fleetOptionFromContainer(state.container) : state.manualSource ?? null,
    container: { ...state.container, ...primaryContainerFields(source), singleContainer: state.fleetMaxTotal === 1 },
  };
}

export function requiresFleetPacking(fleet: FleetConfig[], maxTotal: number | null) {
  const option = fleet[0];
  return fleet.length !== 1 || !isStandardContainer(option.type) || option.maxCount !== null ||
    option.cost !== undefined || (maxTotal !== null && maxTotal !== 1);
}

export function hasPartialFleetCosts(fleet: FleetConfig[]): boolean {
  return fleet.some((option) => option.cost !== undefined) && fleet.some((option) => option.cost === undefined);
}

export function restoreFleetConfig(container: ContainerFormState, snapshot: {
  fleetEnabled?: boolean;
  fleet?: FleetConfig[];
  fleetMaxTotal?: number | null;
  inactiveFleet?: FleetConfig[];
}) {
  // The inactive list is present on all unified drafts, including drafts with an empty selection.
  const unified = snapshot.inactiveFleet !== undefined;
  const previous = Array.isArray(snapshot.fleet) ? snapshot.fleet : [];
  const keepFleet = unified || snapshot.fleetEnabled;
  const fleet = keepFleet ? previous : [fleetOptionFromContainer(container)];
  const inactiveFleet = snapshot.inactiveFleet ?? (keepFleet ? [] : previous);
  const fleetMaxTotal = keepFleet ? snapshot.fleetMaxTotal ?? null : container.singleContainer ? 1 : null;
  return { fleet, inactiveFleet, fleetMaxTotal, fleetEnabled: requiresFleetPacking(fleet, fleetMaxTotal) };
}

/** Form values use millimetres and kilograms, including custom container dimensions. */
export function getFleetDimensions(option: FleetConfig): FleetDimensions | null {
  return option.dimensions ?? (isStandardContainer(option.type) ? CONTAINER_TYPES[option.type] : null);
}

export function requireWorkspaceTopGap(state: Parameters<typeof switchPackingMode>[0]): void {
  const { container: { topGap, ch }, mode, manualSource, fleet } = state;
  const manualHeight = mode === "manual" ? ch : manualSource ? getFleetDimensions(manualSource)?.h : ch;
  const fits = (height: number | undefined) => height !== undefined && Math.max(topGap, num(topGap)) < height;
  if (!Number.isFinite(topGap) || topGap < 0 || !fits(manualHeight) || fleet.some((option) => !fits(getFleetDimensions(option)?.h))) {
    throw new Error("请减小 topGap，使其非负且小于每个启用柜源及手动货柜的内高");
  }
}

export function getFleetDimensionErrors(dimensions: FleetDimensions) {
  const errors: Partial<Record<keyof FleetDimensions, "positive" | "doorLimit">> = {};
  for (const field of ["l", "w", "h", "maxLoad", "doorW", "doorH"] as const) {
    if (!Number.isFinite(dimensions[field]) || dimensions[field] <= 0) errors[field] = "positive";
  }
  if (!errors.w && !errors.doorW && dimensions.doorW > dimensions.w) errors.doorW = "doorLimit";
  if (!errors.h && !errors.doorH && dimensions.doorH > dimensions.h) errors.doorH = "doorLimit";
  return errors;
}

export function validFleetGap(fleet: FleetConfig[], gap: number) {
  return Number.isFinite(gap) && gap >= 0 && fleet.every((option) => {
    const dimensions = getFleetDimensions(option);
    return !dimensions || dimensions.l <= 0 || dimensions.w <= 0 || gap * 2 < Math.min(dimensions.l, dimensions.w);
  });
}

export function validateFleetConfig(
  fleet: FleetConfig[],
  maxTotal: number | null,
  gap: number,
): boolean {
  if (fleet.length === 0) return false;
  if (maxTotal !== null && (!Number.isSafeInteger(maxTotal) || maxTotal < 1)) return false;
  if (!validFleetGap(fleet, gap)) return false;

  const ids = new Set<string>();
  const names = new Set<string>();
  for (const option of fleet) {
    const id = option.type?.trim();
    const name = (option.name ?? option.type)?.trim();
    const dimensions = getFleetDimensions(option);
    if (!id || !name || ids.has(id) || names.has(name) || !dimensions) return false;
    ids.add(id);
    names.add(name);
    if (option.maxCount !== null && (!Number.isSafeInteger(option.maxCount) || option.maxCount < 1)) return false;
    if (option.cost !== undefined && (!Number.isFinite(option.cost) || option.cost < 0)) return false;

    if (Object.keys(getFleetDimensionErrors(dimensions)).length) return false;
  }
  return true;
}

export function containerSourceSignature(state: {
  container: ContainerFormState;
  fleet: FleetConfig[];
  fleetMaxTotal: number | null;
  mode: "auto" | "manual";
}) {
  const { container: c, fleet, fleetMaxTotal, mode } = state;
  const dimensions = (option: FleetConfig) => {
    const d = getFleetDimensions(option);
    return d ? [d.l, d.w, d.h, d.maxLoad, d.doorW, d.doorH] : null;
  };
  const source = mode === "manual"
    ? [c.ctype, dimensions(fleetOptionFromContainer(c))]
    : [fleetMaxTotal, fleet.map((option) => [option.type, option.name?.trim() || option.type, option.maxCount, option.cost ?? 1,
      dimensions(option), ...(option.cost === 1 ? [true] : [])])];
  return JSON.stringify([mode, source, c.cgap, c.sameSkuStackOnly, c.noLooseOnPallet, ...(mode === "auto"
    ? [c.balanceLength, c.packOrder, c.uniformOrientation, c.zonePacking, c.zoneOverlapMode === "custom" ? c.zoneOverlapLen : 0,
      ...((c.topGap > 0 || c.strictStackLayers) ? [c.topGap, c.strictStackLayers] : []),
      ...(c.keepSkuTogether || c.strictGroups ? ["batch", !!c.keepSkuTogether, !!c.strictGroups] : []),
      ...(c.groupOrder?.length ? ["groupOrder", c.groupOrder] : []),
      ...(c.loadPlan ? ["loadPlan", c.loadPlan] : [])]
    : (c.topGap > 0 || c.strictStackLayers) ? [c.topGap, c.strictStackLayers] : [])]);
}
