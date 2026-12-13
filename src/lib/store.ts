"use client";

import { create } from "zustand";
import { defaultContainer } from "./packing/job";
import { containerSourceSignature, fleetOptionFromContainer, getFleetDimensions, primaryContainerFields, requiresFleetPacking, switchPackingMode } from "./fleetConfig";
import { num } from "./format";
import { autoResultInputSignature, isPackingResultExportable } from "./packing/resultSignature";
import type { Goods, Lang, ManualBox, PackOrder, PackingProgress, PackingResult, Unit } from "./packing/types";
import type { ManualValidation } from "./packing/manual";

export interface ContainerFormState {
  ctype: string;
  cl: number;
  cw: number;
  ch: number;
  cm: number;
  cdw: number;
  cdh: number;
  cgap: number;
  topGap: number;
  strictStackLayers: boolean;
  advOpen: boolean;
  balanceLength: boolean;
  packOrder: PackOrder;
  sameSkuStackOnly: boolean;
  uniformOrientation: boolean;
  zonePacking: boolean;
  zoneOverlapMode: "auto" | "custom";
  zoneOverlapLen: number;
  noLooseOnPallet: boolean;
  singleContainer: boolean;
}

export interface FleetDimensions {
  l: number;
  w: number;
  h: number;
  maxLoad: number;
  doorW: number;
  doorH: number;
}

export interface FleetConfig {
  type: string;
  name?: string;
  maxCount: number | null;
  cost?: number;
  dimensions?: FleetDimensions;
}

export interface SelectionRef {
  containerIdx: number;
  itemIdx: number;
}

export interface FocusRequest extends SelectionRef {
  seq: number;
}

export interface SkuFocusRequest {
  goodId: number;
  containerIdx: number;
}

export type MobilePanel = "setup" | "preview" | "result";

interface AppState {
  lang: Lang;
  unit: Unit;
  container: ContainerFormState;
  fleetEnabled: boolean;
  fleet: FleetConfig[];
  inactiveFleet: FleetConfig[];
  manualSource: FleetConfig | null;
  fleetMaxTotal: number | null;
  goods: Goods[];
  goodsSeq: number;
  mode: "auto" | "manual";
  manual: ManualBox[];
  manualSeq: number;
  manualErrorKeys: number[];
  manualValidation?: ManualValidation | null;
  result: PackingResult | null;
  resultSourceSignature: string | null;
  resultInputSignature?: string | null;
  lastAuto: PackingResult | null;
  planIdx: number;
  computing: boolean;
  computeStartedAt: number | null;
  exportingPdf: boolean;
  calcState: string;
  progress: PackingProgress | null;
  activeContainer: number;
  viewScope: "single" | "all";
  detailCollapsed: boolean;
  shade: boolean;
  hudCollapsed: boolean;
  mobilePanel: MobilePanel;
  isMobile: boolean;
  selection: SelectionRef | null;
  selectedGoodId: number | null;
  focus: FocusRequest | null;
  skuFocus: SkuFocusRequest | null;


  setLang: (lang: Lang) => void;
  setUnit: (unit: Unit) => void;
  patchContainer: (patch: Partial<ContainerFormState>) => void;
  setFleet: (fleet: FleetConfig[], inactiveFleet?: FleetConfig[]) => void;
  setFleetMaxTotal: (maxTotal: number | null) => void;
  setGoods: (goods: Goods[]) => void;
  addGoods: (g: Goods) => void;
  removeGoods: (id: number) => void;
  updateGoods: (id: number, updater: (g: Goods) => void) => void;
  replaceGoodsList: (goods: Goods[]) => void;
  setMode: (mode: "auto" | "manual") => void;
  setManual: (manual: ManualBox[]) => void;
  setManualErrorKeys: (keys: number[]) => void;
  setResult: (result: PackingResult | null) => void;
  setLastAuto: (result: PackingResult | null) => void;
  setPlanIdx: (idx: number) => void;
  setComputing: (computing: boolean, calcState?: string) => void;
  setCalcState: (text: string) => void;
  setProgress: (progress: AppState["progress"]) => void;
  setActiveContainer: (idx: number) => void;
  setViewScope: (scope: "single" | "all") => void;
  setDetailCollapsed: (collapsed: boolean) => void;
  setShade: (shade: boolean) => void;
  setHudCollapsed: (collapsed: boolean) => void;
  setMobilePanel: (panel: MobilePanel) => void;
  setIsMobile: (mobile: boolean) => void;
  setSelection: (sel: SelectionRef | null) => void;
  setSelectedGoodId: (id: number | null) => void;
  requestFocus: (sel: SelectionRef) => void;
  clearFocus: () => void;
  focusSkuInContainer: (idx: number, goodId: number) => void;
  clearSkuFocus: () => void;
  resetAfterResult: (result: PackingResult | null) => void;
  nextGoodsId: () => number;
  nextManualId: () => number;
}

export const useAppStore = create<AppState>((set, get) => ({  lang: "zh-CN",
  unit: "mm",
  container: { ...defaultContainer },
  fleetEnabled: false,
  fleet: [fleetOptionFromContainer(defaultContainer)],
  inactiveFleet: [],
  manualSource: null,
  fleetMaxTotal: null,
  goods: [],
  goodsSeq: 0,
  mode: "auto",
  manual: [],
  manualSeq: 0,
  manualErrorKeys: [],
  result: null,
  resultSourceSignature: null,
  resultInputSignature: null,
  lastAuto: null,
  planIdx: 0,
  computing: false,
  computeStartedAt: null,
  exportingPdf: false,
  calcState: "",
  progress: null,
  activeContainer: 0,
  viewScope: "single",
  detailCollapsed: false,
  shade: true,
  hudCollapsed: false,
  mobilePanel: "setup",
  isMobile: false,
  selection: null,
  selectedGoodId: null,
  focus: null,
  skuFocus: null,

  setLang: (lang) => set({ lang }),
  setUnit: (unit) => set({ unit }),
  patchContainer: (patch) => set((s) => ({ container: { ...s.container, ...patch } })),
  setFleet: (fleet, inactiveFleet) => set((s) => ({
    fleet,
    inactiveFleet: inactiveFleet ?? s.inactiveFleet,
    fleetEnabled: requiresFleetPacking(fleet, s.fleetMaxTotal),
    container: { ...s.container, ...primaryContainerFields(fleet) },
  })),
  setFleetMaxTotal: (fleetMaxTotal) => set((s) => ({
    fleetMaxTotal,
    fleetEnabled: requiresFleetPacking(s.fleet, fleetMaxTotal),
    container: { ...s.container, singleContainer: fleetMaxTotal === 1 },
  })),
  setGoods: (goods) => set({ goods }),
  addGoods: (g) => set((s) => ({ goods: [...s.goods, g], goodsSeq: Math.max(s.goodsSeq, g.id),
    selectedGoodId: s.goods.length ? s.selectedGoodId : g.id })),
  removeGoods: (id) => set((s) => ({ goods: s.goods.filter((g) => g.id !== id) })),
  updateGoods: (id, updater) =>
    set((s) => ({
      goods: s.goods.map((g) => {
        if (g.id !== id) return g;
        updater(g);
        return g;
      }),
    })),
  replaceGoodsList: (goods) =>
    set((s) => ({
      goods,
      goodsSeq: Math.max(s.goodsSeq, ...goods.map((g) => g.id), 0),
    })),
  setMode: (mode) => set((s) => {
    if (mode === s.mode) return s;
    const next = switchPackingMode(s, mode);
    if (next.container) {
      const topGap = num(next.container.topGap);
      const minH = mode === "auto"
        ? Math.min(...s.fleet.map((option) => num(getFleetDimensions(option)?.h ?? Infinity)))
        : num(next.container.ch);
      if (topGap >= minH) next.container.topGap = 0;
    }
    return next;
  }),
  setManual: (manual) =>
    set((s) => ({ manual, manualValidation: null, manualSeq: Math.max(s.manualSeq, ...manual.map((m) => m.key), 0) })),
  setManualErrorKeys: (keys) => set({ manualErrorKeys: keys }),
  setResult: (result) => set((s) => ({
    result,
    ...(!result ? { resultInputSignature: null } : {}),
    manualValidation: null,
    ...(!result || result.containers.length <= 1 ? { viewScope: "single" as const } : {}),
    ...(result && !result.containers[s.activeContainer] ? { activeContainer: 0 } : {}),
  })),
  setLastAuto: (result) => set({ lastAuto: result }),
  setPlanIdx: (idx) => set({ planIdx: idx }),
  setComputing: (computing, calcState) =>
    set((s) => ({
      computing, calcState: calcState ?? s.calcState, progress: null,
      computeStartedAt: computing ? performance.now() : null,
    })),
  setCalcState: (text) => set({ calcState: text }),
  setProgress: (progress) => set({ progress }),
  setActiveContainer: (idx) => set((s) => (idx === s.activeContainer && s.viewScope === "single") || !s.result?.containers[idx] ? s : {
    activeContainer: idx, viewScope: "single", selection: null, focus: null, skuFocus: null,
  }),
  setViewScope: (scope) => set((s) => {
    const nextScope = scope === "all" && (s.result?.containers.length ?? 0) <= 1 ? "single" : scope;
    if (nextScope === s.viewScope) return s;
    return {
      viewScope: nextScope,
      selection: nextScope === "single" && s.selection?.containerIdx !== s.activeContainer ? null : s.selection,
      focus: null,
      skuFocus: null,
    };
  }),
  setDetailCollapsed: (collapsed) => set({ detailCollapsed: collapsed }),
  setShade: (shade) => set({ shade }),
  setHudCollapsed: (collapsed) => set({ hudCollapsed: collapsed }),
  setMobilePanel: (panel) => set({ mobilePanel: panel }),
  setIsMobile: (mobile) => set({ isMobile: mobile }),
  setSelection: (sel) => set({ selection: sel }),
  setSelectedGoodId: (id) => set((s) => {
    const picked = s.selection && s.result?.containers[s.selection.containerIdx]?.items[s.selection.itemIdx];
    return {
      selectedGoodId: id,
      skuFocus: s.skuFocus?.goodId === id ? s.skuFocus : null,
      ...(s.selection && picked?.refId !== id ? { selection: null, focus: null } : {}),
    };
  }),
  requestFocus: (sel) => set((s) => ({ focus: { ...sel, seq: (s.focus?.seq ?? 0) + 1 }, skuFocus: null })),
  clearFocus: () => set({ focus: null }),
  focusSkuInContainer: (idx, goodId) => set((s) => !s.result?.containers[idx] ? s : ({
    activeContainer: idx, viewScope: "single", selectedGoodId: goodId, selection: null, focus: null, skuFocus: { containerIdx: idx, goodId },
  })),
  clearSkuFocus: () => set({ skuFocus: null }),
  resetAfterResult: (result) =>
    set((s) => ({
      result,
      resultSourceSignature: result ? containerSourceSignature(s) : null,
      resultInputSignature: result && !result.manual ? autoResultInputSignature(s) : null,
      activeContainer: result?.containers[s.activeContainer] ? s.activeContainer : 0,
      viewScope: "single",
      selection: null,
      focus: null,
      skuFocus: null,
      detailCollapsed: false,
    })),
  nextGoodsId: () => {
    const next = get().goodsSeq + 1;
    set({ goodsSeq: next });
    return next;
  },
  nextManualId: () => {
    const next = get().manualSeq + 1;
    set({ manualSeq: next });
    return next;
  },
}));

/** 仅在计算结束且结果仍匹配当前方案时允许导出。 */
export function selectExportEnabled(s: AppState): boolean {
  return !s.computing && isPackingResultExportable(s);
}
