import "server-only";

import { isRecord } from "@/lib/server/workbenchRequest";
import type { CodexToolStep } from "./types";

export function parseToolResult(text: string | undefined): unknown {
  if (!text) return undefined;
  try { return JSON.parse(text); } catch { return undefined; }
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
    case "get_workspace_state": return countOutcome("workspace", Array.isArray(result.goods) ? result.goods.length : undefined);
    case "set_goods": return countOutcome("goods", Array.isArray(result.added) ? result.added.length : result.goodsCount);
    case "import_cargo_document":
      if (result.needsExtraction === true) return { key: "needsExtraction" };
      if (result.applied === true) return countOutcome("imported", result.parsedCount);
      if (result.applied === false) return countOutcome("previewed", result.parsedCount);
      return;
    case "read_uploaded_file": return countOutcome("readUploadedFile", typeof result.text === "string" ? result.text.length : undefined);
    case "configure_fleet": return countOutcome("fleet", Array.isArray(result.fleet) ? result.fleet.length : undefined);
    case "select_container": return countOutcome("container", result.containerNumber);
    case "list_history": return countOutcome("history", Array.isArray(result.items) ? result.items.length : undefined);
  }
}
