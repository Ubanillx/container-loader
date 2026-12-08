import type { WorkspaceSnapshot } from "./persistence";
import type { HistorySummary } from "./server/historyDb";
import { itemVolume } from "./packing/wedge";

export function summarizeSnapshot(snapshot: WorkspaceSnapshot, customTitle?: string): Omit<HistorySummary, "id" | "pinned" | "createdAt" | "updatedAt"> {
  const result = snapshot.result;
  const containerName = result?.fleetPlan?.length
    ? result.fleetPlan.map(({ type, count }) => `${count}×${type}`).join(" + ")
    : result?.spec.name || snapshot.container.ctype || "40HQ";
  const skuCount = snapshot.goods.length;
  const containers = result?.containers ?? [];
  const containerCount = containers.length;

  let boxCount = 0;
  let totalWeightG = 0;
  let totalUsedVol = 0;
  let totalCapVol = 0;

  if (result && containers.length > 0) {
    for (const c of containers) {
      totalCapVol += c.spec.l * c.spec.w * c.spec.h;
      for (const item of c.items) {
        boxCount += item.count;
        totalWeightG += item.weight;
        totalUsedVol += itemVolume(item);
      }
    }
  } else {
    for (const g of snapshot.goods) {
      boxCount += Math.max(0, Number(g.qty) || 0);
      totalWeightG += Math.max(0, Number(g.qty) || 0) * Math.max(0, Number(g.weight) || 0) * 1000;
    }
  }

  const fillRate = totalCapVol > 0 ? Number(((totalUsedVol / totalCapVol) * 100).toFixed(1)) : 0;
  const totalWeightKg = Number((totalWeightG / 1000).toFixed(1));

  const firstNames = snapshot.goods
    .map((g) => g.name.trim())
    .filter(Boolean)
    .slice(0, 2);
  const namePart = firstNames.length
    ? skuCount > 2
      ? `${firstNames[0]}等 ${skuCount} 项`
      : firstNames.join(" / ")
    : `${skuCount} SKU`;
  const title = (customTitle || "").trim() || `${containerName} · ${namePart}`;

  return {
    title,
    mode: snapshot.mode,
    containerName,
    skuCount,
    boxCount,
    containerCount,
    fillRate,
    totalWeightKg,
  };
}
