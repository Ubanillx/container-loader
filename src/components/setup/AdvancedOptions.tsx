"use client";

/**
 * 高级选项折叠区（body.html:38-158；ke/We 见 app.deobf.js:1783-1815）。
 *
 * - 默认收起；packOrder 默认 inside、balanceLength 默认勾选（store 默认值）
 * - 手动模式隐藏平衡/摆放顺序/统一朝向/分段装载/禁散货上托（旧版 ke）
 * - 分段重叠输入仅在「自动模式 + 勾选分段装载」时显示（旧版 We）
 * - 4 个帮助弹层（同类堆叠/分段装载/重叠长度/禁散货上托），SVG 从 body.html 原样移植
 */
import { useT } from "@/lib/i18n/useT";
import { useAppStore } from "@/lib/store";
import type { PackOrder } from "@/lib/packing/types";
import { hasMultipleFactories } from "@/lib/packing/factoryZones";
import { FactoryOrder } from "@/components/goods/FactoryOrder";
import { CollapsibleBlock } from "@/components/ui/CollapsibleBlock";
import { HelpPop } from "@/components/ui/HelpPop";
import { Checkbox } from "@/components/ui/Checkbox";
import { RadioGroup, RadioItem } from "@/components/ui/RadioGroup";
import { SelectField } from "@/components/ui/SelectField";
import { scheduleContainerSetupSync, scheduleTheoryRecompute } from "@/lib/goodsReducer";

function StackHelpSvg() {
  return (
    <svg viewBox="0 0 240 124" xmlns="http://www.w3.org/2000/svg">
      <rect x="16" y="62" width="62" height="42" fill="#fca5a5" stroke="#b91c1c" strokeWidth="1.5" />
      <rect x="16" y="18" width="62" height="42" fill="#fdba74" stroke="#c2410c" strokeWidth="1.5" />
      <text x="47" y="88" textAnchor="middle" fontSize="15" fill="#7f1d1d">
        A
      </text>
      <text x="47" y="45" textAnchor="middle" fontSize="15" fill="#7c2d12">
        B
      </text>
      <circle cx="47" cy="114" r="8" fill="none" stroke="#dc2626" strokeWidth="2.5" />
      <path d="M43 110 L51 118 M51 110 L43 118" stroke="#dc2626" strokeWidth="2.5" fill="none" />
      <rect x="162" y="62" width="62" height="42" fill="#fca5a5" stroke="#b91c1c" strokeWidth="1.5" />
      <rect x="162" y="18" width="62" height="42" fill="#fca5a5" stroke="#b91c1c" strokeWidth="1.5" />
      <text x="193" y="88" textAnchor="middle" fontSize="15" fill="#7f1d1d">
        A
      </text>
      <text x="193" y="45" textAnchor="middle" fontSize="15" fill="#7f1d1d">
        A
      </text>
      <circle cx="193" cy="114" r="8" fill="none" stroke="#059669" strokeWidth="2.5" />
      <path d="M189 114 L192 117 L198 109" stroke="#059669" strokeWidth="2.5" fill="none" />
    </svg>
  );
}

function ZoneHelpSvg() {
  const { t } = useT();
  return (
    <svg viewBox="0 0 240 152" xmlns="http://www.w3.org/2000/svg">
      <rect x="8" y="18" width="224" height="100" fill="#f1f5f9" stroke="#334155" strokeWidth="2" />
      <line x1="232" y1="18" x2="232" y2="118" stroke="#334155" strokeWidth="4" />
      <line x1="126" y1="18" x2="126" y2="118" stroke="#64748b" strokeWidth="1.5" strokeDasharray="6 4" />
      <rect x="16" y="70" width="50" height="44" fill="#fca5a5" stroke="#b91c1c" strokeWidth="1.5" />
      <rect x="16" y="24" width="50" height="44" fill="#fca5a5" stroke="#b91c1c" strokeWidth="1.5" />
      <rect x="70" y="70" width="50" height="44" fill="#fca5a5" stroke="#b91c1c" strokeWidth="1.5" />
      <text x="41" y="97" textAnchor="middle" fontSize="15" fill="#7f1d1d">
        A
      </text>
      <text x="41" y="51" textAnchor="middle" fontSize="15" fill="#7f1d1d">
        A
      </text>
      <text x="95" y="97" textAnchor="middle" fontSize="15" fill="#7f1d1d">
        A
      </text>
      <rect x="134" y="70" width="46" height="44" fill="#fdba74" stroke="#c2410c" strokeWidth="1.5" />
      <rect x="134" y="24" width="46" height="44" fill="#fdba74" stroke="#c2410c" strokeWidth="1.5" />
      <rect x="184" y="70" width="42" height="44" fill="#fdba74" stroke="#c2410c" strokeWidth="1.5" />
      <text x="157" y="97" textAnchor="middle" fontSize="15" fill="#7c2d12">
        B
      </text>
      <text x="157" y="51" textAnchor="middle" fontSize="15" fill="#7c2d12">
        B
      </text>
      <text x="205" y="97" textAnchor="middle" fontSize="15" fill="#7c2d12">
        B
      </text>
      <text x="68" y="140" textAnchor="middle" fontSize="12" fill="#475569">
        {t("setup.helpZoneSvgZ2")}
      </text>
      <text x="179" y="140" textAnchor="middle" fontSize="12" fill="#475569">
        {t("setup.helpZoneSvgZ1")}
      </text>
    </svg>
  );
}

function OverlapHelpSvg() {
  return (
    <svg viewBox="0 0 240 152" xmlns="http://www.w3.org/2000/svg">
      <rect x="8" y="18" width="224" height="100" fill="#f1f5f9" stroke="#334155" strokeWidth="2" />
      <rect x="106" y="18" width="42" height="100" fill="#fde68a" opacity="0.65" />
      <line x1="106" y1="18" x2="106" y2="118" stroke="#b45309" strokeWidth="1.5" strokeDasharray="6 4" />
      <line x1="148" y1="18" x2="148" y2="118" stroke="#b45309" strokeWidth="1.5" strokeDasharray="6 4" />
      <rect x="16" y="70" width="42" height="44" fill="#fca5a5" stroke="#b91c1c" strokeWidth="1.5" />
      <rect x="62" y="70" width="42" height="44" fill="#fca5a5" stroke="#b91c1c" strokeWidth="1.5" />
      <text x="37" y="97" textAnchor="middle" fontSize="15" fill="#7f1d1d">
        A
      </text>
      <text x="83" y="97" textAnchor="middle" fontSize="15" fill="#7f1d1d">
        A
      </text>
      <rect x="110" y="70" width="34" height="44" fill="#fdba74" stroke="#c2410c" strokeWidth="1.5" />
      <text x="127" y="97" textAnchor="middle" fontSize="15" fill="#7c2d12">
        B
      </text>
      <rect x="152" y="70" width="38" height="44" fill="#fdba74" stroke="#c2410c" strokeWidth="1.5" />
      <rect x="194" y="70" width="32" height="44" fill="#fdba74" stroke="#c2410c" strokeWidth="1.5" />
      <text x="171" y="97" textAnchor="middle" fontSize="15" fill="#7c2d12">
        B
      </text>
      <text x="210" y="97" textAnchor="middle" fontSize="15" fill="#7c2d12">
        B
      </text>
      <line x1="106" y1="136" x2="148" y2="136" stroke="#b45309" strokeWidth="1.5" />
      <path d="M106 132 L100 136 L106 140" fill="none" stroke="#b45309" strokeWidth="1.5" />
      <path d="M148 132 L154 136 L148 140" fill="none" stroke="#b45309" strokeWidth="1.5" />
    </svg>
  );
}

function NoLooseHelpSvg() {
  const { t } = useT();
  return (
    <svg viewBox="0 0 240 140" xmlns="http://www.w3.org/2000/svg">
      <rect x="60" y="92" width="120" height="10" fill="#b45309" />
      <rect x="70" y="102" width="14" height="16" fill="#92400e" />
      <rect x="113" y="102" width="14" height="16" fill="#92400e" />
      <rect x="156" y="102" width="14" height="16" fill="#92400e" />
      <rect x="60" y="44" width="120" height="48" fill="#bfdbfe" stroke="#1d4ed8" strokeWidth="1.5" />
      <text x="120" y="72" textAnchor="middle" fontSize="14" fill="#1e3a8a">
        {t("setup.helpPalletSvgP")}
      </text>
      <rect x="92" y="12" width="56" height="30" fill="#fca5a5" stroke="#b91c1c" strokeWidth="1.5" />
      <text x="120" y="32" textAnchor="middle" fontSize="13" fill="#7f1d1d">
        {t("setup.helpPalletSvgL")}
      </text>
      <circle cx="204" cy="28" r="10" fill="none" stroke="#dc2626" strokeWidth="2.5" />
      <path d="M199 23 L209 33 M209 23 L199 33" stroke="#dc2626" strokeWidth="2.5" fill="none" />
    </svg>
  );
}

export function AdvancedOptions() {
  const { t } = useT();
  const container = useAppStore((s) => s.container);
  const requiredGroups = useAppStore(s => !!s.container.loadPlan || hasMultipleFactories(s.goods) || !!s.container.groupOrder?.length);
  const strictGroups = requiredGroups || !!container.strictGroups;
  const mode = useAppStore((s) => s.mode);
  const patchContainer = useAppStore((s) => s.patchContainer);
  const auto = mode === "auto";

  const labelClass = "text-xs font-medium text-[var(--copy)]";

  return (
    <CollapsibleBlock
      id="advBox"
      triggerId="advToggle"
      label={t(auto ? "setup.advToggleFleet" : "setup.advToggle")}
      open={container.advOpen}
      onOpenChange={(advOpen) => patchContainer({ advOpen })}
    >
      {!auto && <label className="fld" title={t("setup.doorTitle")}>
        {t("setup.doorWidth")}
        <input
          id="cdw"
          type="number"
          value={container.cdw}
          onChange={(e) => {
            patchContainer({ cdw: Math.max(0, Number(e.target.value) || 0) });
            scheduleContainerSetupSync();
          }}
        />
      </label>}
      {!auto && <label className="fld" title={t("setup.doorTitle")}>
        {t("setup.doorHeight")}
        <input
          id="cdh"
          type="number"
          value={container.cdh}
          onChange={(e) => {
            patchContainer({ cdh: Math.max(0, Number(e.target.value) || 0) });
            scheduleContainerSetupSync();
          }}
        />
      </label>}

      {auto ? (
        <label className="lab-row col-span-2" id="balanceWrap">
          <Checkbox
            id="balanceLength"
            checked={container.balanceLength}
            onCheckedChange={(balanceLength) => patchContainer({ balanceLength })}
          />
          <span>{t("setup.balance")}</span>
        </label>
      ) : null}

      {auto ? (
        <label className="fld col-span-2" id="packOrderWrap">
          {t("setup.order")}
          <SelectField
            id="packOrder"
            value={container.packOrder}
            onValueChange={(value) => patchContainer({ packOrder: value as PackOrder })}
            options={[
              { value: "bottom", label: t("setup.orderBottom") },
              { value: "inside", label: t("setup.orderInside") },
              { value: "door", label: t("setup.orderDoor") },
              { value: "side", label: t("setup.orderSide") },
            ]}
          />
        </label>
      ) : null}

      <div className="adv-check col-span-2">
        <label title={t("setup.sameSkuTitle")}>
          <Checkbox
            id="sameSkuStackOnly"
            checked={container.sameSkuStackOnly}
            onCheckedChange={(sameSkuStackOnly) => patchContainer({ sameSkuStackOnly })}
          />
          <span className={labelClass}>{t("setup.sameSku")}</span>
        </label>
        <HelpPop ariaLabel={t("setup.sameSkuTitle")}>
          <StackHelpSvg />
          <p className="help-pop-title">{t("setup.helpStackTitle")}</p>
          <p className="help-pop-desc">{t("setup.helpStackDesc")}</p>
        </HelpPop>
      </div>

      {auto && <>
        {!container.loadPlan && <label className="lab-row col-span-2" title={t("setup.wholeSkuHint")}>
          <Checkbox id="keepSkuTogether" checked={!!container.keepSkuTogether}
            onCheckedChange={(keepSkuTogether) => patchContainer({ keepSkuTogether })} />
          <span className={labelClass}>{t("setup.wholeSku")}</span>
        </label>}
        {!container.loadPlan && container.keepSkuTogether && <p className="help-pop-desc col-span-2">{t("setup.wholeSkuHint")}</p>}
        <label className="lab-row col-span-2" title={t("setup.strictGroupsHint")}>
          <Checkbox id="strictGroups" checked={strictGroups} disabled={requiredGroups}
            onCheckedChange={(strictGroups) => patchContainer({ strictGroups })} />
          <span className={labelClass}>{t("setup.strictGroups")}</span>
        </label>
        {strictGroups && <p className="help-pop-desc col-span-2">{t("setup.strictGroupsHint")}</p>}
        <FactoryOrder />
        <label className="fld col-span-2">
          {t("setup.topGap")}
          <input id="topGap" type="number" min={0} step="any" value={container.topGap}
            onChange={(event) => {
              patchContainer({ topGap: Math.max(0, Number(event.target.value) || 0) });
              scheduleContainerSetupSync();
            }} />
        </label>
        <label className="lab-row col-span-2" title={t("setup.strictStackLayersTitle")}>
          <Checkbox id="strictStackLayers" checked={container.strictStackLayers}
            onCheckedChange={(strictStackLayers) => patchContainer({ strictStackLayers })} />
          <span className={labelClass}>{t("setup.strictStackLayers")}</span>
        </label>
      </>}

      {auto ? (
        <label
          className="lab-row col-span-2"
          id="uniformOrientationWrap"
          title={t("setup.uniformTitle")}
        >
          <Checkbox
            id="uniformOrientation"
            checked={container.uniformOrientation}
            onCheckedChange={(uniformOrientation) => {
              patchContainer({ uniformOrientation });
              scheduleTheoryRecompute();
            }}
          />
          <span className={labelClass}>{t("setup.uniform")}</span>
        </label>
      ) : null}

      {auto && !strictGroups ? (
        <div className="adv-check col-span-2">
          <label id="zonePackingWrap" title={t("setup.zoneTitle")}>
            <Checkbox
              id="zonePacking"
              checked={container.zonePacking}
              onCheckedChange={(zonePacking) => patchContainer({ zonePacking })}
            />
            <span className={labelClass}>{t("setup.zone")}</span>
          </label>
          <HelpPop ariaLabel={t("setup.zoneTitle")}>
            <ZoneHelpSvg />
            <p className="help-pop-title">{t("setup.helpZoneTitle")}</p>
            <p className="help-pop-desc">{t("setup.helpZoneDesc")}</p>
          </HelpPop>
        </div>
      ) : null}

      {auto && !strictGroups && container.zonePacking ? (
        <div className="fld col-span-2" id="zoneOverlapWrap">
          <div className="flex flex-row items-center gap-2">
            <span className={labelClass}>{t("setup.zoneOverlap")}</span>
            <HelpPop ariaLabel={t("setup.helpOverlapTitle")}>
              <OverlapHelpSvg />
              <p className="help-pop-title">{t("setup.helpOverlapTitle")}</p>
              <p className="help-pop-desc">{t("setup.helpOverlapDesc")}</p>
            </HelpPop>
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1 text-xs text-[var(--copy)]">
            <RadioGroup className="flex flex-wrap items-center gap-x-3 gap-y-1" aria-label={t("setup.zoneOverlap")}
              name="zoneOverlapMode" value={container.zoneOverlapMode}
              onValueChange={(value) => patchContainer({ zoneOverlapMode: value === "custom" ? "custom" : "auto" })}>
              <label className="flex items-center gap-1 cursor-pointer" htmlFor="zoneOverlapAuto">
                <RadioItem id="zoneOverlapAuto" value="auto" />
                <span>{t("setup.zoneOverlapAuto")}</span>
              </label>
              <label className="flex items-center gap-1 cursor-pointer" htmlFor="zoneOverlapCustom">
                <RadioItem id="zoneOverlapCustom" value="custom" />
                <span>{t("setup.zoneOverlapCustom")}</span>
              </label>
            </RadioGroup>
            <div className="flex items-center gap-1">
              <input
                id="zoneOverlapLen"
                type="number"
                aria-label={`${t("setup.zoneOverlap")} (mm)`}
                min={0}
                value={container.zoneOverlapLen}
                className="w-20"
                onChange={(e) => patchContainer({ zoneOverlapLen: Math.max(0, Number(e.target.value) || 0) })}
              />
              mm
            </div>
          </div>
        </div>
      ) : null}

      {auto ? (
        <div className="adv-check col-span-2">
          <label id="noLooseOnPalletWrap" title={t("setup.noLooseTitle")}>
            <Checkbox
              id="noLooseOnPallet"
              checked={container.noLooseOnPallet}
              onCheckedChange={(noLooseOnPallet) => patchContainer({ noLooseOnPallet })}
            />
            <span className={labelClass}>{t("setup.noLoose")}</span>
          </label>
          <HelpPop ariaLabel={t("setup.noLooseTitle")}>
            <NoLooseHelpSvg />
            <p className="help-pop-title">{t("setup.helpPalletTitle")}</p>
            <p className="help-pop-desc">{t("setup.helpPalletDesc")}</p>
          </HelpPop>
        </div>
      ) : null}
    </CollapsibleBlock>
  );
}
