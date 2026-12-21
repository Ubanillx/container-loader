import { afterEach, describe, expect, it } from "vitest";
import { sheetVertices } from "@/components/viewer/slipSheetGeometry";
import { createGoods } from "@/lib/goods";
import { emptyWorkspace, isWorkspaceSnapshot } from "@/lib/mcp/snapshot";
import { defaultContainer } from "@/lib/packing/job";
import { buildManualContainerSpec, buildManualResult, matchesRebuiltManualResult } from "@/lib/packing/manual";
import { DEFAULT_SHEET_BATCH, planSlipSheetBatch } from "@/lib/packing/slipSheetBatch";
import { cartonNumbers, editSlipSheet, slipSheetLayout, slipSheetWorkspacePatch } from "@/lib/packing/slipSheets";
import { deleteItem } from "@/lib/resultEdit";
import { useAppStore } from "@/lib/store";

function sixCartons() {
  const goods = [{ ...createGoods(1), name: "Carton", l: 1380, w: 670, h: 650, qty: 6, weight: 15 }];
  const manual = Array.from({ length: 6 }, (_, index) => ({
    key: index + 1, goodId: 1, orient: "LWH" as const,
    x: "2600", y: String(100 + 670 * (index % 3)), z: index < 3 ? "0" : "650",
  }));
  const spec = buildManualContainerSpec(defaultContainer, goods);
  const { result, rowErrors } = buildManualResult(spec, 0, manual, goods);
  expect(rowErrors).toEqual([]);
  return { goods, manual, result };
}

afterEach(() => useAppStore.setState(useAppStore.getInitialState(), true));

describe("rectangular slip sheets", () => {
  it("folds both rectangular flaps up with a ten-degree opening while keeping the full 180 mm cut length", () => {
    const { result } = sixCartons();
    const before = result.containers[0];
    const edited = editSlipSheet(result, 0, { action: "create", itemIndices: [5, 3, 4, 2, 0, 1] });
    const container = edited.result.containers[0];
    expect(container.items).toBe(before.items);
    expect(container).toEqual({ ...before, slipSheets: [edited.sheet] });
    expect(before.slipSheets).toBeUndefined();
    const layout = slipSheetLayout(container, edited.sheet!);
    expect(layout).toMatchObject({
      group: { x: 2600, y: 100, z: 0, L: 1380, W: 2010, H: 1300 },
      blank: { x: 2600, y: 100, z: 0, L: 1560, W: 2190 },
      angleDeg: 10,
    });
    expect(layout.riseMm).toBeCloseTo(177.265, 3);
    expect(layout.projectionMm).toBeCloseTo(31.257, 3);
    expect(Math.hypot(layout.riseMm, layout.projectionMm)).toBeCloseTo(180);
    const { paper, edges } = sheetVertices(container, container.slipSheets!);
    const a = [2600, 0, 100], b = [3980, 0, 100], c = [3980, 0, 2110], d = [2600, 0, 2110];
    const door = [3980 + layout.projectionMm, layout.riseMm];
    const side = [layout.riseMm, 2110 + layout.projectionMm];
    expect(paper).toEqual([
      ...a, ...b, ...c, ...a, ...c, ...d,
      ...b, ...c, ...door, 2110, ...b, ...door, 2110, ...door, 100,
      ...c, ...d, 2600, ...side, ...c, 2600, ...side, 3980, ...side,
    ]);
    expect(edges).toHaveLength(24 + 2 * 18);
    expect(sheetVertices(container, [{ ...edited.sheet!, angleDeg: undefined }])).toEqual({ paper, edges });
  });

  it("keeps a complete rectangular blank when explicitly unfolded, including at upper layers", () => {
    const { result } = sixCartons();
    const { sheet } = editSlipSheet(result, 0, {
      action: "create", itemIndices: [3, 4], sides: ["inner", "door", "yMin", "yMax"], angleDeg: 90,
    });
    const container = result.containers[0];
    expect(slipSheetLayout(container, sheet!).blank).toEqual({ x: 2420, y: -80, z: 650, L: 1740, W: 1700 });
    const { paper, edges } = sheetVertices(container, [sheet!]);
    expect(paper).toHaveLength(18);
    expect([...paper, ...edges].filter((_, i) => i % 3 === 1).every((height) => height === 650)).toBe(true);
    const flush = { ...sheet!, angleDeg: 0 };
    const folded = sheetVertices(container, [flush]);
    expect(folded.paper).toHaveLength(5 * 18);
    expect(Math.min(...folded.paper.filter((_, i) => i % 3 === 2))).toBe(100);
    expect(Math.max(...folded.paper.filter((_, i) => i % 3 === 1))).toBe(830);
    expect(slipSheetLayout(container, flush).blank).toEqual(slipSheetLayout(container, sheet!).blank);
  });

  it("renumbers surviving cartons and removes a sheet only when its last member is deleted", () => {
    const { result } = sixCartons();
    const first = editSlipSheet(result, 0, { action: "create", itemIndices: [5, 3] }).result;
    const second = editSlipSheet(first, 0, { action: "create", itemIndices: [0, 1, 2] }).result;
    expect(cartonNumbers([5, 3, 0, 1])).toBe("1–2, 4, 6");
    const fewer = deleteItem(second, 0, 4);
    expect(fewer.containers[0].slipSheets?.[0].itemIndices).toEqual([3, 4]);
    const one = deleteItem(fewer, 0, 3);
    expect(one.containers[0].slipSheets?.[0].itemIndices).toEqual([3]);
    expect(one.containers[0].items[3].y).toBe(1440);
    const last = deleteItem(one, 0, 3);
    expect(last.containers[0].slipSheets).toEqual([second.containers[0].slipSheets![1]]);
    expect(first.containers[0].slipSheets?.[0].itemIndices).toEqual([3, 5]);
  });

  it("rejects inconsistent manual sheet settings and mismatches between rows and placements", () => {
    const { result, goods, manual } = sixCartons();
    const edited = editSlipSheet(result, 0, { action: "create", itemIndices: [0, 1] });
    const state = { ...emptyWorkspace(), goods, ...slipSheetWorkspacePatch(edited.result, manual) };
    expect(isWorkspaceSnapshot(state)).toBe(true);
    expect(matchesRebuiltManualResult(state)).toBe(true);
    expect(matchesRebuiltManualResult({ ...state, manual })).toBe(false);
    const altered = structuredClone(state);
    altered.manual[0].slipSheet!.overhangMm = 200;
    expect(isWorkspaceSnapshot(altered)).toBe(false);
    expect(matchesRebuiltManualResult(altered)).toBe(false);
    altered.manual[0].slipSheet!.overhangMm = 180;
    altered.manual[0].slipSheet!.angleDeg = 5;
    expect(isWorkspaceSnapshot(altered)).toBe(false);
    expect(matchesRebuiltManualResult(altered)).toBe(false);
  });

  it("discards stale selections when changing containers or switching to the overview", () => {
    const { result, goods } = sixCartons();
    const first = result.containers[0];
    const second = { ...structuredClone(first), index: 1 };
    const store = useAppStore.getState();
    store.setGoods(goods);
    store.resetAfterResult({ ...result, manual: false, containers: [first, second] });
    store.openSlipSheet(0, 2);
    const draft = useAppStore.getState().slipSheetDraft!;
    expect(draft.itemIndices).toEqual([2]);
    store.setActiveContainer(1);
    expect(useAppStore.getState().slipSheetDraft).toBeNull();
    store.saveSlipSheet(draft);
    store.openSlipSheet(1, 4);
    store.setViewScope("all");
    expect(useAppStore.getState().slipSheetDraft).toBeNull();
    store.openSlipSheet(1, 0);
    store.saveSlipSheet(useAppStore.getState().slipSheetDraft!);
    const saved = useAppStore.getState();
    expect(saved.result!.containers[0].slipSheets).toBeUndefined();
    expect(saved.result!.containers[1].slipSheets?.[0].itemIndices).toEqual([0]);
    expect(saved.lastAuto).toBe(saved.result);
  });
});

function grid(nx: number, ny: number, nz: number, gap = 0) {
  const { result } = sixCartons();
  const container = result.containers[0];
  const carton = container.items[0];
  container.gap = gap;
  container.items = Array.from({ length: nx * ny * nz }, (_, i) => ({
    ...carton, refId: (i % 2) + 1,
    x: gap + Math.floor(i / ny) % nx * (carton.L + gap), y: gap + i % ny * (carton.W + gap),
    z: Math.floor(i / (nx * ny)) * carton.H,
  }));
  return result;
}

describe("whole-container slip sheets", () => {
  it("uses actual positions across SKUs and shuffled input, stacking independent sheets on layers 1 and 3", () => {
    const result = grid(2, 3, 4);
    const first = result.containers[0];
    first.items.sort((a, b) => b.y - a.y || b.z - a.z || b.x - a.x);
    const other = { ...first, index: 1 };
    result.containers.push(other);
    const plan = planSlipSheetBatch(result, 0);
    expect(plan).toMatchObject({ coveredCartonCount: 24, unassignedIndices: [], existingCartonCount: 0, skippedUnitCount: 0 });
    expect(plan.sheets).toHaveLength(4);
    expect(plan.result.containers[1]).toBe(other);
    expect(plan.result.containers[0].items).toBe(first.items);
    expect(first.slipSheets).toBeUndefined();
    const layouts = plan.sheets.map((sheet) => slipSheetLayout(first, sheet));
    expect(layouts.map(({ group }) => [group.x, group.z])).toEqual([[0, 0], [1380, 0], [0, 1300], [1380, 1300]]);
    for (const [i, sheet] of plan.sheets.entries()) {
      expect(sheet).toMatchObject({ id: i + 1, overhangMm: 180, angleDeg: 10, sides: ["door", "yMax"] });
      expect(sheet.itemIndices).toHaveLength(6);
      expect(layouts[i].group).toMatchObject({ L: 1380, W: 2010, H: 1300 });
      expect(layouts[i].blank).toMatchObject({ L: 1560, W: 2190 });
    }
    expect(new Set(plan.sheets.flatMap((sheet) => sheet.itemIndices)).size).toBe(24);
    const repeat = planSlipSheetBatch(plan.result, 0);
    expect(repeat.sheets).toEqual([]);
    expect(repeat.result).toBe(plan.result);
  });

  it("respects clearance in both directions and matches proper rectangular factors and single layers", () => {
    const result = grid(2, 2, 2, 8);
    const settings = { ...DEFAULT_SHEET_BATCH, cartonsPerLayer: 4, layersPerSheet: 1, sides: ["inner" as const], overhangMm: 200, angleDeg: 5 };
    const plan = planSlipSheetBatch(result, 0, settings);
    expect(plan.sheets.map((sheet) => sheet.itemIndices)).toEqual([[0, 1, 2, 3], [4, 5, 6, 7]]);
    expect(slipSheetLayout(result.containers[0], plan.sheets[1])).toMatchObject({
      angleDeg: 5, blank: { x: -192, y: 8, z: 650, L: 2968, W: 1348 },
    });
    result.gap = 8;
    delete result.containers[0].gap;
    expect(planSlipSheetBatch(result, 0, settings).sheets).toEqual(plan.sheets);
    expect(planSlipSheetBatch(grid(3, 1, 2, 8), 0).sheets[0].itemIndices).toEqual([0, 1, 2, 3, 4, 5]);
    const singles = planSlipSheetBatch(result, 0, { ...settings, cartonsPerLayer: 1 });
    expect(singles.sheets).toHaveLength(8);
  });

  it("skips pallets and previously assigned cartons, including a partial layer below a complete group", () => {
    const result = grid(1, 3, 3);
    const container = result.containers[0];
    container.items.push({ ...container.items[0], x: 1600, isPallet: true, count: 9 });
    container.slipSheets = [{ id: 8, itemIndices: [0], sides: ["inner"], overhangMm: 120 }];
    const plan = planSlipSheetBatch(result, 0);
    expect(plan).toMatchObject({ existingCartonCount: 1, skippedUnitCount: 1, unassignedIndices: [1, 2],
      sheets: [{ id: 9, itemIndices: [3, 4, 5, 6, 7, 8] }] });
    expect(plan.result.containers[0].slipSheets![0]).toBe(container.slipSheets[0]);
    expect(slipSheetLayout(container, plan.sheets[0]).group.z).toBe(650);
  });

  it("does not fill holes, bridge distant cartons, or combine shifted and uneven layers", () => {
    for (const patch of [{ x: 5 }, { y: 1800 }, { z: 651 }, { W: 650 }]) {
      const result = grid(1, 3, 2);
      Object.assign(result.containers[0].items[5], patch);
      expect(planSlipSheetBatch(result, 0)).toMatchObject({ sheets: [], unassignedIndices: [0, 1, 2, 3, 4, 5] });
    }
    const uneven = grid(1, 3, 2);
    uneven.containers[0].items[0].H = 500;
    uneven.containers[0].items[3].z = 500;
    expect(planSlipSheetBatch(uneven, 0).sheets).toEqual([]);
    const separated = grid(1, 3, 2);
    for (const i of [2, 5]) separated.containers[0].items[i].y += 300;
    expect(planSlipSheetBatch(separated, 0).sheets).toEqual([]);
  });

  it("keeps full widthwise rows intact when one isolated carton precedes the grid", () => {
    const result = grid(2, 3, 2);
    const { items } = result.containers[0];
    for (const item of items) item.x += 1380;
    items.push({ ...items[0], x: 0 });
    const singleLayer = planSlipSheetBatch(result, 0, { ...DEFAULT_SHEET_BATCH, layersPerSheet: 1 });
    expect(singleLayer.sheets.map((sheet) => sheet.itemIndices)).toEqual([[0, 1, 2], [3, 4, 5], [6, 7, 8], [9, 10, 11]]);
    expect(singleLayer.unassignedIndices).toEqual([12]);
    const pairs = planSlipSheetBatch(result, 0, { ...DEFAULT_SHEET_BATCH, cartonsPerLayer: 2 });
    expect(pairs.coveredCartonCount).toBe(12);
  });

  it("validates counts and flap settings before planning", () => {
    const { result } = sixCartons();
    for (const invalid of [{ cartonsPerLayer: 0 }, { layersPerSheet: 1.5 }, { layersPerSheet: 5000 },
      { angleDeg: -1 }, { angleDeg: 91 }, { angleDeg: NaN }, { overhangMm: 0 }, { sides: [] }]) {
      expect(() => planSlipSheetBatch(result, 0, { ...DEFAULT_SHEET_BATCH, ...invalid })).toThrow();
    }
  });

  it("saves the entire draft once, honors the current container and rejects an obsolete draft", () => {
    const { goods, result } = sixCartons();
    const store = useAppStore.getState();
    store.setGoods(goods);
    store.resetAfterResult({ ...result, manual: false, containers: [result.containers[0], { ...result.containers[0], index: 1 }] });
    store.openSlipSheet(1, "batch");
    const draft = useAppStore.getState().slipSheetDraft!;
    expect(draft.batch).toEqual(DEFAULT_SHEET_BATCH);
    expect(draft.itemIndices).toEqual([]);
    store.setActiveContainer(0);
    store.saveSlipSheet(draft);
    expect(useAppStore.getState().result!.containers[0].slipSheets).toBeUndefined();
    store.openSlipSheet(1, 2);
    store.openSlipSheet(1, "batch");
    const rule = { ...DEFAULT_SHEET_BATCH, layersPerSheet: 1 };
    useAppStore.setState({ slipSheetDraft: { ...useAppStore.getState().slipSheetDraft!, batch: rule, previewIndex: 1 } });
    store.openSlipSheet(1, "manual");
    expect(useAppStore.getState().slipSheetDraft).toMatchObject({ mode: "manual", itemIndices: [2], previewIndex: undefined });
    store.openSlipSheet(1, "batch");
    const current = useAppStore.getState().slipSheetDraft!;
    expect(current.batch).toEqual(rule);
    store.saveSlipSheet(current);
    const saved = useAppStore.getState();
    expect(saved.slipSheetDraft).toBeNull();
    expect(saved.result!.containers[1].slipSheets?.map((sheet) => sheet.itemIndices)).toEqual([[0, 1, 2], [3, 4, 5]]);
    expect(saved.lastAuto).toBe(saved.result);
  });
});
