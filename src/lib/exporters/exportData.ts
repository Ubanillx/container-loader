import { deriveResultMetrics } from "@/components/results/resultMetrics";
import { translate } from "@/lib/i18n/translate";
import { classifyUnplacedReason } from "@/lib/packing/unplacedReason";
import { containerGuide, type ContainerGuide } from "@/lib/packing/loadingGuide";
import { AUTO_QUANTITY_NOTICE } from "@/lib/packing/constants";
import { localizePackingWarning } from "@/lib/i18n/packingWarnings";
import type { Goods, Lang, PackingResult, UnplacedReasonCode } from "@/lib/packing/types";
import { isWedgeShape, itemVolume, wedgeDimensions } from "@/lib/packing/wedge";
import { cartonNumbers, sheetMembership, slipSheetLayout } from "@/lib/packing/slipSheets";

const kgFormatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });

export function roundKg(grams: number): number {
  return Number((grams / 1000).toFixed(3));
}

export function formatKgPrecise(grams: number): string {
  return kgFormatter.format(roundKg(grams));
}

interface UnplacedGroup {
  name: string;
  code: UnplacedReasonCode;
  count: number;
  grams: number;
  reason: string;
}

export function buildExportModel(lang: Lang, result: PackingResult, goods?: Goods[], guides?: ContainerGuide[]) {
  const t = (key: string, vars?: Record<string, string | number>) => translate(lang, `results.${key}`, vars);
  const goodsById = new Map(goods?.map((good) => [good.id, good]));
  const localWarning = (message: string) => localizePackingWarning(lang, message);
  const warnings = (result.warnings ?? []).filter((message) => message !== AUTO_QUANTITY_NOTICE)
    .map((message) => ({ scope: t("exportFleetScope"), message: localWarning(message) }));

  const includeKg = (grams: number | undefined) => grams === undefined ? null : roundKg(grams);
  const containers = result.containers.map((container, index) => {
    const containerNo = index + 1;
    const spec = container.spec ?? result.spec;
    const balance = container.weightBalance;
    const containerWarnings = (container.warnings ?? []).map(localWarning);
    const guide = guides?.[index] ?? containerGuide(container, index, goods, result.wonOrder);
    if (guide.blocked) containerWarnings.push(t("guide.accessWarning"));
    for (const message of containerWarnings) {
      warnings.push({ scope: t("containerNumber", { n: containerNo }), message });
    }
    return {
      containerNo,
      type: spec.name,
      dimsText: `${spec.l}×${spec.w}×${spec.h}`,
      boxCount: container.items.reduce((sum, item) => sum + item.count, 0),
      unitCount: container.items.length,
      usedWeightKg: roundKg(container.usedWeight),
      maxLoadKg: roundKg(spec.maxLoad),
      remainingKg: roundKg(Math.max(0, spec.maxLoad - container.usedWeight)),
      usedVolM3: Number((container.usedVol / 1e9).toFixed(3)),
      loadRate: container.loadRate,
      innerWeightKg: includeKg(balance?.innerWeight),
      doorWeightKg: includeKg(balance?.doorWeight),
      leftWeightKg: includeKg(balance?.leftWeight),
      rightWeightKg: includeKg(balance?.rightWeight),
      lengthRatio: balance?.lengthRatio ?? null,
      cgOffsetXmm: balance ? Math.round(balance.cg.x - spec.l / 2) : null,
      cgOffsetYmm: balance ? Math.round(balance.cg.y - spec.w / 2) : null,
      warnings: [...containerWarnings],
      needsReview: containerWarnings.length > 0,
      status: t(containerWarnings.length ? "xlsStatusReview" : "xlsStatusNormal"),
    };
  });

  const slipSheets = result.containers.flatMap((container, index) => (container.slipSheets ?? []).map((sheet) => {
    const layout = slipSheetLayout(container, sheet);
    const { group, blank } = layout;
    return {
      containerNo: index + 1, ...sheet, ...layout,
      cartonNumbers: cartonNumbers(sheet.itemIndices),
      groupDims: [group.L, group.W, group.H].join("×"), blankDims: [blank.L, blank.W].join("×"),
      edges: sheet.sides.map((side) => translate(lang, `sheet.side.${side}`)).join(" · "),
    };
  }));

  const details = result.containers.flatMap((container, index) => {
    const { containerNo, type } = containers[index];
    const owners = sheetMembership(container.slipSheets);
    return container.items.map((item, itemIndex) => {
      const sheet = owners.get(itemIndex);
      const good = goodsById.get(item.refId);
      const shape = item.shape ?? item.wedgePallet?.shape;
      const original = isWedgeShape(shape) ? wedgeDimensions(item) : undefined;
      const wedge = original ? { dimensions: original, volumeM3: itemVolume(item) / 1e9,
        label: translate(lang, `goods.shape.${shape}`), flipped: item.wedgeFlip ? translate(lang, "goods.wedgeFlip") : null } : undefined;
      const originalSpec = wedge && t("exportOriginalCarton", { dims: wedge.dimensions.join("×") });
      const form = sheet ? translate(lang, "sheet.number", { id: sheet.id }) : t(item.isPallet ? "colPallet" : "exportLoose");
      const loadForm = wedge ? [wedge.label, originalSpec, wedge.flipped,
        (item.isPallet || sheet) && form].filter(Boolean).join(" · ") : form;
      const boxWeightKg = good && good.weight > 0
        ? good.weight
        : !item.isPallet && item.count > 0 ? roundKg(item.weight / item.count) : null;
      return {
        containerNo,
        containerType: type,
        name: item.name,
        L: item.L,
        W: item.W,
        H: item.H,
        boxCount: item.count,
        boxWeightKg,
        rowWeightKg: roundKg(item.weight),
        palletTareKg: item.isPallet && good && good.palletWeight > 0 ? good.palletWeight : null,
        x: wedge ? item.x : Math.round(item.x),
        y: wedge ? item.y : Math.round(item.y),
        z: wedge ? item.z : Math.round(item.z),
        isPallet: Boolean(item.isPallet),
        group: item.group ?? "",
        stackable: item.stackable !== false,
        allowRotate: item.allowRotate !== false,
        sideTop: Boolean(item.sideTop),
        loadForm,
        ...(slipSheets.length ? { itemIndex } : {}),
        ...(sheet ? { slipSheetId: sheet.id } : {}),
        ...(wedge ? { wedge } : {}),
      };
    });
  });

  const groups = new Map<string, UnplacedGroup>();
  for (const item of result.unplaced ?? []) {
    const code = classifyUnplacedReason(item);
    const reason = item.reason || t("unplacedNoReason");
    const key = JSON.stringify([item.refId || item.name, code, reason]);
    const group = groups.get(key) ?? { name: item.name, code, count: 0, grams: 0, reason };
    group.count += Number(item.count) || 1;
    group.grams += Number(item.weight) || 0;
    groups.set(key, group);
  }
  const unplaced = Array.from(groups.values(), ({ name, code, count, grams, reason }) => ({
    name, code, reasonCode: code, codeLabel: t(`unplacedCode.${code}`), count, weightKg: roundKg(grams), reason,
  }));

  let weightNotice: string | null = null;
  if (goods) {
    const { missingCount, resultWeightOutdated } = deriveResultMetrics(result, goods);
    if (missingCount || resultWeightOutdated) {
      const reason = missingCount && resultWeightOutdated ? "exportWeightBoth"
        : missingCount ? "exportWeightMissing" : "exportWeightOutdated";
      weightNotice = t(reason, { n: missingCount });
      warnings.push({ scope: t("exportFleetScope"), message: weightNotice });
    }
  }

  // Add the original grams before converting, so fleet totals keep gram precision.
  const sum = result.containers.reduce((totals, container, index) => {
    const maxLoad = (container.spec ?? result.spec).maxLoad;
    totals.boxCount += containers[index].boxCount;
    totals.unitCount += containers[index].unitCount;
    totals.usedGrams += container.usedWeight;
    totals.maxGrams += maxLoad;
    totals.remainingGrams += Math.max(0, maxLoad - container.usedWeight);
    totals.usedVolume += container.usedVol;
    totals.loadRate += container.loadRate;
    return totals;
  }, { boxCount: 0, unitCount: 0, usedGrams: 0, maxGrams: 0, remainingGrams: 0, usedVolume: 0, loadRate: 0 });

  return {
    containers,
    details,
    slipSheets,
    unplaced,
    warnings,
    weightNotice,
    totals: {
      containerCount: containers.length,
      boxCount: sum.boxCount,
      unitCount: sum.unitCount,
      usedWeightKg: roundKg(sum.usedGrams),
      maxLoadKg: roundKg(sum.maxGrams),
      remainingKg: roundKg(sum.remainingGrams),
      usedVolM3: Number((sum.usedVolume / 1e9).toFixed(3)),
      loadRate: containers.length ? sum.loadRate / containers.length : 0,
      unplacedCount: unplaced.reduce((count, group) => count + group.count, 0),
      // The fleet is only normal when no container was flagged and no warning was raised.
      needsReview: warnings.length > 0 || containers.some((container) => container.needsReview),
    },
  };
}
