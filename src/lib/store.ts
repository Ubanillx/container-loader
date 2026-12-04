"use client";

import { create } from "zustand";
import type { Goods, Lang, ManualBox, PackOrder, PackingResult, Unit } from "./packing/types";

export interface ContainerFormState {
  ctype: string;
  cl: number;
  cw: number;
  ch: number;
  cm: number;
  cdw: number;
  cdh: number;
  cgap: number;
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
  maxCount: number;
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

export type MobilePanel = "setup" | "preview" | "result";

const defaultContainer: ContainerFormState = {
  ctype: "40HQ",
  cl: 12060,
  cw: 2340,
  ch: 2690,
  cm: 28690,
  cdw: 2340,
  cdh: 2585,
  cgap: 0,
  advOpen: false,
  balanceLength: true,
  packOrder: "inside",
  sameSkuStackOnly: false,
  uniformOrientation: false,
  zonePacking: false,
  zoneOverlapMode: "auto",
  zoneOverlapLen: 0,
  noLooseOnPallet: false,
  singleContainer: false,
};

interface AppState {
  lang: Lang;
  unit: Unit;
  container: ContainerFormState;
  fleetEnabled: boolean;
  fleet: FleetConfig[];
  fleetMaxTotal: number | null;
  goods: Goods[];
  goodsSeq: number;
  mode: "auto" | "manual";
  manual: ManualBox[];
  manualSeq: number;
  manualErrorKeys: number[];
  result: PackingResult | null;
  lastAuto: PackingResult | null;
  planIdx: number;
  computing: boolean;
  calcState: string;
  progress: { phase: string; completed: number; total: number } | null;
  activeContainer: number;
  detailCollapsed: boolean;
  shade: boolean;
  hudCollapsed: boolean;
  mobilePanel: MobilePanel;
  isMobile: boolean;
  selection: SelectionRef | null;
  selectedGoodId: number | null;
  focus: FocusRequest | null;
  aiConfigured: boolean | null;
  aiModel: string | null;


  setLang: (lang: Lang) => void;
  setUnit: (unit: Unit) => void;
  patchContainer: (patch: Partial<ContainerFormState>) => void;
  setFleetEnabled: (enabled: boolean) => void;
  setFleet: (fleet: FleetConfig[]) => void;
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
  setDetailCollapsed: (collapsed: boolean) => void;
  setShade: (shade: boolean) => void;
  setHudCollapsed: (collapsed: boolean) => void;
  setMobilePanel: (panel: MobilePanel) => void;
  setIsMobile: (mobile: boolean) => void;
  setSelection: (sel: SelectionRef | null) => void;
  setSelectedGoodId: (id: number | null) => void;
  requestFocus: (sel: SelectionRef) => void;
  clearFocus: () => void;
  resetAfterResult: (result: PackingResult | null) => void;
  setAiStatus: (configured: boolean | null, model: string | null) => void;
  nextGoodsId: () => number;
  nextManualId: () => number;
}

export const useAppStore = create<AppState>((set, get) => ({  lang: "zh-CN",
  unit: "mm",
  container: { ...defaultContainer },
  fleetEnabled: false,
  fleet: [],
  fleetMaxTotal: null,
  goods: [],
  goodsSeq: 0,
  mode: "auto",
  manual: [],
  manualSeq: 0,
  manualErrorKeys: [],
  result: null,
  lastAuto: null,
  planIdx: 0,
  computing: false,
  calcState: "",
  progress: null,
  activeContainer: 0,
  detailCollapsed: false,
  shade: true,
  hudCollapsed: false,
  mobilePanel: "setup",
  isMobile: false,
  selection: null,
  selectedGoodId: null,
  focus: null,
  aiConfigured: null,
  aiModel: null,

  setLang: (lang) => set({ lang }),
  setUnit: (unit) => set({ unit }),
  patchContainer: (patch) => set((s) => ({ container: { ...s.container, ...patch } })),
  setFleetEnabled: (fleetEnabled) => set({ fleetEnabled }),
  setFleet: (fleet) => set({ fleet }),
  setFleetMaxTotal: (fleetMaxTotal) => set({ fleetMaxTotal }),
  setGoods: (goods) => set({ goods }),
  addGoods: (g) => set((s) => ({ goods: [...s.goods, g], goodsSeq: Math.max(s.goodsSeq, g.id) })),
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
  setMode: (mode) => set({ mode }),
  setManual: (manual) =>
    set((s) => ({ manual, manualSeq: Math.max(s.manualSeq, ...manual.map((m) => m.key), 0) })),
  setManualErrorKeys: (keys) => set({ manualErrorKeys: keys }),
  setResult: (result) => set({ result }),
  setLastAuto: (result) => set({ lastAuto: result }),
  setPlanIdx: (idx) => set({ planIdx: idx }),
  setComputing: (computing, calcState) =>
    set((s) => ({ computing, calcState: calcState ?? s.calcState })),
  setCalcState: (text) => set({ calcState: text }),
  setProgress: (progress) => set({ progress }),
  setActiveContainer: (idx) => set({ activeContainer: idx }),
  setDetailCollapsed: (collapsed) => set({ detailCollapsed: collapsed }),
  setShade: (shade) => set({ shade }),
  setHudCollapsed: (collapsed) => set({ hudCollapsed: collapsed }),
  setMobilePanel: (panel) => set({ mobilePanel: panel }),
  setIsMobile: (mobile) => set({ isMobile: mobile }),
  setSelection: (sel) => set({ selection: sel }),
  setSelectedGoodId: (id) => set({ selectedGoodId: id }),
  requestFocus: (sel) => set((s) => ({ focus: { ...sel, seq: (s.focus?.seq ?? 0) + 1 } })),
  clearFocus: () => set({ focus: null }),
  setAiStatus: (configured, model) => set({ aiConfigured: configured, aiModel: model }),
  resetAfterResult: (result) =>
    set({
      result,
      activeContainer: 0,
      selection: null,
      detailCollapsed: false,
    }),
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

export function newGoodsId(): number {
  return useAppStore.getState().nextGoodsId();
}


/** 导出可用态：有结果、非计算中，且手动模式下无行错误（对应旧版 ge()/btnXls 门控） */
export function selectExportEnabled(s: AppState): boolean {
  if (!s.result) return false;
  if (s.computing) return false;
  if (s.mode === "manual" && s.manualErrorKeys.length > 0) return false;
  return true;
}
