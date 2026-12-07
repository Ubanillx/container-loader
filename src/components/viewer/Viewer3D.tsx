"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Hand } from "lucide-react";
import type { SkuDistribution } from "@/components/results/skuDistribution";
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

export function Viewer3D({ distribution, onShowContainer, onShowUnplaced }: {
  distribution: Map<number, SkuDistribution>;
  onShowContainer: (id: number, index: number) => void;
  onShowUnplaced: (id: number) => void;
}) {
  const { t, lang } = useT();
  const result = useAppStore((s) => s.result);
  const activeContainer = useAppStore((s) => s.activeContainer);
  const shade = useAppStore((s) => s.shade);
  const selection = useAppStore((s) => s.selection);
  const focus = useAppStore((s) => s.focus);
  const skuFocus = useAppStore((s) => s.skuFocus);
  const clearSkuFocus = useAppStore((s) => s.clearSkuFocus);
  const selectedGoodId = useAppStore((s) => s.selectedGoodId);
  const selectedGood = useAppStore((s) => s.goods.find((good) => good.id === s.selectedGoodId));
  const isMobile = useAppStore((s) => s.isMobile);
  const mobilePanel = useAppStore((s) => s.mobilePanel);
  const setShade = useAppStore((s) => s.setShade);
  const setSelection = useAppStore((s) => s.setSelection);
  const clearFocus = useAppStore((s) => s.clearFocus);
  const [preset, setPreset] = useState<ViewPreset>("iso");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const sku = selectedGoodId === null ? undefined : distribution.get(selectedGoodId);
  const highlightSku = sku?.containers.has(activeContainer) ? selectedGoodId : null;
  const { controllerRef, requestResize } = useViewerScene({ canvasRef, result, activeContainer, shade, selection, highlightSku, lang });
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
    if (!skuFocus || skuFocus.containerIdx !== activeContainer || (isMobile && mobilePanel !== "preview")) return;
    const items = result?.containers[activeContainer]?.items.filter((item) => item.refId === skuFocus.goodId);
    if (items?.length) {
      requestResize();
      controllerRef.current?.focusSku(items);
    }
    clearSkuFocus();
  }, [skuFocus, activeContainer, result, isMobile, mobilePanel, controllerRef, requestResize, clearSkuFocus]);

  useEffect(() => {
    const frame = requestAnimationFrame(requestResize);
    return () => cancelAnimationFrame(frame);
  }, [isMobile, mobilePanel, requestResize]);

  if (!result || !result.containers.length) return null;

  const other = sku?.containers.keys().next().value;
  const otherLabel = other !== undefined ? t("results.containerNumber", { n: (other + 1).toLocaleString(lang) }) : "";

  return (
    <section id="threeArea" aria-label={t("viewer.title")}>
      {selectedGood && highlightSku === null && (other !== undefined || Boolean(sku?.unplaced)) && (
        <div className="sku-stage-notice">
          <span role="status">{other !== undefined ? t("results.skuElsewhere", { name: selectedGood.name, container: otherLabel })
            : t("results.skuNotLoaded", { name: selectedGood.name, n: sku!.unplaced.toLocaleString(lang) })}</span>
          <button type="button" className="result-chip" onClick={() => other !== undefined
            ? onShowContainer(selectedGood.id, other) : onShowUnplaced(selectedGood.id)}>
            {other !== undefined ? t("results.showSkuContainer", { container: otherLabel }) : t("results.showUnplacedReason")}<ArrowUpRight size={12} aria-hidden="true" />
          </button>
        </div>
      )}
      <div id="canvasWrap" className="canvas-wrap">
        <canvas id="canvas3d" ref={canvasRef} aria-label={t("viewer.title")} />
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
