"use client";

import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Collapsible } from "radix-ui";
import { Checkbox } from "@/components/ui/Checkbox";
import { Button } from "@/components/ui/Button";
import { CONTAINER_TYPES } from "@/lib/goods";
import { getFleetDimensionErrors, getFleetDimensions, hasPartialFleetCosts, isStandardContainer, STANDARD_CONTAINER_TYPES, validateFleetConfig, validFleetGap } from "@/lib/fleetConfig";
import { scheduleContainerSetupSync, scheduleTheoryRecompute, useNumberDraft } from "@/lib/goodsReducer";
import { useT } from "@/lib/i18n/useT";
import { useAppStore, type FleetConfig, type FleetDimensions } from "@/lib/store";

type NumberFieldProps = {
  id?: string;
  label: string;
  context?: string;
  value: number | null | undefined;
  onChange: (value: number | null) => void;
  min?: number;
  step?: number | "any";
  placeholder?: string;
  error?: string;
};

export function ContainerNumberField({ id, label, context, value, onChange, min = 1, step = 1, placeholder, error }: NumberFieldProps) {
  const errorId = useId();
  const draft = useNumberDraft(value ?? "");
  return (
    <label className="fld source-field">
      {label}
      <input id={id} type="number" inputMode={step === "any" ? "decimal" : "numeric"} min={min} step={step}
        aria-label={context ? `${context} · ${label}` : undefined} aria-invalid={Boolean(error) || undefined}
        aria-describedby={error ? errorId : undefined} placeholder={placeholder} value={draft.value} onBlur={draft.onBlur}
        onChange={(event) => {
          const raw = event.target.value;
          draft.onChange(raw);
          onChange(raw === "" && !event.target.validity.badInput ? null : Number(raw));
        }} />
      {error && <span id={errorId} className="source-error">{error}</span>}
    </label>
  );
}

export function SharedCargoGap({ options }: { options: FleetConfig[] }) {
  const { t } = useT();
  const gap = useAppStore((s) => s.container.cgap);
  const patchContainer = useAppStore((s) => s.patchContainer);
  return <ContainerNumberField id="cgap" label={t("setup.gap")} value={gap} min={0} step="any"
    error={validFleetGap(options, gap) ? undefined : t("setup.sourceGapError")}
    onChange={(value) => { patchContainer({ cgap: value ?? 0 }); scheduleTheoryRecompute(); }} />;
}

const dimensionLabels: Record<keyof FleetDimensions, string> = {
  l: "setup.innerLength", w: "setup.innerWidth", h: "setup.innerHeight", maxLoad: "setup.payload",
  doorW: "setup.doorWidth", doorH: "setup.doorHeight",
};

function FleetOptionRow({ option, standard, checked, open, duplicate, onChange, onOpen, onToggle, onRemove }: {
  option: FleetConfig;
  standard: boolean;
  checked: boolean;
  open: boolean;
  duplicate: boolean;
  onChange: (change: Partial<FleetConfig>) => void;
  onOpen: (open: boolean) => void;
  onToggle: (checked: boolean) => void;
  onRemove: () => void;
}) {
  const { t } = useT();
  const id = useId();
  const name = option.name ?? (option.type === "CUSTOM" ? t("common.custom") : option.type);
  const dimensions = getFleetDimensions(option);
  const errors = dimensions && getFleetDimensionErrors(dimensions);
  const count = option.maxCount;
  const countError = count !== null && (!Number.isSafeInteger(count) || count < 1);
  const costError = option.cost !== undefined && (!Number.isFinite(option.cost) || option.cost < 0);
  const nameError = !standard && (option.name !== undefined && !option.name.trim() || duplicate);
  const invalid = checked && (countError || costError || nameError || !dimensions || Boolean(errors && Object.keys(errors).length));
  return (
    <Collapsible.Root className="fleet-item" open={open && checked} onOpenChange={onOpen} data-active={checked}>
      <div className="fleet-row">
        <label className="fleet-checkbox" htmlFor={id}>
          <Checkbox id={id} ariaLabel={t("setup.sourceSelectType", { name })} checked={checked} onCheckedChange={onToggle} />
        </label>
        <Collapsible.Trigger className="fleet-type" disabled={!checked}>
          <span><strong>{name || t("common.custom")}</strong>{dimensions && <small>{t("setup.fleetCapacity", {
            vol: ((dimensions.l * dimensions.w * dimensions.h) / 1e9).toFixed(1), load: (dimensions.maxLoad / 1000).toFixed(1),
          })}</small>}</span>
          {invalid && !open && <span className="fleet-invalid-mark" aria-label={t("setup.fleetInvalid")} />}
          {checked && <ChevronDown size={14} className="disclosure-chevron" aria-hidden="true" />}
        </Collapsible.Trigger>
        {checked && <div className="fleet-stock">
          <ContainerNumberField label={t("setup.sourceStock")} context={name} value={count} placeholder={t("setup.sourceUnlimited")}
            error={countError ? t("setup.sourceIntegerError") : undefined}
            onChange={(maxCount) => onChange({ maxCount })} />
        </div>}
      </div>
      <Collapsible.Content className="fleet-item-body">
        {!standard && <div className="fleet-custom-head">
          <label className="fld source-field">{t("setup.fleetName")}
            <input type="text" value={option.name ?? (option.type === "CUSTOM" ? t("common.custom") : "")} aria-invalid={nameError || undefined}
              aria-describedby={nameError ? `${id}-name` : undefined} onChange={(event) => onChange({ name: event.target.value })} />
            {nameError && <span id={`${id}-name`} className="source-error">{t("setup.sourceNameError")}</span>}
          </label>
          <Button size="xs" variant="ghost" onClick={onRemove}>{t("setup.fleetRemove")}</Button>
        </div>}
        {dimensions && <div className="fleet-dimensions">
          {(Object.keys(dimensionLabels) as (keyof FleetDimensions)[]).map((key) => (
            <ContainerNumberField key={key} label={t(dimensionLabels[key])} context={name} value={dimensions[key]} step="any"
              onChange={(value) => onChange({ dimensions: { ...dimensions, [key]: value ?? 0 } })}
              error={errors?.[key] === "doorLimit"
                ? t("setup.sourceDoorError", { max: key === "doorW" ? dimensions.w : dimensions.h })
                : errors?.[key] ? t("setup.sourcePositiveError") : undefined} />
          ))}
        </div>}
        <ContainerNumberField label={t("setup.fleetCostShort")} context={name} value={option.cost} min={0} step="any"
          placeholder={t("setup.fleetCostPlaceholder")} error={costError ? t("setup.sourceCostError") : undefined}
          onChange={(value) => onChange({ cost: value ?? undefined })} />
      </Collapsible.Content>
    </Collapsible.Root>
  );
}

export function FleetSettings() {
  const { t } = useT();
  const fleet = useAppStore((s) => s.fleet);
  const inactive = useAppStore((s) => s.inactiveFleet);
  const maxTotal = useAppStore((s) => s.fleetMaxTotal);
  const gap = useAppStore((s) => s.container.cgap);
  const setFleet = useAppStore((s) => s.setFleet);
  const setMaxTotal = useAppStore((s) => s.setFleetMaxTotal);
  const [expanded, setExpanded] = useState<string | null>(null);

  const updateOptions = (next: FleetConfig[], remembered?: FleetConfig[]) => {
    setFleet(next, remembered);
    scheduleContainerSetupSync();
  };
  const toggleOption = (option: FleetConfig, checked: boolean, remove = false) => {
    const remembered = inactive.filter((entry) => entry.type !== option.type);
    if (checked) {
      updateOptions([...fleet, option], remembered);
    } else {
      updateOptions(fleet.filter((entry) => entry.type !== option.type), remove ? remembered : [...remembered, option]);
      if (expanded === option.type) setExpanded(null);
    }
  };
  const addCustom = () => {
    const names = new Set([...fleet, ...inactive].map((option) => option.name ?? option.type));
    let index = 1;
    while (names.has(t("setup.fleetCustomName", { index }))) index += 1;
    const type = `CUSTOM-${crypto.randomUUID?.() ?? `${Date.now()}-${index}`}`;
    updateOptions([...fleet, { type, name: t("setup.fleetCustomName", { index }), maxCount: 1, dimensions: { ...CONTAINER_TYPES["20GP"] } }]);
    setExpanded(type);
  };
  const addButton = () => <Button variant="ghost" size="xs" className="fleet-add" onClick={addCustom}>{t("setup.fleetAddCustom")}</Button>;
  const options = [
    ...STANDARD_CONTAINER_TYPES.map((type) => fleet.find((option) => option.type === type)
      ?? inactive.find((option) => option.type === type) ?? { type, maxCount: 1 }),
    ...fleet.filter((option) => !isStandardContainer(option.type)),
    ...inactive.filter((option) => !isStandardContainer(option.type) && !fleet.some((entry) => entry.type === option.type)),
  ];
  const names = fleet.map((option) => option.name?.trim() ?? option.type);
  return (
    <>
      <section className="source-section">
        <div className="source-cap">
          <ContainerNumberField id="fleetMaxTotal" label={t("setup.fleetTotal")} value={maxTotal} placeholder={t("setup.sourceUnlimited")}
            error={maxTotal !== null && (!Number.isSafeInteger(maxTotal) || maxTotal < 1) ? t("setup.sourceIntegerError") : undefined}
            onChange={setMaxTotal} />
          <div className="source-shortcuts" role="group" aria-label={t("setup.fleetTotal")}>
            <button type="button" className="result-chip" aria-pressed={maxTotal === null} onClick={() => setMaxTotal(null)}>{t("setup.sourceUnlimited")}</button>
            <button type="button" className="result-chip" aria-pressed={maxTotal === 1} onClick={() => setMaxTotal(1)}>{t("setup.sourceOnlyOne")}</button>
          </div>
        </div>
      </section>
      <section className="source-section">
        <div className="source-section-head"><h3>{t("setup.fleetAvailable")}</h3>{addButton()}</div>
        <p className="fleet-hint">{t("setup.sourceStockHint")}</p>
        <div className="fleet-list">
          {options.map((option) => {
            const standard = isStandardContainer(option.type);
            return <FleetOptionRow key={option.type} option={option} standard={standard} checked={fleet.some((entry) => entry.type === option.type)}
              open={expanded === option.type} duplicate={names.filter((name) => name === (option.name?.trim() ?? option.type)).length > 1}
              onOpen={(open) => setExpanded(open ? option.type : null)} onToggle={(checked) => toggleOption(option, checked)}
              onRemove={() => toggleOption(option, false, true)}
              onChange={(change) => updateOptions(fleet.map((entry) => entry.type === option.type ? { ...entry, ...change } : entry))} />;
          })}
        </div>
        {hasPartialFleetCosts(fleet) && <p className="fleet-hint fleet-cost-hint" role="status">{t("setup.fleetCostPartialWarn")}</p>}
      </section>
      {!validateFleetConfig(fleet, maxTotal, gap) && <p className="fleet-warn" role="status">{t(fleet.length ? "setup.fleetInvalid" : "setup.fleetEmpty")}</p>}
    </>
  );
}
