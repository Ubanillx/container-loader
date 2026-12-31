"use client";

import { Check, ChevronLeft, ChevronRight, CircleCheck, Pause, Play, TriangleAlert, X } from "lucide-react";
import { Slider } from "radix-ui";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { useT } from "@/lib/i18n/useT";
import { loadingGuideClearance, loadingGuideDiagramLabels, loadingGuideImageLabel, loadingGuideStepText, loadingGuideSummary } from "@/lib/i18n/loadingGuideText";
import { groupGuideLayers, type ContainerGuide, type GuideLayer, type GuideStep } from "@/lib/packing/loadingGuide";
import { buildGuideDiagram, buildGuideViews, type GuideShape } from "@/lib/packing/loadingGuideDiagram";
import { useAppStore } from "@/lib/store";
import type { GuideSession } from "./useGuideSession";

const strokes = { frame: "--muted", door: "--muted", done: "--border", active: "--accent", clearance: "--warn" };
const fills = { done: "--surface-muted", light: "--accent-soft", medium: "--accent-border", strong: "--accent", clearance: "--warn-border" };

function Shapes({ shapes }: { shapes: GuideShape[] }) {
  return shapes.map(({ points, stroke, fill, open }, index) => {
    const Shape = open ? "polyline" : "polygon";
    return <Shape key={index} points={points.map((point) => point.join(",")).join(" ")} fill={fill ? `var(${fills[fill]})` : "none"}
      stroke={`var(${strokes[stroke]})`} strokeWidth={stroke === "active" ? 0.65 : 0.85} strokeDasharray={stroke === "door" ? "2 2" : undefined} />;
  });
}

function GuideIllustration({ layers, guide, step, defer = false }: {
  layers: GuideLayer[]; guide: ContainerGuide; step?: GuideStep; defer?: boolean;
}) {
  const { t, lang } = useT();
  const drawing = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  // Each step redraws all previous cargo. Only mount nearby diagrams in long lists.
  useEffect(() => {
    const node = drawing.current;
    if (!defer || !node || typeof IntersectionObserver === "undefined") return;
    const pane = node.closest(".dock-pane");
    const root = pane && getComputedStyle(pane).overflowY === "auto" ? pane : null;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { root, rootMargin: "500px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [defer]);
  if (defer && !visible && typeof IntersectionObserver !== "undefined") {
    return <div ref={drawing} className="guide-drawings" aria-hidden="true">
      <svg className="loading-guide-figure" viewBox="0 15 240 145" />
      <svg className="loading-guide-figure" viewBox="0 0 240 84" />
    </div>;
  }
  const diagram = buildGuideDiagram(guide.container.spec, layers, step);
  const top = t("results.guide.topView"), door = t("results.guide.doorView");
  const minY = defer ? 24 : diagram.shapes.reduce((low, shape) => Math.min(low, ...shape.points.map((point) => point[1])), 160);
  const startY = Math.max(0, minY - 9);
  return <div ref={drawing} className="guide-drawings">
    <svg className="loading-guide-figure" viewBox={`0 ${startY} 240 ${160 - startY}`} role="img"
      aria-label={guide.blocked ? t("results.guide.reference") : loadingGuideImageLabel(lang, guide.steps, step)}>
      <Shapes shapes={diagram.shapes} />
      <g textAnchor="middle" fill="var(--copy)" fontSize={9}>
        <text x={diagram.door[0]} y={diagram.door[1]}>{t("results.guide.doorLabel")}</text>
        {loadingGuideDiagramLabels(lang, diagram).map(({ at: [x, y], text }) => <text key={x} x={x} y={y}>{text}</text>)}
      </g>
    </svg>
    {step && <svg className="loading-guide-figure" viewBox="0 0 240 84" role="img" aria-label={`${top} · ${door}`}>
      <Shapes shapes={buildGuideViews(guide.container.spec, guide.steps, step)} />
      <g textAnchor="middle" fill="var(--copy)" fontSize={10}>
        <text x={81} y={78}>{top}</text><text x={202} y={78}>{door}</text>
      </g>
    </svg>}
  </div>;
}

export function GuideControls({ control }: { control: GuideSession }) {
  const { t } = useT();
  const { session, go, last, toggleCheck, close } = control;
  const panel = useAppStore((s) => s.mobilePanel);
  const mobile = useAppStore((s) => s.isMobile);
  const switchPanel = useAppStore((s) => s.setMobilePanel);
  if (!session) return null;
  const { index, playing, checked, guide } = session;
  const total = control.total;
  const done = checked.has(index);
  return <div className="guide-controls">
    <div className="guide-timeline">
      {total > 1 && <Button variant="ghost" size="xs" aria-label={t(playing ? "results.guide.pause" : "results.guide.play")}
        onClick={() => go(last ? 0 : index, !playing)}>{playing ? <Pause size={16} /> : <Play size={16} />}</Button>}
      <strong>{control.routes.length > 0 && t("results.containerNumber", { n: guide.index + 1 }) + " · "}{index + 1} / {total}</strong>
      {total > 1 && <Slider.Root className="guide-slider" min={1} max={total} step={1} value={[index + 1]} onValueChange={([n]) => go(n - 1)}>
        <Slider.Track><Slider.Range /></Slider.Track><Slider.Thumb aria-label={t("results.guide.scrub")} />
      </Slider.Root>}
      <span>{t("results.guide.checked", { n: checked.size, total })}</span>
      {mobile && <Button size="xs" variant="ghost" onClick={() => switchPanel(panel === "preview" ? "result" : "preview")}>
        {t(panel === "preview" ? "results.guide.return" : "results.guide.open3d")}</Button>}
      <Button size="xs" variant="ghost" aria-label={t("results.guide.exit")} title={t("results.guide.exit")} onClick={close}><X size={16} /></Button>
    </div>
    <div className="guide-actions">
      <Button size="xs" disabled={!index} onClick={() => go(index - 1)}><ChevronLeft size={15} />{t("results.guide.prev")}</Button>
      <Button size="xs" variant={done ? "soft" : "primary"} aria-pressed={done} onClick={toggleCheck}><Check size={15} />
        {t(done ? "results.guide.unmark" : "results.guide.mark")}</Button>
      <Button size="xs" variant={done && !last ? "primary" : "soft"} disabled={last} onClick={() => go(index + 1)}>{t("results.guide.next")}<ChevronRight size={15} /></Button>
    </div>
  </div>;
}

function GuidePanel({ guide, control }: { guide: ContainerGuide; control: GuideSession }) {
  const { lang, t } = useT();
  const mobile = useAppStore((s) => s.isMobile);
  const select = useAppStore((s) => s.setActiveContainer);
  const overview = useAppStore((s) => s.viewScope === "all");
  const { container, index, steps, blocked } = guide;
  const { session, step, go } = control;
  const layers = groupGuideLayers(steps);
  const label = `${t("results.containerNumber", { n: index + 1 })} · ${container.spec.name || t("viewer.hudCustom")}`;
  const instruction = (item: GuideStep) => {
    const copy = loadingGuideStepText(lang, item, container.spec);
    return <li key={item.index} className="loading-guide-step">
      <div className="loading-guide-copy">
        <h3>{session ? <span>{copy.index}</span> : <Button size="xs" onClick={() => control.start(item)}><Play size={12} />{copy.index}</Button>}
          {copy.heading}<small>{copy.layer}</small></h3>
        <div>{copy.instructions.map((line) => <p key={line}>{line}</p>)}</div>
        {copy.notes.length > 0 && <p className="loading-guide-note">{copy.notes.join(" ")}</p>}
        <strong className="guide-progress">{copy.progress}</strong>
      </div>
      <GuideIllustration layers={layers} guide={guide} step={item} defer={!session && steps.length > 20} />
    </li>;
  };
  if (!steps.length) return <p className="result-empty">{label} · {t("empty.noPlacement")}</p>;
  return <section aria-label={label} className="guide-panel" data-session={Boolean(session)}>
    {session && !mobile && <GuideControls control={control} />}
    {!session && <header className="loading-guide-overview" data-blocked={blocked}>
      <div>
        {overview && <h2>{label}</h2>}
        {blocked && <p role="alert" className="guide-alert"><TriangleAlert size={16} />{t("results.guide.accessWarning")}</p>}
        <strong>{loadingGuideSummary(lang, layers)}</strong>
        <p>{loadingGuideClearance(lang, container.spec, steps)}</p>
        {!blocked && <p className="guide-key">{t("results.guide.legend")}</p>}
      </div>
      {blocked || overview ? <GuideIllustration layers={layers} guide={guide} /> : null}
      {!blocked && <Button size="sm" variant="primary" disabled={control.computing} onClick={() => overview ? select(index) : go(0)}>
        {overview ? label : <><Play size={14} />{t(mobile ? "results.guide.warehouseMode" : "results.guide.preview")}</>}
      </Button>}
    </header>}
    {!blocked && !overview && <ol className="loading-guide-steps">{step ? instruction(step) : steps.map(instruction)}</ol>}
  </section>;
}

export function LoadingGuide({ control }: { control: GuideSession }) {
  const { t } = useT();
  if (control.stale) return <p className="guide-alert" role="status">{t("results.guide.stale")}</p>;
  if (!control.guides.length) return <p className="result-empty">{t("empty.noPlacement")}</p>;
  return <div className="loading-guide">
    {!control.session && control.routes.length > 0 && <section className="guide-panel">
      <h2 className="font-semibold">{t("results.guide.fleetOrder")}</h2>
      <p className="help-pop-desc">{t("results.guide.finishStage")}</p>
      <ol className="flex flex-wrap gap-2 mt-2">
        {control.routes.map(({ guide, steps }) => {
          const factory = steps[0].factory!;
          return <li key={guide.index + "/" + factory.stage}>
            <Button size="xs" disabled={control.computing} onClick={() => control.start(steps[0])}>
              <Play size={12} />{factory.stage}. {factory.name} · {t("results.guide.stageLoad", { n: guide.index + 1, count: factory.total })}
            </Button>
          </li>;
        })}
      </ol>
    </section>}
    {control.guides.map(guide => <GuidePanel key={guide.index} guide={guide} control={control} />)}
  </div>;
}

export function GuideStatus({ control, open }: { control: GuideSession; open: () => void }) {
  const { t } = useT();
  if (control.stale) return <span role="status" className="guide-status" data-warn>{t("results.guide.stale")}</span>;
  if (!control.guides.some((g) => g.steps.length)) return null;
  const blocked = control.guides.some((g) => g.blocked);
  const Icon = blocked ? TriangleAlert : CircleCheck;
  return <button type="button" className="guide-status" data-warn={blocked || undefined} onClick={open}>
    <Icon size={14} />{t(blocked ? "results.guide.review" : "results.guide.verified")}<ChevronRight size={13} />
  </button>;
}
