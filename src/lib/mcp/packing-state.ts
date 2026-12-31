import "server-only";

import { containerSourceSignature, fleetOptionFromContainer, primaryContainerFields, requireWorkspaceTopGap,
  requiresFleetPacking, restoreFleetConfig, switchPackingMode, validateFleetConfig } from "@/lib/fleetConfig";
import { validateGoodsListForCompute } from "@/lib/goods";
import type { PackingJobOutput } from "@/lib/packing/engine";
import { buildPackingJob, defaultContainer } from "@/lib/packing/job";
import { palletPreviewSources, selectFeasiblePalletSpec } from "@/lib/packing/palletPreview";
import { autoResultInputSignature } from "@/lib/packing/resultSignature";
import type { Goods, Lang } from "@/lib/packing/types";
import type { WorkspaceSnapshot } from "@/lib/persistence";
import type { ContainerFormState, FleetConfig } from "@/lib/store";
import { reconcileSnapshotSequences } from "./snapshot";

export function normalizeWorkspace(snapshot: WorkspaceSnapshot) {
  const saved = reconcileSnapshotSequences(snapshot);
  const container = { ...defaultContainer, ...saved.container };
  const restored = restoreFleetConfig(container, saved);
  return { ...saved, ...restored,
    manualSource: saved.manualSource ?? (saved.inactiveFleet === undefined && saved.fleetEnabled ? fleetOptionFromContainer(container) : null),
    container: saved.mode === "manual" ? container : {
      ...container, ...primaryContainerFields(restored.fleet), singleContainer: restored.fleetMaxTotal === 1,
    } };
}

export type NormalizedWorkspace = ReturnType<typeof normalizeWorkspace>;

type FleetSettings = Partial<Pick<ContainerFormState, "cgap" | "topGap" | "strictStackLayers" |
  "balanceLength" | "sameSkuStackOnly" | "uniformOrientation" | "packOrder" | "zonePacking" |
  "zoneOverlapMode" | "zoneOverlapLen" | "noLooseOnPallet" | "keepSkuTogether" | "strictGroups">>;
type FleetInput = Array<Omit<FleetConfig, "maxCount"> & { maxCount?: number | null }>;
export type FleetConfiguration = FleetSettings & {
  fleet?: FleetInput;
  inactiveFleet?: FleetInput;
  removeInactiveTypes?: string[];
  fleetMaxTotal?: number | null;
};

export function findGood(snapshot: Pick<WorkspaceSnapshot, "goods">, id: unknown, name: unknown): Goods {
  const matches = snapshot.goods.filter((good) => id !== undefined ? good.id === id : good.name === String(name).trim());
  if (!matches.length) throw new Error("未找到该货物");
  if (matches.length !== 1) throw new Error("货物名称重复，请使用 ID");
  return matches[0];
}

export function palletPreview(good: Goods, snapshot: WorkspaceSnapshot): Goods {
  if (!good.isPallet) return good;
  const sources = palletPreviewSources(snapshot.mode, snapshot.fleet ?? [], snapshot.container);
  return selectFeasiblePalletSpec(good, sources, snapshot.container).good;
}

export function configureFleetState(snapshot: NormalizedWorkspace, args: FleetConfiguration, inheritOptionFields = true): NormalizedWorkspace {
  const { fleet: inputs, inactiveFleet: remembered, removeInactiveTypes, fleetMaxTotal: maxTotal, ...settings } = args;
  const savedOptions = new Map([...(snapshot.inactiveFleet ?? []), ...snapshot.fleet].map((option) => [option.type, option]));
  const normalize = (option: FleetInput[number]): FleetConfig => {
    const type = option.type.trim();
    const previous = inheritOptionFields ? savedOptions.get(type) : undefined;
    return { ...previous, ...option, type, name: option.name?.trim() ?? previous?.name,
      maxCount: option.maxCount === undefined ? previous?.maxCount ?? null : option.maxCount };
  };
  const inactiveInputs = remembered?.map(normalize) ?? [];
  if (inactiveInputs.length && !validateFleetConfig(inactiveInputs, null, 0)) throw new Error("未启用柜源无效，请核对唯一名称、尺寸、柜门与库存");
  for (const option of inactiveInputs) savedOptions.set(option.type, option);
  const fleet = inputs?.map(normalize) ?? snapshot.fleet;
  const fleetMaxTotal = maxTotal === undefined ? snapshot.fleetMaxTotal ?? null : maxTotal;
  if (settings.zoneOverlapLen !== undefined && settings.zoneOverlapMode === undefined) {
    settings.zoneOverlapMode = settings.zoneOverlapLen > 0 ? "custom" : "auto";
  }
  const container = { ...snapshot.container, ...primaryContainerFields(fleet), ...settings, singleContainer: fleetMaxTotal === 1 };
  if (fleet.length && !validateFleetConfig(fleet, fleetMaxTotal, container.cgap)) throw new Error("柜源无效，请核对唯一名称、尺寸、柜门、库存与箱间隙");
  const fleetEnabled = requiresFleetPacking(fleet, fleetMaxTotal);
  const activeTypes = new Set(fleet.map(({ type }) => type));
  const removedTypes = new Set(removeInactiveTypes?.map((type) => type.trim()));
  const inactiveFleet = [...savedOptions.values()].filter(({ type }) => !activeTypes.has(type) && !removedTypes.has(type));
  // Editing the auto fleet must preserve the source of an open manual plan.
  const savedContainer = snapshot.mode === "manual"
    ? { ...container, ...primaryContainerFields([fleetOptionFromContainer(snapshot.container)]) } : container;
  const changed = inputs !== undefined || maxTotal !== undefined || Object.keys(settings).some((key) =>
    container[key as keyof FleetSettings] !== snapshot.container[key as keyof FleetSettings]);
  const updated = { ...snapshot, container: savedContainer, fleet, inactiveFleet, fleetMaxTotal, fleetEnabled, planIdx: changed ? 0 : snapshot.planIdx };
  requireWorkspaceTopGap(updated);
  return updated;
}

export function prepareAutoPacking(snapshot: NormalizedWorkspace, lang: Lang, planIndex?: number) {
  if (!snapshot.goods.length) throw new Error("请先录入货物");
  validateGoodsListForCompute(snapshot.goods);
  const state = { ...snapshot, ...switchPackingMode(snapshot, "auto"), planIdx: 0 };
  const job = buildPackingJob(state, lang, planIndex);
  if (!job) throw new Error("请先配置有效柜源");
  return { state, job };
}

export function applyAutoPacking(state: NormalizedWorkspace, { result, goods }: PackingJobOutput): WorkspaceSnapshot {
  return { ...state, goods, result, lastAuto: result, manualValidation: null, resultSourceSignature: containerSourceSignature(state),
    resultInputSignature: autoResultInputSignature({ ...state, goods }), planIdx: result._planSel ?? 0, activeContainer: 0,
    detailCollapsed: result.containers.some(({ items }) => items.length > 20), calcState: "" };
}
