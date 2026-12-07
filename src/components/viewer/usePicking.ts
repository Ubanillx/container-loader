"use client";

import { useEffect, type RefObject } from "react";
import * as THREE from "three";
import type { SelectionRef } from "@/lib/store";
import type { ViewerSceneController } from "./useViewerScene";

/**
 * 3D 拾取（对应旧版 canvas3d pointerdown/click/pointermove，app.deobf.js:3140-3190）：
 * - pointerdown 记录起点，click 位移 >10px 不选中（拖动旋转不误触）；
 * - 命中带 userData.boxIdx 的对象 → setSelection；点空处取消选中（旧版 tt()）；
 * - 悬停 pointer 光标，50ms 节流；拖动中（buttons）不处理。
 * 实际选中框与浮层由 selection store 驱动，场景重建在 useViewerScene 内完成。
 */
export interface UsePickingOptions {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  controllerRef: RefObject<ViewerSceneController | null>;
  activeContainer: number;
  setSelection: (selection: SelectionRef | null) => void;
  onPickContainer?: (containerIdx: number) => void;
}

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();

function pickObject(
  controller: ViewerSceneController,
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number
): { boxIdx?: number; containerIdx?: number; part?: string } | null {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  pointer.set(
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -((clientY - rect.top) / rect.height) * 2 + 1
  );
  raycaster.setFromCamera(pointer, controller.camera);
  const hits = raycaster.intersectObjects(controller.scene.children, true);
  for (const hit of hits) {
    const { boxIdx, containerIdx, part } = hit.object.userData ?? {};
    if (boxIdx !== undefined || part === "containerBadge") return { boxIdx, containerIdx, part };
  }
  return null;
}

export function usePicking({
  canvasRef,
  controllerRef,
  activeContainer,
  setSelection,
  onPickContainer,
}: UsePickingOptions): void {
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let pointerStart: { x: number; y: number } | null = null;
    let lastHover = 0;

    const onPointerDown = (event: PointerEvent): void => {
      pointerStart = { x: event.clientX, y: event.clientY };
    };

    const onClick = (event: MouseEvent): void => {
      if (!pointerStart) return;
      if (Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) > 10) return;
      const controller = controllerRef.current;
      if (!controller) return;
      const hit = pickObject(controller, canvas, event.clientX, event.clientY);
      if (hit?.part === "containerBadge" && hit.containerIdx !== undefined) {
        onPickContainer?.(hit.containerIdx);
      } else if (hit?.boxIdx === undefined) {
        setSelection(null);
      } else {
        setSelection({ containerIdx: hit.containerIdx ?? activeContainer, itemIdx: hit.boxIdx });
      }
    };

    const onPointerMove = (event: PointerEvent): void => {
      if (event.buttons) return;
      const controller = controllerRef.current;
      if (!controller) return;
      const now = performance.now();
      if (now - lastHover < 50) return;
      lastHover = now;
      const hit = pickObject(controller, canvas, event.clientX, event.clientY);
      canvas.style.cursor = hit ? "pointer" : "";
    };

    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("click", onClick);
    canvas.addEventListener("pointermove", onPointerMove);
    return () => {
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("click", onClick);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.style.cursor = "";
    };
  }, [canvasRef, controllerRef, activeContainer, setSelection, onPickContainer]);
}
