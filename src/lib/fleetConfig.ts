import { CONTAINER_TYPES } from "./goods";
import type { FleetConfig, FleetDimensions } from "./store";

/** Form values use millimetres and kilograms, including custom container dimensions. */
export function getFleetDimensions(option: FleetConfig): FleetDimensions | null {
  return option.dimensions ?? CONTAINER_TYPES[option.type] ?? null;
}

export function validateFleetConfig(
  fleet: FleetConfig[],
  maxTotal: number | null,
  gap: number,
): boolean {
  if (fleet.length === 0) return false;
  if (maxTotal !== null && (!Number.isSafeInteger(maxTotal) || maxTotal < 1)) return false;
  if (!Number.isFinite(gap) || gap < 0) return false;

  const ids = new Set<string>();
  const names = new Set<string>();
  for (const option of fleet) {
    const id = option.type?.trim();
    const name = (option.name ?? option.type)?.trim();
    const dimensions = getFleetDimensions(option);
    if (!id || !name || ids.has(id) || names.has(name) || !dimensions) return false;
    ids.add(id);
    names.add(name);
    if (!Number.isSafeInteger(option.maxCount) || option.maxCount < 1) return false;
    if (option.cost !== undefined && (!Number.isFinite(option.cost) || option.cost < 0)) return false;

    const { l, w, h, maxLoad, doorW, doorH } = dimensions;
    if (![l, w, h, maxLoad, doorW, doorH].every(Number.isFinite)) return false;
    if (Math.min(l, w, h, maxLoad, doorW, doorH) <= 0) return false;
    if (doorW > w || doorH > h || gap * 2 >= Math.min(l, w)) return false;
  }
  return true;
}
