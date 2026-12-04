"use client";

import { Button } from "@/components/ui/Button";
import { Crosshair } from "lucide-react";
import { colorForGood } from "@/lib/colors";
import { kgToGrams } from "@/lib/format";
import { useT } from "@/lib/i18n/useT";
import type { ContainerResult, PackedItem, PackingResult } from "@/lib/packing/types";
import { useAppStore } from "@/lib/store";
import { displayKg } from "./resultMetrics";

function aggregateUnplaced(result: PackingResult | null) {
  const groups = new Map<string, { id: number; name: string; reason: string; count: number }>();
  for (const item of result?.unplaced ?? []) {
    const key = `${item.refId || item.name}|${item.reason}`;
    const group = groups.get(key) ?? { id: item.refId, name: item.name, reason: item.reason, count: 0 };
    group.count += Number(item.count) || 1;
    groups.set(key, group);
  }
  return [...groups.values()];
}

export function countDetailRows(result: PackingResult | null, container: ContainerResult | undefined, grouped: boolean) {
  const items = container?.items ?? [];
  const loaded = grouped ? new Set(items.map((item) => item.refId || item.name)).size : items.length;
  return loaded + aggregateUnplaced(result).length;
}

function detailRows(items: PackedItem[], groupBySku: boolean, selectedIndex: number | undefined) {
  const groups = new Map<string | number, { item: PackedItem; index: number; count: number; positions: number; pallets: number; weight: number }>();
  items.forEach((item, index) => {
    const key = groupBySku ? `sku:${item.refId || item.name}` : index;
    const group = groups.get(key) ?? { item, index, count: 0, positions: 0, pallets: 0, weight: 0 };
    group.count += item.count;
    group.positions += 1;
    group.pallets += Number(item.isPallet);
    group.weight += item.weight;
    if (index === selectedIndex) {
      group.item = item;
      group.index = index;
    }
    groups.set(key, group);
  });
  return [...groups.values()];
}

export function DetailTable({ result, container, activeContainer, selection, collapsed, onSelectGood, onLocate, isMobile }: {
  result: PackingResult | null;
  container: ContainerResult | undefined;
  activeContainer: number;
  selection: { containerIdx: number; itemIdx: number } | null;
  collapsed: boolean;
  onSelectGood: (id: number) => void;
  onLocate: (itemIdx: number) => void;
  isMobile: boolean;
}) {
  const { t } = useT();
  const goods = useAppStore((s) => s.goods);
  const selectedGoodId = useAppStore((s) => s.selectedGoodId);
  const goodsById = new Map(goods.map((good) => [good.id, good]));
  const selectedIndex = selection?.containerIdx === activeContainer ? selection.itemIdx : undefined;
  const grouped = isMobile || collapsed;
  const rows = detailRows(container?.items ?? [], grouped, selectedIndex);
  const unplaced = aggregateUnplaced(result);
  const hasGroups = rows.some(({ item }) => Boolean(item.group?.trim()));
  const showCoords = !grouped;
  const columnCount = 6 + Number(hasGroups) + Number(showCoords);
  const groupFormat = (value: number) => Math.round(value).toLocaleString();

  return (
    <div id="detailTableWrap" className="table-wrap">
      <table id="detailTable" data-coords={showCoords} data-groups={hasGroups}>
        <colgroup>
          <col />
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
          {rows.map(({ item, index, count, positions, pallets, weight }) => {
            const good = goodsById.get(item.refId);
            const name = grouped ? good?.name ?? item.name : item.name;
            const dims = (good && grouped ? [good.l, good.w, good.h] : [item.L, item.W, item.H]).map(groupFormat).join(" × ");
            const coordinates = `(${[item.x, item.y, item.z].map(groupFormat).join(", ")})`;
            const missingWeight = good ? !(good.weight > 0) : !(weight > 0) || pallets > 0;
            const weightChanged = good && weight !== count * kgToGrams(good.weight) + pallets * kgToGrams(good.palletWeight || 0);
            const validationClass = missingWeight || weightChanged ? "validation-pending" : "validation-ok";
            const weightLabel = missingWeight ? t("results.weightMissingRow") : weightChanged ? t("results.weightRecalculate") : t("results.weightVerified", { kg: displayKg(weight) });
            const form = pallets ? t("results.palletCount", { n: pallets.toLocaleString() }) : t("results.looseCargo");
            const selected = selectedIndex === index;
            const active = selectedGoodId === item.refId;
            const locate = () => { onSelectGood(item.refId); onLocate(index); };
            return (
              <tr key={index} className={`detail-row${selected ? " row-selected" : active ? " row-active" : ""}`} data-idx={index}
                onClick={() => isMobile ? locate() : onSelectGood(item.refId)} onDoubleClick={isMobile ? undefined : locate}>
                <td className="cell-name">
                  <button type="button" className="detail-good" title={name}>
                    <span className="sku-dot" style={{ backgroundColor: colorForGood(item.refId) }} />
                    <span>{name}</span>
                  </button>
                </td>
                <td className="detail-spec" title={`${positions > 1 ? t("results.representativePosition") + " " : ""}${coordinates}`}>
                  <span>{dims}<span className="mobile-dimension-unit"> mm <span className={`load-tag${pallets ? " load-tag-pallet" : ""}`}>{form}</span></span></span>
                </td>
                {showCoords && <td className="detail-position"><span className="detail-coords" title={coordinates}>{coordinates}{item.sideTop ? t("results.sideTop") : ""}</span></td>}
                <td className="detail-quantity">{t("goods.boxCount", { n: count.toLocaleString() })}</td>
                <td className="detail-form"><span className={`load-tag${pallets ? " load-tag-pallet" : ""}`}>{form}</span></td>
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
          {unplaced.length ? (
            <>
              <tr className="detail-row-warn"><th colSpan={columnCount} scope="rowgroup">{t("results.unplacedList")}</th></tr>
              {unplaced.map((group, index) => (
                <tr key={index} className="detail-row detail-unplaced" onClick={() => onSelectGood(group.id)}>
                  <td className="cell-name"><button type="button" className="detail-good" title={group.name}>{group.name}</button></td>
                  <td className="detail-unplaced-reason text-[var(--danger)]">{group.reason}</td>
                  {showCoords && <td className="detail-position">—</td>}
                  <td className="detail-quantity">{t("goods.boxCount", { n: group.count.toLocaleString() })}</td>
                  <td className="detail-unplaced-empty" colSpan={columnCount - 3 - Number(showCoords)}>—</td>
                </tr>
              ))}
            </>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}
