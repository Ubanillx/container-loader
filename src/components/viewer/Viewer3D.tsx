"use client";

import { useEffect, useRef, useState } from "react";
import { Hand } from "lucide-react";
import { Separator } from "@/components/ui/Separator";
import { Button } from "@/components/ui/Button";
import { Switch } from "@/components/ui/Switch";
import { stripLeadingEmoji } from "@/components/ui/uiText";
import { useT } from "@/lib/i18n/useT";
import { useAppStore } from "@/lib/store";
import { Hud } from "./Hud";
import { PickInfo } from "./PickInfo";
import { usePicking } from "./usePicking";
import { useViewerScene, type ViewPreset } from "./useViewerScene";

const PRESETS = ["iso", "side", "door"] as const;
const LEGEND = [
  { key: "legendPallet", className: "legend-pallet" },
  { key: "legendSku", className: "legend-cargo" },
  { key: "legendDoor", className: "legend-door" },
  { key: "legendGrid", className: "legend-grid" },
];

export function Viewer3D() {
  const { t, lang } = useT();
  const result = useAppStore((s) => s.result);
  const activeContainer = useAppStore((s) => s.activeContainer);
  const shade = useAppStore((s) => s.shade);
  const selection = useAppStore((s) => s.selection);
  const focus = useAppStore((s) => s.focus);
  const isMobile = useAppStore((s) => s.isMobile);
  const mobilePanel = useAppStore((s) => s.mobilePanel);
  const setShade = useAppStore((s) => s.setShade);
  const setSelection = useAppStore((s) => s.setSelection);
  const clearFocus = useAppStore((s) => s.clearFocus);
  const [preset, setPreset] = useState<ViewPreset>("iso");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const { controllerRef, requestResize } = useViewerScene({ canvasRef, result, activeContainer, shade, selection, lang });
  usePicking({ canvasRef, controllerRef, activeContainer, setSelection });

  useEffect(() => {
    if (!focus || focus.containerIdx !== activeContainer) return;
    const item = result?.containers[focus.containerIdx]?.items[focus.itemIdx];
    if (!item || (isMobile && mobilePanel !== "preview")) return;
    requestResize();
    controllerRef.current?.focusItem(item);
    clearFocus();
  }, [focus, activeContainer, result, isMobile, mobilePanel, controllerRef, requestResize, clearFocus]);

  useEffect(() => {
    const frame = requestAnimationFrame(requestResize);
    return () => cancelAnimationFrame(frame);
  }, [isMobile, mobilePanel, requestResize]);

  if (!result || !result.containers.length) return null;

  const indexLabel = t("viewer.hudCntrOf", {
    index: (activeContainer + 1).toLocaleString(), total: result.containers.length.toLocaleString(),
  });
  const specLabel = result.containers[activeContainer]?.spec.name || result.spec.name || t("viewer.hudCustom");
  const plan = result._plans?.[result._planSel ?? 0];

  return (
    <section id="threeArea" aria-label={t("viewer.title")}>
      <div id="canvasWrap" className="canvas-wrap">
        <canvas id="canvas3d" ref={canvasRef} aria-label={t("viewer.title")} />
        {result.containers.length > 1 ? <div className="canvas-spec" title={plan?.desc}>
          <strong>{indexLabel} · {specLabel}</strong>
          {plan ? <span>{t("viewer.hudPlan", { index: (1 + (result._planSel ?? 0)).toLocaleString() })} <span className="canvas-plan-desc">({plan.desc})</span></span> : null}
        </div> : null}
        <Hud result={result} activeContainer={activeContainer} />
        <div className="viewer-legend" title={stripLeadingEmoji(t("viewer.hintDesktop"))}>
          {LEGEND.map(({ key, className }) => <span className="legend-chip" key={key}><span className={`dot ${className}`} />{t(`viewer.${key}`)}</span>)}
        </div>
        <div className="canvas-gesture-hint">
          <Hand size={12} strokeWidth={1.75} aria-hidden="true" /> {t("viewer.hintMobile")}
        </div>
        <div className="viewport-toolbar" role="group" aria-label={t("viewer.controls")}>
          {PRESETS.map((view) => (
            <Button key={view} size="xs" variant="ghost" aria-pressed={preset === view} onClick={() => {
              controllerRef.current?.setViewPreset(view);
              setPreset(view);
            }}>{t(`viewer.preset.${view}`)}</Button>
          ))}
          <Separator orientation="vertical" className="viewport-divider" />
          <label className="viewport-shade" title={t("viewer.legendShadeTitle")}>
            <span>{t("viewer.legendShade")}</span>
            <Switch ariaLabel={t("viewer.legendShade")} checked={shade} onCheckedChange={setShade} />
          </label>
        </div>
        <PickInfo result={result} activeContainer={activeContainer} selection={selection} />
      </div>
    </section>
  );
}
