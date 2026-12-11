import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export type DockTab = "summary" | "guide" | "detail" | "unplaced" | "warnings" | "strategy";

type LayoutState = {
  v: 1;
  leftW: number | null;
  leftWManual: number | null;
  leftCollapsed: boolean;
  listRatio: number | null;
  dockH: number | null;
  dockCollapsed: boolean;
  dockMax: boolean;
  dockRestoreH: number | null;
  dockTab: DockTab;
  skuSections: { rules: boolean; marks: boolean };
};

export const LEFT_RAIL_WIDTH = 44;
export const DOCK_BAR_HEIGHT = 36;
export const LEFT_SNAP = 240;
export const DOCK_SNAP = 132;

export const useLayoutStore = create<LayoutState>()(persist<LayoutState>(() => ({
  v: 1,
  leftW: null,
  leftWManual: null,
  leftCollapsed: false,
  listRatio: null,
  dockH: null,
  dockCollapsed: false,
  dockMax: false,
  dockRestoreH: null,
  dockTab: "detail",
  skuSections: { rules: false, marks: false },
}), {
  name: "cl-layout-v1",
  version: 1,
  storage: createJSONStorage(() => localStorage),
  skipHydration: true,
}));

export function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function leftBounds(viewportW: number, manual: boolean) {
  const min = 280;
  const max = Math.max(min, Math.min(560, viewportW - 641));
  const preferred = manual ? clamp(viewportW * 0.32, 420, 520) : clamp(viewportW * 0.25, 320, 400);
  return { min, max, defaultValue: clamp(Math.floor(preferred), min, max) };
}

export function dockBounds(workspaceH: number) {
  const min = 168;
  const fits = workspaceH >= min + 200 + 1;
  // Interpolate the reference sizes where the blueprint's middle breakpoint differs from its percentages.
  const reference = Math.max(0, Math.min((workspaceH - 752) / 100, (1032 - workspaceH) / 180));
  if (workspaceH < 520) return { min, max: min, fits, defaultValue: min };
  const max = Math.max(min, Math.min(Math.round(workspaceH * 0.72 - 14 * reference), workspaceH - 200 - 1));
  const preferred = clamp(Math.round(workspaceH * 0.34 - 6 * reference), 240, 340);
  return { min, max, fits, defaultValue: clamp(preferred, min, max) };
}

export function listBounds(bodyHeight: number, contentHeight: number) {
  const min = 64;
  const max = Math.max(min, bodyHeight - 260 - 1);
  return { min, max, defaultValue: clamp(Math.min(contentHeight, bodyHeight * 0.4), min, max) };
}
