import { describe, expect, it } from "vitest";
import { describeToolOutcome, parseToolResult } from "@/lib/codex/tool-outcome";
import { translate } from "@/lib/i18n/translate";

describe("Codex tool row summaries", () => {
  it("sums actual packed boxes and averages container utilization across the full result", () => {
    const result = { containers: [
      { loadRate: 0.85, skuDistribution: [{ name: "A".repeat(3000), count: 10 }, { count: 5 }] },
      { loadRate: 0.748, skuDistribution: [{ count: 13 }] },
    ] };
    const payload = JSON.stringify({ result });
    expect(parseToolResult(payload.slice(0, 3000))).toBeUndefined();
    const outcome = describeToolOutcome("run_packing", parseToolResult(payload));
    expect(outcome).toMatchObject({ key: "packing", values: { containers: 2, boxes: 28 } });
    expect(outcome?.values?.rate).toBeCloseTo(0.799);
    expect(translate("zh-CN", `lab.outcome.${outcome?.key}`, { containers: 2, boxes: 28, rate: "79.9%" }))
      .toBe("已装 2 柜、28 箱，平均装载率 79.9%");
  });

  it("distinguishes written, imported, previewed and unreadable cargo", () => {
    expect(describeToolOutcome("set_goods", { goodsCount: 9, added: [{ id: 8 }, { id: 9 }] }))
      .toEqual({ key: "goods", values: { count: 2 } });
    expect(describeToolOutcome("set_goods", { goodsCount: 4 })).toEqual({ key: "goods", values: { count: 4 } });
    expect(describeToolOutcome("import_cargo_document", { parsedCount: 2, applied: true }))
      .toEqual({ key: "imported", values: { count: 2 } });
    expect(describeToolOutcome("import_cargo_document", { parsedCount: 2, applied: false }))
      .toEqual({ key: "previewed", values: { count: 2 } });
    expect(describeToolOutcome("import_cargo_document", { parsedCount: 0, applied: false, needsExtraction: true }))
      .toEqual({ key: "needsExtraction" });
  });

  it("handles an empty fleet and skips missing or malformed results", () => {
    expect(describeToolOutcome("run_packing", { result: { containers: [] } })).toEqual({ key: "packingEmpty" });
    expect(describeToolOutcome("run_packing", { result: { containers: [{ loadRate: 0.8 }] } })).toBeUndefined();
    expect(describeToolOutcome("run_packing", { result: null })).toBeUndefined();
    expect(describeToolOutcome("unknown", parseToolResult("not JSON"))).toBeUndefined();
  });
});
