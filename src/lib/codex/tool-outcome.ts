import "server-only";

import { isRecord } from "@/lib/server/workbenchRequest";
import type { CodexToolStep } from "./types";

export function parseToolResult(text: string | undefined): unknown {
  if (!text) return undefined;
  try { return JSON.parse(text); } catch { return undefined; }
}

export function abbreviateToolPayload(value: unknown): unknown {
  if (!isRecord(value)) return value;
  const keys = Object.keys(value).filter((key) => /base64$/i.test(key) && typeof value[key] === "string" && value[key].length > 256);
  const batchEntries = Array.isArray(value.steps) ? "steps" : Array.isArray(value.results) ? "results" : undefined;
  if (!keys.length && !batchEntries) return value;
  const shortened = { ...value };
  for (const key of keys) shortened[key] = `[Base64, ${(value[key] as string).length} characters]`;
  if (batchEntries) {
    const nested = batchEntries === "steps" ? "arguments" : "result";
    shortened[batchEntries] = (value[batchEntries] as unknown[]).map((entry) => isRecord(entry) && nested in entry
      ? { ...entry, [nested]: abbreviateToolPayload(entry[nested]) } : entry);
  }
  return shortened;
}

function countOutcome(key: string, count: unknown): CodexToolStep["outcome"] {
  if (typeof count === "number" && Number.isFinite(count)) return { key, values: { count } };
}

function packingOutcome(result: unknown): CodexToolStep["outcome"] {
  if (!isRecord(result) || !Array.isArray(result.containers)) return;
  const { containers } = result;
  if (!containers.length) return { key: "packingEmpty" };
  let boxes = 0;
  let rate = 0;
  for (const container of containers) {
    if (!isRecord(container) || typeof container.loadRate !== "number" || !Number.isFinite(container.loadRate) || !Array.isArray(container.skuDistribution)) return;
    rate += container.loadRate;
    for (const sku of container.skuDistribution) {
      if (!isRecord(sku) || typeof sku.count !== "number" || !Number.isFinite(sku.count)) return;
      boxes += sku.count;
    }
  }
  return { key: "packing", values: { containers: containers.length, boxes, rate: rate / containers.length } };
}

export function describeToolOutcome(tool: string, result: unknown): CodexToolStep["outcome"] {
  if (!isRecord(result)) return;
  switch (tool) {
    case "run_packing": return packingOutcome(result.result);
    case "run_batch_operations":
      if (typeof result.succeededSteps !== "number" || typeof result.failedSteps !== "number") return;
      return { key: result.atomic === true && result.committed === false ? "batchRolledBack" : "batchOperations",
        values: { succeeded: result.succeededSteps, failed: result.failedSteps } };
    case "batch_pack_scenarios":
      if (typeof result.succeededCount !== "number" || typeof result.failedCount !== "number") return;
      return { key: typeof result.appliedScenarioId === "string" ? "batchScenarioApplied" : "batchScenarios",
        values: { succeeded: result.succeededCount, failed: result.failedCount } };
    case "get_workspace_state": return countOutcome("workspace", Array.isArray(result.goods) ? result.goods.length : undefined);
    case "set_goods": return countOutcome("goods", Array.isArray(result.added) ? result.added.length : result.goodsCount);
    case "import_cargo_document":
      if (result.needsExtraction === true) return { key: "needsExtraction" };
      if (result.applied === true) return countOutcome("imported", result.parsedCount);
      if (result.applied === false) return countOutcome("previewed", result.parsedCount);
      return;
    case "read_uploaded_file": return countOutcome("readUploadedFile", typeof result.text === "string" ? result.text.length : undefined);
    case "configure_fleet": return countOutcome("fleet", Array.isArray(result.fleet) ? result.fleet.length : undefined);
    case "select_container": return result.viewScope === "all" ? { key: "containerOverview" } : countOutcome("container", result.containerNumber);
    case "list_history": return countOutcome("history", Array.isArray(result.items) ? result.items.length : undefined);
    case "set_workspace_settings": return { key: "workspaceSettings" };
    case "get_theory_capacity": return countOutcome("theoryCapacity", Array.isArray(result.capacities) ? result.capacities.length : undefined);
    case "get_container_items": return countOutcome("containerItems", Array.isArray(result.items) ? result.items.length : undefined);
    case "edit_slip_sheet": return result.action === "remove" ? { key: "slipSheetRemoved" }
      : isRecord(result.sheet) && Array.isArray(result.sheet.itemIndices) ? countOutcome("slipSheetSaved", result.sheet.itemIndices.length) : undefined;
    case "batch_add_slip_sheets": {
      const count = result.dryRun ? result.plannedSheetCount : result.addedSheetCount;
      const { coveredCartonCount: boxes, unassignedCartonCount: remaining } = result;
      if (typeof count !== "number" || typeof boxes !== "number" || typeof remaining !== "number") return;
      return { key: result.dryRun ? "slipSheetsPreviewed" : "slipSheetsAdded", values: { count, boxes, remaining } };
    }
    case "edit_packed_item": return result.action === "rotate" ? { key: "packedItemRotated" } : result.action === "delete" ? { key: "packedItemDeleted" } : undefined;
    case "set_manual_plan":
    case "validate_manual_plan":
      return result.errorCount === undefined ? countOutcome("manualPlan", result.manualCount) :
        result.valid === true ? countOutcome("manualPassed", result.okCount) : countOutcome("manualErrors", result.errorCount);
    case "update_history": return { key: "historyUpdated" };
    case "delete_history": return typeof result.deletedId === "string" ? { key: "historyDeleted" } : countOutcome("historyCleared", result.clearedCount);
    case "export_packing_plan": return { key: typeof result.filename === "string" ? "exportExcel" : "exportJson" };
  }
}
