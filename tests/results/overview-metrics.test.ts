import { beforeEach, describe, expect, it } from "vitest";
import { countDetailRows } from "@/components/results/DetailTable";
import { collectWarnings } from "@/components/results/WarningsBox";
import { deriveResultMetrics } from "@/components/results/resultMetrics";
import { useAppStore } from "@/lib/store";
import { translate } from "@/lib/i18n/translate";
import { slopePairWarning } from "@/lib/packing/validate";
import type { ContainerResult, PackingResult } from "@/lib/packing/types";
import { containerSpec } from "../packing/fixtures";

const t = ((key: string, params?: Record<string, string | number>) => `${key}:${JSON.stringify(params ?? {})}`) as never;

function container(index: number, warnings: string[] = []): ContainerResult {
  return {
    index,
    items: [{ refId: 8, name: "A", L: 1, W: 1, H: 1, x: 0, y: 0, z: 0, count: 2, weight: 1000, priority: 2, group: "", isPallet: false }],
    usedWeight: 1000,
    usedVol: 1,
    loadRate: 0.5,
    warnings,
    spec: containerSpec("20GP"),
  };
}

function result(containers: ContainerResult[]): PackingResult {
  return { containers, unplaced: [], warnings: [], spec: containers[0]?.spec ?? containerSpec("20GP"), interiorVol: 1, maxLoad: 1000 };
}

describe("overview scope", () => {
  beforeEach(() => {
    useAppStore.setState({
      result: result([container(0), container(1)]), activeContainer: 0, viewScope: "single",
      selection: null, focus: null, skuFocus: null,
    });
  });

  it.each([{}, [null], [{ order: "inside", loadRate: "0.5" }]].map((orderComparison) => ({ orderComparison })))(
    "ignores corrupt saved order comparisons $orderComparison", ({ orderComparison }) => {
    const saved = { ...result([container(0)]), wonOrder: "inside", orderComparison } as PackingResult;
    expect(deriveResultMetrics(saved, []).orderTieSummary).toBeNull();
    },
  );

  it("switches between single and all while clearing transient focus", () => {
    useAppStore.getState().setSelection({ containerIdx: 1, itemIdx: 0 });
    useAppStore.getState().setViewScope("all");
    expect(useAppStore.getState().viewScope).toBe("all");
    expect(useAppStore.getState().selection).toEqual({ containerIdx: 1, itemIdx: 0 });
    useAppStore.getState().setViewScope("single");
    expect(useAppStore.getState().selection).toBeNull();
    expect(useAppStore.getState().focus).toBeNull();
    expect(useAppStore.getState().skuFocus).toBeNull();
  });

  it("exits overview when a container is selected, including the active container", () => {
    const store = useAppStore.getState();
    store.setViewScope("all");
    store.setActiveContainer(0);
    expect(useAppStore.getState().viewScope).toBe("single");
    useAppStore.getState().setViewScope("all");
    useAppStore.getState().setActiveContainer(1);
    expect(useAppStore.getState().activeContainer).toBe(1);
    expect(useAppStore.getState().viewScope).toBe("single");
  });

  it("refuses a one-container overview and resets the scope for new results", () => {
    useAppStore.getState().setResult(result([container(0)]));
    useAppStore.getState().setViewScope("all");
    expect(useAppStore.getState().viewScope).toBe("single");
    useAppStore.getState().setViewScope("all");
    useAppStore.getState().resetAfterResult(result([container(0), container(1)]));
    expect(useAppStore.getState().viewScope).toBe("single");
  });

  it("counts detail rows and warning entries across the fleet", () => {
    const fleet = result([container(0, ["A警告"]), container(1, ["B警告"])]);
    expect(fleet.containers.reduce((sum, current) => sum + countDetailRows(current, true), 0)).toBe(2);
    expect(collectWarnings(fleet, 0, t, true)).toEqual([
      "results.warningContainerScope:{\"n\":1,\"warning\":\"A警告\"}",
      "results.warningContainerScope:{\"n\":2,\"warning\":\"B警告\"}",
    ]);
  });

  it("translates the engine's strap warning in the web warnings tab for every language", () => {
    // The PDF export already localised this warning; the web tab used to show
    // the Chinese source text in English and Japanese sessions.
    const real = (lang: "zh-CN" | "en" | "ja") => (key: string, params?: Record<string, string | number>) =>
      translate(lang, key, params);
    const fleet = result([container(0, [slopePairWarning])]);
    for (const [lang, expected] of [
      ["zh-CN", "绑带或缠绕膜"],
      ["en", "straps or stretch wrap"],
      ["ja", "ベルトまたはストレッチフィルム"],
    ] as const) {
      const [warning] = collectWarnings(fleet, 0, real(lang), true, lang);
      expect(warning).toContain(expected);
      // Japanese also uses CJK, so check the Chinese source text itself is gone.
      if (lang !== "zh-CN") expect(warning).not.toContain(slopePairWarning);
    }
    // Warnings without a dictionary entry pass through untouched.
    expect(collectWarnings(result([container(0, ["超重: 本柜 1kg / 限重 1kg"])]), 0, real("en"), true, "en")[0])
      .toContain("超重: 本柜 1kg / 限重 1kg");
  });
});
