import type { PackingResult } from "@/lib/packing/types";

export interface SkuDistribution {
  containers: Map<number, number>;
  loaded: number;
  unplaced: number;
  name: string;
  reasons: Map<string, number>;
}

export function deriveSkuDistribution(result: PackingResult | null) {
  const skus = new Map<number, SkuDistribution>();
  const entry = (id: number, name: string) => {
    let sku = skus.get(id);
    if (!sku) {
      sku = { containers: new Map(), loaded: 0, unplaced: 0, name, reasons: new Map() };
      skus.set(id, sku);
    }
    return sku;
  };
  result?.containers.forEach((container, index) => {
    for (const item of container.items) {
      const sku = entry(item.refId, item.name);
      sku.containers.set(index, (sku.containers.get(index) ?? 0) + item.count);
      sku.loaded += item.count;
    }
  });
  let unplacedCount = 0;
  for (const item of result?.unplaced ?? []) {
    const sku = entry(item.refId, item.name);
    const count = Number(item.count) || 1;
    sku.unplaced += count;
    unplacedCount += count;
    sku.reasons.set(item.reason, (sku.reasons.get(item.reason) ?? 0) + count);
  }
  return { skus, unplacedCount };
}
