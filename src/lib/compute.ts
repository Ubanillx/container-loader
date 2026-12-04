"use client";

import { kgToGrams, num } from "./format";
import { validateGoodsListForCompute } from "./goods";
import { useAppStore } from "./store";
import { translate } from "./i18n/useT";
import { DEFAULT_TIME_BUDGET_MS } from "./packing/constants";
import { runPackingJob, type PackingHandle } from "./packing/client";
import type { PackingJob, PackingResult } from "./packing/types";
import { getFleetDimensions, validateFleetConfig } from "./fleetConfig";

let activeHandle: PackingHandle | null = null;

function inputSignature(state: ReturnType<typeof useAppStore.getState>): string {
  return JSON.stringify([
    state.goods, { ...state.container, advOpen: undefined }, state.fleetEnabled ? state.fleet : null,
    state.fleetEnabled ? state.fleetMaxTotal : null, state.planIdx, state.mode, state.lang,
  ]);
}

/** 取消计算（保留此前的装载方案） */
export function cancelAutoCompute(): void {
  const s = useAppStore.getState();
  if (activeHandle) {
    activeHandle.cancel();
    activeHandle = null;
  }
  if (s.computing) {
    s.setComputing(false);
    s.setProgress(null);
    s.setCalcState(translate(s.lang, "calc.cancelled"));
  }
}

/** 自动装载计算（对应原版 ye()） */
export function runAutoCompute(): void {
  const store = useAppStore.getState();
  const { lang } = store;
  const t = (key: string, vars?: Record<string, string | number>) => translate(lang, key, vars);

  if (store.computing) {
    cancelAutoCompute();
    return;
  }

  const c = store.container;
  let spec = {
    name: c.ctype,
    l: num(c.cl),
    w: num(c.cw),
    h: num(c.ch),
    maxLoad: kgToGrams(c.cm),
    doorW: num(c.cdw),
    doorH: num(c.cdh),
    sameSkuStackOnly: c.sameSkuStackOnly,
    uniformOrientation: c.uniformOrientation,
    zonePacking: c.zonePacking,
    zoneOverlap: c.zoneOverlapMode === "custom" ? Math.max(0, num(c.zoneOverlapLen)) : 0,
    noLooseOnPallet: c.noLooseOnPallet,
    singleContainer: c.singleContainer,
    balanceLength: c.balanceLength,
  };
  const gap = num(c.cgap);
  const order = c.packOrder;
  if (store.fleetEnabled) {
    if (store.fleet.length === 0) {
      alert(t("setup.fleetEmpty"));
      return;
    }
    if (!validateFleetConfig(store.fleet, store.fleetMaxTotal, gap)) {
      alert(t("setup.fleetInvalid"));
      return;
    }
  } else {
    const values = [spec.l, spec.w, spec.h, spec.maxLoad, spec.doorW, spec.doorH, gap];
    if (
      !values.every(Number.isFinite) ||
      Math.min(spec.l, spec.w, spec.h, spec.maxLoad, spec.doorW, spec.doorH) <= 0 ||
      gap * 2 >= Math.min(spec.l, spec.w)
    ) {
      alert(t("alert.containerInvalid"));
      return;
    }
  }

  const fleet = store.fleetEnabled
    ? store.fleet.map((option) => {
        const dimensions = getFleetDimensions(option)!;
        return {
          ...option,
          spec: {
            ...spec,
            name: option.name?.trim() || option.type,
            l: dimensions.l,
            w: dimensions.w,
            h: dimensions.h,
            maxLoad: kgToGrams(dimensions.maxLoad),
            doorW: dimensions.doorW,
            doorH: dimensions.doorH,
            singleContainer: true,
          },
        };
      })
    : undefined;
  if (fleet) spec = fleet[0].spec;

  if (store.goods.length === 0) {
    alert(t("empty.stepCargo"));
    return;
  }

  try {
    validateGoodsListForCompute(store.goods);
  } catch (e) {
    alert((e as Error).message);
    return;
  }

  if (typeof Worker === "undefined") {
    alert(t("alert.workerUnsupported"));
    return;
  }

  const job: PackingJob = {
    goods: structuredClone(store.goods),
    spec,
    gap,
    order,
    sameSkuStackOnly: c.sameSkuStackOnly,
    uniformOrientation: c.uniformOrientation,
    lang,
    planIndex: store.planIdx,
    timeBudgetMs: DEFAULT_TIME_BUDGET_MS,
    fleet,
    fleetMaxTotal: store.fleetEnabled ? store.fleetMaxTotal ?? undefined : undefined,
  };

  if (store.isMobile) {
    store.setMobilePanel("result");
  }

  store.setComputing(true, t("calc.preparing"));

  const submittedInputs = inputSignature(store);

  activeHandle = runPackingJob(job, {
    onProgress: (progress) => {
      const cur = useAppStore.getState();
      cur.setProgress({ ...progress });
      if (progress.phase === "auto") {
        cur.setCalcState(t("calc.estimating"));
      } else if (progress.phase === "packing") {
        cur.setCalcState(t("calc.comparing", { done: progress.completed, total: progress.total }));
      }
    },
    onResult: (result, resultGoods) => {
      activeHandle = null;
      const cur = useAppStore.getState();
      cur.setComputing(false);
      cur.setProgress(null);
      if (inputSignature(cur) !== submittedInputs) {
        cur.setCalcState(t("calc.inputChanged"));
        return;
      }
      cur.replaceGoodsList(resultGoods);
      applyResult(cur, result, t);
    },
    onError: (message, kind) => {
      activeHandle = null;
      const cur = useAppStore.getState();
      cur.setComputing(false);
      cur.setProgress(null);
      if (kind === "timeout") {
        cur.setCalcState(t("calc.timeout"));
        return;
      }
      cur.setCalcState(t("calc.failedRetained"));
      alert(message);
    },
  });
}

function applyResult(
  store: ReturnType<typeof useAppStore.getState>,
  result: PackingResult,
  t: (key: string, vars?: Record<string, string | number>) => string
): void {
  const maxRows = Math.max(
    result.unplaced.length,
    ...result.containers.map((c) => c.items.length),
    0
  );
  store.setLastAuto(result);
  store.resetAfterResult(result);
  store.setDetailCollapsed(maxRows > 20);
  let stateText = t("calc.complete");
  if (result.autoFilled) stateText += t("calc.autoQty", { qty: result.autoFilled.qty });
  if (result.budgetExhausted || result.fleetBudgetExhausted) stateText += t("calc.budgetLimited");
  store.setCalcState(stateText);
  if (store.isMobile) {
    store.setMobilePanel(result.containers.length > 0 ? "preview" : "result");
  }
}
