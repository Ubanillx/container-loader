"use client";

import { useState } from "react";
import { Play, SlidersHorizontal, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { Button } from "@/components/ui/Button";
import { SelectField } from "@/components/ui/SelectField";
import { cancelAutoCompute, runAutoCompute } from "@/lib/compute";
import { containerSourceSignature, fleetOptionFromContainer, STANDARD_CONTAINER_TYPES } from "@/lib/fleetConfig";
import { CONTAINER_TYPES } from "@/lib/goods";
import { scheduleContainerSetupSync } from "@/lib/goodsReducer";
import { useT } from "@/lib/i18n/useT";
import { useAppStore } from "@/lib/store";
import { ComputingOverlay } from "@/components/app/ComputingOverlay";
import { AdvancedOptions } from "./AdvancedOptions";
import { LoadPlanDialog } from "./LoadPlanDialog";
import { ContainerNumberField, FleetSettings, SharedCargoGap } from "./FleetSettings";
import { TheoryCapacityBox, useTheoryCapacityState } from "./TheoryCapacityBox";

const manualFields = { cl: "setup.innerLength", cw: "setup.innerWidth", ch: "setup.innerHeight", cm: "setup.payload" } as const;

export function ContainerSetupCard({ mobile }: { mobile: boolean }) {
  const { t, lang } = useT();
  const container = useAppStore((s) => s.container);
  const fleet = useAppStore((s) => s.fleet);
  const maxTotal = useAppStore((s) => s.fleetMaxTotal);
  const mode = useAppStore((s) => s.mode);
  const computing = useAppStore((s) => s.computing);
  const calcState = useAppStore((s) => s.calcState);
  const stale = useAppStore((s) => Boolean(s.result && s.resultSourceSignature !== null && s.resultSourceSignature !== containerSourceSignature(s)));
  const patchContainer = useAppStore((s) => s.patchContainer);
  const theory = useTheoryCapacityState();
  const [open, setOpen] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const changeOpen = (next: boolean) => {
    setOpen(next);
    if (!next) setSubmitted(false);
  };
  const auto = mode === "auto";
  const title = t(auto ? "setup.sourceTitle" : "setup.parameters");
  const typeLabel = (type: string) => type === "CUSTOM" ? t("common.custom") : type;
  const stock = fleet.map((option) => `${option.name?.trim() || typeLabel(option.type)}${option.maxCount === null ? "" : `×${option.maxCount.toLocaleString(lang)}`}`).join(" + ");
  const supply = fleet.reduce((sum, option) => sum + (option.maxCount ?? Infinity), 0);
  const effectiveLimit = Math.min(supply, maxTotal ?? Infinity);
  const summary = auto ? `${stock || t("setup.sourceNone")} · ${effectiveLimit === Infinity ? t("setup.sourceNoTotal")
    : t("setup.sourceTotalCount", { n: effectiveLimit.toLocaleString(lang) })}`
    : `${typeLabel(container.ctype)} · ${[container.cl, container.cw, container.ch].map((value) => value.toLocaleString(lang)).join(" × ")} mm`;

  const changeManualType = (value: string) => {
    const preset = CONTAINER_TYPES[value];
    patchContainer(preset ? { ctype: value, cl: preset.l, cw: preset.w, ch: preset.h, cm: preset.maxLoad, cdw: preset.doorW, cdh: preset.doorH } : { ctype: value });
    scheduleContainerSetupSync();
  };

  return (
    <div className={mobile ? "mobile-setup source-entry" : "desktop-setup source-entry"}>
      <Dialog.Root modal={mobile} open={open} onOpenChange={changeOpen}>
        <Dialog.Trigger asChild>
          <Button size="xs" variant="ghost" className="setup-trigger" aria-label={title}>
            <SlidersHorizontal size={15} strokeWidth={1.75} aria-hidden="true" /><span>{title}</span>
          </Button>
        </Dialog.Trigger>
        <span className="container-spec" title={summary}>{summary}</span>
        {stale && <span className="source-stale" role="status">{t("setup.sourceStale")}</span>}
        <Dialog.Portal>
          <Dialog.Content className="history-drawer source-drawer" aria-describedby={undefined} tabIndex={-1}
            onOpenAutoFocus={(event) => {
              event.preventDefault();
              if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus({ preventScroll: true });
            }}>
            <header className="history-drawer-head">
              <div className="history-drawer-title"><SlidersHorizontal size={15} aria-hidden="true" /><Dialog.Title>{title}</Dialog.Title></div>
              <Dialog.Close asChild><Button variant="ghost" size="xs" className="workspace-icon" aria-label={t("app.closeDialog")}><X size={16} aria-hidden="true" /></Button></Dialog.Close>
            </header>
            <div className="source-body tool-card">
              {auto ? <FleetSettings /> : <section className="source-section">
                <label className="fld" htmlFor="ctype">{t("setup.type")}
                  <SelectField id="ctype" value={container.ctype} onValueChange={changeManualType} options={[
                    ...STANDARD_CONTAINER_TYPES.map((value) => ({ value, label: value })), { value: "CUSTOM", label: t("common.custom") },
                  ]} />
                </label>
                <div className="fleet-dimensions">
                  {Object.entries(manualFields).map(([field, label]) => <ContainerNumberField key={field} id={field} label={t(label)} step="any"
                    value={container[field as keyof typeof manualFields]} onChange={(value) => {
                      patchContainer({ [field]: value ?? 0 });
                      scheduleContainerSetupSync();
                    }} />)}
                </div>
              </section>}
              <section className="source-section">
                <SharedCargoGap options={auto ? fleet : [fleetOptionFromContainer(container)]} />
                <AdvancedOptions />
                {auto && fleet.length === 1 && <TheoryCapacityBox state={theory} />}
              </section>
            </div>
            <footer className="history-drawer-foot source-footer">
              {auto && submitted && calcState && <span className="source-calc-status" role="status">{calcState}</span>}
              <Dialog.Close asChild><Button variant="ghost" size="xs">{t("setup.sourceDone")}</Button></Dialog.Close>
              {auto && <Button variant="primary" size="xs" onClick={() => {
                if (computing) { cancelAutoCompute(); return; }
                useAppStore.getState().setPlanIdx(0);
                runAutoCompute({ onSuccess: () => changeOpen(false), keepMobilePanel: true, onStart: () => setSubmitted(true) });
              }} aria-busy={computing || undefined}>
                {computing ? <X size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
                {t(computing ? "action.cancel" : "action.calc")}
              </Button>}
            </footer>
            {mobile && <ComputingOverlay />}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      {auto && <LoadPlanDialog />}
    </div>
  );
}
