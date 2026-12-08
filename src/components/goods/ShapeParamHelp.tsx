"use client";

import { useCallback, useEffect, useState } from "react";
import { HelpPop } from "@/components/ui/HelpPop";
import { useT } from "@/lib/i18n/useT";
import type { CargoShape } from "@/lib/packing/types";

type GuideShape = Exclude<CargoShape, "box">;

const GUIDE_SHAPES: readonly GuideShape[] = ["triangle", "trapezoid", "l_shaped"];
const CYCLE_MS = 4400;

function preferredShape(activeShape?: CargoShape): GuideShape {
  return activeShape && activeShape !== "box" ? activeShape : "triangle";
}

function ShapeDiagram({
  shape,
  labels,
}: {
  shape: GuideShape;
  labels: {
    l: string;
    w: string;
    h: string;
    h1: string;
    h2: string;
    h2Zero: string;
    l2: string;
    cutoutH: string;
    pairBadge: string;
  };
}) {
  return (
    <svg
      key={shape}
      className="shape-guide-svg"
      viewBox="-8 0 312 164"
      role="img"
      aria-hidden="true"
    >
      <defs>
        <marker id="sg-arr" viewBox="0 0 8 8" refX="4" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M1 1.5 L6.5 4 L1 6.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </marker>
        <marker id="sg-arr-accent" viewBox="0 0 8 8" refX="4" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M1 1.5 L6.5 4 L1 6.5" fill="none" stroke="var(--accent)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </marker>
        <marker id="sg-arr-warn" viewBox="0 0 8 8" refX="4" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M1 1.5 L6.5 4 L1 6.5" fill="none" stroke="var(--warn)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </marker>
      </defs>

      {/* Subtle blueprint floor grid */}
      <line x1="20" y1="136" x2="268" y2="136" className="sg-floor" />

      {shape === "triangle" && (
        <g>
          {/* Hidden back edges */}
          <path d="M56 128 L90 106 L218 106 M90 106 L90 30" className="sg-hidden" />
          {/* Primary triangle carton */}
          <polygon points="56,52 184,128 218,106 90,30" className="sg-face-top" />
          <polygon points="56,128 184,128 56,52" className="sg-face-front" />

          {/* Animated inverted mate sliding into place */}
          <g className="sg-mate">
            <polygon points="56,52 184,52 218,30 90,30" className="sg-mate-top" />
            <polygon points="184,52 184,128 218,106 218,30" className="sg-mate-side" />
            <polygon points="56,52 184,128 184,52" className="sg-mate-front" />
          </g>

          {/* Base dimensions: L, W, H1 */}
          <g className="sg-dim">
            <line x1="56" y1="142" x2="184" y2="142" markerStart="url(#sg-arr)" markerEnd="url(#sg-arr)" />
            <text x="120" y="154" textAnchor="middle">{labels.l}</text>

            <line x1="191" y1="133" x2="225" y2="111" markerStart="url(#sg-arr)" markerEnd="url(#sg-arr)" />
            <text x="218" y="131" textAnchor="start">{labels.w}</text>
          </g>

          {/* Highlighted H1 & H2=0 */}
          <g className="sg-dim-accent sg-pulse-param">
            <line x1="40" y1="52" x2="40" y2="128" markerStart="url(#sg-arr-accent)" markerEnd="url(#sg-arr-accent)" />
            <line x1="44" y1="52" x2="53" y2="52" className="sg-ext" />
            <line x1="44" y1="128" x2="53" y2="128" className="sg-ext" />
            <text x="35" y="93" textAnchor="end">{labels.h1}</text>
          </g>

          <g className="sg-dim-warn sg-pulse-param">
            <circle cx="184" cy="128" r="3.5" className="sg-dot-warn" />
            <line x1="188" y1="128" x2="210" y2="144" className="sg-leader-warn" />
            <text x="213" y="148" textAnchor="start">{labels.h2Zero}</text>
          </g>
        </g>
      )}

      {shape === "trapezoid" && (
        <g>
          {/* Hidden back edges */}
          <path d="M56 130 L88 110 L214 110 M88 110 L88 46" className="sg-hidden" />
          {/* Primary trapezoid carton (h1=64, h2=24) */}
          <polygon points="56,66 182,106 214,86 88,46" className="sg-face-top" />
          <polygon points="182,130 214,110 214,86 182,106" className="sg-face-side" />
          <polygon points="56,130 182,130 182,106 56,66" className="sg-face-front" />

          {/* Animated inverted mate sliding into place */}
          <g className="sg-mate">
            <polygon points="56,42 182,42 214,22 88,22" className="sg-mate-top" />
            <polygon points="182,42 182,106 214,86 214,22" className="sg-mate-side" />
            <polygon points="56,66 182,106 182,42 56,42" className="sg-mate-front" />
          </g>

          {/* Base dimensions: L, W */}
          <g className="sg-dim">
            <line x1="56" y1="143" x2="182" y2="143" markerStart="url(#sg-arr)" markerEnd="url(#sg-arr)" />
            <text x="119" y="155" textAnchor="middle">{labels.l}</text>

            <line x1="190" y1="135" x2="222" y2="115" markerStart="url(#sg-arr)" markerEnd="url(#sg-arr)" />
            <text x="214" y="135" textAnchor="start">{labels.w}</text>
          </g>

          {/* Highlighted H1 & H2 */}
          <g className="sg-dim-accent sg-pulse-param">
            <line x1="40" y1="66" x2="40" y2="130" markerStart="url(#sg-arr-accent)" markerEnd="url(#sg-arr-accent)" />
            <line x1="44" y1="66" x2="53" y2="66" className="sg-ext" />
            <line x1="44" y1="130" x2="53" y2="130" className="sg-ext" />
            <text x="35" y="101" textAnchor="end">{labels.h1}</text>
          </g>

          <g className="sg-dim-warn sg-pulse-param">
            <line x1="226" y1="86" x2="226" y2="110" markerStart="url(#sg-arr-warn)" markerEnd="url(#sg-arr-warn)" />
            <line x1="217" y1="86" x2="229" y2="86" className="sg-ext-warn" />
            <line x1="217" y1="110" x2="229" y2="110" className="sg-ext-warn" />
            <text x="232" y="101" textAnchor="start">{labels.h2}</text>
          </g>
        </g>
      )}

      {shape === "l_shaped" && (
        <g>
          {/* Hidden back edges */}
          <path d="M56 130 L88 110 L214 110 M88 110 L88 36" className="sg-hidden" />
          {/* Primary L-shaped carton (L=126, l2=63, H=74, h2=38) */}
          <polygon points="56,56 119,56 151,36 88,36" className="sg-face-top" />
          <polygon points="119,56 119,94 151,74 151,36" className="sg-face-side" />
          <polygon points="119,94 182,94 214,74 151,74" className="sg-face-top" />
          <polygon points="182,94 182,130 214,110 214,74" className="sg-face-side" />
          <polygon points="56,130 182,130 182,94 119,94 119,56 56,56" className="sg-face-front" />

          {/* Pulsing cutout zone (top-right removed corner: l2 x h2) */}
          <g className="sg-cutout">
            <polygon points="119,56 182,56 182,94 119,94" className="sg-cutout-fill" />
            <path d="M119 56 L182 56 L182 94 M182 56 L214 36 L151 36 M214 36 L214 74" className="sg-cutout-edge" />
          </g>

          {/* Animated inverted mate interlocking into cutout */}
          <g className="sg-mate">
            <polygon points="56,20 182,20 214,0 88,0" className="sg-mate-top" />
            <polygon points="182,20 182,94 214,74 214,0" className="sg-mate-side" />
            <polygon points="56,56 119,56 119,94 182,94 182,20 56,20" className="sg-mate-front" />
          </g>

          {/* Base dimensions: L, W, H */}
          <g className="sg-dim">
            <line x1="56" y1="143" x2="182" y2="143" markerStart="url(#sg-arr)" markerEnd="url(#sg-arr)" />
            <text x="119" y="155" textAnchor="middle">{labels.l}</text>

            <line x1="190" y1="135" x2="222" y2="115" markerStart="url(#sg-arr)" markerEnd="url(#sg-arr)" />
            <text x="215" y="135" textAnchor="start">{labels.w}</text>

            <line x1="40" y1="56" x2="40" y2="130" markerStart="url(#sg-arr)" markerEnd="url(#sg-arr)" />
            <line x1="44" y1="56" x2="53" y2="56" className="sg-ext-muted" />
            <line x1="44" y1="130" x2="53" y2="130" className="sg-ext-muted" />
            <text x="35" y="96" textAnchor="end">{labels.h}</text>
          </g>

          {/* Highlighted cutout l2 & h2 */}
          <g className="sg-dim-warn sg-pulse-param">
            <line x1="122" y1="49" x2="180" y2="49" markerStart="url(#sg-arr-warn)" markerEnd="url(#sg-arr-warn)" />
            <text x="151" y="44" textAnchor="middle">{labels.l2}</text>

            <line x1="226" y1="38" x2="226" y2="73" markerStart="url(#sg-arr-warn)" markerEnd="url(#sg-arr-warn)" />
            <line x1="217" y1="36" x2="229" y2="36" className="sg-ext-warn" />
            <line x1="217" y1="74" x2="229" y2="74" className="sg-ext-warn" />
            <text x="232" y="58" textAnchor="start">{labels.cutoutH}</text>
          </g>
        </g>
      )}

      {/* Animated pairing status badge */}
      <g className="sg-pair-badge">
        <rect x="196" y="6" width="102" height="18" rx="4" />
        <text x="247" y="18" textAnchor="middle">{labels.pairBadge}</text>
      </g>
    </svg>
  );
}

export function ShapeParamHelp({ activeShape }: { activeShape?: CargoShape }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState<GuideShape>(() => preferredShape(activeShape));
  const [paused, setPaused] = useState(false);

  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      setOpen(nextOpen);
      if (nextOpen) {
        setShown(preferredShape(activeShape));
        setPaused(false);
      }
    },
    [activeShape]
  );

  useEffect(() => {
    if (!open || paused) return;
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => {
      setShown((current) => GUIDE_SHAPES[(GUIDE_SHAPES.indexOf(current) + 1) % GUIDE_SHAPES.length]);
    }, CYCLE_MS);
    return () => clearInterval(timer);
  }, [open, paused]);

  const labels = {
    l: t("goods.guideDimL"),
    w: t("goods.guideDimW"),
    h: t("goods.guideDimH"),
    h1: t("goods.guideDimH1"),
    h2: t("goods.guideDimH2"),
    h2Zero: t("goods.guideDimH2Zero"),
    l2: t("goods.guideDimL2"),
    cutoutH: t("goods.guideDimCutoutH"),
    pairBadge: t("goods.guidePairBadge"),
  };

  return (
    <HelpPop
      ariaLabel={t("goods.shapeGuideAria")}
      side="right"
      align="start"
      triggerClassName="sku-shape-help-btn"
      contentClassName="shape-guide-pop"
      onOpenChange={handleOpenChange}
    >
      <div
        className="shape-guide"
        onPointerEnter={() => setPaused(true)}
        onPointerLeave={() => setPaused(false)}
      >
        <div className="shape-guide-head">
          <span className="shape-guide-title">{t("goods.shapeGuideTitle")}</span>
          <div className="shape-guide-tabs" role="tablist" aria-label={t("goods.shape")}>
            {GUIDE_SHAPES.map((item) => (
              <button
                key={item}
                type="button"
                role="tab"
                aria-selected={shown === item}
                className={`shape-guide-tab${shown === item ? " is-active" : ""}`}
                onClick={() => {
                  setShown(item);
                  setPaused(true);
                }}
                onMouseEnter={() => {
                  setShown(item);
                  setPaused(true);
                }}
              >
                {t(`goods.shape.${item}`)}
              </button>
            ))}
          </div>
        </div>

        <div className="shape-guide-stage">
          <ShapeDiagram shape={shown} labels={labels} />
          {!paused && open && <span key={shown} className="shape-guide-progress" aria-hidden="true" />}
        </div>

        <div className="shape-guide-meta">
          <p className="shape-guide-desc">{t(`goods.shapeGuide.${shown}.desc`)}</p>
          <div className="shape-guide-chips">
            <span className="shape-guide-example">{t(`goods.shapeGuide.${shown}.example`)}</span>
            <span className="shape-guide-formula">{t(`goods.shapeGuide.${shown}.formula`)}</span>
          </div>
        </div>
      </div>
    </HelpPop>
  );
}
