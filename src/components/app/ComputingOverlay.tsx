"use client";

import { useEffect, useRef, useState } from "react";
import { useAppStore } from "@/lib/store";
import { useT } from "@/lib/i18n/useT";

const MIN_VISIBLE_MS = 380;
const FADE_OUT_MS = 180;

/** 3D 舞台轻透计算动画（阿里系浅白磨砂卡 + 顶部扫描进度条 + 最小驻留防闪烁） */
export function ComputingOverlay() {
  const { t } = useT();
  const computing = useAppStore((s) => s.computing);
  const calcState = useAppStore((s) => s.calcState);
  const progress = useAppStore((s) => s.progress);
  const [phase, setPhase] = useState<"hidden" | "active" | "leaving">("hidden");
  const [activeLabel, setActiveLabel] = useState("");
  const shownAtRef = useRef(0);

  useEffect(() => {
    if (computing) {
      if (phase === "hidden") shownAtRef.current = performance.now();
      const frame = requestAnimationFrame(() => {
        setPhase("active");
        if (calcState) setActiveLabel(calcState);
      });
      return () => cancelAnimationFrame(frame);
    }

    if (phase === "active") {
      const elapsed = performance.now() - shownAtRef.current;
      const wait = Math.max(0, MIN_VISIBLE_MS - elapsed);
      const timer = window.setTimeout(() => setPhase("leaving"), wait);
      return () => window.clearTimeout(timer);
    }

    if (phase === "leaving") {
      const timer = window.setTimeout(() => setPhase("hidden"), FADE_OUT_MS);
      return () => window.clearTimeout(timer);
    }
  }, [computing, phase, calcState]);

  if (phase === "hidden") return null;

  const hasRatio = computing && progress && progress.total > 0;
  const pct = !computing
    ? 100
    : hasRatio
      ? Math.min(99, Math.max(6, Math.round((progress.completed / progress.total) * 100)))
      : null;
  const label = computing ? calcState || t("calc.preparing") : activeLabel || t("action.calculating");

  return (
    <div className="calc-overlay" data-phase={phase} role="status" aria-live="polite">
      <div className="calc-top-rail" aria-hidden="true">
        <span
          className={pct === null ? "calc-top-bar is-indeterminate" : "calc-top-bar"}
          style={pct === null ? undefined : { width: `${pct}%` }}
        />
      </div>
      <div className="calc-pill">
        <div className="calc-cubes" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        <div className="calc-meta">
          <div className="calc-title">
            <span>{label}</span>
            {pct !== null ? <strong>{pct}%</strong> : null}
          </div>
          <div className="calc-track" aria-hidden="true">
            <span
              className={pct === null ? "calc-fill is-indeterminate" : "calc-fill"}
              style={pct === null ? undefined : { width: `${pct}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
