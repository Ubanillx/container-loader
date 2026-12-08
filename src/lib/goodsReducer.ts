"use client";

/**
 * 货物卡与柜型卡的联动编排（对应旧版 app.deobf.js:387-485、St/Bt/Mt）。
 *
 * 规则表（计划 §6.5）：
 * - checkbox（运输标志）：S() 归一 + 整卡重渲染 + St()（350ms 理论容量）
 * - isPallet 切换：立即重算托盘预览（R/H），不重置朝向选择；随后 St()
 * - 尺寸/重量/托盘字段：500ms 后托盘预览（R/H）+ 朝向下拉 + Mt()
 * - 其余字段（name/priority/orientation/palletFace…）：St()（350ms 理论容量）
 * - 柜型/柜门/内尺寸变化：Bt()（350ms 全部托盘预览 + Mt()）
 *
 * 防抖计时器集中在模块级（旧版同样是全局 kt/Et/$t），组件卸载不会丢失最后一次触发；
 * 理论容量的实际计算由 TheoryCapacityBox 注册的 runner 执行。
 */
import { useState } from "react";
import { applyNumberField, toggleHandlingMark } from "./goods";
import { resolvePerPallet, type PalletSpec } from "./packing/pallet";
import { applySelectedOrientations, type OrientationCode } from "./packing/orientation";
import type { CargoShape, Goods, Unit } from "./packing/types";
import { useAppStore } from "./store";
import { kgToGrams } from "./format";

/** St() 的 350ms */
export const DEBOUNCE_THEORY_MS = 350;
/** 旧版尺寸/重量/托盘字段的 500ms */
export const DEBOUNCE_PALLET_MS = 500;

/** 500ms 后需要重算托盘预览 + 朝向下拉的字段（旧版 app:459 的数组） */
export const PALLET_PREVIEW_FIELDS: ReadonlySet<string> = new Set([
  "l",
  "w",
  "h",
  "h2",
  "l2",
  "weight",
  "maxLayers",
  "maxTopWeight",
  "palletL",
  "palletW",
  "palletPerLayer",
  "palletLayers",
  "perPallet",
  "palletMaxLoad",
  "palletWeight",
  "palletH",
]);

// ---------------------------------------------------------------------------
// 字段写入（全部原地修改 store 中的 good，调用方经 updateGoods 落库）
// ---------------------------------------------------------------------------

/** checkbox：先写值，再按旧版规则联动并归一化 */
export function applyGoodsCheckbox(g: Goods, field: string, checked: boolean): void {
  toggleHandlingMark(g, field as keyof Goods, checked);
}

/** number：尺寸类按当前单位换算回 mm；perPallet 联动 perPalletManual */
export function applyGoodsNumber(g: Goods, field: string, rawValue: number, unit: Unit): void {
  applyNumberField(g, field, rawValue, unit);
}

export function applyGoodsName(g: Goods, value: string): void {
  g.name = value;
}

export function applyGoodsShape(g: Goods, shape: CargoShape): void {
  if (shape !== "l_shaped") delete g.l2;
  if (g.shape === "l_shaped" && shape !== "l_shaped") delete g.h2;
  if (shape === "box") {
    delete g.shape;
    delete g.h2;
    delete g.allowWedgePair;
  } else {
    g.shape = shape;
    if (shape === "triangle") g.h2 ??= 0;
  }
}

export function applyGoodsPriority(g: Goods, value: number): void {
  g.priority = Number.isFinite(value) ? value : 2;
}

export function applyGoodsOrientationCodes(g: Goods, codes: readonly OrientationCode[]): void {
  applySelectedOrientations(g, codes);
}

export function applyGoodsPalletFace(g: Goods, value: string): void {
  g.palletFace = value === "long" || value === "short" ? value : "";
}

/** 输入框草稿（cm 小数、清空重输时保留原始文本，失焦后回落到 store 值） */
export interface NumberDraft {
  value: string;
  onChange: (text: string) => void;
  onBlur: () => void;
}

export function useNumberDraft(display: number | ""): NumberDraft {
  const [draft, setDraft] = useState<string | null>(null);
  return {
    value: draft ?? (display === "" ? "" : String(display)),
    onChange: setDraft,
    onBlur: () => setDraft(null),
  };
}

// ---------------------------------------------------------------------------
// 理论容量调度（St/Mt）
// ---------------------------------------------------------------------------

let theoryRunner: (() => void) | null = null;
let theoryTimer: ReturnType<typeof setTimeout> | null = null;

/** TheoryCapacityBox 挂载时注册；卸载时传 null 注销 */
export function registerTheoryRecompute(runner: (() => void) | null): void {
  theoryRunner = runner;
}

export function scheduleTheoryRecompute(delay: number = DEBOUNCE_THEORY_MS): void {
  if (theoryTimer) clearTimeout(theoryTimer);
  theoryTimer = setTimeout(() => {
    theoryTimer = null;
    theoryRunner?.();
  }, delay);
}

export function recomputeTheoryNow(): void {
  if (theoryTimer) {
    clearTimeout(theoryTimer);
    theoryTimer = null;
  }
  theoryRunner?.();
}

// ---------------------------------------------------------------------------
// 托盘预览（R/H）：resolvePerPallet 会把 palletResolvedLayers/perPallet 等写回 good
// ---------------------------------------------------------------------------

let palletTimer: ReturnType<typeof setTimeout> | null = null;
let containerTimer: ReturnType<typeof setTimeout> | null = null;
let internalWriteDepth = 0;

/** 内部回写（理论容量/托盘预览写 store）不应再触发订阅侧的理论重算 */
export function withInternalWrite<T>(fn: () => T): T {
  internalWriteDepth += 1;
  try {
    return fn();
  } finally {
    internalWriteDepth -= 1;
  }
}

export function isInternalWrite(): boolean {
  return internalWriteDepth > 0;
}

export function hasPendingPalletPreview(): boolean {
  return palletTimer !== null;
}

export function currentPalletSpec(): PalletSpec {
  const { container: c, mode } = useAppStore.getState();
  return {
    h: Math.max(0, Number(c.ch) || 0),
    topGap: mode === "auto" ? c.topGap : 0,
    strictStackLayers: c.strictStackLayers,
    doorW: Math.max(0, Number(c.cdw) || 0),
    doorH: Math.max(0, Number(c.cdh) || 0),
    maxLoad: kgToGrams(c.cm),
  };
}

/** R()：单张托货卡片（同步写回 good） */
export function syncPalletGood(id: number, spec?: PalletSpec): void {
  const state = useAppStore.getState();
  const good = state.goods.find((g) => g.id === id);
  if (!good || !good.isPallet) return;
  const palletSpec = spec ?? currentPalletSpec();
  withInternalWrite(() => {
    state.updateGoods(id, (g) => {
      resolvePerPallet(g, palletSpec);
    });
  });
}

/** Bt()：柜型参数变化后重算全部托货预览 */
export function syncAllPalletGoods(): void {
  const state = useAppStore.getState();
  // Fleet candidates resolve pallets against their own dimensions in the worker.
  if (state.mode === "auto" && state.fleetEnabled) return;
  const ids = state.goods.filter((g) => g.isPallet).map((g) => g.id);
  if (!ids.length) return;
  const spec = currentPalletSpec();
  withInternalWrite(() => {
    for (const id of ids) {
      state.updateGoods(id, (g) => {
        resolvePerPallet(g, spec);
      });
    }
  });
}

/** 尺寸/重量/托盘字段的 500ms 触发点：托盘预览 + Mt()（旧版同一回调） */
export function schedulePalletPreview(id: number): void {
  if (palletTimer) clearTimeout(palletTimer);
  palletTimer = setTimeout(() => {
    palletTimer = null;
    syncPalletGood(id);
    recomputeTheoryNow();
  }, DEBOUNCE_PALLET_MS);
}

/** 数值字段统一触发点：500ms 托盘预览或 350ms 理论容量 */
export function scheduleFieldRecompute(id: number, field: string): void {
  if (PALLET_PREVIEW_FIELDS.has(field)) {
    schedulePalletPreview(id);
  } else {
    scheduleTheoryRecompute(DEBOUNCE_THEORY_MS);
  }
}

/** 柜型/柜门/内尺寸变化的 350ms 触发点（旧版 Bt：全部托货预览 + Mt） */
export function scheduleContainerSetupSync(): void {
  if (containerTimer) clearTimeout(containerTimer);
  containerTimer = setTimeout(flushContainerSetupSync, DEBOUNCE_THEORY_MS);
}

export function flushContainerSetupSync(): void {
  if (!containerTimer) return;
  clearTimeout(containerTimer);
  containerTimer = null;
  syncAllPalletGoods();
  recomputeTheoryNow();
}
