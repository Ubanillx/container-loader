"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, Hand, Layers2 } from "lucide-react";
import type { SkuDistribution } from "@/components/results/skuDistribution";
import type { GuideSession } from "@/components/results/useGuideSession";
import { Separator } from "@/components/ui/Separator";
import { Button } from "@/components/ui/Button";
import { Switch } from "@/components/ui/Switch";
import { stripLeadingEmoji } from "@/components/ui/uiText";
import { useT } from "@/lib/i18n/useT";
import { useAppStore, type SelectionRef, type SlipSheetDraft } from "@/lib/store";
import { factoryKey } from "@/lib/packing/factoryZones";
import { planSlipSheetBatch, validBatchCounts } from "@/lib/packing/slipSheetBatch";
import { canUseSlipSheet, validSheetFlaps } from "@/lib/packing/slipSheets";
import { Hud } from "./Hud";
import { PickInfo } from "./PickInfo";
import { SlipSheetEditor, toggleSheetCarton } from "./SlipSheetEditor";
import { usePicking } from "./usePicking";
import { useViewerScene, type ViewPreset } from "./useViewerScene";

const PRESETS = ["iso", "side", "door", "top"] as const;
const LEGEND = [
  { key: "legendPallet", className: "legend-pallet" },
  { key: "legendSku", className: "legend-cargo" },
  { key: "legendDoor", className: "legend-door" },
  { key: "legendGrid", className: "legend-grid" },
];

export function Viewer3D({ distribution, onShowContainer, onShowUnplaced, guideFrame }: {
  guideFrame?: GuideSession["frame"];
  distribution: Map<number, SkuDistribution>;
  onShowContainer: (id: number, index: number) => void;
  onShowUnplaced: (id: number) => void;
}) {
  const { t, lang } = useT();
  const result = useAppStore((s) => s.result);
  const activeContainer = useAppStore((s) => s.activeContainer);
  const viewScope = useAppStore((s) => s.viewScope);
  const setActiveContainer = useAppStore((s) => s.setActiveContainer);
  const shade = useAppStore((s) => s.shade);
  const [groupColorPreference, setGroupColorPreference] = useState<boolean>();
  const byFactory = groupColorPreference ?? !!result?.spec.strictGroups;
  const factoryColors = useMemo(() => {
    if (!result) return;
    const keys = new Map<string, number>();
    const colors = new Map<number, number>();
    for (const container of result.containers) for (const item of container.items) {
      if (colors.has(item.refId)) continue;
      const key = factoryKey(item);
      if (!keys.has(key)) keys.set(key, keys.size);
      colors.set(item.refId, keys.get(key)!);
    }
    return colors.size > 1 ? colors : undefined;
  }, [result]);
  const selection = useAppStore((s) => s.selection);
  const draft = useAppStore((s) => s.slipSheetDraft);
  const openSlipSheet = useAppStore((s) => s.openSlipSheet);
  const [notice, setNotice] = useState<{ draft: SlipSheetDraft; key: string } | null>(null);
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

  const isOverview = viewScope === "all" && (result?.containers.length ?? 0) > 1;
  const sku = selectedGoodId === null ? undefined : distribution.get(selectedGoodId);
  const highlightSku = isOverview ? (sku?.containers.size ? selectedGoodId : null)
    : sku?.containers.has(activeContainer) ? selectedGoodId : null;
  const container = result?.containers[activeContainer];
  const sheetDraft = !guideFrame && !isOverview && draft && draft.container === container ? draft : undefined;
  const batch = sheetDraft?.mode === "batch" ? sheetDraft.batch : undefined;
  const preview = batch ? sheetDraft?.previewIndex ?? "all" : undefined;
  const previousPreview = useRef<typeof preview>(undefined);
  const batchPlan = useMemo(() => {
    if (!result || !batch || !validBatchCounts(batch) || !validSheetFlaps(batch)) return;
    return planSlipSheetBatch(result, activeContainer, batch);
  }, [result, activeContainer, batch]);
  const previewSheet = typeof preview === "number" ? batchPlan?.sheets[preview] : undefined;
  const sheetDrafts = useMemo(() => {
    if (!sheetDraft) return;
    if (sheetDraft.mode === "manual") return [sheetDraft];
    return previewSheet ? [previewSheet] : batchPlan?.sheets;
  }, [sheetDraft, batchPlan, previewSheet]);
  const pickedIndex = selection?.containerIdx === activeContainer && canUseSlipSheet(container?.items[selection.itemIdx])
    ? selection.itemIdx : undefined;
  const { controllerRef, requestResize } = useViewerScene({ canvasRef, result, activeContainer, viewScope: isOverview ? "all" : "single",
    shade, selection, highlightSku, lang, guideFrame, sheetDrafts, factoryColors: byFactory ? factoryColors : undefined });
  function pickCarton(pick: SelectionRef | null) {
    if (!sheetDraft) return setSelection(pick);
    if (sheetDraft.mode === "batch" || !pick || pick.containerIdx !== activeContainer) return;
    const key = toggleSheetCarton(sheetDraft, pick.itemIdx);
    setNotice(key ? { draft: sheetDraft, key } : null);
  }
  usePicking({ canvasRef, controllerRef, activeContainer, setSelection: pickCarton, onPickContainer: setActiveContainer });

  useEffect(() => {
    if (preview === previousPreview.current) return;
    previousPreview.current = preview;
    if (previewSheet && container) controllerRef.current?.focusSku(previewSheet.itemIndices.map((index) => container.items[index]));
    else controllerRef.current?.setViewPreset(preset);
  }, [preview, previewSheet, container, controllerRef, preset]);

  useEffect(() => {
    if (!focus || (!isOverview && focus.containerIdx !== activeContainer)) return;
    const item = result?.containers[focus.containerIdx]?.items[focus.itemIdx];
    if (!item || (isMobile && mobilePanel !== "preview")) return;
    requestResize();
    controllerRef.current?.focusItem(item, focus.containerIdx);
    clearFocus();
  }, [focus, activeContainer, isOverview, result, isMobile, mobilePanel, controllerRef, requestResize, clearFocus]);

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
      {selectedGood && highlightSku === null && (isOverview ? Boolean(sku?.unplaced) : other !== undefined || Boolean(sku?.unplaced)) && (
        <div className="sku-stage-notice">
          <span role="status">{isOverview ? t("results.skuNotLoaded", { name: selectedGood.name, n: sku!.unplaced.toLocaleString(lang) })
            : other !== undefined ? t("results.skuElsewhere", { name: selectedGood.name, container: otherLabel })
            : t("results.skuNotLoaded", { name: selectedGood.name, n: sku!.unplaced.toLocaleString(lang) })}</span>
          <button type="button" className="result-chip" onClick={() => !isOverview && other !== undefined
            ? onShowContainer(selectedGood.id, other) : onShowUnplaced(selectedGood.id)}>
            {!isOverview && other !== undefined ? t("results.showSkuContainer", { container: otherLabel }) : t("results.showUnplacedReason")}<ArrowUpRight size={12} aria-hidden="true" />
          </button>
        </div>
      )}
      <div id="canvasWrap" className="canvas-wrap">
        <canvas id="canvas3d" ref={canvasRef} aria-label={t("viewer.title")} />
        {guideFrame && <div className="guide-hud" aria-live="polite">
          <strong>{guideFrame.step.factory && guideFrame.step.factory.name + " · "}{t("results.guide.step", { n: guideFrame.step.index })} · {guideFrame.step.name} × {guideFrame.step.count}</strong>
          <span>{t("results.guide.path")}</span>
        </div>}
        {!guideFrame && !sheetDraft && <>
          <Hud result={result} activeContainer={activeContainer} isOverview={isOverview} />
          {!isOverview && container?.items.some(canUseSlipSheet) && <Button size="xs" variant="ghost" className="sheet-trigger"
            onClick={() => openSlipSheet(activeContainer, pickedIndex ?? "batch")}>
            <Layers2 size={14} aria-hidden="true" />{t("sheet.title")}
            {!!container.slipSheets?.length && <b>{container.slipSheets.length}</b>}
          </Button>}
          <div className="viewer-legend" title={stripLeadingEmoji(t("viewer.hintDesktop"))}>
            {LEGEND.map(({ key, className }) => <span className="legend-chip" key={key}>
              <span className={`dot ${className}`} />
              {key === "legendSku" && byFactory && factoryColors ? t("goods.groupColor") : t(`viewer.${key}`)}
            </span>)}
          </div>
          <div className="canvas-gesture-hint">
            <Hand size={12} strokeWidth={1.75} aria-hidden="true" /> {t("viewer.hintMobile")}
          </div>
        </>}
        <div className="viewport-toolbar" role="group" aria-label={t("viewer.controls")}>
          {PRESETS.map((view) => (
            <Button key={view} size="xs" variant="ghost" aria-pressed={preset === view} onClick={() => {
              controllerRef.current?.setViewPreset(view);
              setPreset(view);
            }}>{t(`viewer.preset.${view}`)}</Button>
          ))}
          {!guideFrame && <><Separator orientation="vertical" className="viewport-divider" />
          {factoryColors && <Button size="xs" variant="ghost" aria-pressed={byFactory} onClick={() => setGroupColorPreference(!byFactory)}>
            {t("goods.groupColor")}
          </Button>}
          <label className="viewport-shade" title={t("viewer.legendShadeTitle")}>
            <span>{t(isMobile ? "results.guide.shortShade" : "viewer.legendShade")}</span>
            <Switch ariaLabel={t("viewer.legendShade")} checked={shade} onCheckedChange={setShade} />
          </label></>}
        </div>
        {sheetDraft && <SlipSheetEditor key={sheetDraft.id} draft={sheetDraft} batchPlan={batchPlan}
          notice={notice?.draft === sheetDraft ? notice.key : undefined}
          onFocus={(indices) => controllerRef.current?.focusSku(indices.map((index) => sheetDraft.container.items[index]))} />}
        {!guideFrame && !sheetDraft && <PickInfo result={result} activeContainer={activeContainer} selection={selection} isOverview={isOverview} />}
      </div>
    </section>
  );
}
