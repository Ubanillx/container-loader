"use client";

/**
 * 集装箱配置卡（body.html:15-166 第 1 节）。
 * 柜型预设切换时填入内尺寸/承重/柜门；CUSTOM 不清空原值（保真）。
 */
import { useT } from "@/lib/i18n/useT";
import { useAppStore } from "@/lib/store";
import { CONTAINER_TYPES } from "@/lib/goods";
import { SectionCard } from "@/components/ui/SectionCard";
import { scheduleContainerSetupSync, scheduleTheoryRecompute } from "@/lib/goodsReducer";
import { AdvancedOptions } from "./AdvancedOptions";
import { TheoryCapacityBox } from "./TheoryCapacityBox";

type NumericContainerField = "cl" | "cw" | "ch" | "cm" | "cdw" | "cdh" | "cgap";

export function ContainerSetupCard() {
  const { t } = useT();
  const container = useAppStore((s) => s.container);
  const patchContainer = useAppStore((s) => s.patchContainer);

  const updateNumber = (field: NumericContainerField, raw: string) => {
    patchContainer({ [field]: Number(raw) || 0 } as Partial<typeof container>);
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

  return (
    <SectionCard num={1} title={t("setup.title")} hint={t("setup.hint")}>
      <div className="grid grid-cols-2 gap-3">
        <label className="fld">
          {t("setup.type")}
          <select id="ctype" value={container.ctype} onChange={(e) => handleType(e.target.value)}>
            <option value="20GP">20GP</option>
            <option value="40GP">40GP</option>
            <option value="40HQ">40HQ</option>
            <option value="45HQ">45HQ</option>
            <option value="CUSTOM">{t("common.custom")}</option>
          </select>
        </label>
        <label className="fld" title={t("setup.gapTitle")}>
          {t("setup.gap")}
          <input
            id="cgap"
            type="number"
            value={container.cgap}
            onChange={(e) => {
              updateNumber("cgap", e.target.value);
              scheduleTheoryRecompute();
            }}
          />
        </label>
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
      </div>

      <AdvancedOptions />
      <TheoryCapacityBox />
    </SectionCard>
  );
}
