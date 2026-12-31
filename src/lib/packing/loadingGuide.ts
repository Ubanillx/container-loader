import { orientationFromItem } from "./manual";
import { orientationDims } from "./orientation";
import type { ContainerResult, Goods, OrientationCode, PackedItem, PackingAxis, PackOrder } from "./types";
import { toMm } from "./units";
import { loaderSequence, type EntryPath } from "./loadingGuideRoute";
import { factoryKey } from "./factoryZones";
import { isWedgeItem, type ItemGeometry } from "./wedge";

type GuidePosition = ItemGeometry;
type GuideStart = "inside" | "door" | "left";

export interface GuideStep {
  factory?: { name: string; stage: number; total: number; last: boolean };
  index: number;
  layer: number;
  name: string;
  count: number;
  cumulative: number;
  total: number;
  itemIndices: number[];
  firstEntry?: EntryPath;
  zFrom: number;
  zTo: number;
  height: number;
  orientation: OrientationCode | "pallet" | "unknown";
  dims: [number, number];
  cols: number;
  rows: number;
  regular: boolean;
  spacing: { length: number; width: number };
  from: GuideStart;
  /** First placement's distance from the starting end and left wall. */
  start: { length: number; width: number };
  note?: "endFill";
  shaped: boolean;
  accessWarning?: true;
  clearDoor?: true;
  liftInside?: true;
  wedge?: { flipped: boolean; axis: PackingAxis; heightAxis: PackingAxis; rises: boolean; facesPositive: boolean; pairSteps: number[] };
  bounds: GuidePosition;
  rects: { x: number; y: number; w: number; h: number }[];
  positions: GuidePosition[];
}

export interface GuideLayer {
  bounds: GuidePosition;
  count: number;
  steps: GuideStep[];
}

const COORD_EPS = 0.01;

function gridSpacing(coordinates: number[], size: number): number | null {
  if (coordinates.length < 2) return 0;
  coordinates.sort((a, b) => a - b);
  const interval = coordinates[1] - coordinates[0];
  if (interval < size - COORD_EPS || coordinates.some((point, i) => Math.abs(point - coordinates[0] - i * interval) > COORD_EPS)) return null;
  return Math.max(0, interval - size);
}

function getOrientation(item: PackedItem, good?: Goods): GuideStep["orientation"] {
  if (item.isPallet) return "pallet";
  if (item.orient) return item.orient;
  if (!good) return "unknown";
  const code = orientationFromItem(good, item);
  const actual = [item.L, item.W, item.H];
  const dims = [good.l, good.w, good.h] as const;
  const matches = (candidate: readonly number[]) => candidate.every((dim, i) => Math.abs(dim - actual[i]) <= COORD_EPS);
  return (matches(orientationDims(code, ...dims)) || matches(orientationDims(code, toMm(good.l), toMm(good.w), toMm(good.h))))
    ? code : "unknown";
}

export function buildLoadingGuide(container: ContainerResult, _order: PackOrder, goods: readonly Goods[] = []): GuideStep[] {
  const gap = container.gap ?? 0;
  const byRoute = (a: PackedItem, b: PackedItem) => a.x - b.x || a.y - b.y || Number(!!a.wedgeFlip) - Number(!!b.wedgeFlip);
  const layers = new Map<number, PackedItem[]>();
  const goodsById = new Map(goods.map((good) => [good.id, good]));
  for (const item of container.items) {
    const layer = layers.get(item.z);
    if (layer) layer.push(item);
    else layers.set(item.z, [item]);
  }

  type Region = { items: PackedItem[]; orientation: GuideStep["orientation"]; x: number; end: number };
  const regionOf = new Map<PackedItem, Region>();
  const preferred: PackedItem[] = [];
  const endFills = new Set<Region>();
  const layerNumbers = new Map<number, number>();
  const sortedLayers = [...layers.entries()].sort(([a], [b]) => a - b);
  for (const [layerIndex, [z, items]] of sortedLayers.entries()) {
    layerNumbers.set(z, layerIndex + 1);
    const groups = new Map<string, { orientation: GuideStep["orientation"]; items: PackedItem[] }>();
    for (const item of items) {
      const orientation = getOrientation(item, goodsById.get(item.refId));
      const key = JSON.stringify([item.refId, item.name, item.L, item.W, item.H, orientation, item.shape ?? "box",
        item.wedgeFlip, item.wedgeSlopeReversed, item.wedgeHeightReversed, item.wedgeAxis, item.wedgeHeightAxis, item.h1, item.h2, item.l2]);
      const group = groups.get(key);
      if (group) group.items.push(item);
      else groups.set(key, { items: [item], orientation });
    }

    const regions: Region[] = [];
    for (const group of groups.values()) {
      // Split a pose into separate runs when there is a break along the length.
      const byLength = group.items.sort((a, b) => a.x - b.x || a.y - b.y);
      let region: (typeof regions)[number] | undefined;
      for (const item of byLength) {
        if (!region || item.x > region.end + gap + COORD_EPS) {
          region = { items: [], orientation: group.orientation, x: item.x, end: item.x + item.L };
          regions.push(region);
        }
        region.items.push(item);
        region.end = Math.max(region.end, item.x + item.L);
      }
    }

    for (const region of regions) region.items.sort(byRoute);
    regions.sort((a, b) => byRoute(a.items[0], b.items[0]));
    // The narrower run can fill a strip at either end of the main run.
    const runsByEnd = new Map<string, (typeof regions)[number]>();
    const runsByLength = [...regions].sort((a, b) => a.x - b.x);
    for (const region of runsByLength) {
      const first = region.items[0];
      if (first.isPallet || (first.shape && first.shape !== "box")) continue;
      const key = (edge: number) => `${first.refId}/${first.H}/${Math.round(edge / COORD_EPS)}`;
      const previous = runsByEnd.get(key(region.x - gap));
      if (previous && Math.abs(previous.end + gap - region.x) <= COORD_EPS && previous.items[0].L === first.W &&
        previous.items[0].W === first.L && previous.items.length !== region.items.length) {
        endFills.add(previous.items.length < region.items.length ? previous : region);
      }
      runsByEnd.set(key(region.end), region);
    }

    for (const region of regions) {
      for (const item of region.items) {
        regionOf.set(item, region);
        preferred.push(item);
      }
    }
  }

  const paths = new Map<PackedItem, EntryPath>();
  const sequence = loaderSequence(preferred, container.spec, paths);
  const itemIndices = new Map(container.items.map((item, index) => [item, index]));
  const total = container.items.reduce((sum, item) => sum + item.count, 0);
  let cumulative = total;
  const runs: { region: Region; items: PackedItem[] }[] = [];
  for (const item of sequence ?? preferred) {
    const region = regionOf.get(item)!;
    const last = runs.at(-1);
    const entry = sequence && paths.get(item);
    const prior = last && paths.get(last.items[0]);
    const sameEntry = entry?.tilt?.plane === prior?.tilt?.plane && (!entry?.tilt || entry.doorY === prior?.doorY);
    if (last?.region === region && sameEntry) last.items.push(item);
    else runs.push({ region, items: [item] });
  }

  const pairSteps = new Map<string, { base?: number; flipped?: number }>();
  const factories = new Map<string, { name: string; stage: number; total: number; end: number }>();
  const stages = new Map(container.spec.groupOrder?.map((key, i) => [key, i + 1]));
  for (const [index, { items }] of runs.entries()) {
    if (container.spec.strictGroups && sequence) {
      const key = factoryKey(items[0]);
      const factory = factories.get(key) ?? { name: items[0].group?.trim() || items[0].name,
        stage: stages.get(key) ?? factories.size + 1, total: 0, end: index };
      factory.total += items.reduce((n, item) => n + item.count, 0);
      factory.end = index;
      factories.set(key, factory);
    }
    for (const item of items) {
      if (!item.pairId) continue;
      const pair = pairSteps.get(item.pairId) ?? {};
      pair[item.wedgeFlip ? "flipped" : "base"] = index + 1;
      pairSteps.set(item.pairId, pair);
    }
  }

  let deepestOutstandingLayer = Infinity;
  const steps: GuideStep[] = [];
  for (let index = runs.length - 1; index >= 0; index--) {
    const { region, items } = runs[index];
    const first = items[0], z = first.z;
    const positions = items.map(({ x, y, z, L, W, H, ...item }) => ({ x, y, z, L, W, H,
      ...(item.shape && item.shape !== "box" && { shape: item.shape, l1: item.l1, l2: item.l2, h1: item.h1, h2: item.h2,
        wedgeAxis: item.wedgeAxis, wedgeHeightAxis: item.wedgeHeightAxis, wedgeFlip: item.wedgeFlip,
        wedgeSlopeReversed: item.wedgeSlopeReversed, wedgeHeightReversed: item.wedgeHeightReversed }),
    }));
    const wedge = isWedgeItem(first) && first.shape !== "l_shaped" ? {
      flipped: !!first.wedgeFlip,
      axis: first.wedgeAxis, heightAxis: first.wedgeHeightAxis,
      rises: Boolean(first.wedgeSlopeReversed) !== Boolean(first.wedgeHeightReversed),
      facesPositive: Boolean(first.wedgeFlip) === Boolean(first.wedgeHeightReversed),
      pairSteps: [...new Set(items.flatMap((item) => {
        const pair = item.pairId && pairSteps.get(item.pairId);
        const other = pair && pair[item.wedgeFlip ? "base" : "flipped"];
        return other ? [other] : [];
      }))].sort((a, b) => a - b),
    } : undefined;
    const xPositions = [...new Set(positions.map(({ x }) => x))];
    const yPositions = [...new Set(positions.map(({ y }) => y))];
    const cols = xPositions.length, rows = yPositions.length;
    const lengthSpacing = gridSpacing(xPositions, first.L), widthSpacing = gridSpacing(yPositions, first.W);
    const bounds = { ...positions[0] };
    for (const position of positions) extendBounds(bounds, position);
    const count = items.reduce((sum, item) => sum + item.count, 0);
    const firstEntry = sequence ? paths.get(first) : undefined;
    const liftInside = firstEntry && z > firstEntry.doorZ + COORD_EPS;
    const needsLane = firstEntry && (liftInside || firstEntry.tilt || Math.abs(firstEntry.doorY - first.y) > COORD_EPS);
    const factory = factories.get(factoryKey(first));
    steps.push({
      ...(factory && { factory: { name: factory.name, stage: factory.stage, total: factory.total, last: factory.end === index } }),
      index: index + 1,
      layer: layerNumbers.get(z)!,
      name: first.name,
      count, cumulative, total,
      itemIndices: items.map((item) => itemIndices.get(item)!),
      firstEntry,
      zFrom: z, zTo: z + first.H, height: first.H,
      orientation: region.orientation,
      dims: [first.L, first.W],
      cols, rows,
      regular: lengthSpacing !== null && widthSpacing !== null && cols * rows === positions.length &&
        new Set(positions.map(({ x, y }) => `${x}/${y}`)).size === positions.length,
      spacing: { length: lengthSpacing ?? 0, width: widthSpacing ?? 0 },
      from: "inside",
      start: { length: first.x, width: first.y },
      note: endFills.has(region) ? "endFill" : undefined,
      shaped: !!first.shape && first.shape !== "box",
      accessWarning: sequence ? undefined : true,
      clearDoor: needsLane && z > deepestOutstandingLayer ? true : undefined,
      liftInside: liftInside ? true : undefined,
      wedge,
      bounds,
      rects: positions.map(({ x, y, L, W }) => ({ x, y, w: L, h: W })),
      positions,
    });
    cumulative -= count;
    deepestOutstandingLayer = Math.min(deepestOutstandingLayer, z);
  }
  return steps.reverse();
}

export interface ContainerGuide {
  container: ContainerResult;
  index: number;
  steps: GuideStep[];
  blocked: boolean;
}

/** Merge the local routes by stage, preserving support and entry dependencies within each container. */
export function fleetGuideRoutes(guides: ContainerGuide[]) {
  const routes = guides.map(guide => ({ guide, steps: guide.steps }));
  if (guides.length < 2 || guides.some(g => g.blocked || g.container.spec.independentOrder) ||
    !guides.some(g => g.container.spec.manualGroupOrder)) return routes;
  const parts: typeof routes = [];
  for (const guide of guides) {
    for (const step of guide.steps) {
      if (!step.factory) return routes;
      const prior = parts.at(-1);
      if (prior?.guide === guide && prior.steps[0].factory?.stage === step.factory.stage) prior.steps.push(step);
      else parts.push({ guide, steps: [step] });
    }
  }
  return parts.sort((a, b) => a.steps[0].factory!.stage - b.steps[0].factory!.stage);
}

export function containerGuide(container: ContainerResult, index: number, goods?: readonly Goods[], order: PackOrder = "inside"): ContainerGuide {
  const steps = buildLoadingGuide(container, order, goods);
  return { container, index, steps, blocked: Boolean(steps[0]?.accessWarning) };
}

function extendBounds(bounds: GuidePosition, position: GuidePosition) {
  const minX = Math.min(bounds.x, position.x), minY = Math.min(bounds.y, position.y);
  bounds.L = Math.max(bounds.x + bounds.L, position.x + position.L) - minX;
  bounds.W = Math.max(bounds.y + bounds.W, position.y + position.W) - minY;
  bounds.H = Math.max(bounds.H, position.H);
  bounds.x = minX;
  bounds.y = minY;
}

export function groupGuideLayers(steps: readonly GuideStep[]): GuideLayer[] {
  const layers: GuideLayer[] = [];
  for (const step of steps) {
    layers[step.layer - 1] ??= { count: 0, steps: [], bounds: { ...step.bounds } };
    const layer = layers[step.layer - 1];
    layer.count += step.count;
    layer.steps.push(step);
    extendBounds(layer.bounds, step.bounds);
  }
  return layers;
}
