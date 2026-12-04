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
import { HelpPop } from "@/components/ui/HelpPop";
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
  const mode = useAppStore((s) => s.mode);
  const patchContainer = useAppStore((s) => s.patchContainer);
  const auto = mode === "auto";

  const labelClass = "text-xs font-semibold text-slate-700 dark:text-slate-200";

  return (
    <div id="advBox" className={`adv-box mt-3${container.advOpen ? " is-open" : ""}`}>
      <button type="button" id="advToggle" className="adv-toggle" onClick={() => patchContainer({ advOpen: !container.advOpen })}>
        {t("setup.advToggle")}
      </button>
      <div className="adv-body grid grid-cols-2 gap-3">
        <label className="fld" title={t("setup.doorTitle")}>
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
        </label>
        <label className="fld" title={t("setup.doorTitle")}>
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
        </label>

        {auto ? (
          <label className="lab-row col-span-2" id="balanceWrap">
            <input
              type="checkbox"
              id="balanceLength"
              checked={container.balanceLength}
              onChange={(e) => patchContainer({ balanceLength: e.target.checked })}
            />
            <span>{t("setup.balance")}</span>
          </label>
        ) : null}

        {auto ? (
          <label className="fld col-span-2" id="packOrderWrap">
            {t("setup.order")}
            <select
              id="packOrder"
              value={container.packOrder}
              onChange={(e) => patchContainer({ packOrder: e.target.value as PackOrder })}
            >
              <option value="bottom">{t("setup.orderBottom")}</option>
              <option value="inside">{t("setup.orderInside")}</option>
              <option value="door">{t("setup.orderDoor")}</option>
              <option value="side">{t("setup.orderSide")}</option>
            </select>
          </label>
        ) : null}

        <label
          className="fld col-span-2 flex flex-row items-center gap-2 cursor-pointer mt-1"
          style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
          title={t("setup.sameSkuTitle")}
        >
          <input
            type="checkbox"
            id="sameSkuStackOnly"
            checked={container.sameSkuStackOnly}
            onChange={(e) => patchContainer({ sameSkuStackOnly: e.target.checked })}
          />
          <span className={labelClass}>{t("setup.sameSku")}</span>
          <HelpPop ariaLabel="帮助">
            <StackHelpSvg />
            <p className="help-pop-title">{t("setup.helpStackTitle")}</p>
            <p className="help-pop-desc">{t("setup.helpStackDesc")}</p>
          </HelpPop>
        </label>

        {auto ? (
          <label
            className="fld col-span-2 flex flex-row items-center gap-2 cursor-pointer mt-1"
            id="uniformOrientationWrap"
            style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
            title={t("setup.uniformTitle")}
          >
            <input
              type="checkbox"
              id="uniformOrientation"
              checked={container.uniformOrientation}
              onChange={(e) => {
                patchContainer({ uniformOrientation: e.target.checked });
                scheduleTheoryRecompute();
              }}
            />
            <span className={labelClass}>{t("setup.uniform")}</span>
          </label>
        ) : null}

        {auto ? (
          <label
            className="fld col-span-2 flex flex-row items-center gap-2 cursor-pointer mt-1"
            id="zonePackingWrap"
            style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
            title={t("setup.zoneTitle")}
          >
            <input
              type="checkbox"
              id="zonePacking"
              checked={container.zonePacking}
              onChange={(e) => patchContainer({ zonePacking: e.target.checked })}
            />
            <span className={labelClass}>{t("setup.zone")}</span>
            <HelpPop ariaLabel="帮助">
              <ZoneHelpSvg />
              <p className="help-pop-title">{t("setup.helpZoneTitle")}</p>
              <p className="help-pop-desc">{t("setup.helpZoneDesc")}</p>
            </HelpPop>
          </label>
        ) : null}

        {auto && container.zonePacking ? (
          <div className="fld col-span-2" id="zoneOverlapWrap">
            <div className="flex flex-row items-center gap-2">
              <span className={labelClass}>{t("setup.zoneOverlap")}</span>
              <HelpPop ariaLabel="帮助">
                <OverlapHelpSvg />
                <p className="help-pop-title">{t("setup.helpOverlapTitle")}</p>
                <p className="help-pop-desc">{t("setup.helpOverlapDesc")}</p>
              </HelpPop>
            </div>
            <div className="flex flex-row items-center gap-3 mt-1 flex-wrap">
              <label className="flex items-center gap-1 cursor-pointer text-xs text-slate-700 dark:text-slate-200">
                <input
                  type="radio"
                  id="zoneOverlapAuto"
                  name="zoneOverlapMode"
                  value="auto"
                  checked={container.zoneOverlapMode === "auto"}
                  onChange={() => patchContainer({ zoneOverlapMode: "auto" })}
                />
                <span>{t("setup.zoneOverlapAuto")}</span>
              </label>
              <label className="flex items-center gap-1 cursor-pointer text-xs text-slate-700 dark:text-slate-200">
                <input
                  type="radio"
                  id="zoneOverlapCustom"
                  name="zoneOverlapMode"
                  value="custom"
                  checked={container.zoneOverlapMode === "custom"}
                  onChange={() => patchContainer({ zoneOverlapMode: "custom" })}
                />
                <span>{t("setup.zoneOverlapCustom")}</span>
                <input
                  id="zoneOverlapLen"
                  type="number"
                  min={0}
                  value={container.zoneOverlapLen}
                  className="w-20"
                  onChange={(e) => patchContainer({ zoneOverlapLen: Math.max(0, Number(e.target.value) || 0) })}
                />
                mm
              </label>
            </div>
          </div>
        ) : null}

        {auto ? (
          <label
            className="fld col-span-2 flex flex-row items-center gap-2 cursor-pointer mt-1"
            id="noLooseOnPalletWrap"
            style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
            title={t("setup.noLooseTitle")}
          >
            <input
              type="checkbox"
              id="noLooseOnPallet"
              checked={container.noLooseOnPallet}
              onChange={(e) => patchContainer({ noLooseOnPallet: e.target.checked })}
            />
            <span className={labelClass}>{t("setup.noLoose")}</span>
            <HelpPop ariaLabel="帮助">
              <NoLooseHelpSvg />
              <p className="help-pop-title">{t("setup.helpPalletTitle")}</p>
              <p className="help-pop-desc">{t("setup.helpPalletDesc")}</p>
            </HelpPop>
          </label>
        ) : null}
      </div>
    </div>
  );
}
