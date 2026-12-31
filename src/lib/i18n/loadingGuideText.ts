import type { GuideLayer, GuideStep } from "@/lib/packing/loadingGuide";
import type { GuideDiagram } from "@/lib/packing/loadingGuideDiagram";
import type { ContainerSpec, Lang } from "@/lib/packing/types";
import { translate } from "./translate";

function guideTranslator(lang: Lang) {
  return (key: string, vars?: Record<string, string | number>) => translate(lang, `results.guide.${key}`, vars);
}

export function loadingGuideSummary(lang: Lang, layers: readonly GuideLayer[]) {
  const t = guideTranslator(lang);
  const n = layers.reduce((sum, layer) => sum + layer.count, 0);
  const blocked = layers.some((layer) => layer.steps.some((step) => step.accessWarning));
  return t(blocked ? "reviewSummary" : lang === "en" ? "summaryEnglish" : "summary", {
    n,
    layers: layers.length,
    ...(lang === "en" && { boxes: t(n === 1 ? "oneBox" : "manyBoxes", { n }),
      levels: t(layers.length === 1 ? "oneLayer" : "manyLayers", { n: layers.length }) }),
    top: formatMm(lang, layers.reduce((height, { bounds }) => Math.max(height, bounds.z + bounds.H), 0)),
  });
}

export function loadingGuideClearance(lang: Lang, spec: ContainerSpec, steps: readonly GuideStep[]) {
  const t = guideTranslator(lang);
  const height = steps.reduce((max, step) => Math.max(max, step.zTo), 0);
  const door = spec.doorH || spec.h;
  if (steps[0]?.accessWarning) {
    return height > door ? t("reviewHeight", { door: formatMm(lang, door), delta: formatMm(lang, height - door) }) : "";
  }
  const tilts = steps.reduce((n, step) => n + (step.firstEntry?.tilt ? step.positions.length : 0), 0);
  const summary = t("clearance", { door: formatMm(lang, door), roof: formatMm(lang, spec.h - height),
    lifts: steps.reduce((n, step) => n + (step.liftInside ? step.positions.length : 0), 0) });
  return tilts ? [summary, t("tiltCount", { n: tilts })].join(" · ") : summary;
}

function formatMm(lang: Lang, value: number) {
  return value.toLocaleString(lang, { useGrouping: false, maximumFractionDigits: 3 });
}

function loadingGuidePattern(lang: Lang, step: GuideStep): string {
  if (step.regular) return "";
  const t = guideTranslator(lang);
  const rows = new Map<number, number[]>();
  for (const { x, y } of step.positions) {
    const row = rows.get(y);
    if (row) row.push(x);
    else rows.set(y, [x]);
  }
  const columns = [...new Set(step.positions.map(({ x }) => x))].sort((a, b) => a - b);
  const columnNumbers = new Map(columns.map((x, i) => [x, i + 1]));
  return [...rows].sort(([a], [b]) => a - b).map(([, xs], i) => {
    const occupied = [...new Set(xs)].sort((a, b) => a - b);
    const cells = occupied.map((x) => columnNumbers.get(x)).join(", ");
    return t(occupied.length === columns.length ? "fullRow" : "partialRow", { row: i + 1, n: occupied.length, cells });
  }).join(" ");
}

export function loadingGuideImageLabel(lang: Lang, steps: readonly GuideStep[], active?: GuideStep): string {
  const t = guideTranslator(lang);
  const base = active ? t("diagram", { n: active.index }) : t("overview");
  const patterns = (active ? [active] : steps).flatMap((step) => {
    const pattern = loadingGuidePattern(lang, step);
    return pattern ? [`${active ? "" : `${t("step", { n: step.index })}. `}${pattern}`] : [];
  });
  return [base, ...patterns].join(" ");
}

export function loadingGuideStepText(lang: Lang, step: GuideStep, spec?: ContainerSpec) {
  const t = guideTranslator(lang);
  const format = (n: number) => formatMm(lang, n);
  const { orientation } = step;
  const pallets = orientation === "pallet";
  const axis = (letter: string) => t(`edge${letter}`);
  const wedge = step.wedge;
  const pose = wedge ? `${t(wedge.flipped ? "wedgeFlipped" : "wedgeBase")} ${t("wedgeSlope", {
    low: t(`direction.${wedge.axis}.${wedge.rises ? "low" : "high"}`),
    high: t(`direction.${wedge.axis}.${wedge.rises ? "high" : "low"}`),
    axis: t(`axis.${wedge.heightAxis}`),
    facing: t(`direction.${wedge.heightAxis}.${wedge.facesPositive ? "high" : "low"}`),
  })}` : orientation === "pallet" || orientation === "unknown" ? t(orientation) : t("pose", {
    orientation: translate(lang, `goods.orient.${orientation}`),
    face: `${axis(orientation[0])} × ${axis(orientation[1])}`,
    length: axis(orientation[0]),
  });
  const position = t(step.from === "door" ? "offsetDoor" : "offsetInside", {
    length: format(step.start.length), width: format(step.start.width),
  });
  const spacing = step.regular && (step.spacing.length > 0 || step.spacing.width > 0)
    ? ` ${t("spacing", { l: format(step.spacing.length), w: format(step.spacing.width) })}` : "";
  const grid = t(lang === "en" ? (step.regular ? "gridEnglish" : "irregularGridEnglish") : (step.regular ? "grid" : "irregularGrid"), {
    cols: step.cols, rows: step.rows,
    ...(lang === "en" && { columns: t(step.cols === 1 ? "oneColumn" : "manyColumns", { n: step.cols }),
      rowLines: t(step.rows === 1 ? "oneRow" : "manyRows", { n: step.rows }) }),
  });
  const pattern = loadingGuidePattern(lang, step);
  const entry = step.firstEntry;
  const tilt = entry?.tilt;
  const inset = entry && spec && !tilt ? spec.l - entry.front - step.dims[0] : 0;
  const lift = entry && spec && step.liftInside ? t(inset > 0.01 ? "liftDistance" : "liftAtDoor", {
    lift: format(step.zFrom - entry.doorZ), inset: format(inset),
  }) : t("liftInside");
  return {
    index: step.accessWarning ? "" : t("step", { n: step.index }),
    progress: step.accessWarning ? "" : t("progress", { n: step.cumulative, total: step.total, left: step.total - step.cumulative }),
    heading: [step.factory && t("factory", { stage: step.factory.stage, name: step.factory.name, n: step.factory.total }),
      t(lang === "en" && step.count === 1 ? "countOne" : "count", { n: step.count, name: step.name })].filter(Boolean).join(" · "),
    layer: t("layer", { n: step.layer, from: format(step.zFrom), to: format(step.zTo),
      start: format(step.bounds.x), end: format(step.bounds.x + step.bounds.L) }),
    warning: step.accessWarning ? t("accessWarning") : undefined,
    instructions: step.accessWarning ? [] : [
      `${pose} ${t(pallets ? "palletFootprint" : "footprint", { l: format(step.dims[0]), w: format(step.dims[1]) })}`,
      `${grid}${spacing}${pallets ? ` ${t(lang === "en" && step.positions.length === 1 ? "palletCountOne" : "palletCount", { n: step.positions.length })}` : ""}`,
      `${t(step.from)} ${position}`,
      ...(pattern ? [pattern] : []),
    ],
    notes: step.accessWarning ? [] : [
      step.clearDoor && t("clearDoor"),
      tilt && t("tilt", { direction: t(`tilt.${tilt.plane}`), angle: format(tilt.degrees), offset: format(entry.doorY),
        l: Math.ceil(tilt.L), w: Math.ceil(tilt.W), h: Math.ceil(tilt.H) }),
      step.liftInside && lift,
      wedge?.pairSteps.length && t(wedge.flipped ? "wedgePairAfter" : "wedgePairBefore", { steps: wedge.pairSteps.join(", ") }),
      step.note && t(lang === "en" && step.count === 1 ? "endFillOne" : step.note, { n: step.count }),
      step.shaped && !wedge && t("shape"), step.zFrom > 0 && t("support"),
      step.factory?.last && t("factoryDone", { name: step.factory.name, n: step.factory.total })]
      .filter((note): note is string => Boolean(note)),
  };
}

export function loadingGuideDiagramLabels(lang: Lang, diagram: GuideDiagram) {
  const t = guideTranslator(lang);
  const keys = ["length", "width", "height"];
  return diagram.labels.map(({ at, value }, index) => ({ at, text: t(keys[index], { n: formatMm(lang, value) }) }));
}
