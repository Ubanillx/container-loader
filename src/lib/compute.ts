"use client";

import { validateGoodsListForCompute } from "./goods";
import { flushContainerSetupSync } from "./goodsReducer";
import { useAppStore } from "./store";
import { translate } from "./i18n/useT";
import { buildPackingJob, recomputePlanIndex } from "./packing/job";
import { planError } from "./packing/loadPlan";
import { runPackingJob, type PackingHandle } from "./packing/client";
import { packingStepKey } from "./packing/progress";
import type { PackingResult } from "./packing/types";
import { containerSourceSignature } from "./fleetConfig";
import { useLayoutStore } from "./layoutStore";

let activeHandle: PackingHandle | null = null;

function inputSignature(state: ReturnType<typeof useAppStore.getState>): string {
  return JSON.stringify([
    state.goods, containerSourceSignature(state), state.planIdx, state.lang,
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
    s.setComputing(false, translate(s.lang, "calc.cancelled"));
  }
}

/** 自动装载计算（对应原版 ye()） */
export function runAutoCompute({ onSuccess, onStart, keepMobilePanel = false, selectedPlanIndex }: {
  onSuccess?: () => void;
  onStart?: () => void;
  keepMobilePanel?: boolean;
  selectedPlanIndex?: number;
} = {}): void {
  const store = useAppStore.getState();
  const { lang } = store;
  const t = (key: string, vars?: Record<string, string | number>) => translate(lang, key, vars);

  if (store.computing) {
    cancelAutoCompute();
    return;
  }

  flushContainerSetupSync();
  const packingInputs = useAppStore.getState();
  if (packingInputs.container.loadPlan) {
    const error = planError(packingInputs.container.loadPlan, packingInputs.goods, packingInputs.fleet, packingInputs.fleetMaxTotal);
    if (error) {
      alert(t(error));
      return;
    }
  }
  // A plain recompute carries no card choice: it must resolve the default
  // recommendation like the MCP entry does. Only an explicit card click passes
  // selectedPlanIndex, and that still wins inside the engine.
  const job = buildPackingJob({ ...packingInputs, planIdx: recomputePlanIndex(packingInputs.planIdx, selectedPlanIndex) }, lang, selectedPlanIndex);
  if (!job) {
    alert(t(store.fleet.length ? "setup.fleetInvalid" : "setup.fleetEmpty"));
    return;
  }

  if (packingInputs.goods.length === 0) {
    alert(t("empty.stepCargo"));
    return;
  }

  try {
    validateGoodsListForCompute(packingInputs.goods, lang);
  } catch (e) {
    alert((e as Error).message);
    return;
  }

  if (typeof Worker === "undefined") {
    alert(t("alert.workerUnsupported"));
    return;
  }

  if (store.isMobile && !keepMobilePanel) {
    store.setMobilePanel("result");
  }

  store.setComputing(true, t("calc.preparing"));
  onStart?.();

  const submittedInputs = inputSignature(packingInputs);

  const handle = runPackingJob(job, {
    onProgress: (progress) => {
      const cur = useAppStore.getState();
      if (!cur.computing) return;
      cur.setProgress(progress);
      if (progress.stepId && progress.phase !== "done") {
        const title = t(packingStepKey(progress.stepId, progress.mode));
        if (title !== cur.calcState) cur.setCalcState(title);
      } else if (progress.phase === "auto") {
        cur.setCalcState(t("calc.estimating"));
      } else if (progress.phase === "packing") {
        cur.setCalcState(t("calc.comparing", { done: progress.completed, total: progress.total }));
      }
    },
    onResult: (result, resultGoods) => {
      activeHandle = null;
      const cur = useAppStore.getState();
      cur.setComputing(false);
      if (inputSignature(cur) !== submittedInputs) {
        cur.setCalcState(t("calc.inputChanged"));
        return;
      }
      cur.replaceGoodsList(resultGoods);
      cur.setPlanIdx(result._planSel ?? 0);
      applyResult(cur, result, t);
      onSuccess?.();
    },
    onError: (message, kind) => {
      activeHandle = null;
      const cur = useAppStore.getState();
      if (kind === "timeout") {
        cur.setComputing(false, t("calc.timeout"));
        return;
      }
      cur.setComputing(false, t("calc.failedRetained"));
      alert(message);
    },
  });
  if (useAppStore.getState().computing) activeHandle = handle;
}

function applyResult(
  store: ReturnType<typeof useAppStore.getState>,
  result: PackingResult,
  t: (key: string, vars?: Record<string, string | number>) => string
): void {
  const maxRows = Math.max(0, ...result.containers.map((c) => c.items.length));
  store.setLastAuto(result);
  store.resetAfterResult(result);
  store.setDetailCollapsed(maxRows > 20);
  if (!result.containers.length && result.unplaced.length) {
    useLayoutStore.setState({ dockTab: "unplaced", dockCollapsed: false });
  }
  let stateText = t("calc.complete");
  if (result.autoFilled) stateText += t("calc.autoQty", { qty: result.autoFilled.qty });
  if (result.budgetExhausted || result.fleetBudgetExhausted) stateText += t("calc.budgetLimited");
  store.setCalcState(stateText);
  if (store.isMobile) {
    store.setMobilePanel(result.containers.length > 0 ? "preview" : "result");
  }
}
