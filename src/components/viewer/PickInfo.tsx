"use client";

import { ArrowUpRight, Layers2, RotateCw, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/Button";

import { PalletPlanSvg } from "@/components/ui/PalletPlanSvg";
import { dimToDisplay } from "@/lib/format";
import { palletLayoutForGood, palletPlanText } from "@/lib/packing/pallet";
import { applyResultEditToManual } from "@/lib/packing/manual";
import { syncManualValidationSnapshot } from "@/lib/manual";
import { itemVolume, wedgeDimsText } from "@/lib/packing/wedge";
import { canUseSlipSheet, DEFAULT_SHEET_ANGLE_DEG } from "@/lib/packing/slipSheets";
import { ResultEditError, deleteItem, rotateItem } from "@/lib/resultEdit";
import { useAppStore } from "@/lib/store";
import { useT } from "@/lib/i18n/useT";
import type { PackingResult } from "@/lib/packing/types";
import type { SelectionRef } from "@/lib/store";

/**
 * 3D 点选浮层（对应旧版 ot()，app.deobf.js:2173-2224）。
 */
export function PickInfo({
  result,
  activeContainer,
  selection,
  isOverview = false,
}: {
  result: PackingResult;
  activeContainer: number;
  selection: SelectionRef | null;
  isOverview?: boolean;
}) {
  const { t, lang } = useT();
  const setSelection = useAppStore((s) => s.setSelection);
  const setResult = useAppStore((s) => s.setResult);
  const goods = useAppStore((s) => s.goods);
  const unit = useAppStore((s) => s.unit);
  const computing = useAppStore((s) => s.computing);
  const setActiveContainer = useAppStore((s) => s.setActiveContainer);
  const openSlipSheet = useAppStore((s) => s.openSlipSheet);

  if (!selection || (!isOverview && selection.containerIdx !== activeContainer)) return null;
  const container = result.containers[selection.containerIdx];
  const item = container?.items[selection.itemIdx];
  if (!container || !item) return null;

  const good = goods.find((g) => g.id === item.refId) ?? null;
  const sheet = container.slipSheets?.find((entry) => entry.itemIndices.includes(selection.itemIdx));
  const shape = item.shape ?? item.wedgePallet?.shape;
  const layout =
    item.isPallet && good && good.palletL && good.palletW && good.l && good.w
      ? palletLayoutForGood(good, item.wedgePallet ? (item.wedgePallet.cartons.some((carton) => carton.wedgeFlip) ? 2 : 1) : undefined)
      : null;
  const palletBlock =
    layout && layout.n && good ? (
      <>
        <div className="text-[11px] text-slate-200 mt-2 mb-1">
          <b>{t("goods.palletPlanTitle")}</b> · {item.wedgePallet ? t("goods.boxCount", { n: item.count }) : palletPlanText(good)}
        </div>
        <div className="bg-white border border-slate-600/40 p-1.5 inline-block">
          <PalletPlanSvg layout={layout} palletL={+good.palletL} palletW={+good.palletW} size={200} />
        </div>
        <div className="flex items-center gap-3 text-[10px] text-slate-400 mt-1">
          <span className="inline-flex items-center gap-1">
            <span
              className="inline-block w-2.5 h-2.5 rounded-[2px]"
              style={{ background: "#fef3c7", border: "1px solid #d97706" }}
            />
            {t("goods.palletLegendA", { dims: layout.oA.join("×") })}
          </span>
          {layout.rB > 0 && layout.oB ? (
            <span className="inline-flex items-center gap-1">
              <span
                className="inline-block w-2.5 h-2.5 rounded-[2px]"
                style={{ background: "#dbeafe", border: "1px solid #2563eb" }}
              />
              {t("goods.palletLegendB", { dims: layout.oB.join("×") })}
            </span>
          ) : null}
        </div>
      </>
    ) : null;

  const handleRotate = (): void => {
    if (!result || computing) return;
    try {
      const next = rotateItem(result, selection.containerIdx, selection.itemIdx);
      commitEdit(next, Number(item._row));
    } catch (err) {
      if (err instanceof ResultEditError) {
        alert(t("viewer.pickRotateFailed", { reason: err.errors.join(" · ") }));
      } else {
        throw err;
      }
    }
  };

  const handleDelete = (): void => {
    if (!result || computing) return;
    try {
      // 旧版先做 K 校验，校验通过后才 confirm（cancel 时丢弃新结果，无副作用）
      const next = deleteItem(result, selection.containerIdx, selection.itemIdx);
      const removedCount = next.unplaced.length - result.unplaced.length;
      if (!confirm(t(removedCount > 1 ? "viewer.pickRemovePairConfirm" : "viewer.pickRemoveConfirm"))) return;
      commitEdit(next);
      setSelection(null);
    } catch (err) {
      if (err instanceof ResultEditError) {
        alert(t("viewer.pickDeleteFailed", { reason: err.errors.join(" · ") }));
      } else {
        throw err;
      }
    }
  };

  function commitEdit(next: PackingResult, rotatedRow?: number) {
    if (!result.manual) {
      setResult(next);
      return;
    }
    const edited = applyResultEditToManual(useAppStore.getState(), next, rotatedRow);
    useAppStore.setState({ ...edited, manualErrorKeys: edited.manualValidation.errorKeys });
    syncManualValidationSnapshot(edited.manualValidation.errors, edited.manualValidation.okCount);
  }

  return (
    <div id="pickInfo" className="info-pop">
      {isOverview && <div className="pick-scope">{t("results.pickScope", { n: selection.containerIdx + 1, type: container.spec.name || t("viewer.hudCustom") })}</div>}
      <b>#{selection.itemIdx + 1} · {item.name}</b>
      <br />
      {t("viewer.pickDims", {
        dims: shape ? wedgeDimsText(item) : [item.L, item.W, item.H].map((n) => n.toLocaleString()).join(" × "),
        kind: t(shape ? `goods.shape.${shape}` : item.isPallet ? "results.colPallet" : "viewer.pickBox"),
      })}
      {shape && <div>{!item.isPallet && `${t(item.wedgeFlip ? "goods.wedgeFlip" : "goods.wedgeBase")} · `}
        {(itemVolume(item) / 1e9).toLocaleString(lang, { maximumFractionDigits: 6 })} m³</div>}
      {item.sideTop ? t("results.sideTop") : ""}
      <br />
      {t("viewer.pickCoords", { coords: [item.x, item.y, item.z].map((n) => Math.round(n).toLocaleString()).join(", ") })}
      <br />
      {t("viewer.pickCount", { n: item.count.toLocaleString(), group: item.group || "—" })}
      {palletBlock}
      {sheet && <div className="pick-sheet">{t("sheet.summary", { id: sheet.id, n: sheet.itemIndices.length })} · {dimToDisplay(sheet.overhangMm, unit)} {unit} · {sheet.angleDeg ?? DEFAULT_SHEET_ANGLE_DEG}°</div>}
      <div className="pop-btns mt-2">
        {canUseSlipSheet(item) && <Button id="popSlipSheet" size="xs" variant="ghost" disabled={computing}
          onClick={() => openSlipSheet(selection.containerIdx, selection.itemIdx)}>
          <Layers2 size={12} aria-hidden="true" />{t(sheet ? "sheet.edit" : "sheet.title")}
        </Button>}
        {isOverview && <Button size="xs" variant="ghost" onClick={() => setActiveContainer(selection.containerIdx)}>
          <ArrowUpRight size={12} aria-hidden="true" />{t("results.fleetViewContainer")}
        </Button>}
        {item.allowRotate === false ? null : (
          <Button id="popRotate" size="xs" variant="ghost" onClick={handleRotate}>
            <RotateCw strokeWidth={1.75} size={12} aria-hidden="true" /> {t("viewer.pickRotate")}
          </Button>
        )}
        <Button id="popDelete" size="xs" variant="ghost" className="del" title={t("viewer.pickRemove")} onClick={handleDelete}>
          <Trash2 strokeWidth={1.75} size={12} aria-hidden="true" /> {t("common.delete")}
        </Button>
        <Button id="popClose" size="xs" variant="ghost" className="x" aria-label={t("app.closeDialog")} onClick={() => setSelection(null)}>
          <X strokeWidth={1.75} size={12} aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
