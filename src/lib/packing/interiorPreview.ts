import { floorPlan, unitWeightLimit, type LayerRegion } from "./layerPlans";
import { effectiveOrientationCodes, orientationDims, type Dims } from "./orientation";
import { recoveryShortfall } from "./tiltLoading";
import type { ContainerSpec, Goods } from "./types";
import { fitCount, toGrams, toMm, usableHeight } from "./units";

export interface InteriorPreview {
  clearance: NonNullable<ReturnType<typeof recoveryShortfall>>;
  total: number;
  regions: LayerRegion[];
}

/** Separate, single-layer illustration. Its slots are never loaded items. */
export function interiorPreview(spec: ContainerSpec, gap: number, good: Goods): InteriorPreview | null {
  if (good.isPallet || (good.shape && good.shape !== "box")) return null;
  const height = usableHeight(spec);
  const poses: Dims[] = effectiveOrientationCodes(good)
    .map(code => orientationDims(code, toMm(good.l), toMm(good.w), toMm(good.h)))
    .filter(([l, w, h]) => h > 0 && h <= height && fitCount(spec.l, l, gap) && fitCount(spec.w, w, gap));
  const first = poses[0];
  if (!first || first[2] * 2 <= height) return null;
  const clearance = recoveryShortfall(spec, ...first);
  if (!clearance || poses.some(pose => pose[2] !== first[2] || !recoveryShortfall(spec, ...pose))) return null;
  const limit = unitWeightLimit(toGrams(good.weight), spec.maxLoad);
  if (!limit) return null;
  const plans = spec.uniformOrientation ? poses.map(pose => floorPlan(spec, gap, [pose], false)) : [floorPlan(spec, gap, poses, false)];
  const plan = plans.reduce((best, p) => p.total > best.total ? p : best);
  if (!plan.total) return null;
  return { clearance, total: Math.min(limit, plan.total), regions: plan.regions };
}
