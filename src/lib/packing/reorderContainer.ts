import { buildItems, runPackingJob } from "./engine";
import { factoryKey, followsFactoryOrder, mergeContainerOrder, validFactoryZones } from "./factoryZones";
import { loaderSequence } from "./loadingGuideRoute";
import { manualOrientationLock } from "./orientation";
import { sectionFleet } from "./sectionFleet";
import { remapSlipSheets } from "./slipSheets";
import type { ContainerOrderRequest, ContainerResult, ContainerSpec, PackedItem, PackingResult } from "./types";
import { recomputeContainer } from "./validate";
import { isWedgeGood } from "./wedge";

// Preserve paired cartons, handling poses and slip sheet membership when moving whole sections.
function moveSections(original: ContainerResult, order: string[], gap: number) {
  const sources: PackedItem[] = [];
  const items: PackedItem[] = [];
  let start = gap;
  for (const key of order) {
    const section = original.items.filter(item => factoryKey(item) === key);
    const left = Math.min(...section.map(item => item.x));
    const right = Math.max(...section.map(item => item.x + item.L));
    for (const item of section) {
      sources.push(item);
      items.push({ ...item, x: item.x - left + start });
    }
    start += right - left + gap;
  }
  const candidate = { ...original };
  remapSlipSheets(candidate, sources);
  return { ...candidate, items };
}

function repack(request: ContainerOrderRequest, spec: ContainerSpec, gap: number) {
  const { result, job, index, order } = request;
  const original = result.containers[index];
  const quantities = new Map<number, number>();
  for (const item of original.items) quantities.set(item.refId, (quantities.get(item.refId) ?? 0) + item.count);

  function accept(candidate: ContainerResult) {
    if (!followsFactoryOrder(candidate.items, order)) return;
    const remaining = new Map(quantities);
    for (const item of candidate.items) remaining.set(item.refId, (remaining.get(item.refId) ?? 0) - item.count);
    if ([...remaining.values()].some(n => n !== 0)) return;
    candidate.warnings = [];
    try {
      recomputeContainer(candidate, spec, gap, spec.l * spec.w * spec.h, spec.maxLoad, true);
    } catch (error) {
      if ((error as { code?: string }).code === "INVALID_PACKING_LAYOUT") return;
      throw error;
    }
    if (loaderSequence(candidate.items, spec)) return candidate;
  }

  const moved = accept(moveSections(original, order, gap));
  if (moved) return moved;
  if (original.slipSheets?.length) throw new Error("orderSheets");

  // Shared roofs or a tall section at the door can require rebuilding the layout.
  const goods = job.goods.filter(g => quantities.has(g.id)).map(g => ({ ...g, qty: quantities.get(g.id)! }));
  const fleet = [{ spec, type: spec.name, maxCount: 1 }];
  if (!job.uniformOrientation && goods.every(g => !g.isPallet && !isWedgeGood(g) && !manualOrientationLock(g))) {
    const units = buildItems(goods, { ...spec, gap });
    const sections = sectionFleet(fleet, 1, gap, units, order);
    if (sections) {
      const layout = accept({ ...original, items: sections[0].container.items });
      if (layout) return layout;
    }
  }
  const trial = runPackingJob({ ...job, goods, spec, gap, fleet, fleetMaxTotal: 1 });
  const items = trial.result.containers[0]?.items;
  if (items) return accept({ ...original, items });
}

export function reorderContainer(request: ContainerOrderRequest): PackingResult {
  const { result, index, job, order } = request;
  const original = result.containers[index];
  const groupOrder = mergeContainerOrder(result, job.goods, index, order);
  if (!groupOrder || order.length < 2 || result.manual) throw new Error("orderConflict");
  const containers = result.containers.map((c, i) => {
    const spec = { ...c.spec, groupOrder };
    if (i === index) return c;
    // A changed global stage can invalidate an adjacent stack in another load.
    if (!spec.strictGroups || !followsFactoryOrder(c.items, groupOrder) ||
      !validFactoryZones(c.items, groupOrder, c.gap ?? result.gap ?? 0, spec.sameSkuStackOnly, spec.manualGroupOrder) ||
      !loaderSequence(c.items, spec)) throw new Error("otherLayout");
    return { ...c, spec };
  });
  const spec = { ...original.spec, groupOrder, manualGroupOrder: true, strictGroups: true };
  const updated = repack(request, spec, original.gap ?? result.gap ?? 0);
  if (!updated) throw new Error("orderNoFit");
  containers[index] = updated;
  const warnings = [...result.warnings];
  for (const warning of original.warnings) {
    const at = warnings.indexOf(warning);
    if (at >= 0) warnings.splice(at, 1);
  }
  warnings.push(...updated.warnings);
  return { ...result, containers, warnings, containerOrderEdited: true, orderComparison: [],
    spec: { ...result.spec, groupOrder, manualGroupOrder: true } };
}
