import type { ContainerSpec, Goods, PackedItem } from "./types";
import { checkPackingTime } from "./validate";

/** An explicit common group can be loaded together. Ungrouped SKUs keep their own zones. */
export function hasPackingZones(spec: ContainerSpec,
  goods: readonly (Pick<Goods, "id" | "group"> | Pick<PackedItem, "refId" | "group">)[]): boolean {
  if (!spec.zonePacking || goods.length < 2) return false;
  const keys = new Set<string>();
  for (const [index, good] of goods.entries()) {
    if (!(index & 255)) checkPackingTime();
    keys.add(good.group ? `group:${good.group}` : `sku:${"id" in good ? good.id : good.refId}`);
    if (keys.size > 1) return true;
  }
  return false;
}
