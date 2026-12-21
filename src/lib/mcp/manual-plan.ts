import "server-only";

import { containerSourceSignature, fleetOptionFromContainer, getFleetDimensionErrors, getFleetDimensions, primaryContainerFields, requireWorkspaceTopGap, switchPackingMode } from "@/lib/fleetConfig";
import { count, gramsToKg, num } from "@/lib/format";
import { CONTAINER_TYPES } from "@/lib/goods";
import { translate } from "@/lib/i18n/translate";
import { buildManualContainerSpec, buildManualResult, isCurrentManualPreview, manualValidationFor, orientationFromItem, retainManualRemovals, validateManualContainerSpec } from "@/lib/packing/manual";
import { defaultOrientation } from "@/lib/packing/orientation";
import { isPackingResultExportable } from "@/lib/packing/resultSignature";
import { sheetMembership, sheetSettings } from "@/lib/packing/slipSheets";
import type { Goods, Lang, ManualBox } from "@/lib/packing/types";
import { validateGoodsInput } from "@/lib/packing/validate";
import { isWedgeGood, isWedgeItem } from "@/lib/packing/wedge";
import type { WorkspaceSnapshot } from "@/lib/persistence";
import type { ContainerFormState, FleetConfig, FleetDimensions } from "@/lib/store";
import type { WorkbenchCommand } from "./events";

type NormalizedWorkspace = WorkspaceSnapshot & { fleet: FleetConfig[]; fleetMaxTotal: number | null };
type ManualContainer = Partial<FleetDimensions & Pick<ContainerFormState, "cgap" | "topGap" | "strictStackLayers" | "sameSkuStackOnly" | "noLooseOnPallet">> & { type?: string };
type RowInput = Partial<Omit<ManualBox, "key" | "x" | "y" | "z" | "slipSheet">> & { name?: string; x?: number | string; y?: number | string; z?: number | string };

export interface ManualPlanInput {
  action?: "set" | "append" | "update" | "remove" | "clear" | "generate_by_qty" | "import_from_auto";
  container?: ManualContainer;
  rows?: RowInput[];
  row?: RowInput;
  key?: number;
  rowNumber?: number;
  sourceContainerIndex?: number;
  sourceContainerNumber?: number;
  validate?: boolean;
}

function asManual(snapshot: NormalizedWorkspace) {
  return { ...snapshot, ...switchPackingMode(snapshot, "manual") };
}

export function buildWorkspaceManualResult(snapshot: WorkspaceSnapshot, lang: Lang, allowEmpty = false) {
  const spec = buildManualContainerSpec(snapshot.container, snapshot.goods);
  const gap = snapshot.container.cgap;
  if (!validateManualContainerSpec(spec, gap)) throw new Error(translate(lang, "alert.containerInvalid"));
  validateGoodsInput(snapshot.goods, lang);
  if (!allowEmpty && !snapshot.manual.length) throw new Error(translate(lang, "errors.addBoxesFirst"));
  return retainManualRemovals(snapshot, buildManualResult(spec, num(gap), snapshot.manual, snapshot.goods));
}

export function validateManualPlan(snapshot: NormalizedWorkspace, lang: Lang) {
  const state = asManual(snapshot);
  requireWorkspaceTopGap(state);
  const built = buildWorkspaceManualResult(state, lang, isCurrentManualPreview(state));
  const { result, rowErrors } = built;
  const manualValidation = manualValidationFor(state, built);
  const { okCount, previewItemCount, errorKeys } = manualValidation;
  const errorCount = rowErrors.length;
  const updated = {
    ...state, result, manualValidation, resultSourceSignature: containerSourceSignature(state), resultInputSignature: null, activeContainer: 0, detailCollapsed: previewItemCount > 20,
    calcState: errorCount ? translate(lang, "manual.validationFailed", { n: errorCount }) : translate(lang, "manual.validationPassed"),
  };
  const commands: WorkbenchCommand[] = [{ type: "manual_validation", errors: rowErrors, okCount, errorKeys }, { type: "show_result" }];
  return { updated, commands, validation: { valid: manualValidation.valid, okCount, previewItemCount, errorCount, rowErrors, result, summary: updated.calcState } };
}

const staleManualPlan = "手动摆放结果无效或已过期，请先运行 validate_manual_plan 校验当前摆放";

export function requireCurrentManualResult(snapshot: NormalizedWorkspace) {
  if (isPackingResultExportable(snapshot)) return;
  const { manualValidation } = snapshot;
  if (manualValidation && !manualValidation.valid) {
    throw new Error(`${staleManualPlan}\n${JSON.stringify({ errorCount: manualValidation.errors.length, rowErrors: manualValidation.errors.slice(0, 20) })}`);
  }
  throw new Error(staleManualPlan);
}

function updateContainer(form: ContainerFormState, config: ManualContainer): ContainerFormState {
  const { type, l, w, h, maxLoad, doorW, doorH, ...rules } = config;
  const preset = type ? getFleetDimensions({ type, maxCount: null }) : null;
  return {
    ...form, ...rules, ctype: type ?? form.ctype,
    cl: l ?? preset?.l ?? form.cl, cw: w ?? preset?.w ?? form.cw, ch: h ?? preset?.h ?? form.ch,
    cm: maxLoad ?? preset?.maxLoad ?? form.cm, cdw: doorW ?? preset?.doorW ?? form.cdw, cdh: doorH ?? preset?.doorH ?? form.cdh,
  };
}

function patchRow(input: RowInput, goods: Goods[], key: number, existing?: ManualBox): ManualBox {
  const { goodId, name, x, y, z, orient, ...flags } = input;
  if (goodId !== undefined && name !== undefined) throw new Error("goodId 与 name 只能选一个");
  if (!existing && goodId === undefined && name === undefined) throw new Error("手动摆放行需要 goodId 或 name");
  const id = goodId ?? existing?.goodId;
  const matches = goods.filter((good) => name === undefined ? good.id === id : good.name === name.trim());
  if (!matches.length) throw new Error("未找到该货物");
  if (matches.length > 1) throw new Error("货物名称重复，请使用 ID");
  const good = matches[0];
  const sameGood = existing?.goodId === good.id;
  const changedWedgeOrient = isWedgeGood(good) && orient !== undefined && orient !== existing?.orient;
  return {
    key, goodId: good.id, x: String(x ?? existing?.x ?? "").trim(), y: String(y ?? existing?.y ?? "").trim(), z: String(z ?? existing?.z ?? "").trim(),
    orient: orient ?? (sameGood ? existing.orient : defaultOrientation(good, "zh-CN")),
    ...(sameGood && existing.slipSheet ? { slipSheet: existing.slipSheet } : {}),
    ...(sameGood ? { wedgeFlip: existing.wedgeFlip, wedgeSlopeReversed: existing.wedgeSlopeReversed, wedgeHeightReversed: existing.wedgeHeightReversed } : {}),
    ...(changedWedgeOrient ? { wedgeSlopeReversed: false, wedgeHeightReversed: false } : {}),
    ...flags,
  };
}

const MAX_MANUAL_ROWS = 2000;

export function setManualPlan(snapshot: NormalizedWorkspace, input: ManualPlanInput) {
  const { action, rows, row, key, rowNumber, sourceContainerIndex, sourceContainerNumber } = input;
  if (!action && !input.container) throw new Error("至少提供 action 或 container");
  const state = asManual(snapshot);
  let manual = state.manual;
  let manualSeq = Math.max(state.manualSeq, ...manual.map(({ key }) => key), 0);
  let skippedPallets = 0;
  const checkCap = (size: number) => {
    if (size > MAX_MANUAL_ROWS) throw new Error(translate("zh-CN", "errors.tooManyBoxes"));
  };
  switch (action) {
    case "set":
    case "append": {
      if (!rows) throw new Error("请提供 rows");
      const preceding = action === "append" ? manual : [];
      checkCap(preceding.length + rows.length);
      manual = [...preceding, ...rows.map((input) => patchRow(input, state.goods, ++manualSeq))];
      break;
    }
    case "update":
    case "remove": {
      if ((key === undefined) === (rowNumber === undefined)) throw new Error("key 与 rowNumber 必须且只能提供一个");
      const index = rowNumber !== undefined ? rowNumber - 1 : manual.findIndex((entry) => entry.key === key);
      const existing = manual[index];
      if (!existing) throw new Error("未找到该手动摆放行");
      if (action === "update") {
        if (!row || !Object.keys(row).length) throw new Error("row 不能为空");
        manual = manual.map((entry, i) => i === index ? patchRow(row, state.goods, existing.key, existing) : entry);
      } else {
        manual = manual.filter((_, i) => i !== index);
      }
      break;
    }
    case "clear": manual = []; break;
    case "generate_by_qty": {
      const generated: ManualBox[] = [];
      for (const good of state.goods) {
        const qty = count(good.qty);
        if (good.isPallet || !qty || ![good.l, good.w, good.h].every((size) => size > 0)) continue;
        checkCap(manual.length + generated.length + qty);
        const orient = defaultOrientation(good, "zh-CN");
        for (let i = 0; i < qty; i++) generated.push({ key: ++manualSeq, goodId: good.id, x: "", y: "", z: "", orient });
      }
      if (!generated.length) throw new Error(translate("zh-CN", "errors.noQtyCargo"));
      manual = [...manual, ...generated];
      break;
    }
    case "import_from_auto": {
      if (sourceContainerIndex !== undefined && sourceContainerNumber !== undefined) throw new Error("sourceContainerIndex 与 sourceContainerNumber 只能选一个");
      const lastAuto = state.lastAuto;
      const source = lastAuto && !lastAuto.manual ? lastAuto.containers[sourceContainerIndex ?? (sourceContainerNumber ?? 1) - 1] : null;
      if (!source?.items.length) throw new Error(translate("zh-CN", "errors.autoResultMissing"));
      const byId = new Map(state.goods.map((good) => [good.id, good]));
      manual = [];
      const owners = sheetMembership(source.slipSheets);
      for (const [index, item] of source.items.entries()) {
        const sheet = owners.get(index);
        const good = byId.get(item.refId);
        if (!good || good.isPallet || item.isPallet) {
          skippedPallets += item.count || 1;
          continue;
        }
        checkCap(manual.length + 1);
        const wedge = isWedgeItem(item);
        const coordinate = (value: number) => String(wedge ? value : Math.round(value));
        manual.push({ key: ++manualSeq, goodId: good.id, x: coordinate(item.x), y: coordinate(item.y), z: coordinate(item.z),
          ...(sheet && { slipSheet: sheetSettings(sheet) }),
          orient: orientationFromItem(good, item),
          ...(wedge ? { wedgeFlip: item.wedgeFlip, wedgeSlopeReversed: item.wedgeSlopeReversed, wedgeHeightReversed: item.wedgeHeightReversed } : {}) });
      }
      const { spec } = source;
      state.container = { ...state.container, ...primaryContainerFields([{ type: Object.hasOwn(CONTAINER_TYPES, spec.name) ? spec.name : "CUSTOM", maxCount: null,
        dimensions: { l: spec.l, w: spec.w, h: spec.h, maxLoad: gramsToKg(spec.maxLoad), doorW: spec.doorW, doorH: spec.doorH } }]),
        cgap: source.gap ?? lastAuto?.gap ?? 0, topGap: spec.topGap ?? 0, strictStackLayers: !!spec.strictStackLayers,
        sameSkuStackOnly: !!spec.sameSkuStackOnly, noLooseOnPallet: !!spec.noLooseOnPallet };
      break;
    }
  }
  checkCap(manual.length);
  if (input.container) state.container = updateContainer(state.container, input.container);
  requireWorkspaceTopGap(state);
  if (input.container) {
    const { dimensions } = fleetOptionFromContainer(state.container);
    if (Object.keys(getFleetDimensionErrors(dimensions!)).length ||
      !validateManualContainerSpec(buildManualContainerSpec(state.container, state.goods), state.container.cgap)) {
      throw new Error(translate("zh-CN", "alert.containerInvalid"));
    }
  }
  return { state: { ...state, manual, manualSeq, manualValidation: null }, skippedPallets };
}
