"use client";

import { useState } from "react";
import { CONTAINER_TYPES } from "@/lib/goods";
import { getFleetDimensions, validateFleetConfig } from "@/lib/fleetConfig";
import { useT } from "@/lib/i18n/useT";
import { useAppStore, type FleetConfig } from "@/lib/store";
import { Switch } from "@/components/ui/Switch";

const presetTypes = ["20GP", "40GP", "40HQ", "45HQ"];
type DimensionKey = "l" | "w" | "h" | "maxLoad" | "doorW" | "doorH";

/** Preserve a temporarily empty number field until the user finishes editing it. */
function FleetNumber({ value, onChange, ...props }: {
  value: number | undefined;
  onChange: (value: number | undefined) => void;
  min?: number;
  step?: string;
  placeholder?: string;
  ariaLabel: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input className="fleet-num" type="number" inputMode="decimal" min={props.min} step={props.step}
      placeholder={props.placeholder} aria-label={props.ariaLabel}
      value={draft ?? value ?? ""}
      onChange={(event) => {
        const raw = event.target.value;
        setDraft(raw);
        onChange(raw === "" ? undefined : Number(raw));
      }}
      onBlur={() => setDraft(null)} />
  );
}

export function FleetSettings() {
  const { t } = useT();
  const enabled = useAppStore((state) => state.fleetEnabled);
  const fleet = useAppStore((state) => state.fleet);
  const maxTotal = useAppStore((state) => state.fleetMaxTotal);
  const gap = useAppStore((state) => state.container.cgap);
  const setEnabled = useAppStore((state) => state.setFleetEnabled);
  const setFleet = useAppStore((state) => state.setFleet);
  const setMaxTotal = useAppStore((state) => state.setFleetMaxTotal);

  const updateOption = (type: string, change: Partial<FleetConfig>) => {
    setFleet(fleet.map((entry) => entry.type === type ? { ...entry, ...change } : entry));
  };
  const updateDimension = (option: FleetConfig, key: DimensionKey, value: number | undefined) => {
    const base = option.dimensions ?? CONTAINER_TYPES[option.type];
    updateOption(option.type, { dimensions: { ...base, [key]: value ?? 0 } });
  };
  const addCustom = () => {
    const existingNames = new Set(fleet.map((option) => option.name));
    let index = 1;
    while (existingNames.has(t("setup.fleetCustomName", { index }))) index += 1;
    let type = `CUSTOM-${Date.now()}-${index}`;
    while (fleet.some((option) => option.type === type)) type += "-1";
    setFleet([...fleet, {
      type,
      name: t("setup.fleetCustomName", { index }),
      maxCount: 1,
      dimensions: { ...CONTAINER_TYPES["20GP"] },
    }]);
  };

  const renderFields = (option: FleetConfig) => {
    const dimensions = option.dimensions ?? CONTAINER_TYPES[option.type];
    const labels: { key: DimensionKey; label: string }[] = [
      { key: "l", label: t("setup.innerLength") },
      { key: "w", label: t("setup.innerWidth") },
      { key: "h", label: t("setup.innerHeight") },
      { key: "maxLoad", label: t("setup.payload") },
      { key: "doorW", label: t("setup.doorWidth") },
      { key: "doorH", label: t("setup.doorHeight") },
    ];
    return (
      <div className="fleet-dimensions">
        {labels.map(({ key, label }) => (
          <label className="fld" key={key}>
            {label}
            <FleetNumber value={dimensions?.[key]} min={1} step="1"
              ariaLabel={`${option.name ?? option.type} ${label}`}
              onChange={(value) => updateDimension(option, key, value)} />
          </label>
        ))}
        <p className="fleet-dimension-hint">{t("setup.fleetDoorLimit")}</p>
      </div>
    );
  };

  return (
    <section className="fleet-settings" aria-label={t("setup.fleetTitle")}>
      <label className="single-container-option fleet-toggle">
        <Switch checked={enabled} onCheckedChange={setEnabled} ariaLabel={t("setup.fleetEnabled")} />
        <span>{t("setup.fleetEnabled")}</span>
      </label>
      {enabled && (
        <div className="fleet-content">
          <p className="fleet-hint">{t("setup.fleetHint")}</p>
          <label className="fld fleet-total">
            {t("setup.fleetTotal")}
            <FleetNumber value={maxTotal ?? undefined} min={1} step="1"
              placeholder={t("setup.fleetUnlimited")}
              ariaLabel={t("setup.fleetTotal")}
              onChange={(value) => setMaxTotal(value === undefined ? null : value)} />
          </label>
          <div className="fleet-list" aria-label={t("setup.fleetAvailable")}>
            {presetTypes.map((type) => {
              const option = fleet.find((entry) => entry.type === type);
              const dimensions = option && getFleetDimensions(option) || CONTAINER_TYPES[type];
              return (
                <div className="fleet-item" key={type} data-active={Boolean(option)}>
                  <label className="fleet-type">
                    <input type="checkbox" checked={Boolean(option)}
                      onChange={(event) => setFleet(event.target.checked
                        ? [...fleet, { type, maxCount: 1 }]
                        : fleet.filter((entry) => entry.type !== type))} />
                    <span><strong>{type}</strong><small>{t("setup.fleetCapacity", {
                      vol: ((dimensions.l * dimensions.w * dimensions.h) / 1e9).toFixed(1),
                      load: (dimensions.maxLoad / 1000).toFixed(1),
                    })}</small></span>
                  </label>
                  {option && (
                    <div className="fleet-item-body">
                      <div className="fleet-inline-fields">
                        <label className="fld">{t("setup.fleetMax")}
                          <FleetNumber value={option.maxCount} min={1} step="1" ariaLabel={`${type} ${t("setup.fleetMax")}`}
                            onChange={(value) => updateOption(type, { maxCount: value ?? 0 })} />
                        </label>
                        <label className="fld">{t("setup.fleetCostShort")}
                          <FleetNumber value={option.cost} min={0} step="any" ariaLabel={`${type} ${t("setup.fleetCost")}`}
                            placeholder={t("setup.fleetCostPlaceholder")}
                            onChange={(value) => updateOption(type, { cost: value })} />
                        </label>
                      </div>
                      <details className="fleet-spec-details">
                        <summary>{t("setup.fleetEditSpec")}</summary>
                        {renderFields(option)}
                      </details>
                    </div>
                  )}
                </div>
              );
            })}
            {fleet.filter((entry) => entry.dimensions && !presetTypes.includes(entry.type)).map((option) => (
              <div className="fleet-item fleet-custom" key={option.type} data-active="true">
                <div className="fleet-custom-head">
                  <label className="fld">{t("setup.fleetName")}
                    <input type="text" value={option.name ?? ""}
                      onChange={(event) => updateOption(option.type, { name: event.target.value })} />
                  </label>
                  <button type="button" className="fleet-remove" onClick={() => setFleet(fleet.filter((entry) => entry.type !== option.type))}
                    aria-label={`${t("setup.fleetRemove")} ${option.name ?? option.type}`}>{t("setup.fleetRemove")}</button>
                </div>
                <div className="fleet-inline-fields">
                  <label className="fld">{t("setup.fleetMax")}
                    <FleetNumber value={option.maxCount} min={1} step="1" ariaLabel={`${option.name ?? option.type} ${t("setup.fleetMax")}`}
                      onChange={(value) => updateOption(option.type, { maxCount: value ?? 0 })} />
                  </label>
                  <label className="fld">{t("setup.fleetCostShort")}
                    <FleetNumber value={option.cost} min={0} step="any" ariaLabel={`${option.name ?? option.type} ${t("setup.fleetCost")}`}
                      placeholder={t("setup.fleetCostPlaceholder")}
                      onChange={(value) => updateOption(option.type, { cost: value })} />
                  </label>
                </div>
                {renderFields(option)}
              </div>
            ))}
          </div>
          <button type="button" className="fleet-add" onClick={addCustom}>{t("setup.fleetAddCustom")}</button>
          {fleet.length === 0 ? <p className="fleet-warn">{t("setup.fleetEmpty")}</p> : null}
          {fleet.length > 0 && !validateFleetConfig(fleet, maxTotal, gap)
            ? <p className="fleet-warn" role="status">{t("setup.fleetInvalid")}</p> : null}
          <p className="fleet-note">{t("setup.fleetNote")}</p>
        </div>
      )}
    </section>
  );
}
