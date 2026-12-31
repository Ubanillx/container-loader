import type { GuideLayer, GuideStep } from "./loadingGuide";
import type { ContainerSpec } from "./types";
import { AXIS_DIM, isWedgeItem, thirdAxis, wedgeLocalPolygon2D } from "./wedge";

export const GUIDE_DIAGRAM_WIDTH = 240;
export const GUIDE_DIAGRAM_HEIGHT = 160;

type Point = [x: number, y: number];
type Stroke = "frame" | "door" | "done" | "active" | "clearance";
type Fill = "done" | "light" | "medium" | "strong" | "clearance";
export type GuideShape = { points: Point[]; stroke: Stroke; fill?: Fill; open?: boolean };
export interface GuideDiagram {
  shapes: GuideShape[];
  labels: { at: Point; value: number }[];
  door: Point;
}

/** Viewed from the door, the left wall is y=0. In plan view the door is on
 * the right, so that wall runs along the bottom of the drawing. */
export function buildGuideViews(spec: ContainerSpec, steps: readonly GuideStep[], step: GuideStep): GuideShape[] {
  const shapes: GuideShape[] = [];
  const topScale = Math.min(152 / spec.l, 59 / spec.w);
  const doorScale = Math.min(63 / spec.w, 59 / spec.h);
  const left = 81 - topScale * spec.l / 2;
  const doorLeft = 202 - doorScale * spec.w / 2;
  const rectangle = (x: number, y: number, width: number, height: number, stroke: Stroke, fill?: Fill) => {
    shapes.push({ points: [[x, y], [x + width, y], [x + width, y - height], [x, y - height]], stroke, fill });
  };
  const floor = 63;
  const top = (item: GuideStep["bounds"], stroke: Stroke, fill?: Fill) =>
    rectangle(left + item.x * topScale, floor - item.y * topScale, item.L * topScale, item.W * topScale, stroke, fill);
  const front = (item: GuideStep["bounds"], stroke: Stroke, fill?: Fill) =>
    rectangle(doorLeft + item.y * doorScale, floor - item.z * doorScale, item.W * doorScale, item.H * doorScale, stroke, fill);
  rectangle(left, floor, spec.l * topScale, spec.w * topScale, "frame");
  rectangle(doorLeft, floor, spec.w * doorScale, spec.h * doorScale, "frame");
  for (const part of steps) {
    if (part.index >= step.index) break;
    for (const item of part.regular && !part.shaped ? [part.bounds] : part.positions) {
      if (part.layer === step.layer) top(item, "done", "done");
      front(item, "done", "done");
    }
  }
  const entry = step.firstEntry;
  if (entry?.tilt) {
    top({ ...step.positions[0], x: entry.front, y: Math.min(entry.doorY, spec.w - entry.tilt.W),
      L: entry.tilt.L, W: entry.tilt.W }, "clearance", "clearance");
  } else if (entry && (step.clearDoor || step.liftInside)) {
    top({ ...step.positions[0], x: entry.front, y: entry.doorY, L: spec.l - entry.front }, "clearance", "clearance");
  }
  for (const item of step.positions) {
    top(item, "active", "medium");
    front(item, "active", "medium");
  }
  const doorX = left + spec.l * topScale;
  const y = floor - spec.w * topScale / 2;
  shapes.push({ points: [[doorX + 6, y], [doorX - 6, y], [doorX - 2, y - 3], [doorX - 6, y], [doorX - 2, y + 3]], stroke: "active", open: true });
  const header = floor - (spec.doorH || spec.h) * doorScale;
  shapes.push({ points: [[doorLeft, header], [doorLeft + spec.w * doorScale, header]], stroke: "door", open: true });
  return shapes;
}

export function buildGuideDiagram(spec: ContainerSpec, layers: readonly GuideLayer[], step?: GuideStep): GuideDiagram {
  const shapes: GuideDiagram["shapes"] = [];
  const height = layers.reduce((max, layer) => step
    ? layer.steps.reduce((top, part) => part.index < step.index ? Math.max(top, part.zTo) : top, max)
    : Math.max(max, layer.bounds.z + layer.bounds.H), step?.zTo ?? 0);
  const spread = step ? 0 : spec.h * 0.55 / Math.max(1, layers.length - 1);
  const diagramHeight = step ? Math.max(height, spec.h) : height + spread * Math.max(0, layers.length - 1);
  const scale = Math.min(210 / Math.max(1, spec.l + 0.62 * spec.w),
    105 / Math.max(1, 0.15 * spec.l + 0.42 * spec.w + 0.82 * diagramHeight));
  const left = (GUIDE_DIAGRAM_WIDTH - (spec.l + 0.62 * spec.w) * scale) / 2;
  const project = (x: number, y: number, z: number): Point => [
    left + (x + 0.62 * y) * scale,
    129 - (0.15 * (spec.l - x) + 0.42 * y + 0.82 * z) * scale,
  ];
  const p0 = project(0, 0, 0), p1 = project(spec.l, 0, 0), p2 = project(spec.l, spec.w, 0), p3 = project(0, spec.w, 0);
  shapes.push({ points: [p0, p1, p2, p3], stroke: "frame" });

  const cuboid = ({ x, y, z, L, W, H }: GuideStep["positions"][number], offset: number, done: boolean) => {
    const a = project(x, y, z + offset), b = project(x + L, y, z + offset), c = project(x + L, y + W, z + offset);
    const d = project(x, y, z + H + offset), e = project(x + L, y, z + H + offset);
    const f = project(x + L, y + W, z + H + offset), g = project(x, y + W, z + H + offset);
    const stroke = done ? "done" : "active";
    shapes.push(
      { points: [a, b, e, d], stroke, fill: done ? "done" : "medium" },
      { points: [b, c, f, e], stroke, fill: done ? "done" : "strong" },
      { points: [d, e, f, g], stroke, fill: done ? "done" : "light" },
    );
  };

  const placement = (item: GuideStep["positions"][number], offset: number, done: boolean) => {
    if (!isWedgeItem(item)) return cuboid(item, offset, done);
    const { wedgeAxis: u, wedgeHeightAxis: v } = item;
    const depth = thirdAxis(u, v);
    const profile = wedgeLocalPolygon2D(item);
    const stroke = done ? "done" : "active";
    const face = (distance: number) => profile.map(([a, b]) => {
      const point = { x: item.x, y: item.y, z: item.z + offset };
      point[u] += a;
      point[v] += b;
      point[depth] += distance;
      return project(point.x, point.y, point.z);
    });
    const nearDepth = depth === "y" ? 0 : item[AXIS_DIM[depth]];
    const far = face(item[AXIS_DIM[depth]] - nearDepth), near = face(nearDepth);
    shapes.push({ points: far, stroke, fill: done ? "done" : "light" });
    for (let i = 0; i < profile.length; i++) {
      const j = (i + 1) % profile.length;
      shapes.push({ points: [far[i], far[j], near[j], near[i]], stroke, fill: done ? "done" : "light" });
    }
    shapes.push({ points: near, stroke, fill: done ? "done" : "strong" });
  };

  const region = (part: GuideStep, offset: number, done: boolean) => {
    if (part.regular && !part.shaped) cuboid(part.bounds, offset, done);
    else for (const item of part.positions) placement(item, offset, done);
  };

  for (const [index, layer] of layers.entries()) {
    if (step && layer.steps.every((part) => part.index < step.index && part.regular && !part.shaped) && index < step.layer - 1) {
      cuboid(layer.bounds, 0, true);
    } else for (const part of layer.steps) {
      if (!step || part.index < step.index) region(part, step ? 0 : index * spread, !!step);
    }
  }
  if (step) {
    const positions = [...step.positions].sort((a, b) => (a.x - a.y) - (b.x - b.y));
    for (const position of positions) placement(position, 0, false);
  }
  // Keep a dashed door threshold visible even when the last row reaches it.
  shapes.push({ points: [p1, p2], stroke: "door", open: true });
  return {
    shapes,
    labels: [
      { at: [45, 155], value: spec.l },
      { at: [120, 155], value: spec.w },
      { at: [195, 155], value: height },
    ],
    door: [(p1[0] + p2[0]) / 2, 138],
  };
}
