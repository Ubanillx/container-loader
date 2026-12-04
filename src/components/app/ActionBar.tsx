"use client";

import { useEffect, useState } from "react";
import { FileText, FileSpreadsheet, Loader2, Play, Square } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SegmentedControl } from "@/components/ui/SegmentedControl";

import { useT } from "@/lib/i18n/useT";
import { selectExportEnabled, useAppStore } from "@/lib/store";
import { cancelAutoCompute, runAutoCompute } from "@/lib/compute";
import { runManualCompute } from "@/lib/manual";
import { exportExcel } from "@/lib/exporters/excel";
import { exportPdf } from "@/lib/exporters/pdf";

const CLICK_COOLDOWN_MS = 450;
const CANCEL_GUARD_MS = 450;
const EXPORT_COOLDOWN_MS = 600;

let lastCalcClickAt = 0;
let calcStartedAt = 0;
let lastExportClickAt = 0;

/** 桌面顶栏和移动底部共用的计算与导出操作。 */
export function ActionBar() {
  const { t, lang } = useT();
  const mode = useAppStore((s) => s.mode);
  const computing = useAppStore((s) => s.computing);
  const result = useAppStore((s) => s.result);
  const exportEnabled = useAppStore(selectExportEnabled);
  const setMode = useAppStore((s) => s.setMode);
  const setPlanIdx = useAppStore((s) => s.setPlanIdx);
  const setCalcState = useAppStore((s) => s.setCalcState);
  const [cancellable, setCancellable] = useState(false);

  useEffect(() => {
    if (!computing) {
      const frame = requestAnimationFrame(() => setCancellable(false));
      return () => cancelAnimationFrame(frame);
    }
    const elapsed = performance.now() - calcStartedAt;
    const wait = Math.max(0, CANCEL_GUARD_MS - elapsed);
    const timer = window.setTimeout(() => setCancellable(true), wait);
    return () => window.clearTimeout(timer);
  }, [computing]);

  const switchMode = (next: "auto" | "manual") => {
    if (computing) return;
    setMode(next);
    setCalcState(next === "manual" ? t("calc.manualIdle") : t("calc.idle"));
  };

  const handleCalcClick = () => {
    const now = performance.now();
    if (computing) {
      if (now - calcStartedAt < CANCEL_GUARD_MS) return;
      lastCalcClickAt = now;
      cancelAutoCompute();
      return;
    }
    if (now - lastCalcClickAt < CLICK_COOLDOWN_MS) return;
    lastCalcClickAt = now;
    if (mode === "manual") {
      runManualCompute();
    } else {
      calcStartedAt = now;
      setPlanIdx(0);
      runAutoCompute();
    }
  };

  const handleExport = (kind: "xls" | "pdf") => {
    if (!result || computing) return;
    const now = performance.now();
    if (now - lastExportClickAt < EXPORT_COOLDOWN_MS) return;
    lastExportClickAt = now;
    if (kind === "xls") exportExcel(lang, result);
    else exportPdf(lang, result);
  };

  const calcLabel = computing
    ? t(cancellable ? "action.cancel" : "action.calculating")
    : mode === "manual"
      ? t("action.validatePreview")
      : t(result ? "action.recalculate" : "action.calc");

  return (
    <section id="actionBar" className="action-bar">
      <SegmentedControl
        id="modeSwitch"
        listClassName="mode-switch"
        activeClassName="mode-active"
        variant="subtle"
        ariaLabel={t("action.modesAria")}
        value={mode}
        onValueChange={switchMode}
        items={[
          { value: "auto", id: "modeAuto", label: t("action.auto"), className: "mode-btn" },
          { value: "manual", id: "modeManual", label: t("action.manual"), className: "mode-btn" },
        ]}
      />
      <Button
        id="btnCalc"
        type="button"
        variant="primary"
        size="xs"
        data-computing={computing ? "true" : undefined}
        aria-busy={computing || undefined}
        onClick={handleCalcClick}
      >
        {computing ? (
          cancellable ? <Square strokeWidth={1.75} size={13} aria-hidden="true" /> : <Loader2 className="calc-btn-spin" strokeWidth={2} size={14} aria-hidden="true" />
        ) : (
          <Play strokeWidth={1.75} size={14} aria-hidden="true" />
        )}
        <span>{calcLabel}</span>
      </Button>
      <div className="export-group" role="group" aria-label={t("action.exportXls") + " / " + t("action.exportPdf")}>
      <Button
        id="btnXls"
        variant="ghost"
        type="button"
        size="xs"
        title={t("action.exportXls")}
        aria-label={t("action.exportXls")}
        disabled={!exportEnabled || computing}
        onClick={() => handleExport("xls")}
      >
        <FileSpreadsheet strokeWidth={1.75} size={14} aria-hidden="true" />
        <span>Excel</span>
      </Button>
      <Button
        id="btnPdf"
        variant="ghost"
        type="button"
        size="xs"
        title={t("action.exportPdf")}
        aria-label={t("action.exportPdf")}
        disabled={!exportEnabled || computing}
        onClick={() => handleExport("pdf")}
      >
        <FileText strokeWidth={1.75} size={14} aria-hidden="true" />
        <span>PDF</span>
      </Button>
      </div>
    </section>
  );
}
