"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useSyncExternalStore, type RefObject } from "react";
import { clamp, dockBounds, DOCK_BAR_HEIGHT, leftBounds, LEFT_RAIL_WIDTH, useLayoutStore } from "@/lib/layoutStore";

const readViewport = () => `${window.innerWidth}:${window.innerHeight}`;
const serverViewport = () => "1440:900";

export function useWorkbenchLayout({ workspaceRef, manual, isMobile, hasResult, revealDock }: {
  workspaceRef: RefObject<HTMLDivElement | null>; manual: boolean; isMobile: boolean; hasResult: boolean;
  revealDock: boolean;
}) {
  const focusTarget = useRef<string | null>(null);
  const subscribeViewport = useCallback((listener: () => void) => {
    function onResize() {
      if (window.innerWidth >= 1024 && !dockBounds(window.innerHeight - 48).fits &&
          document.activeElement?.closest("#evidenceDock") && !document.activeElement.closest("[data-dock-expand]")) {
        focusTarget.current = "[data-dock-expand]";
      }
      listener();
    }
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const [width, height] = useSyncExternalStore(subscribeViewport, readViewport, serverViewport).split(":").map(Number);
  const state = useLayoutStore();
  const left = leftBounds(width, manual);
  const dock = dockBounds(height - 48);
  const leftCollapsed = !isMobile && state.leftCollapsed;
  const dockCollapsed = !isMobile && (state.dockCollapsed || (!dock.fits && !revealDock));
  const dockMax = !isMobile && !dockCollapsed && state.dockMax;
  const leftWidth = leftCollapsed ? LEFT_RAIL_WIDTH : clamp((manual ? state.leftWManual : state.leftW) ?? left.defaultValue, left.min, left.max);
  const dockHeight = dockCollapsed ? DOCK_BAR_HEIGHT : dockMax ? dock.max
    : clamp(state.dockH ?? dock.defaultValue, dock.min, dock.max);

  useLayoutEffect(() => {
    if (!useLayoutStore.persist?.hasHydrated()) void useLayoutStore.persist?.rehydrate();
  }, []);

  useLayoutEffect(() => {
    const workspace = workspaceRef.current;
    workspace?.style.setProperty("--left-w", `${leftWidth}px`);
    workspace?.style.setProperty("--dock-h", `${dockHeight}px`);
  }, [workspaceRef, leftWidth, dockHeight]);

  useLayoutEffect(() => {
    if (!focusTarget.current) return;
    const candidates = workspaceRef.current?.querySelectorAll<HTMLElement>(focusTarget.current);
    if (candidates) Array.from(candidates).find((element) => element.getClientRects().length)?.focus({ preventScroll: true });
    focusTarget.current = null;
  }, [workspaceRef, leftCollapsed, dockCollapsed]);

  const setLeftCollapsed = useCallback((collapsed: boolean) => {
    if (collapsed === useLayoutStore.getState().leftCollapsed) return;
    if (document.activeElement?.closest("#leftCol")) {
      focusTarget.current = collapsed ? "[data-left-expand]" : "[data-left-collapse]";
    }
    useLayoutStore.setState({ leftCollapsed: collapsed });
  }, []);

  const toggleDock = useCallback(() => {
    if (!hasResult || (!dock.fits && !revealDock)) return;
    const { dockCollapsed } = useLayoutStore.getState();
    if (document.activeElement?.closest("#evidenceDock")) {
      focusTarget.current = dockCollapsed ? "[data-dock-collapse]" : "[data-dock-expand]";
    }
    useLayoutStore.setState({ dockCollapsed: !dockCollapsed });
  }, [dock.fits, hasResult, revealDock]);

  useEffect(() => {
    if (isMobile) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      if (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest("input, textarea"))) return;
      const key = event.key.toLowerCase();
      if (key === "b") {
        event.preventDefault();
        setLeftCollapsed(!useLayoutStore.getState().leftCollapsed);
      } else if (key === "j" && hasResult) {
        event.preventDefault();
        toggleDock();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [hasResult, isMobile, setLeftCollapsed, toggleDock]);

  return {
    left, leftWidth, leftCollapsed, dock, dockHeight, dockCollapsed, dockMax, setLeftCollapsed, toggleDock,
    resizeLeft: (value: number | null) => useLayoutStore.setState(manual
      ? { leftWManual: value, leftCollapsed: false }
      : { leftW: value, leftCollapsed: false }),
    resizeDock: (value: number | null) => {
      if (dock.fits) useLayoutStore.setState({ dockH: value, dockCollapsed: false, dockMax: false, dockRestoreH: null });
    },
    toggleDockMax: () => {
      const { dockMax, dockH, dockRestoreH } = useLayoutStore.getState();
      useLayoutStore.setState(dockMax
        ? { dockMax: false, dockH: dockRestoreH, dockRestoreH: null }
        : { dockMax: true, dockCollapsed: false, dockRestoreH: dockH });
    },
  };
}
