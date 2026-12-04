"use client";

import type { ReactNode } from "react";
import { formatKgText } from "@/lib/format";
import { useT } from "@/lib/i18n/useT";
import type { ContainerResult, PackingResult } from "@/lib/packing/types";

export interface UnplacedGroup {
  name: string;
  reason: string;
  count: number;
  weight: number;
}

/** 未装载聚合（原 Be，app.deobf.js:1825-1841）：按 refId|reason 分组累计 */
export function aggregateUnplaced(result: PackingResult): UnplacedGroup[] {
  const groups = new Map<string, UnplacedGroup>();
  for (const item of result.unplaced ?? []) {
    const key = (item.refId || item.name) + "|" + item.reason;
    let group = groups.get(key);
    if (!group) {
      group = { name: item.name, reason: item.reason, count: 0, weight: 0 };
      groups.set(key, group);
    }
    group.count += Number(item.count) || 1;
    group.weight += Number(item.weight) || 0;
  }
  return [...groups.values()];
}

/**
 * 货物明细表（原 He，app.deobf.js:1947-1978）。
 * 列：名称 / 规格(尺寸·坐标·侧放) / 数量 / 分组 / 托盘——无重量列；
 * 首行重量分布；数量不足时追加未装载清单。
 */
export function DetailTable({
  result,
  container,
  activeContainer,
  selection,
  collapsed,
  onActivateRow,
  onActivateRowDouble,
}: {
  result: PackingResult;
  container: ContainerResult | undefined;
  activeContainer: number;
  selection: { containerIdx: number; itemIdx: number } | null;
  collapsed: boolean;
  /** 移动端单击：定位（桌面端不响应） */
  onActivateRow: (itemIdx: number) => void;
  /** 桌面端双击：定位 */
  onActivateRowDouble: (itemIdx: number) => void;
}) {
  const { t } = useT();
  const unplacedGroups = aggregateUnplaced(result);
  const items = container?.items ?? [];
  const weightBalance = container?.weightBalance ?? null;
  const containerSpecL = container?.spec?.l ?? result.spec.l;

  let weightRow: ReactNode = null;
  if (container && weightBalance) {
    const cgOffset = Math.round(weightBalance.cg.x - containerSpecL / 2);
    const cgText =
      cgOffset === 0
        ? t("results.weightCgCentered")
        : `${Math.abs(cgOffset)}${cgOffset < 0 ? t("results.weightCgInside") : t("results.weightCgDoor")}`;
    const imbalanced =
      weightBalance.lengthRatio > 0.600001 || weightBalance.widthRatio > 0.600001;
    weightRow = (
      <tr className={`detail-row${imbalanced ? " bg-rose-50" : ""}`}>
        <td className="cell-name">{t("results.weightDistTitle")}</td>
        <td colSpan={4}>
          {t("results.weightSummary", {
            inner: formatKgText(weightBalance.innerWeight),
            door: formatKgText(weightBalance.doorWeight),
            pct: (weightBalance.lengthRatio * 100).toFixed(1),
            left: formatKgText(weightBalance.leftWeight),
            right: formatKgText(weightBalance.rightWeight),
            cg: cgText,
          })}
        </td>
      </tr>
    );
  }

  return (
    <div id="detailTableWrap" className={`table-wrap${collapsed ? " hidden" : ""}`}>
      <table id="detailTable" className="w-full border-collapse">
        <thead className="detail-thead">
          <tr>
            <th>{t("results.colName")}</th>
            <th>{t("results.colSpec")}</th>
            <th>{t("results.colQty")}</th>
            <th>{t("results.colGroup")}</th>
            <th>{t("results.colPallet")}</th>
          </tr>
        </thead>
        <tbody>
          {weightRow}
          {items.map((item, idx) => {
            const selected =
              selection !== null &&
              selection.containerIdx === activeContainer &&
              selection.itemIdx === idx;
            const spec = `${item.L}×${item.W}×${item.H} · (${item.x.toFixed(0)},${item.y.toFixed(0)},${item.z.toFixed(0)})${item.sideTop ? t("results.sideTop") : ""}`;
            return (
              <tr
                key={idx}
                className={`detail-row${selected ? " row-selected" : ""}`}
                data-idx={idx}
                onClick={() => onActivateRow(idx)}
                onDoubleClick={() => onActivateRowDouble(idx)}
              >
                <td className="cell-name">{item.name}</td>
                <td>{spec}</td>
                <td>{item.count}</td>
                <td>{item.group || "-"}</td>
                <td>{item.isPallet ? t("common.yes") : t("common.no")}</td>
              </tr>
            );
          })}
          {unplacedGroups.length ? (
            <>
              <tr className="detail-row bg-rose-50">
                <td colSpan={5} className="font-semibold text-rose-700">
                  {t("results.unplacedList")}
                </td>
              </tr>
              {unplacedGroups.map((group, idx) => (
                <tr key={`unplaced-${idx}`} className="detail-row">
                  <td className="cell-name">{group.name}</td>
                  <td className="text-rose-600">{group.reason}</td>
                  <td>{group.count}</td>
                  <td>-</td>
                  <td>-</td>
                </tr>
              ))}
            </>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}
