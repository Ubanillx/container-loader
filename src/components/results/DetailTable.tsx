"use client";

import { Button } from "@/components/ui/Button";
import { Crosshair } from "lucide-react";
import { colorForGood } from "@/lib/colors";
import { kgToGrams } from "@/lib/format";
import { useT } from "@/lib/i18n/useT";
import type { ContainerResult, PackedItem } from "@/lib/packing/types";
import { itemVolume, wedgeDimsText } from "@/lib/packing/wedge";
import { sheetMembership } from "@/lib/packing/slipSheets";
import { useAppStore } from "@/lib/store";
import { displayKg } from "./resultMetrics";

export function countDetailRows(container: ContainerResult | undefined, grouped: boolean) {
  const items = container?.items ?? [];
  return grouped ? new Set(items.map((item) => item.refId)).size : items.length;
}

interface DetailItem { item: PackedItem; index: number; containerIdx: number; sheetId?: number }

function containerRows(container: ContainerResult, containerIdx: number): DetailItem[] {
  const owners = sheetMembership(container.slipSheets);
  return container.items.map((item, index) => ({ item, index, containerIdx, sheetId: owners.get(index)?.id }));
}

function detailRows(items: DetailItem[], groupBySku: boolean, selection: { containerIdx: number; itemIdx: number } | null) {
  const groups = new Map<string, DetailItem & { count: number; positions: number; pallets: number; weight: number; volume: number; onSheets: number }>();
  items.forEach(({ item, index, containerIdx, sheetId }) => {
    const key = groupBySku ? `${containerIdx}:${item.refId}` : `${containerIdx}:${index}`;
    const group = groups.get(key) ?? { item, index, containerIdx, sheetId, count: 0, positions: 0, pallets: 0, weight: 0, volume: 0, onSheets: 0 };
    if (sheetId) group.onSheets++;
    group.count += item.count;
    group.positions += 1;
    group.pallets += Number(item.isPallet);
    group.weight += item.weight;
    group.volume += itemVolume(item);
    if (selection?.containerIdx === containerIdx && index === selection.itemIdx) {
      group.item = item;
      group.index = index;
    }
    groups.set(key, group);
  });
  return [...groups.values()];
}

export function DetailTable({ container, containers, overview = false, activeContainer, selection, collapsed, onSelectGood, onLocate, isMobile }: {
  container: ContainerResult | undefined;
  containers?: ContainerResult[];
  overview?: boolean;
  activeContainer: number;
  selection: { containerIdx: number; itemIdx: number } | null;
  collapsed: boolean;
  onSelectGood: (id: number) => void;
  onLocate: (itemIdx: number, containerIdx?: number) => void;
  isMobile: boolean;
}) {
  const { t, lang } = useT();
  const goods = useAppStore((s) => s.goods);
  const selectedGoodId = useAppStore((s) => s.selectedGoodId);
  const goodsById = new Map(goods.map((good) => [good.id, good]));
  const grouped = isMobile || collapsed;
  const entries = overview && containers ? containers.flatMap(containerRows) : container ? containerRows(container, activeContainer) : [];
  const rows = detailRows(entries, grouped, selection);
  const hasGroups = rows.some(({ item }) => Boolean(item.group?.trim()));
  const showCoords = !grouped;
  const groupFormat = (value: number) => Math.round(value).toLocaleString();

  return (
    <div id="detailTableWrap" className="table-wrap">
      <table id="detailTable" data-coords={showCoords} data-groups={hasGroups} data-sheets={rows.some((row) => row.onSheets)}>
        <colgroup>
          <col />
          {overview && <col className="detail-col-container" />}
          <col className="detail-col-spec" />
          {showCoords && <col className="detail-col-position" />}
          <col className="detail-col-quantity" />
          <col className="detail-col-form" />
          <col className="detail-col-validation" />
          {hasGroups && <col className="detail-col-group" />}
          <col className="detail-col-locate" />
        </colgroup>
        <thead className="detail-thead">
          <tr>
            <th scope="col">{t("results.colName")}</th>
            {overview && <th scope="col" className="detail-col-container">{t("results.detailContainer")}</th>}
            <th scope="col" className="detail-spec">{t("results.unitDimensions")}</th>
            {showCoords && <th scope="col" className="detail-position">{t("results.colPosition")}</th>}
            <th scope="col" className="detail-quantity">{t("results.loadedQuantity")}</th>
            <th scope="col">{t("results.loadForm")}</th>
            <th scope="col">{t("results.weightValidation")}</th>
            {hasGroups ? <th scope="col">{t("results.colGroup")}</th> : null}
            <th scope="col" className="detail-locate">{t("results.locateShort")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ item, index, containerIdx, count, positions, pallets, weight, volume, sheetId, onSheets }) => {
            const good = goodsById.get(item.refId);
            const name = grouped ? good?.name ?? item.name : item.name;
            const shape = item.shape ?? item.wedgePallet?.shape;
            const dims = shape ? wedgeDimsText(item) : (good && grouped ? [good.l, good.w, good.h] : [item.L, item.W, item.H]).map(groupFormat).join(" × ");
            const coordinates = `(${[item.x, item.y, item.z].map(groupFormat).join(", ")})`;
            const missingWeight = good ? !(good.weight > 0) : !(weight > 0) || pallets > 0;
            const weightChanged = good && weight !== count * kgToGrams(good.weight) + pallets * kgToGrams(good.palletWeight || 0);
            const validationClass = missingWeight || weightChanged ? "validation-pending" : "validation-ok";
            const weightLabel = missingWeight ? t("results.weightMissingRow") : weightChanged ? t("results.weightRecalculate") : t("results.weightVerified", { kg: displayKg(weight) });
            const loadForm = pallets ? t("results.palletCount", { n: pallets.toLocaleString() }) : t("results.looseCargo");
            const form = onSheets ? (grouped ? t("sheet.grouped", { n: onSheets }) : t("sheet.number", { id: sheetId! }))
              : shape ? `${t(`goods.shape.${shape}`)}${pallets ? ` · ${loadForm}` : item.wedgeFlip && !grouped ? ` · ${t("goods.wedgeFlip")}` : ""}` : loadForm;
            const loadTag = <span className={`load-tag${pallets ? " load-tag-pallet" : onSheets ? " load-tag-sheet" : ""}`}>{form}</span>;
            const selected = selection?.containerIdx === containerIdx && selection.itemIdx === index;
            const active = selectedGoodId === item.refId;
            const locate = () => { onSelectGood(item.refId); onLocate(index, containerIdx); };
            return (
              <tr key={`${containerIdx}:${index}`} className={`detail-row${selected ? " row-selected" : active ? " row-active" : ""}`} data-idx={index} data-detail-sku={item.refId}
                onClick={() => onSelectGood(item.refId)} onDoubleClick={isMobile ? undefined : locate}>
                <td className="cell-name">
                  <button type="button" className="detail-good" title={grouped ? name : `#${index + 1} · ${name}`}>
                    <span className="sku-dot" style={{ backgroundColor: colorForGood(item.refId) }} />
                    <span>{!grouped && `#${index + 1} · `}{name}</span>
                  </button>
                </td>
                {overview && <td className="detail-col-container"><button type="button" className="result-chip" onClick={(event) => { event.stopPropagation(); useAppStore.getState().setActiveContainer(containerIdx); }}>
                  {t("results.containerNumber", { n: (containerIdx + 1).toLocaleString(lang) })}
                </button></td>}
                <td className="detail-spec" title={`${positions > 1 ? t("results.representativePosition") + " " : ""}${coordinates}`}>
                  <span>{dims}<span className="mobile-dimension-unit"> mm {loadTag}</span></span>
                  {shape && <span className="wedge-hint block">{(volume / 1e9).toLocaleString(lang, { maximumFractionDigits: 6 })} m³</span>}
                </td>
                {showCoords && <td className="detail-position"><span className="detail-coords" title={coordinates}>{coordinates}{item.sideTop ? t("results.sideTop") : ""}</span></td>}
                <td className="detail-quantity">{t("goods.boxCount", { n: count.toLocaleString() })}</td>
                <td className="detail-form">{loadTag}</td>
                <td className={`detail-validation ${validationClass}`}><span className="val-pill">{weightLabel}</span></td>
                {hasGroups ? <td className="detail-group">{item.group || "—"}</td> : null}
                <td className="detail-locate">
                  <Button size="xs" variant="ghost" className="locate-btn" title={t("results.locate")} aria-label={t("results.locate")}
                    onClick={(event) => { event.stopPropagation(); locate(); }} onDoubleClick={(event) => event.stopPropagation()}>
                    <Crosshair size={13} strokeWidth={1.75} aria-hidden="true" /> <span>{t("results.locateShort")}</span>
                  </Button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
