import type { WorkspaceSnapshot } from "@/lib/persistence";
import { createGoods } from "@/lib/goods";
import { defaultContainer } from "@/lib/packing/job";
import { fleetOptionFromContainer } from "@/lib/fleetConfig";
import { ORIENTATION_CODES } from "@/lib/packing/orientation";
import type { ManualBox, OrderComparisonRow, PackedItem, PlanOption } from "@/lib/packing/types";
import { sameSheetSettings, validSheetSettings, validateSlipSheets } from "@/lib/packing/slipSheets";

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
const isRecord = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const finite = (v: unknown) => typeof v === "number" && Number.isFinite(v);
const integer = (v: unknown) => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const text = (v: unknown) => typeof v === "string";
const bool = (v: unknown) => typeof v === "boolean";
const positiveInteger = (v: unknown) => integer(v) && Number(v) > 0;
const orientation = (v: unknown) => ORIENTATION_CODES.some((code) => code === v);
const packOrder = (v: unknown) => v === "bottom" || v === "inside" || v === "door" || v === "side";
const optional = (v: unknown, check: (value: unknown) => boolean) => v === undefined || check(v);
const orientationList = (v: unknown) => Array.isArray(v) && v.length > 0 && v.length <= ORIENTATION_CODES.length &&
  v.every(orientation) && new Set(v).size === v.length;
const all = (value: Record<string, unknown>, keys: string[], check: (v: unknown) => boolean) => keys.every((key) => check(value[key]));

export function isOrderComparisonRow(row: unknown): row is OrderComparisonRow {
  return isRecord(row) && packOrder(row.order) && all(row, ["containers", "unplaced"], integer) && nonnegative(row.loadRate) && optional(row.loadable, bool);
}

export function isPlanOption(plan: unknown): plan is PlanOption {
  return isRecord(plan) && text(plan.desc) && integer(plan.total) && nonnegative(plan.loadRate) &&
    optional(plan.loadable, bool) && optional(plan.orderLoadable, bool) && optional(plan.recommended, bool) && optional(plan.liftCount, integer);
}
const dimensions = (v: unknown) => isRecord(v) && all(v, ["l", "w", "h", "maxLoad", "doorW", "doorH"], nonnegative);
const fleetOption = (v: unknown) => isRecord(v) && text(v.type) && (v.maxCount === null || integer(v.maxCount)) &&
  (v.cost === undefined || nonnegative(v.cost)) && (v.name === undefined || text(v.name)) && (v.dimensions === undefined || dimensions(v.dimensions));
const strings = (v: unknown) => Array.isArray(v) && v.every(text);
const goodFields = Object.entries(createGoods(1));
const wedgeFlags = ["wedgeFlip", "wedgeSlopeReversed", "wedgeHeightReversed"];

export function reconcileSnapshotSequences(snapshot: WorkspaceSnapshot): WorkspaceSnapshot {
  return { ...snapshot, goodsSeq: Math.max(snapshot.goodsSeq, ...snapshot.goods.map(({ id }) => id), 0),
    manualSeq: Math.max(snapshot.manualSeq, ...snapshot.manual.map(({ key }) => key), 0) };
}

function manualValidation(v: unknown): boolean {
  return v === null || (isRecord(v) && text(v.signature) && bool(v.valid) && all(v, ["okCount", "previewItemCount"], integer) &&
    Array.isArray(v.errors) && v.errors.every((error) => isRecord(error) && integer(error.row) && all(error, ["name", "message"], text)) &&
    v.valid === (v.errors.length === 0) && Array.isArray(v.errorKeys) && v.errorKeys.every(positiveInteger));
}

function packingResult(v: unknown) {
  if (v === null) return true;
  return isRecord(v) && dimensions(v.spec) && strings(v.warnings) && optional(v.manual, bool) &&
    optional(v.orderComparison, (rows) => Array.isArray(rows) && rows.every(isOrderComparisonRow)) &&
    optional(v._plans, (plans) => Array.isArray(plans) && plans.every(isPlanOption)) &&
    optional(v.rejectedOrders, (orders) => Array.isArray(orders) && orders.every(packOrder)) && optional(v._planSel, integer) &&
    (v.fleetPlan === undefined || (Array.isArray(v.fleetPlan) && v.fleetPlan.every((entry) => isRecord(entry) && text(entry.type) && integer(entry.count)))) &&
    Array.isArray(v.containers) && v.containers.every((row) => isRecord(row) && dimensions(row.spec) &&
      all(row, ["index", "usedWeight", "usedVol", "loadRate"], nonnegative) && strings(row.warnings) &&
      (row.weightBalance == null || (isRecord(row.weightBalance) && all(row.weightBalance, ["lengthRatio", "widthRatio", "innerWeight", "doorWeight", "leftWeight", "rightWeight"], finite) &&
        isRecord(row.weightBalance.cg) && all(row.weightBalance.cg, ["x", "y", "z"], finite))) && Array.isArray(row.items) &&
      row.items.every((item) => isRecord(item) && all(item, ["L", "W", "H", "weight", "count", "refId"], nonnegative) &&
        all(item, ["x", "y", "z"], finite) && text(item.name) && optional(item.orient, orientation) &&
        wedgeFlags.every((field) => optional(item[field], bool)) &&
        optional(item.wedgePallet, (pallet) => isRecord(pallet) && Array.isArray(pallet.cartons) && pallet.cartons.every((carton) =>
          isRecord(carton) && wedgeFlags.every((field) => optional(carton[field], bool))))) &&
      (row.slipSheets === undefined || (Array.isArray(row.slipSheets) && validateSlipSheets(row.items as PackedItem[], row.slipSheets) === null))) &&
    Array.isArray(v.unplaced) && v.unplaced.every((item) => isRecord(item) && all(item, ["weight", "count", "refId"], nonnegative) && text(item.name) && text(item.reason));
}

export function isWorkspaceSnapshot(v: unknown): v is WorkspaceSnapshot {
  if (!isRecord(v) || v.v !== 1 || !isRecord(v.container) || !Array.isArray(v.goods) || v.goods.length > 200) return false;
  const container = v.container;
  const manualSheets = new Map<number, NonNullable<ManualBox["slipSheet"]>>();
  function validManualSheet(value: unknown) {
    if (!isRecord(value)) return false;
    const sheet = value as NonNullable<ManualBox["slipSheet"]>;
    if (!validSheetSettings(sheet)) return false;
    const previous = manualSheets.get(sheet.id);
    if (previous) return sameSheetSettings(previous, sheet);
    manualSheets.set(sheet.id, sheet);
    return true;
  }
  return (v.unit === "mm" || v.unit === "cm") && (v.mode === "auto" || v.mode === "manual") &&
    Object.entries(defaultContainer).every(([key, value]) => {
      const field = container[key];
      if ((key === "topGap" || key === "strictStackLayers") && field === undefined) return true;
      return typeof value === "number" ? nonnegative(field) : typeof field === typeof value;
    }) &&
    packOrder(container.packOrder) && ["auto", "custom"].includes(String(container.zoneOverlapMode)) &&
    (v.fleet === undefined || (Array.isArray(v.fleet) && v.fleet.every(fleetOption))) &&
    (v.inactiveFleet === undefined || (Array.isArray(v.inactiveFleet) && v.inactiveFleet.every(fleetOption))) &&
    (v.manualSource == null || fleetOption(v.manualSource)) && (v.fleetMaxTotal == null || integer(v.fleetMaxTotal)) &&
    (v.fleetEnabled === undefined || bool(v.fleetEnabled)) &&
    all(v, ["updatedAt", "goodsSeq", "manualSeq", "planIdx", "activeContainer"], integer) &&
    all(v, ["detailCollapsed", "shade", "hudCollapsed"], bool) && text(v.calcState) &&
    (v.selectedGoodId === null || integer(v.selectedGoodId)) && (v.resultSourceSignature == null || text(v.resultSourceSignature)) &&
    (v.resultInputSignature == null || text(v.resultInputSignature)) &&
    v.goods.every((good) => isRecord(good) && integer(good.id) && (good.qty === "" || integer(good.qty)) &&
      goodFields.every(([key, value]) => key === "qty" || value == null || (typeof value === "number" ? finite(good[key]) : typeof good[key] === typeof value)) &&
      optional(good.shape, (shape) => typeof shape === "string" && ["box", "triangle", "trapezoid", "l_shaped"].includes(shape)) &&
      optional(good.l2, nonnegative) && optional(good.h2, nonnegative) && optional(good.allowWedgePair, bool) &&
      optional(good.allowedOrientations, orientationList)) &&
    new Set(v.goods.map((good) => good.id)).size === v.goods.length &&
    Array.isArray(v.manual) && v.manual.length <= 2000 && v.manual.every((row) => isRecord(row) && all(row, ["key", "goodId"], positiveInteger) &&
      optional(row.slipSheet, validManualSheet) &&
      all(row, ["x", "y", "z"], text) && orientation(row.orient) && optional(row.wedgeFlip, bool) &&
      optional(row.wedgeSlopeReversed, bool) && optional(row.wedgeHeightReversed, bool)) && new Set(v.manual.map((row) => row.key)).size === v.manual.length &&
    optional(v.manualValidation, manualValidation) &&
    packingResult(v.result) && packingResult(v.lastAuto);
}
