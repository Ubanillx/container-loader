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

  it.each([true, false])("reports preview and applied batch counts in every language (dry run: %s)", (dryRun) => {
    const tool = "batch_add_slip_sheets";
    const outcome = describeToolOutcome(tool, { dryRun, plannedSheetCount: 3, addedSheetCount: dryRun ? 0 : 3,
      coveredCartonCount: 18, unassignedCartonCount: 2 });
    expect(outcome).toEqual({ key: dryRun ? "slipSheetsPreviewed" : "slipSheetsAdded", values: { count: 3, boxes: 18, remaining: 2 } });
    for (const lang of ["zh-CN", "en", "ja"] as const) {
      expect(translate(lang, `lab.tool.${tool}`)).not.toMatch(/^lab\./);
      expect(translate(lang, `lab.outcome.${outcome!.key}`, outcome!.values)).toMatch(/3.+18.+2/);
    }
  });

  it.each([
    ["select_container", { viewScope: "all" }, "containerOverview"],
    ["set_workspace_settings", { shade: true }, "workspaceSettings"],
    ["get_theory_capacity", { capacities: [{}] }, "theoryCapacity", 1],
    ["get_container_items", { items: [{}, {}] }, "containerItems", 2],
    ["edit_packed_item", { action: "rotate" }, "packedItemRotated"],
    ["edit_packed_item", { action: "delete" }, "packedItemDeleted"],
    ["edit_slip_sheet", { action: "create", sheet: { itemIndices: [0, 1, 2] } }, "slipSheetSaved", 3],
    ["edit_slip_sheet", { action: "remove", sheet: null }, "slipSheetRemoved"],
    ["set_manual_plan", { manualCount: 3 }, "manualPlan", 3],
    ["set_manual_plan", { manualCount: 3, valid: false, errorCount: 2 }, "manualErrors", 2],
    ["validate_manual_plan", { valid: true, errorCount: 0, okCount: 2 }, "manualPassed", 2],
    ["update_history", { item: { id: "plan" } }, "historyUpdated"],
    ["delete_history", { deletedId: "plan" }, "historyDeleted"],
    ["delete_history", { clearedCount: 0 }, "historyCleared", 0],
    ["export_packing_plan", { containers: [] }, "exportJson"],
    ["export_packing_plan", { filename: "plan.xlsx" }, "exportExcel"],
  ])("summarizes %s and localizes the outcome", (tool, result, key, count?: number) => {
    expect(describeToolOutcome(tool, result)).toEqual(count === undefined ? { key } : { key, values: { count } });
    for (const lang of ["zh-CN", "en", "ja"] as const) {
      expect(translate(lang, `lab.outcome.${key}`, { count: count ?? 0 })).not.toMatch(/^lab\.|\{count\}/);
      expect(translate(lang, `lab.tool.${tool}`)).not.toMatch(/^lab\./);
    }
  });
});
