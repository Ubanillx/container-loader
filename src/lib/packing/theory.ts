/**
 * 理论容量。基线公式来自 app.deobf.js 的 Mt，混层候选与装箱引擎共用。
 *
 * 副作用：托盘分支会像旧版一样回写传入 good 的 palletResolvedLayers / perPallet。
 * 调用方若传 store 内对象，需自行先拷贝（旧版也是直接改 d 中的对象）。
 */
import type { ContainerSpec, Goods, PackedItem, TheoryCapacityPalletResult, TheoryCapacityResult } from "./types";
import { applyHandlingMarks, effectiveOrientationCodes, orientations, resolveOrientationLock, selectedSideTopDims } from "./orientation";
import { makeWedgePallet, palletLayoutForGood, syncPalletQuantity, wedgePalletPlan } from "./pallet";
import { checkPackingTime, sideTopDims } from "./validate";
import { fitCount, toCount, toGrams, toMm, usableHeight } from "./units";
import { canEnter, fitsStraight } from "./tiltLoading";
import { interiorPreview } from "./interiorPreview";
import { isWedgeGood, validWedgeHeight } from "./wedge";
import { canLoadLayerPlan, floorPlan, layerCombinationPlans, unitWeightLimit } from "./layerPlans";
import { canLoadUniformCapacity, recommendedWedgeCapacity, tiltGridCapacity } from "./engine";

export type TheoryContainerSpec = Pick<ContainerSpec, "l" | "w" | "h" | "doorW" | "doorH"> & Partial<ContainerSpec>;

export function theoryCapacity(
  container: TheoryContainerSpec,
  gap: number,
  good: Goods,
  hasZones = false,
): TheoryCapacityResult | null {
  const contL = +container.l;
  const contW = +container.w;
  const contH = usableHeight(container);
  const doorW = +container.doorW || contW;
  const doorH = +container.doorH || +container.h;
  const gapL = +gap || 0;
  const gapW = +gap || 0;
  if (!(contL > 0) || !(contW > 0) || !(contH > 0)) return null;
  if (!validWedgeHeight(good)) return null;
  const maxLoad = container.maxLoad ?? Number.MAX_VALUE;
  const spec = { ...container, name: container.name ?? "theory", doorW, doorH, maxLoad };

  if (good.isPallet) {
    const boxL = +good.l;
    const boxW = +good.w;
    const boxH = +good.h;
    const palletL = +good.palletL;
    const palletW = +good.palletW;
    const palletH = Math.max(1, +good.palletH || 150);
    if (!(boxL > 0) || !(boxW > 0) || !(boxH > 0) || !(palletL > 0) || !(palletW > 0)) return null;
    const wedge = isWedgeGood(good);
    const wedgePlan = wedge ? wedgePalletPlan(good, container) : null;
    if (wedge && !wedgePlan) return null;
    if (syncPalletQuantity(good, container) <= 0) return null;
    const layout = wedgePlan?.layout ?? palletLayoutForGood(good);
    const perLayerFallback =
      Math.max(1, Math.floor(palletL / boxL)) * Math.max(1, Math.floor(palletW / boxW));
    const perLayer0 = wedgePlan?.perLayer ?? (layout && layout.n > 0 ? layout.n : perLayerFallback);
    let boxLayers = wedgePlan?.layers ?? (good.palletResolvedLayers || 0);
    if (!(boxLayers > 0)) return null;
    let perPallet = Math.max(1, toCount(good.perPallet) || perLayer0 * boxLayers);
    if (container.maxLoad !== undefined && container.maxLoad > 0) {
      const tare = toGrams(good.palletWeight);
      const boxWeight = toGrams(good.weight);
      if (tare > container.maxLoad + 0.01) return null;
      if (boxWeight > 0) {
        const maxBoxesByLoad = Math.floor((container.maxLoad - tare + 0.01) / boxWeight);
        if (maxBoxesByLoad < 1) return null;
        if (perPallet > maxBoxesByLoad) {
          perPallet = maxBoxesByLoad;
          boxLayers = Math.min(boxLayers, Math.ceil(perPallet / perLayer0));
        }
      }
    }
    good.palletResolvedLayers = boxLayers;
    const goodsStackH = wedgePlan ? makeWedgePallet(good, wedgePlan, perPallet, palletL, palletW, palletH).height : boxLayers * boxH;
    good.perPallet = perPallet;
    const palletHmm = palletH + goodsStackH;
    if (palletHmm > contH + 0.01) return null;
    const usedL = Math.max(palletL, (layout && layout.usedL) || palletL);
    const usedW = Math.max(palletW, (layout && layout.usedW) || palletW);
    const face = good.palletFace === "long" || good.palletFace === "short" ? good.palletFace : "";
    const shortSide = Math.min(usedL, usedW);
    const longSide = Math.max(usedL, usedW);
    const faces: [number, number][] = (
      face
        ? face === "long"
          ? [[shortSide, longSide]]
          : [[longSide, shortSide]]
        : good.allowRotate
          ? [
              [usedL, usedW],
              [usedW, usedL],
            ]
          : [[usedL, usedW]]
    ).filter((d) => d[1] <= doorW + 0.01 && palletHmm <= doorH + 0.01) as [number, number][];
    if (!faces.length) return null;
    let perLayer = 0;
    const minPalletSide = Math.min(palletL, palletW);
    const maxRows = minPalletSide > 0 ? Math.max(1, Math.floor(contW / minPalletSide)) : 0;
    if (maxRows > 4096) return null;
    for (let rowsA = 0; rowsA <= maxRows; rowsA++) {
      checkPackingTime();
      for (let rowsB = 0; rowsB <= maxRows - rowsA; rowsB++) {
        for (const [aL, aW] of faces) {
          for (const [bL, bW] of faces) {
            const rows = rowsA + rowsB;
            if (rowsA * aW + rowsB * bW + Math.max(0, rows - 1) * gapW > contW - 2 * gapW + 1e-6) continue;
            const countA = rowsA * fitCount(contL, aL, gapL);
            const countB = rowsB * fitCount(contL, bL, gapL);
            if (countA + countB > perLayer) perLayer = countA + countB;
          }
        }
      }
    }
    if (perLayer <= 0) {
      for (const [aL, aW] of faces) {
        const count = fitCount(contL, aL, gapL) * fitCount(contW, aW, gapW);
        if (count > perLayer) perLayer = count;
      }
    }
    if (perLayer <= 0) return null;
    if (wedgePlan && container.maxLoad !== undefined) {
      const tare = toGrams(good.palletWeight);
      const weight = toGrams(good.weight);
      const full = perPallet * weight + tare;
      const fullPallets = Math.min(perLayer, full > 0 ? Math.floor(container.maxLoad / full) : perLayer);
      const remainder = fullPallets < perLayer && weight > 0 ? Math.max(0, Math.floor((container.maxLoad - fullPallets * full - tare) / weight)) : 0;
      return { unit: "托", total: fullPallets + Number(remainder > 0), perLayer, layers: 1,
        boxEquiv: fullPallets * perPallet + remainder, palletHmm, boxLayers, perLayer0 };
    }
    let palletLayers = Math.max(1, Math.floor(contH / palletHmm));
    if (wedgePlan || good.doNotStack || good.stackable === false) palletLayers = 1;
    if ((+good.maxLayers || 0) >= 1) {
      palletLayers = Math.min(palletLayers, Math.floor(+good.maxLayers));
    }
    const fullPalletWeight = toGrams(good.weight) * perPallet + toGrams(good.palletWeight);
    if (good.maxTopWeight > 0 && fullPalletWeight > 0) {
      palletLayers = Math.min(palletLayers, 1 + Math.floor(toGrams(good.maxTopWeight) / fullPalletWeight));
    }
    const result: TheoryCapacityPalletResult = {
      unit: "托",
      total: perLayer * palletLayers,
      perLayer,
      layers: palletLayers,
      boxEquiv: perLayer * palletLayers * perPallet,
      palletHmm,
      boxLayers,
      perLayer0,
    };
    return result;
  }

  if (isWedgeGood(good)) {
    const choice = recommendedWedgeCapacity(spec, gapL, good);
    if (!choice) return null;
    return { unit: "箱", total: choice.total, perLayer: choice.perLayer, layers: choice.layers,
      ...(choice.layerCounts && { layerCounts: choice.layerCounts }), ...(!choice.loadable && { loadable: false }) };
  }

  const preview = interiorPreview(spec, gapL, good);
  if (preview) return { unit: "箱", total: preview.total, perLayer: preview.total, layers: 1, loadable: false, interiorOnly: true };

  const boxL = toMm(good.l);
  const boxW = toMm(good.w);
  const boxH = toMm(good.h);
  good = applyHandlingMarks({ ...good });
  const codes = good.allowedOrientations?.length ? effectiveOrientationCodes(good) : undefined;
  const locked = resolveOrientationLock(good, container, gap);
  const candidates = orientations({
    L: boxL,
    W: boxW,
    H: boxH,
    allowRotate: !!good.allowRotate,
    allowSide: !!good.allowSide,
    allowSideW: good.allowSideW,
    allowStandL: good.allowStandL,
    thisWayUp: good.thisWayUp,
    noSideLay: good.noSideLay,
    noStand: good.noStand,
    doNotRoll: good.doNotRoll,
    lockedOrientation: locked,
    allowSideTop: !good.doNotRoll && !!good.sideTopOnly,
  }, codes)
    .filter((o) => canEnter(spec, ...o));
  const perRow = (total: number, unit: number) =>
    total + 1e-9 >= unit ? Math.max(0, Math.floor((total + gapL + 1e-9) / (unit + gapL))) : 0;
  const stackLayers = (height: number) => {
    let layers = fitCount(contH, height, 0);
    if ((+good.maxLayers || 0) >= 1) layers = Math.min(layers, Math.floor(+good.maxLayers));
    if (good.doNotStack || good.stackable === false) layers = Math.min(layers, 1);
    if (good.maxTopWeight > 0 && good.weight > 0) {
      layers = Math.min(layers, 1 + Math.floor(good.maxTopWeight / good.weight));
    }
    return layers;
  };
  const sideTopOptions = !good.doNotRoll && good.sideTopOnly
    ? codes ? selectedSideTopDims(boxL, boxW, boxH, codes) : sideTopDims(boxL, boxW, boxH)
    : [];
  const sideTopSet = new Set(sideTopOptions.map((d) => d.join("|")));
  const isSideTop = (l: number, w: number, h: number) => sideTopSet.has(l + "|" + w + "|" + h);
  const empty = { n: 0, per: 0 };
  interface RegionResult {
    n: number;
    per: number;
  }
  const fillRegion = (
    availL: number,
    availW: number,
    availH: number,
    baseLayers: number,
    depth: number,
    countTop: boolean
  ): RegionResult => {
    if (depth > 3 || !(availL > 0) || !(availW > 0) || !(availH > 0)) return empty;
    let maxLayers = Infinity;
    if (good.doNotStack || good.stackable === false) maxLayers = baseLayers >= 1 ? 0 : 1;
    if ((+good.maxLayers || 0) >= 1) maxLayers = Math.min(maxLayers, Math.floor(+good.maxLayers) - baseLayers);
    if (good.maxTopWeight > 0 && good.weight > 0) {
      maxLayers = Math.min(maxLayers, 1 + Math.floor(good.maxTopWeight / good.weight) - baseLayers);
    }
    if (!(maxLayers >= 1)) return empty;
    interface RegionChoice {
      nx: number;
      ny: number;
      nz: number;
      n: number;
      rL: number;
      rW: number;
      rH: number;
      top: boolean;
    }
    let choice: RegionChoice | null = null;
    for (const top of [false, true]) {
      if (choice) break;
      for (const [oL, oW, oH] of candidates) {
        if (isSideTop(oL, oW, oH) !== top) continue;
        const nx = perRow(availL, oL);
        const ny = perRow(availW, oW);
        const nz = Math.min(Math.floor((availH + 1e-9) / oH), maxLayers, top ? 1 : Infinity);
        const count = nx * ny * nz;
        if (count > (choice ? choice.n : 0)) {
          choice = { nx, ny, nz, n: count, rL: oL, rW: oW, rH: oH, top };
        }
      }
    }
    if (!choice) return empty;
    const chosen: RegionChoice = choice;
    const usedL = chosen.nx * (chosen.rL + gapL);
    const usedW = chosen.ny * (chosen.rW + gapW);
    const usedH = chosen.nz * chosen.rH;
    const restL = fillRegion(availL - usedL, availW, availH, baseLayers, depth + 1, countTop);
    const restW = fillRegion(usedL - gapL, availW - usedW, availH, baseLayers, depth + 1, countTop);
    const topRest = chosen.top
      ? empty
      : fillRegion(usedL - gapL, usedW - gapW, availH - usedH, baseLayers + chosen.nz, depth + 1, false);
    return {
      n: chosen.n + restL.n + restW.n + topRest.n,
      per: (countTop ? chosen.nx * chosen.ny : 0) + restL.per + restW.per + topRest.per,
    };
  };
  interface BoxChoice {
    per: number;
    uH: number;
    layers: number;
    total: number;
  }
  let best: BoxChoice | null = null;
  for (const [oL, oW, oH] of candidates) {
    if (oH > contH + 0.01) continue;
    const perLayerBase = fitCount(contL, oL, gapL) * fitCount(contW, oW, gapW);
    const sideTop = isSideTop(oL, oW, oH);
    const layers = sideTop ? Math.min(stackLayers(oH), 1) : stackLayers(oH);
    const mainCount = perLayerBase * layers;
    if (mainCount <= 0) continue;
    const usedL = gapL + fitCount(contL, oL, gapL) * (oL + gapL);
    const usedW = gapW + fitCount(contW, oW, gapW) * (oW + gapW);
    const usedH = layers * oH;
    const restL = fillRegion(contL - gapL - usedL, contW - 2 * gapW, contH, 0, 1, true);
    const restW = fillRegion(usedL - 2 * gapL, contW - gapW - usedW, contH, 0, 1, true);
    const topRest = sideTop
      ? empty
      : fillRegion(usedL - 2 * gapL, usedW - 2 * gapW, contH - usedH, layers, 1, false);
    const total = mainCount + restL.n + restW.n + topRest.n;
    if (total > (best ? (best as BoxChoice).total : 0)) {
      best = { per: perLayerBase + restL.per + restW.per, uH: oH, layers, total };
    }
  }
  if (!sideTopSet.size && candidates.length > 1 && candidates.every((pose) => pose[2] === candidates[0][2])) {
    const floor = floorPlan(spec, gapL, candidates, false);
    const layers = stackLayers(floor.height);
    const total = floor.total * layers;
    if (total > (best?.total ?? 0)) best = { total, layers, per: floor.total, uH: floor.height };
  }
  const weight = toGrams(good.weight);
  const loadLimit = unitWeightLimit(weight, maxLoad);
  if (loadLimit === 0) return null;
  const sample: PackedItem = {
    refId: good.id, name: good.name, L: boxL, W: boxW, H: boxH,
    x: 0, y: 0, z: 0, count: 1, weight,
    priority: good.priority, group: good.group, isPallet: false,
    allowedOrientations: candidates,
    stackable: !good.doNotStack && good.stackable !== false,
    baseStackable: !good.doNotStack && good.stackable !== false,
    maxLayers: good.maxLayers, maxTopWeight: toGrams(good.maxTopWeight), sideTopDims: sideTopOptions,
  };
  if (best && candidates.every(([, w, h]) => h * 2 > contH + 0.01 && !fitsStraight(spec, w, h))) {
    const total = tiltGridCapacity(spec, gapL, sample);
    best = { ...best, total, per: total };
  }
  const plans = hasZones || (best?.total ?? 0) >= loadLimit ? [] : layerCombinationPlans(sample, spec, gapL, candidates);
  const largest = plans[0];
  if (largest && largest.total > (best?.total ?? 0)) {
    const recommended = plans.find((plan) => canLoadLayerPlan(plan, spec, gapL, sample, candidates));
    const mixed = recommended ?? largest;
    return { unit: "箱", total: mixed.total, perLayer: mixed.perLayer, layers: mixed.layers,
      layerCounts: mixed.layerCounts, loadable: Boolean(recommended) };
  }
  if (!best) return null;
  const boxBest = best as BoxChoice;
  const total = Math.min(boxBest.total, loadLimit);
  const loadable = canLoadUniformCapacity(spec, gapL, sample, total);
  return {
    unit: "箱",
    total,
    perLayer: boxBest.per,
    layers: boxBest.layers,
    ...(!loadable && { loadable: false }),
  };
}
