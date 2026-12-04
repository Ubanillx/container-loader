"use client";

/**
 * Excel 导出（原 btnXls，app.deobf.js:4398-4529）。
 * 三 sheet：明细 / 汇总 / 未装载；列名、列序、sheet 名、文件名逐字对照旧版。
 * 中文汇总独有「里端/门端/最重半柜/纵向重心偏移」四列（旧版仅中文提供，保留中文）。
 */
import * as XLSX from "xlsx";
import { formatKgText } from "@/lib/format";
import { translate } from "@/lib/i18n/useT";
import type { Lang, PackingResult, UnplacedItem } from "@/lib/packing/types";

interface UnplacedGroup {
  name: string;
  reason: string;
  count: number;
  weight: number;
}

/** 未装载聚合（原 Be，app.deobf.js:1825-1841） */
function aggregateUnplaced(unplaced: UnplacedItem[] | undefined): UnplacedGroup[] {
  const groups = new Map<string, UnplacedGroup>();
  for (const item of unplaced ?? []) {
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

export function exportExcel(lang: Lang, result: PackingResult): void {
  const t = (key: string, vars?: Record<string, string | number>) =>
    translate(lang, key, vars);
  const yes = t("common.yes");
  const no = t("common.no");
  const isEn = String(lang).toLowerCase().startsWith("en");
  const isJa = String(lang).toLowerCase().startsWith("ja");

  // ---- sheet 1: 明细 ----
  const detailRows: Record<string, unknown>[] = [];
  result.containers.forEach((container, containerIdx) => {
    const cntrLabel = t("results.xlsCntr", { index: containerIdx + 1 });
    for (const item of container.items) {
      const row: Record<string, unknown> = {};
      row[t("results.xlsColContainer")] = cntrLabel;
      row[t("results.colName")] = item.name;
      row[t("results.xlsColLength")] = item.L;
      row[t("results.xlsColWidth")] = item.W;
      row[t("results.xlsColHeight")] = item.H;
      row[t("results.colQty")] = item.count;
      row[t("results.xlsColWeight")] = +(item.weight / 1000 / item.count).toFixed(3);
      row["X"] = +item.x.toFixed(0);
      row["Y"] = +item.y.toFixed(0);
      row["Z"] = +item.z.toFixed(0);
      row[t("results.xlsColOrientation")] = item.L + "×" + item.W + "×" + item.H;
      row[t("results.colGroup")] = item.group;
      row[t("results.colPallet")] = item.isPallet ? yes : no;
      row[t("results.xlsColStackable")] = item.stackable === false ? no : yes;
      row[t("results.xlsColRotatable")] = item.allowRotate === false ? no : yes;
      if (item.sideTop !== undefined) {
        row[t("results.xlsColSideTop")] = item.sideTop ? yes : no;
      }
      detailRows.push(row);
    }
  });

  // ---- sheet 2: 汇总 ----
  const summaryRows = result.containers.map((container, containerIdx) => {
    const cntrLabel = t("results.xlsCntr", { index: containerIdx + 1 });
    const spec = container.spec ?? result.spec;
    const balance = container.weightBalance;
    const status = container.warnings.length
      ? t("results.xlsStatusReview")
      : t("results.xlsStatusNormal");
    const common = {
      units: container.items.length,
      weightKg: +formatKgText(container.usedWeight),
      remainingKg: +formatKgText(Math.max(0, spec.maxLoad - container.usedWeight)),
      volumeM3: +(container.usedVol / 1000000000).toFixed(3),
      loadRate: (container.loadRate * 100).toFixed(1) + "%",
    };
    if (isEn || isJa) {
      return {
        [t("results.xlsColContainer")]: cntrLabel,
        [t("results.xlsSumType")]: result.spec.name,
        [t("results.xlsSumDims")]:
          result.spec.l + "×" + result.spec.w + "×" + result.spec.h,
        [t("results.xlsSumUnits")]: common.units,
        [t("results.xlsSumWeight")]: common.weightKg,
        [t("results.xlsSumRemaining")]: common.remainingKg,
        [t("results.xlsSumVolume")]: common.volumeM3,
        [t("results.xlsSumLoadRate")]: common.loadRate,
        [t("results.xlsSumStatus")]: status,
      };
    }
    return {
      [t("results.xlsColContainer")]: cntrLabel,
      [t("results.xlsSumType")]: result.spec.name,
      [t("results.xlsSumDims")]: result.spec.l + "×" + result.spec.w + "×" + result.spec.h,
      [t("results.xlsSumUnits")]: common.units,
      [t("results.xlsSumWeight")]: common.weightKg,
      [t("results.xlsSumRemaining")]: common.remainingKg,
      [t("results.xlsSumVolume")]: common.volumeM3,
      [t("results.xlsSumLoadRate")]: common.loadRate,
      "里端半柜kg": balance ? +formatKgText(balance.innerWeight) : "-",
      "门端半柜kg": balance ? +formatKgText(balance.doorWeight) : "-",
      "最重半柜": balance ? (balance.lengthRatio * 100).toFixed(1) + "%" : "-",
      "纵向重心偏移mm": balance ? Math.round(balance.cg.x - spec.l / 2) : "-",
      [t("results.xlsSumStatus")]: status,
    };
  });

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet(detailRows),
    t("results.xlsSheetDetail")
  );
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet(summaryRows),
    t("results.xlsSheetSummary")
  );

  // ---- sheet 3: 未装载（仅当有未装载项） ----
  const unplacedRows = aggregateUnplaced(result.unplaced).map((group) => ({
    [t("results.colName")]: group.name,
    [t("results.colQty")]: group.count,
    [t("results.xlsUnplacedWeight")]: +formatKgText(group.weight, 3),
    [t("results.xlsUnplacedReason")]: group.reason,
  }));
  if (unplacedRows.length) {
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.json_to_sheet(unplacedRows),
      t("results.xlsSheetUnplaced")
    );
  }

  XLSX.writeFile(workbook, t("results.xlsFile"));
}
