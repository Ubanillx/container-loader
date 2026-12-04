"use client";

import { useT } from "@/lib/i18n/useT";
import { selectExportEnabled, useAppStore } from "@/lib/store";
import { cancelAutoCompute, runAutoCompute } from "@/lib/compute";
import { runManualCompute } from "@/lib/manual";
import { exportExcel } from "@/lib/exporters/excel";
import { exportPdf } from "@/lib/exporters/pdf";

/** 操作栏：模式切换 + 计算/取消 + 导出（桌面位于左栏底部，移动端挂载在底部操作坞） */
export function ActionBar() {
  const { t, lang } = useT();
  const mode = useAppStore((s) => s.mode);
  const computing = useAppStore((s) => s.computing);
  const result = useAppStore((s) => s.result);
  const exportEnabled = useAppStore(selectExportEnabled);
  const setMode = useAppStore((s) => s.setMode);
  const setPlanIdx = useAppStore((s) => s.setPlanIdx);
  const setCalcState = useAppStore((s) => s.setCalcState);

  const switchMode = (next: "auto" | "manual") => {
    setMode(next);
    setCalcState(next === "manual" ? t("calc.manualIdle") : t("calc.idle"));
  };

  const calcLabel = computing
    ? t("action.cancel")
    : mode === "manual"
      ? t("action.validatePreview")
      : t("action.calc");

  return (
    <section id="actionBar" className="action-bar">
      <div className="mode-switch" id="modeSwitch" role="tablist" aria-label={t("action.modesAria")}>
        <button
          type="button"
          id="modeAuto"
          className={`mode-btn${mode === "auto" ? " mode-active" : ""}`}
          role="tab"
          aria-selected={mode === "auto"}
          onClick={() => switchMode("auto")}
        >
          {t("action.auto")}
        </button>
        <button
          type="button"
          id="modeManual"
          className={`mode-btn${mode === "manual" ? " mode-active" : ""}`}
          role="tab"
          aria-selected={mode === "manual"}
          onClick={() => switchMode("manual")}
        >
          {t("action.manual")}
        </button>
      </div>
      <button
        id="btnCalc"
        type="button"
        className="btn btn-primary btn-lg"
        onClick={() => {
          if (mode === "manual") {
            runManualCompute();
            return;
          }
          if (computing) {
            cancelAutoCompute();
          } else {
            setPlanIdx(0);
            runAutoCompute();
          }
        }}
      >
        {calcLabel}
      </button>
      <div className="flex-1"></div>
      <button
        id="btnXls"
        type="button"
        className="btn btn-xs btn-xls"
        disabled={!exportEnabled}
        onClick={() => {
          if (result) exportExcel(lang, result);
        }}
      >
        {t("action.exportXls")}
      </button>
      <button
        id="btnPdf"
        type="button"
        className="btn btn-xs btn-pdf"
        disabled={!exportEnabled}
        onClick={() => {
          if (result) exportPdf(lang, result);
        }}
      >
        {t("action.exportPdf")}
      </button>
    </section>
  );
}
