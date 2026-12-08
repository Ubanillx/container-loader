"use client";

import { num } from "./format";
import { translate } from "./i18n/translate";
import { buildManualContainerSpec, buildManualResult, isCurrentManualPreview, manualValidationFor, retainManualRemovals, validateManualContainerSpec, type ManualBuildResult } from "./packing/manual";
import type { ManualRowError } from "./packing/types";
import { validateGoodsInput } from "./packing/validate";
import { useAppStore } from "./store";

export { buildManualResult, orientationFromItem, type ManualBuildResult } from "./packing/manual";

/** 手动校验展示状态（旧版 manualErrors 区域；错误行 key 另行写入 store） */
export interface ManualValidationSnapshot {
  seq: number;
  visible: boolean;
  errors: ManualRowError[];
  okCount: number;
}

const initialSnapshot: ManualValidationSnapshot = {
  seq: 0,
  visible: false,
  errors: [],
  okCount: 0,
};

let snapshot: ManualValidationSnapshot = initialSnapshot;
const listeners = new Set<() => void>();

export function getManualValidationSnapshot(): ManualValidationSnapshot {
  return snapshot;
}

export function subscribeManualValidation(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function publish(patch: Omit<ManualValidationSnapshot, "seq">): void {
  snapshot = { ...patch, seq: snapshot.seq + 1 };
  for (const listener of listeners) listener();
}

/** 清空手动行后隐藏校验区（旧版 btnMClear 的 ve([],0)+hidden） */
export function hideManualValidation(): void {
  publish({ visible: false, errors: [], okCount: 0 });
}

let validationTimer: ReturnType<typeof setTimeout> | null = null;

/** 500ms 防抖自动校验（原 Me） */
export function scheduleManualCompute(): void {
  if (validationTimer) clearTimeout(validationTimer);
  validationTimer = setTimeout(() => {
    validationTimer = null;
    runManualCompute();
  }, 500);
}

export function cancelManualCompute(): void {
  if (validationTimer) {
    clearTimeout(validationTimer);
    validationTimer = null;
  }
}

export function shouldValidateManualOnMount({ manual, result, manualValidation }: ReturnType<typeof useAppStore.getState>): boolean {
  return manual.length > 0 && !result && manualValidation === undefined;
}

export function syncManualValidationSnapshot(errors: ManualRowError[], okCount: number): void {
  cancelManualCompute();
  publish({ visible: true, errors, okCount });
}

/** 手动校验并生成结果（原 $e） */
export function runManualCompute(): void {
  cancelManualCompute();
  const store = useAppStore.getState();
  const lang = store.lang;
  const t = (key: string, vars?: Record<string, string | number>) => translate(lang, key, vars);

  const spec = buildManualContainerSpec(store.container, store.goods);
  const gap = num(store.container.cgap);
  if (!validateManualContainerSpec(spec, gap)) {
    alert(t("alert.containerInvalid"));
    return;
  }

  try {
    validateGoodsInput(store.goods, lang);
  } catch (e) {
    alert((e as Error).message);
    return;
  }

  const rows = store.manual;
  if (!rows.length && !isCurrentManualPreview(store)) {
    alert(t("errors.addBoxesFirst"));
    return;
  }

  let built: ManualBuildResult;
  try {
    built = retainManualRemovals(store, buildManualResult(spec, gap, rows, store.goods));
  } catch (e) {
    alert((e as Error).message);
    return;
  }

  const { result, rowErrors } = built;
  const container = result.containers[0];
  store.resetAfterResult(result);
  store.setDetailCollapsed(container.items.length > 20);
  const manualValidation = manualValidationFor(store, built);
  useAppStore.setState({ manualValidation, manualErrorKeys: manualValidation.errorKeys });
  store.setCalcState(
    rowErrors.length
      ? t("manual.validationFailed", { n: rowErrors.length })
      : t("manual.validationPassed")
  );
  if (store.isMobile) {
    store.setMobilePanel("result");
  }
  syncManualValidationSnapshot(rowErrors, manualValidation.okCount);
}
