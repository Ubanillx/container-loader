import { fleetOptionFromContainer, getFleetDimensions } from "../fleetConfig";
import { num } from "../format";
import type { ContainerFormState, FleetConfig } from "../store";
import { applyHandlingMarks, orientations } from "./orientation";
import { makeWedgePallet, palletLayoutForGood, syncPalletQuantity, wedgePalletPlan } from "./pallet";
import type { Goods } from "./types";
import { toGrams, usableHeight } from "./units";
import { isWedgeGood } from "./wedge";

export function selectFeasiblePalletSpec(good: Goods, fleet: FleetConfig[], container: ContainerFormState) {
  let best: { good: Goods; wedgePlan: ReturnType<typeof wedgePalletPlan> } | undefined;
  const wedge = isWedgeGood(good);
  const clearance = 2 * num(container.cgap);
  for (const source of fleet) {
    const dimensions = getFleetDimensions(source);
    if (!dimensions) continue;
    const spec = { ...dimensions, maxLoad: toGrams(dimensions.maxLoad), topGap: num(container.topGap),
      strictStackLayers: container.strictStackLayers };
    const candidate = applyHandlingMarks({ ...good });
    const plan = wedge ? wedgePalletPlan(candidate, spec) : null;
    const perLayer = wedge ? plan?.perLayer ?? 0 : syncPalletQuantity(candidate, spec);
    if (plan) {
      candidate.perPallet = plan.perPallet;
      candidate.palletResolvedLayers = plan.layers;
      candidate.palletLayerNote = plan.reason;
    }
    if (!(perLayer > 0 && candidate.palletResolvedLayers > 0)) continue;
    const tare = toGrams(candidate.palletWeight);
    const boxWeight = toGrams(candidate.weight);
    if (tare > spec.maxLoad + 0.01) continue;
    if (boxWeight > 0) {
      const maxBoxesByLoad = Math.floor((spec.maxLoad - tare + 0.01) / boxWeight);
      if (maxBoxesByLoad < 1) continue;
      if (candidate.perPallet > maxBoxesByLoad) {
        candidate.perPallet = maxBoxesByLoad;
        candidate.palletResolvedLayers = Math.min(candidate.palletResolvedLayers, Math.ceil(maxBoxesByLoad / perLayer));
      }
    }
    if (candidate.perPallet <= (best?.good.perPallet ?? 0)) continue;
    const layout = plan?.layout ?? palletLayoutForGood(candidate);
    if (!layout?.n) continue;

    const palletH = Math.max(1, num(candidate.palletH) || 150);
    const goodsStackH = plan ? makeWedgePallet(candidate, plan, candidate.perPallet, candidate.palletL, candidate.palletW, palletH).height
      : candidate.palletResolvedLayers * num(candidate.h);
    const fits = orientations({ L: Math.max(num(candidate.palletL), layout.usedL), W: Math.max(num(candidate.palletW), layout.usedW),
      H: palletH + goodsStackH, allowRotate: candidate.allowRotate, faceLock: candidate.palletFace }).some(([l, w, h]) =>
      l + clearance <= spec.l + 0.01 && w + clearance <= spec.w + 0.01 && w <= spec.doorW + 0.01 &&
      h <= usableHeight(spec) + 0.01 && h <= spec.doorH + 0.01);
    if (fits) best = { good: candidate, wedgePlan: plan };
  }
  return best ?? { good: { ...good, palletResolvedLayers: 0, perPallet: 0, palletLayerNote: "当前柜源无法装载此托盘" }, wedgePlan: null };
}

export function palletPreviewSources(mode: "auto" | "manual", fleet: FleetConfig[], container: ContainerFormState): FleetConfig[] {
  return mode === "manual" ? [fleetOptionFromContainer(container)] : fleet;
}
