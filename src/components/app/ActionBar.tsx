"use client";

import { useEffect, useState } from "react";
import { ChevronDown, FileText, FileSpreadsheet, Loader2, Play, Square } from "lucide-react";
import { Popover } from "radix-ui";
import { Button } from "@/components/ui/Button";
import { SegmentedControl } from "@/components/ui/SegmentedControl";

import { useT } from "@/lib/i18n/useT";
import { selectExportEnabled, useAppStore } from "@/lib/store";
import { cancelAutoCompute, runAutoCompute } from "@/lib/compute";
import { scheduleContainerSetupSync } from "@/lib/goodsReducer";
import { runManualCompute } from "@/lib/manual";
import { exportExcel } from "@/lib/exporters/excel";
import { exportPdf } from "@/lib/exporters/pdf";

const CLICK_COOLDOWN_MS = 450;
const CANCEL_GUARD_MS = 450;
const EXPORT_COOLDOWN_MS = 600;

let lastCalcClickAt = 0;
let calcStartedAt = 0;
const lastExportClickAt: Record<"xls" | "pdf", number> = { xls: 0, pdf: 0 };

/** 桌面顶栏和移动底部共用的计算与导出操作。 */
export function ActionBar() {
  const { t, lang } = useT();
  const mode = useAppStore((s) => s.mode);
  const computing = useAppStore((s) => s.computing);
  const exportingPdf = useAppStore((s) => s.exportingPdf);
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
    scheduleContainerSetupSync();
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

  const handleExport = async (kind: "xls" | "pdf", edition: "full" | "warehouse" = "full") => {
    const current = useAppStore.getState();
    const { result, goods } = current;
    if (!result || current.exportingPdf || !selectExportEnabled(current)) return;
    const now = performance.now();
    if (now - lastExportClickAt[kind] < EXPORT_COOLDOWN_MS) return;
    lastExportClickAt[kind] = now;
    if (kind === "pdf") useAppStore.setState({ exportingPdf: true });
    try {
      if (kind === "xls") exportExcel(lang, result, goods);
      else await exportPdf(lang, result, goods, current.container.packOrder, edition);
    } catch {
      setCalcState(t("results.exportFailed", { format: kind === "xls" ? "Excel" : "PDF" }));
    } finally {
      if (kind === "pdf") useAppStore.setState({ exportingPdf: false });
    }
  };

  const pdfLabel = t(exportingPdf ? "results.pdfGenerating" : "action.exportPdf");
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
        disabled={!exportEnabled || computing || exportingPdf}
        onClick={() => handleExport("xls")}
      >
        <FileSpreadsheet strokeWidth={1.75} size={14} aria-hidden="true" />
        <span>Excel</span>
      </Button>
      <Popover.Root>
      <Popover.Trigger asChild><Button
        id="btnPdf"
        variant="ghost"
        type="button"
        size="xs"
        title={pdfLabel}
        aria-label={pdfLabel}
        aria-busy={exportingPdf || undefined}
        disabled={!exportEnabled || computing || exportingPdf}
      >
        {exportingPdf ? <Loader2 className="calc-btn-spin" size={14} aria-hidden="true" />
          : <FileText strokeWidth={1.75} size={14} aria-hidden="true" />}
        <span>PDF</span><ChevronDown size={12} aria-hidden="true" />
      </Button></Popover.Trigger>
      <Popover.Portal><Popover.Content className="result-picker pdf-picker" align="end" sideOffset={6} aria-label={pdfLabel}>
        {(["warehouse", "full"] as const).map((edition) => (
          <Popover.Close key={edition} asChild>
            <button className="result-picker-option" type="button" onClick={() => handleExport("pdf", edition)}>
              <FileText size={15} aria-hidden="true" />{t(`results.guide.${edition}`)}
            </button>
          </Popover.Close>
        ))}
      </Popover.Content></Popover.Portal>
      </Popover.Root>
      </div>
    </section>
  );
}
