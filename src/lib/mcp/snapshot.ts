import "server-only";

import type { WorkspaceSnapshot } from "@/lib/persistence";
import { isRecord } from "@/lib/server/workbenchRequest";
import { createGoods } from "@/lib/goods";
import { defaultContainer } from "@/lib/packing/job";
import { fleetOptionFromContainer } from "@/lib/fleetConfig";

export function emptyWorkspace(): WorkspaceSnapshot {
  return {
    v: 1, updatedAt: 0, unit: "mm", container: { ...defaultContainer },
    fleet: [fleetOptionFromContainer(defaultContainer)], inactiveFleet: [], fleetEnabled: false, fleetMaxTotal: null,
    goods: [], goodsSeq: 0, mode: "auto", manual: [], manualSeq: 0, planIdx: 0, activeContainer: 0,
    selectedGoodId: null, detailCollapsed: false, shade: true, hudCollapsed: false,
    result: null, lastAuto: null, calcState: "", resultSourceSignature: null,
  };
}

const nonnegative = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0;
const finite = (v: unknown) => typeof v === "number" && Number.isFinite(v);
const integer = (v: unknown) => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const text = (v: unknown) => typeof v === "string";
const bool = (v: unknown) => typeof v === "boolean";
const all = (value: Record<string, unknown>, keys: string[], check: (v: unknown) => boolean) => keys.every((key) => check(value[key]));
const dimensions = (v: unknown) => isRecord(v) && all(v, ["l", "w", "h", "maxLoad", "doorW", "doorH"], nonnegative);
const fleetOption = (v: unknown) => isRecord(v) && text(v.type) && (v.maxCount === null || integer(v.maxCount)) &&
  (v.cost === undefined || nonnegative(v.cost)) && (v.name === undefined || text(v.name)) && (v.dimensions === undefined || dimensions(v.dimensions));
const strings = (v: unknown) => Array.isArray(v) && v.every(text);
const goodFields = Object.entries(createGoods(1));

function packingResult(v: unknown) {
  if (v === null) return true;
  return isRecord(v) && dimensions(v.spec) && strings(v.warnings) &&
    (v.fleetPlan === undefined || (Array.isArray(v.fleetPlan) && v.fleetPlan.every((entry) => isRecord(entry) && text(entry.type) && integer(entry.count)))) &&
    Array.isArray(v.containers) && v.containers.every((row) => isRecord(row) && dimensions(row.spec) &&
      all(row, ["index", "usedWeight", "usedVol", "loadRate"], nonnegative) && strings(row.warnings) &&
      (row.weightBalance == null || (isRecord(row.weightBalance) && all(row.weightBalance, ["lengthRatio", "widthRatio", "innerWeight", "doorWeight", "leftWeight", "rightWeight"], finite) &&
        isRecord(row.weightBalance.cg) && all(row.weightBalance.cg, ["x", "y", "z"], finite))) && Array.isArray(row.items) &&
      row.items.every((item) => isRecord(item) && all(item, ["L", "W", "H", "weight", "count", "refId"], nonnegative) &&
        all(item, ["x", "y", "z"], finite) && text(item.name))) &&
    Array.isArray(v.unplaced) && v.unplaced.every((item) => isRecord(item) && all(item, ["weight", "count", "refId"], nonnegative) && text(item.name) && text(item.reason));
}

export function isWorkspaceSnapshot(v: unknown): v is WorkspaceSnapshot {
  if (!isRecord(v) || v.v !== 1 || !isRecord(v.container) || !Array.isArray(v.goods) || v.goods.length > 200) return false;
  const container = v.container;
  return (v.unit === "mm" || v.unit === "cm") && (v.mode === "auto" || v.mode === "manual") &&
    Object.entries(defaultContainer).every(([key, value]) => {
      const field = container[key];
      if ((key === "topGap" || key === "strictStackLayers") && field === undefined) return true;
      return typeof value === "number" ? nonnegative(field) : typeof field === typeof value;
    }) &&
    ["bottom", "inside", "door", "side"].includes(String(container.packOrder)) && ["auto", "custom"].includes(String(container.zoneOverlapMode)) &&
    (v.fleet === undefined || (Array.isArray(v.fleet) && v.fleet.every(fleetOption))) &&
    (v.inactiveFleet === undefined || (Array.isArray(v.inactiveFleet) && v.inactiveFleet.every(fleetOption))) &&
    (v.manualSource == null || fleetOption(v.manualSource)) && (v.fleetMaxTotal == null || integer(v.fleetMaxTotal)) &&
    (v.fleetEnabled === undefined || bool(v.fleetEnabled)) &&
    all(v, ["updatedAt", "goodsSeq", "manualSeq", "planIdx", "activeContainer"], integer) &&
    all(v, ["detailCollapsed", "shade", "hudCollapsed"], bool) && text(v.calcState) &&
    (v.selectedGoodId === null || integer(v.selectedGoodId)) && (v.resultSourceSignature == null || text(v.resultSourceSignature)) &&
    v.goods.every((good) => isRecord(good) && integer(good.id) && (good.qty === "" || integer(good.qty)) &&
      goodFields.every(([key, value]) => key === "qty" || value == null || (typeof value === "number" ? finite(good[key]) : typeof good[key] === typeof value))) &&
    new Set(v.goods.map((good) => good.id)).size === v.goods.length &&
    Array.isArray(v.manual) && v.manual.every((row) => isRecord(row) && all(row, ["key", "goodId"], integer) && all(row, ["x", "y", "z", "orient"], text)) &&
    packingResult(v.result) && packingResult(v.lastAuto);
}
