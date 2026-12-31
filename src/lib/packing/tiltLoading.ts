import { PACKING_EPS as EPS } from "./constants";
import { translate } from "../i18n/translate";
import type { ContainerSpec, Lang } from "./types";
import { usableHeight } from "./units";

type DoorSpec = Pick<ContainerSpec, "w" | "h"> & Partial<Pick<ContainerSpec, "l" | "doorW" | "doorH" | "topGap">>;
export interface TiltEntry {
  plane: "xz" | "yz" | "xy";
  degrees: number;
  // Bounds of the complete rotation, including the inclined entry pose.
  L: number;
  W: number;
  H: number;
  entryW: number;
  entryH: number;
}

export function fitsStraight(spec: DoorSpec, w: number, h: number): boolean {
  return w <= (spec.doorW || spec.w) + EPS && h <= (spec.doorH || spec.h) + EPS;
}

/** Solve a cos(t) + b sin(t) = limit on the descending side of its maximum. */
function crossing(a: number, b: number, limit: number) {
  return Math.atan2(b, a) + Math.acos(Math.min(1, limit / Math.hypot(a, b)));
}

/** The box enters fully inclined, then rotates within the reserved volume.
 * Each projection has a single maximum on [0, pi/2]. Check the exact peak
 * even when both end poses fit. Shaped cartons use their enclosing cuboid.
 */
export function tiltEntries(spec: DoorSpec, l: number, w: number, h: number): TiltEntry[] {
  const doorW = spec.doorW || spec.w, doorH = spec.doorH || spec.h;
  const height = usableHeight(spec);
  const entries: TiltEntry[] = [];
  if (!spec.l || l > spec.l + EPS || w > spec.w + EPS || h > height + EPS || fitsStraight(spec, w, h)) return entries;

  function tryPlane(plane: TiltEntry["plane"], a: number, b: number, limit: number, otherLimit: number) {
    if (b > limit + EPS) return;
    const diagonal = Math.hypot(a, b);
    let angle = crossing(a, b, limit);
    const projection = (t: number) => b * Math.cos(t) + a * Math.sin(t);
    // The other edge may also need to turn past its maximum to fit the opening.
    if (projection(angle) > otherLimit + EPS) {
      if (a > otherLimit + EPS) return;
      angle = crossing(b, a, otherLimit);
    }
    angle = Math.min(angle, Math.PI / 2);
    const other = projection(angle);
    const peak = angle >= Math.atan2(a, b) ? diagonal : other;
    const reduced = a * Math.cos(angle) + b * Math.sin(angle);
    const L = plane === "yz" ? l : peak;
    const W = plane === "xz" ? w : plane === "xy" || a === w ? diagonal : peak;
    const H = plane === "xy" ? h : plane === "xz" || a === h ? diagonal : peak;
    const entryW = plane === "xz" ? w : plane === "xy" || a === w ? reduced : other;
    const entryH = plane === "xy" ? h : plane === "xz" || a === h ? reduced : other;
    if (L > spec.l! + EPS || W > spec.w + EPS || H > height + EPS || !fitsStraight(spec, entryW, entryH)) return;
    entries.push({ plane, degrees: angle * 180 / Math.PI, L, W, H, entryW, entryH });
  }

  if (h > doorH + EPS && w <= doorW + EPS) {
    tryPlane("xz", h, l, doorH, Infinity);
    tryPlane("yz", h, w, doorH, doorW);
  } else if (w > doorW + EPS && h <= doorH + EPS) {
    tryPlane("xy", w, l, doorW, Infinity);
    tryPlane("yz", w, h, doorW, doorH);
  }
  return entries;
}

/** A rigid cuboid must tilt beyond atan(shortSide / h) before its centre
 * can cross a low header. On the way back to upright, at that angle the
 * vertical chord through the centre spans the full short-side diagonal,
 * even with yaw. This lower bound only applies to solid rectangular boxes.
 */
export function recoveryShortfall(spec: DoorSpec, l: number, w: number, h: number) {
  const door = spec.doorH || spec.h;
  const available = usableHeight(spec);
  if (!spec.l || l > spec.l + EPS || w > spec.w + EPS || h > available + EPS ||
    h <= door + EPS || w > (spec.doorW || spec.w) + EPS || Math.min(l, w, h) <= 0) return null;
  const required = Math.hypot(h, Math.min(l, w));
  if (required <= available + EPS) return null;
  return { height: h, door, available, required, missing: required - available };
}

export function recoveryMessage(lang: Lang, clearance: NonNullable<ReturnType<typeof recoveryShortfall>>) {
  return translate(lang, "results.recoveryShortfall", {
    height: clearance.height, door: clearance.door, available: clearance.available,
    required: clearance.required.toFixed(2), missing: clearance.missing.toFixed(2),
  });
}

export function canEnter(spec: DoorSpec, l: number, w: number, h: number, pallet = false): boolean {
  return fitsStraight(spec, w, h) || (!pallet && tiltEntries(spec, l, w, h).length > 0);
}
