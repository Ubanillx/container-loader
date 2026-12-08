import { describe, expect, it } from "vitest";
import { fleetOptionFromContainer } from "@/lib/fleetConfig";
import { buildPackingJob, defaultContainer } from "@/lib/packing/job";
import { runPackingJob } from "@/lib/packing/engine";
import { palletLevelLayout, syncPalletQuantity } from "@/lib/packing/pallet";
import { theoryCapacity } from "@/lib/packing/theory";
import { makeGood } from "./fixtures";

const spec = { l: 3000, w: 2000, h: 1800, doorW: 2000, doorH: 1800, maxLoad: 1_000_000 };
const pallet = { isPallet: true, l: 600, w: 400, h: 150, weight: 5, qty: 4,
  palletL: 1000, palletW: 600, palletH: 100, palletPerLayer: 2, palletLayers: 1 };

describe("pallet handling rules", () => {
  it("keeps the carton footprint fixed in previews and in workbench calculations", () => {
    const good = makeGood({ ...pallet, allowRotate: false });
    expect(palletLevelLayout(1000, 600, 600, 400, 2, true)?.n).toBe(2);
    expect(palletLevelLayout(1000, 600, 600, 400, 2, false)?.n).toBe(1);
    expect(syncPalletQuantity(good, spec)).toBe(1);
    const job = buildPackingJob({ container: defaultContainer, fleet: [fleetOptionFromContainer(defaultContainer)],
      fleetEnabled: false, fleetMaxTotal: null, goods: [good], planIdx: 0 }, "en")!;
    expect(runPackingJob(job).result.containers.flatMap(({ items }) => items).map(({ count }) => count)).toEqual([1, 1, 1, 1]);
  });

  it("limits carton layers without changing the requested layers or quantity", () => {
    const capped = makeGood({ ...pallet, maxLayers: 2, palletLayers: 5, perPalletManual: 20 });
    syncPalletQuantity(capped, spec);
    expect(capped).toMatchObject({ palletResolvedLayers: 2, perPallet: 4, palletLayers: 5, perPalletManual: 20 });
    const floorOnly = makeGood({ ...pallet, doNotStack: true, palletLayers: 5 });
    syncPalletQuantity(floorOnly, spec);
    expect(floorOnly).toMatchObject({ palletResolvedLayers: 1, perPallet: 2, palletLayers: 5 });
  });

  it("limits theoretical whole-pallet stacks by handling marks and loaded weight including tare", () => {
    expect(theoryCapacity(spec, 0, makeGood({ ...pallet, doNotStack: true }))).toMatchObject({ unit: "托", layers: 1 });
    expect(theoryCapacity(spec, 0, makeGood({ ...pallet, stackable: false }))).toMatchObject({ unit: "托", layers: 1 });
    expect(theoryCapacity(spec, 0, makeGood({ ...pallet, palletWeight: 5, maxTopWeight: 30 }))).toMatchObject({ unit: "托", layers: 3 });
    expect(theoryCapacity(spec, 0, makeGood({ ...pallet, palletWeight: 5, maxTopWeight: 14 }))).toMatchObject({ unit: "托", layers: 1 });
  });
});
