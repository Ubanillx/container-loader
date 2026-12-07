import { translate } from "../i18n/translate";
import type { Lang, PackingProgress, PackingStep, PackingStepId } from "./types";

export type PackingProgressObserver = (progress: PackingProgress) => void;

const UPDATE_INTERVAL_MS = 80;

export function packingStepKey(id: PackingStepId, mode: PackingProgress["mode"]): string {
  if (id === "search") return mode === "fleet" ? "calc.step.searchFleet" : "calc.step.searchSingle";
  return `calc.step.${id}`;
}

export function createPackingProgress(
  lang: Lang, mode: "single" | "fleet", ids: PackingStepId[], total: number,
  observe: PackingProgressObserver,
) {
  const steps: PackingStep[] = ids.map((id) => ({ id, status: "pending" }));
  const number = new Intl.NumberFormat(lang, { maximumFractionDigits: 3 });
  let startedAt = 0;
  let lastUpdate = -Infinity;

  function publish(stepId: PackingStepId, fraction: number | null, completed: number, metrics?: PackingProgress["metrics"]) {
    lastUpdate = performance.now();
    const done = stepId === "validate" && steps.every((step) => step.status === "done" || step.status === "skipped");
    const finished = steps.filter((step) => step.status === "done" || step.status === "skipped").length;
    const ratio = fraction === null ? null : (finished + fraction) / steps.length;
    try {
      observe({
        phase: done ? "done" : stepId === "auto" ? "auto" : "packing",
        completed, total, mode, stepId, ratio,
        steps: steps.map((step) => ({ ...step })),
        ...(metrics && { metrics: { ...metrics } }),
      });
    } catch {
      // A progress observer must not interrupt the solve.
    }
  }

  function stepFor(id: PackingStepId): PackingStep {
    return steps.find((step) => step.id === id)!;
  }

  return {
    text(key: string, vars?: Record<string, string | number>) {
      const formatted = vars && Object.fromEntries(Object.entries(vars).map(([name, value]) => [
        name, typeof value === "number" ? number.format(value) : value,
      ]));
      return translate(lang, `calc.${key}`, formatted);
    },
    shouldUpdate: () => performance.now() - lastUpdate >= UPDATE_INTERVAL_MS,
    start(id: PackingStepId, detail: string, fraction: number | null = 0, completed = 0, metrics?: PackingProgress["metrics"]) {
      if (id === "recovery") steps.splice(steps.findIndex((step) => step.id === "consolidate"), 0, { id, status: "pending" });
      Object.assign(stepFor(id), { status: "active", detail });
      startedAt = performance.now();
      publish(id, fraction, completed, metrics);
    },
    update(id: PackingStepId, detail: string, fraction: number | null, completed = 0, metrics?: PackingProgress["metrics"]) {
      stepFor(id).detail = detail;
      publish(id, fraction, completed, metrics);
    },
    finish(id: PackingStepId, detail: string, completed = 0, metrics?: PackingProgress["metrics"]) {
      Object.assign(stepFor(id), { status: "done", detail, durationMs: Math.round(performance.now() - startedAt) });
      publish(id, 0, completed, metrics);
    },
    skip(id: PackingStepId, detail: string, metrics?: PackingProgress["metrics"]) {
      Object.assign(stepFor(id), { status: "skipped", detail });
      publish(id, 0, 0, metrics);
    },
  };
}
