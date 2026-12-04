"use client";

import { useEffect, useRef } from "react";
import { useT } from "@/lib/i18n/useT";
import { useAppStore } from "@/lib/store";
import { Hud } from "./Hud";
import { PickInfo } from "./PickInfo";
import { usePicking } from "./usePicking";
import { useViewerScene } from "./useViewerScene";

/**
 * 3D 预览区组装（对应旧版 #threeArea，body.html:264-287）。
 * 容器挂载条件由主线控制（result && containers.length>0）；本组件再做空值兜底。
 */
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
  const setActiveContainer = useAppStore((s) => s.setActiveContainer);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const { controllerRef, requestResize } = useViewerScene({
    canvasRef,
    result,
    activeContainer,
    shade,
    selection,
    lang,
  });

  usePicking({ canvasRef, controllerRef, activeContainer, setSelection });

  // 明细双击定位（requestFocus seq 递增）→ 选中对应箱并展示浮层；相机不飞（旧版 gt()）。
  const lastFocusSeq = useRef<number | null>(null);
  useEffect(() => {
    const seq = focus?.seq ?? 0;
    if (lastFocusSeq.current === null) {
      lastFocusSeq.current = seq;
      return;
    }
    if (!focus || seq === lastFocusSeq.current) return;
    lastFocusSeq.current = seq;
    if (!result?.containers[focus.containerIdx]?.items[focus.itemIdx]) return;
    if (focus.containerIdx !== activeContainer) setActiveContainer(focus.containerIdx);
    setSelection({ containerIdx: focus.containerIdx, itemIdx: focus.itemIdx });
  }, [focus, result, activeContainer, setActiveContainer, setSelection]);

  // 移动端页签切换后主动 resize（旧版移动端双 rAF）
  useEffect(() => {
    const frame = requestAnimationFrame(() => requestResize());
    return () => cancelAnimationFrame(frame);
  }, [isMobile, mobilePanel, requestResize]);

  if (!result || result.containers.length === 0) return null;

  return (
    <section id="threeArea" className="tool-card relative">
      <div className="sec-head flex-wrap">
        <span className="sec-num">3</span>
        <h2>{t("viewer.title")}</h2>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <span className="legend-chip">
            <span className="dot" style={{ background: "#8b5e34" }} />
            {t("viewer.legendPallet")}
          </span>
          <span className="legend-chip">
            <span className="dot dot-grad" />
            {t("viewer.legendCargo")}
          </span>
          <label className="legend-chip" title={t("viewer.legendShadeTitle")}>
            <input type="checkbox" checked={shade} onChange={(event) => setShade(event.target.checked)} />{" "}
            {t("viewer.legendShade")}
          </label>
          <span className="legend-chip">
            <span className="dot" style={{ background: "#c9d4e3" }} />
            {t("viewer.legendGrid")}
          </span>
          <span className="legend-chip">
            <span className="dot" style={{ background: "#fb7185" }} />
            {t("viewer.legendDoor")}
          </span>
          <span className="legend-chip hint legend-desktop">{t("viewer.hintDesktop")}</span>
          <span className="legend-chip hint legend-touch">{t("viewer.hintMobile")}</span>
        </div>
      </div>
      <div id="canvasWrap" className="canvas-wrap">
        <canvas id="canvas3d" ref={canvasRef} />
        <Hud result={result} activeContainer={activeContainer} />
        <PickInfo result={result} activeContainer={activeContainer} selection={selection} />
      </div>
    </section>
  );
}
