"use client";

/**
 * 集装箱配置卡（body.html:15-166 第 1 节）。
 * 柜型预设切换时填入内尺寸/承重/柜门；CUSTOM 不清空原值（保真）。
 */
import { useT } from "@/lib/i18n/useT";
import { useAppStore } from "@/lib/store";
import { CONTAINER_TYPES } from "@/lib/goods";
import { ChevronDown, SlidersHorizontal, X } from "lucide-react";
import { Collapsible, Popover } from "radix-ui";
import { Button } from "@/components/ui/Button";
import { SelectField } from "@/components/ui/SelectField";
import { Switch } from "@/components/ui/Switch";
import { scheduleContainerSetupSync, scheduleTheoryRecompute } from "@/lib/goodsReducer";
import { AdvancedOptions } from "./AdvancedOptions";
import { FleetSettings } from "./FleetSettings";
import { TheoryCapacityBox, useTheoryCapacityState } from "./TheoryCapacityBox";

type NumericContainerField = "cl" | "cw" | "ch" | "cm" | "cgap";

export function ContainerSetupCard({ mobile }: { mobile: boolean }) {
  const { t } = useT();
  const container = useAppStore((s) => s.container);
  const fleetEnabled = useAppStore((s) => s.fleetEnabled);
  const fleet = useAppStore((s) => s.fleet);
  const mode = useAppStore((s) => s.mode);
  const fleetActive = fleetEnabled && mode === "auto";
  const patchContainer = useAppStore((s) => s.patchContainer);
  const theory = useTheoryCapacityState();

  const updateNumber = (field: NumericContainerField, raw: string) => {
    patchContainer({ [field]: Number(raw) || 0 });
  };

  const handleType = (value: string) => {
    const preset = CONTAINER_TYPES[value];
    if (preset) {
      patchContainer({
        ctype: value,
        cl: preset.l,
        cw: preset.w,
        ch: preset.h,
        cm: preset.maxLoad,
        cdw: preset.doorW,
        cdh: preset.doorH,
      });
    } else {
      patchContainer({ ctype: value });
    }
    scheduleContainerSetupSync();
  };

  const typeLabel = container.ctype === "CUSTOM" ? t("common.custom") : container.ctype;
  const dims = [container.cl, container.cw, container.ch].map((value) => value.toLocaleString()).join(" × ");
  const typeSelector = (
    <SelectField id="ctype" ariaLabel={t("setup.type")} value={container.ctype} onValueChange={handleType}
      variant={mobile ? "default" : "header"} options={[
        ...["20GP", "40GP", "40HQ", "45HQ"].map((value) => ({ value, label: value })),
        { value: "CUSTOM", label: t("common.custom") },
      ]} />
  );
  const fields = (
    <div className="setup-fields tool-card">
      {mode === "auto" && <FleetSettings />}
      {!fleetActive ? (
      <div className="grid grid-cols-2 gap-3">
        {mobile ? <label className="fld">{t("setup.type")}{typeSelector}</label> : null}
        <label className="fld">
          {t("setup.innerLength")}
          <input
            id="cl"
            type="number"
            value={container.cl}
            onChange={(e) => {
              updateNumber("cl", e.target.value);
              scheduleContainerSetupSync();
            }}
          />
        </label>
        <label className="fld">
          {t("setup.innerWidth")}
          <input
            id="cw"
            type="number"
            value={container.cw}
            onChange={(e) => {
              updateNumber("cw", e.target.value);
              scheduleContainerSetupSync();
            }}
          />
        </label>
        <label className="fld">
          {t("setup.innerHeight")}
          <input
            id="ch"
            type="number"
            value={container.ch}
            onChange={(e) => {
              updateNumber("ch", e.target.value);
              scheduleContainerSetupSync();
            }}
          />
        </label>
        <label className="fld" title={t("setup.payloadTitle")}>
          {t("setup.payload")}
          <input id="cm" type="number" value={container.cm} onChange={(e) => updateNumber("cm", e.target.value)} />
        </label>
        <label className="fld" title={t("setup.gapTitle")}>
          {t("setup.gap")}
          <input id="cgap" type="number" value={container.cgap} onChange={(e) => {
            updateNumber("cgap", e.target.value);
            scheduleTheoryRecompute();
          }} />
        </label>
        <label className="single-container-option">
          <Switch id="singleContainer" checked={container.singleContainer}
            onCheckedChange={(singleContainer) => patchContainer({ singleContainer })} />
          <span>{t("goods.singleContainer")}</span>
        </label>
      </div>
      ) : (
        <label className="fld fleet-shared-gap" title={t("setup.gapTitle")}>
          {t("setup.gap")}
          <input id="cgap" type="number" value={container.cgap} onChange={(e) => {
            updateNumber("cgap", e.target.value);
            scheduleTheoryRecompute();
          }} />
        </label>
      )}
      <AdvancedOptions />
      {!fleetActive && <TheoryCapacityBox state={theory} />}
    </div>
  );

  if (mobile) {
    return (
      <Collapsible.Root className="mobile-setup">
        <Collapsible.Trigger className="setup-disclosure">
          <SlidersHorizontal size={15} strokeWidth={1.75} aria-hidden="true" />
          <strong>{fleetActive ? t("setup.fleetTitle") : typeLabel}</strong>
          <span>{fleetActive ? t("setup.fleetSelected", { count: fleet.length }) : `${dims} mm`}</span>
          {!fleetActive && mode === "auto" && <span className="setup-theory-label">{t("setup.theoryShort")}</span>}
          <ChevronDown className="disclosure-chevron" size={14} strokeWidth={1.75} aria-hidden="true" />
        </Collapsible.Trigger>
        <Collapsible.Content forceMount className="setup-disclosure-content">{fields}</Collapsible.Content>
      </Collapsible.Root>
    );
  }

  const load = container.cm.toLocaleString();
  const spec = t("setup.compactSpec", { dims, load });
  return (
    <div className="desktop-setup">
      {fleetActive ? <strong className="fleet-header-label">{t("setup.fleetTitle")}</strong> : typeSelector}
      {fleetActive ? <span className="container-spec">{t("setup.fleetSelected", { count: fleet.length })}</span> : <span className="container-spec" title={spec}>
        {t("setup.compactSpec").split(/(\{dims\}|\{load\})/).map((part) => {
          if (part === "{dims}") return <span key={part} className="spec-value">{dims}</span>;
          if (part === "{load}") return <span key={part} className="spec-value">{load}</span>;
          return part;
        })}
      </span>}
      <Popover.Root>
        <Popover.Trigger asChild>
          <Button size="xs" variant="ghost" className="setup-trigger" aria-label={t("setup.parameters")} title={t("setup.parameters")}>
            <SlidersHorizontal size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>{t("setup.parameters")}</span>
          </Button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content className="setup-popover" aria-label={t("setup.popoverTitle")} align="start" sideOffset={8} collisionPadding={8} onCloseAutoFocus={(event) => event.preventDefault()}>
            <header className="workspace-dialog-head">
              <h2>{t("setup.popoverTitle")}</h2>
              <Popover.Close asChild><Button variant="ghost" size="xs" className="workspace-icon" aria-label={t("app.closeDialog")}><X size={15} aria-hidden="true" /></Button></Popover.Close>
            </header>
            {fields}
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}
