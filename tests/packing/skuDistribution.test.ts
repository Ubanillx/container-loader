import { describe, expect, it } from "vitest";
import { deriveSkuDistribution } from "@/components/results/skuDistribution";
import { deriveResultMetrics } from "@/components/results/resultMetrics";
import { useAppStore } from "@/lib/store";
import type { ContainerResult, PackedItem, PackingResult } from "@/lib/packing/types";
import { containerSpec, makeGood } from "./fixtures";

const spec = containerSpec("40HQ");
const item = (refId: number, count: number, weight = 1000): PackedItem => ({
  refId, count, weight, name: "Shared name", L: 100, W: 100, H: 100, x: 0, y: 0, z: 0,
  isPallet: count > 1, group: "", priority: 2,
});
const container = (index: number, items: PackedItem[]): ContainerResult => ({
  index, items, spec, usedWeight: items.reduce((sum, packed) => sum + packed.weight, 0),
  usedVol: 0, loadRate: 0, warnings: [],
});
const result: PackingResult = {
  spec, maxLoad: spec.maxLoad, interiorVol: spec.l * spec.w * spec.h, warnings: [],
  containers: [container(0, [item(4, 3, 3000), item(4, 2, 2000)]), container(1, [item(4, 1), item(5, 1, 0)])],
  unplaced: [
    { ...item(4, 1), reason: "no location" }, { ...item(4, 2), reason: "no location" },
    { ...item(4, 1), reason: "removed" }, { ...item(5, 2), reason: "no location" },
  ],
};

describe("SKU distribution and focus", () => {
  it("groups by refId, adds cartons inside pallets, and retains each engine reason", () => {
    const { skus, unplacedCount } = deriveSkuDistribution(result);
    expect(unplacedCount).toBe(6);
    expect(skus.get(4)).toEqual({
      name: "Shared name", containers: new Map([[0, 5], [1, 1]]), loaded: 6, unplaced: 4,
      reasons: new Map([["no location", 3], ["removed", 1]]),
      reasonDetails: [
        { code: "no_space", reason: "no location", count: 3 },
        { code: "no_space", reason: "removed", count: 1 },
      ],
    });
    expect(skus.get(5)?.containers).toEqual(new Map([[1, 1]]));
  });

  it("keeps fleet weight notices out of an unaffected container's metrics", () => {
    const goods = [makeGood({ id: 4, weight: 1, palletWeight: 0 }), makeGood({ id: 5, weight: 0 })];
    expect(deriveResultMetrics(result, goods, 0)).toMatchObject({
      missingCount: 1, activeMissingCount: 0, activeWeightOutdated: false, activeLoadedBoxes: 5,
    });
  });

  it("clears obsolete single-item focus when switching and preserves the selected SKU", () => {
    const store = useAppStore.getState();
    try {
      store.resetAfterResult(result);
      store.setSelectedGoodId(4);
      store.setSelection({ containerIdx: 0, itemIdx: 0 });
      store.requestFocus({ containerIdx: 0, itemIdx: 0 });
      store.setActiveContainer(1);
      expect(useAppStore.getState()).toMatchObject({ activeContainer: 1, selection: null, focus: null, selectedGoodId: 4 });
      store.focusSkuInContainer(0, 4);
      expect(useAppStore.getState()).toMatchObject({ activeContainer: 0, selectedGoodId: 4, skuFocus: { containerIdx: 0, goodId: 4 } });
    } finally {
      useAppStore.setState(useAppStore.getInitialState(), true);
    }
  });
});
