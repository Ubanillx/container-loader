import type { PackingResult, UnplacedReasonCode } from "@/lib/packing/types";
import { classifyUnplacedReason } from "@/lib/packing/unplacedReason";

export interface UnplacedReasonEntry {
  code: UnplacedReasonCode;
  reason: string;
  count: number;
}

export interface SkuDistribution {
  containers: Map<number, number>;
  loaded: number;
  unplaced: number;
  name: string;
  reasons: Map<string, number>;
  reasonDetails: UnplacedReasonEntry[];
}

export function deriveSkuDistribution(result: PackingResult | null) {
  const skus = new Map<number, SkuDistribution>();
  const detailMaps = new Map<number, Map<string, UnplacedReasonEntry>>();
  const entry = (id: number, name: string) => {
    let sku = skus.get(id);
    if (!sku) {
      sku = { containers: new Map(), loaded: 0, unplaced: 0, name, reasons: new Map(), reasonDetails: [] };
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
    const code = classifyUnplacedReason(item);
    const reason = item.reason || "";
    sku.unplaced += count;
    unplacedCount += count;
    sku.reasons.set(reason, (sku.reasons.get(reason) ?? 0) + count);
    let dMap = detailMaps.get(item.refId);
    if (!dMap) {
      dMap = new Map();
      detailMaps.set(item.refId, dMap);
    }
    const key = `${code}|${reason}`;
    const existing = dMap.get(key);
    if (existing) {
      existing.count += count;
    } else {
      dMap.set(key, { code, reason, count });
    }
  }
  for (const [id, dMap] of detailMaps) {
    const sku = skus.get(id);
    if (sku) sku.reasonDetails = [...dMap.values()];
  }
  return { skus, unplacedCount };
}
