"use client";

import { useEffect, useRef, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { useT } from "@/lib/i18n/useT";
import { clamp } from "@/lib/layoutStore";
import { useAppStore } from "@/lib/store";

type Props = {
  className: string;
  orientation: "horizontal" | "vertical";
  value: number;
  min: number;
  max: number;
  defaultValue: number;
  collapseBelow?: number;
  collapsed?: boolean;
  disabled?: boolean;
  reverse?: boolean;
  targetRef: RefObject<HTMLElement | null>;
  cssVar: `--${string}`;
  onCommit: (value: number | null) => void;
  onCollapse?: () => void;
  ariaLabel: string;
  ariaControls: string;
};

type Drag = {
  pointerId: number;
  origin: number;
  raw: number;
  initialValue: number;
  initialStyle: string;
  frame: number;
  handle: HTMLDivElement;
  target: HTMLElement;
};

export function Splitter({ className, orientation, value, min, max, defaultValue, collapseBelow, collapsed, disabled,
  reverse, targetRef, cssVar, onCommit, onCollapse, ariaLabel, ariaControls }: Props) {
  const isMobile = useAppStore((s) => s.isMobile);
  const { t } = useT();
  const drag = useRef<Drag | null>(null);
  const vertical = orientation === "vertical";

  const cleanUp = (active: Drag) => {
    cancelAnimationFrame(active.frame);
    delete document.documentElement.dataset.resizing;
    delete active.handle.dataset.dragging;
    delete active.handle.dataset.snap;
    active.handle.setAttribute("aria-valuenow", String(Math.round(active.initialValue)));
    if (active.handle.hasPointerCapture(active.pointerId)) active.handle.releasePointerCapture(active.pointerId);
  };

  useEffect(() => () => {
    const active = drag.current;
    if (!active) return;
    drag.current = null;
    active.target.style.setProperty(cssVar, active.initialStyle);
    cleanUp(active);
  }, [cssVar, isMobile]);

  if (isMobile) return null;

  const coordinate = (event: PointerEvent<HTMLDivElement>) => vertical ? event.clientX : event.clientY;
  const snap = (raw: number) => collapseBelow !== undefined && raw < collapseBelow;
  const apply = (active: Drag) => {
    const snapping = snap(active.raw);
    const next = collapsed && snapping ? active.initialValue : clamp(active.raw, min, max);
    active.target.style.setProperty(cssVar, `${next}px`);
    active.handle.setAttribute("aria-valuenow", String(Math.round(next)));
    if (snapping) active.handle.dataset.snap = "collapse";
    else delete active.handle.dataset.snap;
  };

  const finish = (cancel = false) => {
    const active = drag.current;
    if (!active) return;
    drag.current = null;
    active.target.style.setProperty(cssVar, active.initialStyle);
    cleanUp(active);
    if (cancel || active.raw === active.initialValue) return;
    if (snap(active.raw)) {
      if (!collapsed) onCollapse?.();
    } else {
      onCommit(clamp(active.raw, min, max));
    }
  };

  const handleKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (drag.current) {
      if (event.key === "Escape") {
        event.preventDefault();
        finish(true);
      }
      return;
    }
    const positive = vertical ? "ArrowRight" : "ArrowDown";
    const negative = vertical ? "ArrowLeft" : "ArrowUp";
    const step = (event.shiftKey ? 32 : 8) * (reverse ? -1 : 1);
    switch (event.key) {
      case positive:
        if (!collapsed || step > 0) onCommit(clamp(value + step, min, max));
        break;
      case negative:
        if (!collapsed || step < 0) onCommit(clamp(value - step, min, max));
        break;
      case "Home": onCommit(min); break;
      case "End": onCommit(max); break;
      case "Enter":
        if (!onCollapse) return;
        onCollapse();
        break;
      default: return;
    }
    event.preventDefault();
  };

  return <div
    className={`splitter ${className}`}
    tabIndex={disabled ? -1 : 0}
    role="separator"
    aria-disabled={disabled || undefined}
    aria-orientation={orientation}
    aria-label={ariaLabel}
    aria-controls={ariaControls}
    aria-valuenow={Math.round(value)}
    aria-valuemin={Math.round(collapsed ? Math.min(min, value) : min)}
    aria-valuemax={Math.round(max)}
    title={t("layout.splitterHint")}
    onKeyDown={disabled ? undefined : handleKey}
    onDoubleClick={() => {
      if (disabled) return;
      targetRef.current?.style.setProperty(cssVar, `${defaultValue}px`);
      onCommit(null);
    }}
    onPointerDown={(event) => {
      const target = targetRef.current;
      if (disabled || event.button !== 0 || !target || document.documentElement.dataset.resizing) return;
      event.preventDefault();
      const handle = event.currentTarget;
      handle.focus({ preventScroll: true });
      handle.setPointerCapture(event.pointerId);
      drag.current = { pointerId: event.pointerId, origin: coordinate(event), raw: value, initialValue: value,
        initialStyle: target.style.getPropertyValue(cssVar), frame: 0, handle, target };
      handle.dataset.dragging = "";
      document.documentElement.dataset.resizing = vertical ? "col" : "row";
    }}
    onPointerMove={(event) => {
      const active = drag.current;
      if (!active || active.pointerId !== event.pointerId) return;
      active.raw = active.initialValue + (coordinate(event) - active.origin) * (reverse ? -1 : 1);
      if (!active.frame) active.frame = requestAnimationFrame(() => {
        active.frame = 0;
        apply(active);
      });
    }}
    onPointerUp={(event) => {
      const active = drag.current;
      if (!active || active.pointerId !== event.pointerId) return;
      active.raw = active.initialValue + (coordinate(event) - active.origin) * (reverse ? -1 : 1);
      finish();
    }}
    onPointerCancel={(event) => { if (drag.current?.pointerId === event.pointerId) finish(true); }}
    onLostPointerCapture={(event) => { if (drag.current?.pointerId === event.pointerId) finish(); }}
  />;
}
