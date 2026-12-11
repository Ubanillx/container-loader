import { Children, createElement, isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { ActionBar } from "@/components/app/ActionBar";
import { GoodsPanel } from "@/components/goods/GoodsPanel";
import { TheoryCapacityBox, useTheoryCapacityState } from "@/components/setup/TheoryCapacityBox";
import { PickInfo } from "@/components/viewer/PickInfo";
import { runAutoCompute } from "@/lib/compute";
import { exportExcel } from "@/lib/exporters/excel";
import { exportPdf } from "@/lib/exporters/pdf";
import { runManualCompute } from "@/lib/manual";
import { runPackingJob } from "@/lib/packing/engine";
import { buildManualContainerSpec, buildManualResult, manualValidationFor } from "@/lib/packing/manual";
import { theoryCapacity } from "@/lib/packing/theory";
import type { TheoryRequest, TheoryResponse } from "@/lib/packing/theoryClient";
import { fleetOptionFromContainer } from "@/lib/fleetConfig";
import { applyRemoteWorkspaceSync, buildWorkspaceSnapshot } from "@/lib/persistence";
import { selectExportEnabled, useAppStore } from "@/lib/store";
import { makeGood } from "../packing/fixtures";

const hooks = vi.hoisted(() => ({ effects: null as Array<() => void | (() => void)> | null, setState: vi.fn() }));
vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  return { ...react,
    useEffect: ((effect, deps) => { if (hooks.effects) hooks.effects.push(effect); else react.useEffect(effect, deps); }) as typeof react.useEffect,
    useCallback: ((callback, deps) => hooks.effects ? callback : react.useCallback(callback, deps)) as typeof react.useCallback,
    useRef: ((initial) => hooks.effects ? { current: initial } : react.useRef(initial)) as typeof react.useRef,
    useState: (initial: unknown) => hooks.effects ? [initial, hooks.setState] : react.useState(initial),
  };
});
vi.mock("@/lib/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/store")>();
  const { useAppStore } = actual;
  return { ...actual, useAppStore: Object.assign((selector: (state: ReturnType<typeof useAppStore.getState>) => unknown) =>
    selector(useAppStore.getState()), useAppStore) };
});
vi.mock("@/lib/exporters/excel", () => ({ exportExcel: vi.fn() }));
vi.mock("@/lib/exporters/pdf", () => ({ exportPdf: vi.fn() }));
vi.mock("@/lib/packing/client", () => ({
  runPackingJob(job: Parameters<typeof runPackingJob>[0], { onResult }: Parameters<typeof import("@/lib/packing/client").runPackingJob>[1]) {
    const { result, goods } = runPackingJob(job);
    onResult(result, goods);
    return { cancel: vi.fn() };
  },
}));

afterEach(() => {
  useAppStore.setState(useAppStore.getInitialState(), true);
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("renders no selected goods row after explicit deselection and selects the first newly added SKU", () => {
  const good = makeGood({ id: 7 });
  useAppStore.getState().addGoods(good);
  const panel = () => renderToStaticMarkup(createElement(GoodsPanel, { onCollapse() {}, distribution: new Map(), onShowContainer() {}, onShowUnplaced() {} }));
  expect(panel()).toContain('data-selected="true"');
  useAppStore.getState().setSelectedGoodId(null);
  const markup = panel();
  expect(markup).toContain('data-good-row="7" data-selected="false"');
  expect(markup).toMatch(/class="sku-row" aria-pressed="false"/);
  expect(markup).not.toContain('data-selected="true"');
});

type ButtonProps = { id?: string; onClick?: () => void | Promise<void>; disabled?: boolean; children?: ReactNode };

function findButton(node: ReactNode, id: string): ButtonProps | undefined {
  for (const child of Children.toArray(node)) {
    if (!isValidElement<ButtonProps>(child)) continue;
    if (child.props.id === id) return child.props;
    const nested = findButton(child.props.children, id);
    if (nested) return nested;
  }
}

function captureHooks<T>(render: () => T) {
  const effects: NonNullable<typeof hooks.effects> = [];
  hooks.effects = effects;
  try { return { view: render(), effects }; }
  finally { hooks.effects = null; }
}

function stubTheoryWorker() {
  vi.stubGlobal("Worker", class {
    onmessage?: (event: { data: TheoryResponse }) => void;
    postMessage(request: TheoryRequest) {
      const { spec, gap, good, hasZones } = structuredClone(request);
      queueMicrotask(() => this.onmessage?.({ data: { result: theoryCapacity(spec, gap, good, hasZones), good } }));
    }
    terminate() {}
  });
}

it("renders the mixed capacity card with actual layer counts instead of a multiplier", () => {
  const html = renderToStaticMarkup(createElement(TheoryCapacityBox, { state: {
    kind: "box", total: 138, perLayer: 42, layers: 5, layerCounts: [42, 24, 24, 24, 24], loadable: true,
  } }));
  expect(html).toContain("可装 138 箱（逐层 42 + 24 + 24 + 24 + 24）");
});

it("rotates and deletes manual rows through the actual viewer handlers", () => {
  const good = makeGood({ id: 1, l: 300, w: 200, h: 150, qty: 2 });
  const manual = [{ key: 1, goodId: 1, x: "0", y: "0", z: "0", orient: "LWH" },
    { key: 2, goodId: 1, x: "500", y: "0", z: "0", orient: "LWH" }];
  const { container } = useAppStore.getState();
  const state = { container, goods: [good], manual };
  const spec = buildManualContainerSpec(container, [good]);
  const built = buildManualResult(spec, 0, manual, [good]);
  useAppStore.setState({ ...state, mode: "manual", result: built.result, manualValidation: manualValidationFor(state, built) });
  vi.stubGlobal("confirm", () => true);
  const click = (id: string) => {
    const tree = PickInfo({ result: useAppStore.getState().result!, activeContainer: 0, selection: { containerIdx: 0, itemIdx: 1 } });
    const handler = findButton(tree, id)?.onClick;
    expect(handler, id).toBeTypeOf("function");
    handler!();
  };
  click("popRotate");
  expect(useAppStore.getState().manual[1].orient).toBe("WLH");
  click("popDelete");
  const edited = useAppStore.getState();
  expect(edited.manual).toEqual([manual[0]]);
  expect(edited.result?.unplaced).toMatchObject([{ refId: 1, count: 1 }]);
  expect(edited.result).toEqual(buildManualResult(spec, 0, edited.manual, [good]).result);
  expect(selectExportEnabled(edited)).toBe(true);
});

it.each(["auto", "manual"] as const)("enables fresh %s exports after restore and blocks stale buttons and retained click handlers", async (mode) => {
  const good = makeGood({ id: 1, l: 300, w: 200, h: 150, qty: 1 });
  useAppStore.setState({ goods: [good], mode });
  if (mode === "auto") {
    vi.stubGlobal("Worker", class {});
    runAutoCompute();
    expect(useAppStore.getState().resultInputSignature).toEqual(expect.any(String));
  } else {
    useAppStore.getState().setManual([{ key: 1, goodId: 1, x: "0", y: "0", z: "0", orient: "LWH" }]);
    runManualCompute();
    expect(useAppStore.getState().manualValidation).toMatchObject({ valid: true });
  }
  const snapshot = buildWorkspaceSnapshot();
  expect(selectExportEnabled(useAppStore.getState())).toBe(true);
  useAppStore.setState(useAppStore.getInitialState(), true);
  applyRemoteWorkspaceSync(snapshot);
  expect(selectExportEnabled(useAppStore.getState())).toBe(true);
  const fresh = captureHooks(ActionBar).view;
  const edit = useAppStore.getState();
  if (mode === "auto") edit.updateGoods(1, (sku) => { sku.weight += 1; });
  else edit.setManual(edit.manual.map((row) => ({ ...row, x: "500" })));
  const stale = captureHooks(ActionBar).view;
  for (const id of ["btnXls", "btnPdf"]) {
    expect(findButton(fresh, id)?.disabled).toBe(false);
    expect(findButton(stale, id)?.disabled).toBe(true);
    await findButton(fresh, id)?.onClick?.();
  }
  expect(exportExcel).not.toHaveBeenCalled();
  expect(exportPdf).not.toHaveBeenCalled();
});

it("checks cached legacy manual export fields and rejects invalid rebuilt rows on desktop", () => {
  const good = makeGood({ id: 1, l: 300, w: 200, h: 150, qty: 2 });
  useAppStore.setState({ goods: [good], mode: "manual" });
  useAppStore.getState().setManual([{ key: 1, goodId: 1, x: "0", y: "0", z: "0", orient: "LWH" }]);
  runManualCompute();
  useAppStore.setState({ manualValidation: undefined });
  const state = useAppStore.getState();
  expect(selectExportEnabled(state)).toBe(true);
  const result = state.result!;
  const [container] = result.containers;
  for (const patch of [{ name: "Stale" }, { group: "Stale" }, { stackable: false }, { weight: 1 }, { x: 5 }, { H: 5 }]) {
    expect(selectExportEnabled({ ...state, result: { ...result, containers: [{ ...container, items: [{ ...container.items[0], ...patch }] }] } })).toBe(false);
  }
  expect(selectExportEnabled({ ...state, result: { ...result, unplaced: [] } })).toBe(false);
  expect(selectExportEnabled({ ...state, result: { ...result, warnings: ["Stale"] } })).toBe(false);
  expect(selectExportEnabled({ ...state, manual: [{ ...state.manual[0], z: "500" }] })).toBe(false);
});

it("keeps the desktop pallet preview at zero when theory finds the footprint too big", async () => {
  stubTheoryWorker();
  const initial = useAppStore.getState();
  const good = makeGood({ l: 400, w: 300, h: 250, isPallet: true, palletL: 1200, palletW: 1000,
    palletPerLayer: 2, palletLayers: 1, perPallet: 0, palletResolvedLayers: 0 });
  useAppStore.setState({ goods: [good], container: { ...initial.container, cl: 950 }, fleetEnabled: false });
  const update = vi.spyOn(useAppStore.getState(), "updateGoods");
  const { effects } = captureHooks(useTheoryCapacityState);
  const cleanups = effects.map((effect) => effect());
  try {
    await Promise.resolve();
    expect(hooks.setState).toHaveBeenCalledWith({ kind: "tooBig" });
    expect(update).not.toHaveBeenCalled();
    expect(useAppStore.getState().goods[0]).toMatchObject({ perPallet: 0, palletResolvedLayers: 0 });
  } finally {
    for (const cleanup of cleanups) cleanup?.();
    update.mockRestore();
  }
});

it("keeps payload-capped pallet previews consistent in desktop theory across standard, overweight-tare and custom cabinets", async () => {
  stubTheoryWorker();
  const initial = useAppStore.getState();
  const basePallet = {
    l: 500, w: 500, h: 300, weight: 20, qty: 8, isPallet: true,
    palletL: 1000, palletW: 1000, palletH: 150, palletPerLayer: 4, palletLayers: 2,
    palletWeight: 20, palletMaxLoad: 0,
  };

  // 1) Standard 20GP with 100 kg payload, 20 kg tare, 20 kg carton -> 4 cartons/pallet (not 8)
  const capped = makeGood({ ...basePallet, perPallet: 4, palletResolvedLayers: 1 });
  useAppStore.setState({
    goods: [capped],
    container: { ...initial.container, ctype: "20GP", cl: 5940, cw: 2340, ch: 2390, cdw: 2340, cdh: 2280, cm: 100 },
    fleetEnabled: false,
  });
  let captured = captureHooks(useTheoryCapacityState);
  let cleanups = captured.effects.map((effect) => effect());
  try {
    await Promise.resolve();
    expect(hooks.setState).toHaveBeenCalledWith(expect.objectContaining({ kind: "pallet", perPallet: 4, boxLayers: 1 }));
    expect(useAppStore.getState().goods[0]).toMatchObject({ perPallet: 4, palletResolvedLayers: 1 });
  } finally {
    for (const cleanup of cleanups) cleanup?.();
  }

  // 2) 81 kg tare + 20 kg carton > 100 kg payload -> tooBig, preserves perPallet: 0
  const impossible = makeGood({ ...basePallet, palletWeight: 81, perPallet: 0, palletResolvedLayers: 0 });
  useAppStore.setState({ goods: [impossible], fleetEnabled: false });
  const update = vi.spyOn(useAppStore.getState(), "updateGoods");
  captured = captureHooks(useTheoryCapacityState);
  cleanups = captured.effects.map((effect) => effect());
  try {
    await Promise.resolve();
    expect(hooks.setState).toHaveBeenCalledWith({ kind: "tooBig" });
    expect(update).not.toHaveBeenCalled();
    expect(useAppStore.getState().goods[0]).toMatchObject({ perPallet: 0, palletResolvedLayers: 0 });
  } finally {
    for (const cleanup of cleanups) cleanup?.();
    update.mockRestore();
  }

  // 3) Custom cabinet (fleetEnabled: true) displays 4 cartons/pallet matching the store
  const custom = makeGood({ ...basePallet, perPallet: 4, palletResolvedLayers: 1 });
  const source = fleetOptionFromContainer({ ...useAppStore.getState().container, ctype: "custom" });
  useAppStore.setState({ goods: [custom], fleet: [source], fleetEnabled: true });
  captured = captureHooks(useTheoryCapacityState);
  cleanups = captured.effects.map((effect) => effect());
  try {
    await Promise.resolve();
    expect(hooks.setState).toHaveBeenCalledWith(expect.objectContaining({ kind: "pallet", perPallet: 4, boxLayers: 1 }));
    expect(useAppStore.getState().goods[0]).toMatchObject({ perPallet: 4, palletResolvedLayers: 1 });
  } finally {
    for (const cleanup of cleanups) cleanup?.();
  }
});
