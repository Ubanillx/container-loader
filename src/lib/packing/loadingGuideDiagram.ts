import type { GuideLayer, GuideStep } from "./loadingGuide";
import type { ContainerSpec } from "./types";
import { AXIS_DIM, isWedgeItem, thirdAxis, wedgeLocalPolygon2D } from "./wedge";

export const GUIDE_DIAGRAM_WIDTH = 240;
export const GUIDE_DIAGRAM_HEIGHT = 160;

type Point = [x: number, y: number];
type Stroke = "frame" | "door" | "done" | "active";
type Fill = "done" | "light" | "medium" | "strong";
export interface GuideDiagram {
  shapes: { points: Point[]; stroke: Stroke; fill?: Fill; open?: boolean }[];
  labels: { at: Point; value: number }[];
  door: Point;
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
