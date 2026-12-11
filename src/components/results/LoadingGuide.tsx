import { translate } from "@/lib/i18n/translate";
import { loadingGuideDiagramLabels, loadingGuideImageLabel, loadingGuideStepText, loadingGuideSummary } from "@/lib/i18n/loadingGuideText";
import { groupGuideLayers, type GuideStep } from "@/lib/packing/loadingGuide";
import { buildGuideDiagram, GUIDE_DIAGRAM_HEIGHT, GUIDE_DIAGRAM_WIDTH, type GuideDiagram } from "@/lib/packing/loadingGuideDiagram";
import type { ContainerResult, Lang } from "@/lib/packing/types";

const strokes = { frame: "--muted", door: "--muted", done: "--border", active: "--accent" };
const fills = { done: "--surface-muted", light: "--accent-soft", medium: "--accent-border", strong: "--accent" };

function GuideIllustration({ diagram, lang, label }: { diagram: GuideDiagram; lang: Lang; label: string }) {
  return (
    <svg className="loading-guide-figure" width={GUIDE_DIAGRAM_WIDTH} height={GUIDE_DIAGRAM_HEIGHT}
      viewBox={`0 0 ${GUIDE_DIAGRAM_WIDTH} ${GUIDE_DIAGRAM_HEIGHT}`} role="img" aria-label={label}>
      {diagram.shapes.map(({ points, stroke, fill, open }, index) => {
        const Shape = open ? "polyline" : "polygon";
        return <Shape key={index} points={points.map((point) => point.join(",")).join(" ")} fill={fill ? `var(${fills[fill]})` : "none"}
          stroke={`var(${strokes[stroke]})`} strokeWidth={stroke === "active" ? 0.55 : 0.85} strokeDasharray={stroke === "door" ? "2 2" : undefined} />;
      })}
      <g textAnchor="middle" fill="var(--muted)" fontSize={9}>
        <text x={diagram.door[0]} y={diagram.door[1]}>{translate(lang, "results.guide.doorLabel")}</text>
        {loadingGuideDiagramLabels(lang, diagram).map(({ at: [x, y], text }) => <text key={x} x={x} y={y}>{text}</text>)}
      </g>
    </svg>
  );
}

export function LoadingGuide({ guides, lang }: { guides: { container: ContainerResult; index: number; steps: GuideStep[] }[]; lang: Lang }) {
  const t = (key: string, vars?: Record<string, string | number>) => translate(lang, `results.${key}`, vars);
  if (!guides.length) return <p className="result-empty">{translate(lang, "empty.noPlacement")}</p>;

  return <div className="loading-guide">
    {guides.map(({ container, index, steps }) => {
      const layers = groupGuideLayers(steps);
      const warning = steps[0]?.accessWarning;
      const label = `${t("containerNumber", { n: index + 1 })} · ${container.spec.name || translate(lang, "viewer.hudCustom")}`;
      return <section key={index} aria-label={label}>
        <header className="loading-guide-overview">
          <div>
            <h2>{label}</h2>
            {warning && <p role="alert" className="loading-guide-note">{t("guide.accessWarning")}</p>}
            <p>{steps.length ? loadingGuideSummary(lang, layers) : translate(lang, "empty.noPlacement")}</p>
          </div>
          {steps.length > 0 && <GuideIllustration diagram={buildGuideDiagram(container.spec, layers)} lang={lang} label={loadingGuideImageLabel(lang, steps)} />}
        </header>
        <ol className="loading-guide-steps">
          {!warning && steps.map((step) => {
            const { index, heading, layer, instructions, notes } = loadingGuideStepText(lang, step);
            return <li key={step.index} className="loading-guide-step">
              <div className="loading-guide-copy">
                <h3><span>{index}</span>{heading}</h3>
                <p className="loading-guide-level">{layer}</p>
                {instructions.map((line) => <p key={line}>{line}</p>)}
                {notes.length > 0 && <p className="loading-guide-note">{notes.join(" ")}</p>}
              </div>
              <GuideIllustration diagram={buildGuideDiagram(container.spec, layers, step)} lang={lang} label={loadingGuideImageLabel(lang, steps, step)} />
            </li>;
          })}
        </ol>
      </section>;
    })}
  </div>;
}
