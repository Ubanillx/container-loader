import { describe, expect, it } from "vitest";
import { loadingGuideImageLabel, loadingGuideStepText, loadingGuideSummary } from "@/lib/i18n/loadingGuideText";
import { runPackingJob } from "@/lib/packing/engine";
import { buildLoadingGuide, groupGuideLayers } from "@/lib/packing/loadingGuide";
import { buildGuideDiagram, GUIDE_DIAGRAM_HEIGHT, GUIDE_DIAGRAM_WIDTH } from "@/lib/packing/loadingGuideDiagram";
import { loaderSequence } from "@/lib/packing/loadingGuideRoute";
import { revalidateContainer } from "@/lib/packing/validate";
import { sweptPrismsOverlap } from "@/lib/packing/wedge";
import { ORIENTATION_CODES, type ContainerResult, type PackedItem, type PackOrder } from "@/lib/packing/types";
import { containerSpec, makeGood, makeJob } from "./fixtures";

const spec = containerSpec("40HQ", { l: 12060, w: 2340, h: 2690, doorW: 2340, doorH: 2585, balanceLength: true });
const carton = makeGood({ name: "普通箱" });

function placement(x: number, y: number, fields: Partial<PackedItem> = {}): PackedItem {
  return { refId: carton.id, name: carton.name, L: 600, W: 400, H: 400, x, y, z: 0,
    count: 1, weight: 10000, priority: 2, group: "", isPallet: false, ...fields };
}

function loaded(items: PackedItem[]): ContainerResult {
  return { index: 0, items, usedWeight: 0, usedVol: 0, loadRate: 0, warnings: [], spec };
}

function expectCoverage(container: ContainerResult, steps: ReturnType<typeof buildLoadingGuide>) {
  const key = ({ x, y, z, L, W, H }: Pick<PackedItem, "x" | "y" | "z" | "L" | "W" | "H">) => [x, y, z, L, W, H].join("/");
  expect(steps.flatMap(({ positions }) => positions.map(key)).sort()).toEqual(container.items.map(key).sort());
  expect(steps.reduce((sum, step) => sum + step.count, 0)).toBe(container.items.reduce((sum, item) => sum + item.count, 0));
}

describe("loading guide", () => {
  it("finishes each stack across the width before moving toward the door", () => {
    const items = [1200, 600, 0].flatMap(x => [800, 400, 0].flatMap(z => [400, 0].map(y => placement(x, y, { z }))));
    for (const order of ["inside", "bottom", "door", "side"] as const) {
      const steps = buildLoadingGuide(loaded(items), order, [carton]);
      expect(steps.map(s => [s.start.length, s.zFrom, s.count])).toEqual([
        [0, 0, 2], [0, 400, 2], [0, 800, 2],
        [600, 0, 2], [600, 400, 2], [600, 800, 2],
        [1200, 0, 2], [1200, 400, 2], [1200, 800, 2],
      ]);
      expect(steps.every(s => !s.clearDoor && !s.accessWarning)).toBe(true);
      expect(steps.flatMap(s => s.itemIndices.map(i => items[i].x))).toEqual(steps.flatMap(s => s.positions.map(p => p.x)));
      expect(loadingGuideStepText("zh-CN", steps[3]).layer).toContain("距里端 600–1200 mm");
      expect(steps.at(-1)?.cumulative).toBe(18);
      expectCoverage(loaded(items), steps);
    }
  });

  it("places both supports of a bridging carton before moving to the last row", () => {
    const bridge = placement(0, 0, { L: 1200, z: 400 });
    const container = loaded([placement(1200, 0), bridge, placement(600, 0), placement(0, 0)]);
    const steps = buildLoadingGuide(container, "inside");
    expect(steps.map(s => s.itemIndices)).toEqual([[3, 2], [1], [0]]);
    expectCoverage(container, steps);
  });

  it("works through a mixed 40HQ layout from the far end while preserving layer totals", () => {
    const good = makeGood({ name: "1440×760×450", l: 1440, w: 760, h: 450, qty: 146, weight: 34.5,
      thisWayUp: false, allowedOrientations: [...ORIENTATION_CODES] });
    const { result, goods } = runPackingJob(makeJob([good], spec, { order: "inside" }));
    const container = result.containers[0];
    // The engine's 146 layout is not loadable in a push-and-lift order (see the
    // boxed-in test below), so the geometry is described but the steps are
    // withheld. Pass a door tall enough to slide the top cartons straight in
    // to check the step content itself.
    const steps = buildLoadingGuide(container, "inside", goods);
    expect(steps.every(({ accessWarning }) => accessWarning)).toBe(true);
    const open = buildLoadingGuide({ ...container, spec: { ...spec, doorH: 2690 } }, "inside", goods);
    const layers = groupGuideLayers(open);
    expect(layers.map(({ count, bounds }) => [count, bounds.z, bounds.z + bounds.H])).toEqual([[80, 0, 1440], [42, 1440, 2200], [24, 2200, 2650]]);
    expect(open[0]).toMatchObject({ count: 5, cols: 1, rows: 5, orientation: "WHL", note: "endFill" });
    const totals = new Map<string, number>();
    for (const step of open) totals.set(step.orientation, (totals.get(step.orientation) ?? 0) + step.count);
    expect(Object.fromEntries(totals)).toEqual({ WHL: 5, HWL: 75, LHW: 16, HLW: 26, LWH: 24 });
    const firstTop = open.find(step => step.layer === 3)!;
    expect(firstTop.start.length).toBe(open[0].start.length);
    expect(open.slice(0, firstTop.index).every(step => step.start.length < 2000)).toBe(true);
    expectCoverage(container, open);
    expect(buildLoadingGuide(structuredClone(container), "inside", goods)).toEqual(steps);
    expect(buildLoadingGuide(structuredClone({ ...container, spec: { ...spec, doorH: 2690 } }), "inside", goods)).toEqual(open);
    expect(loadingGuideSummary("zh-CN", layers)).toBe("共 146 箱，3 层，最高 2650 mm");
    expect(loadingGuideStepText("zh-CN", open[0]).notes).toContain("末端补空 5 箱。");
    expect(loadingGuideStepText("zh-CN", firstTop).notes.join(" ")).not.toContain("举升");

    const overview = buildGuideDiagram(container.spec, layers);
    const topStep = buildGuideDiagram(container.spec, layers, firstTop);
    expect(topStep.shapes.filter(({ fill }) => fill === "done")).toHaveLength((firstTop.index - 1) * 3);
    expect(topStep.shapes.filter(({ stroke }) => stroke === "active")).toHaveLength(firstTop.count * 3);
    expect(overview.labels.map(({ value }) => value)).toEqual([12060, 2340, 2650]);
    for (const { shapes } of [overview, topStep]) {
      expect(shapes.flatMap(({ points }) => points).every(([x, y]) => x >= 0 && x <= GUIDE_DIAGRAM_WIDTH && y >= 0 && y <= GUIDE_DIAGRAM_HEIGHT)).toBe(true);
    }
  });

  it.each([
    ["inside", "inside", [[0, 0], [0, 400], [600, 0], [600, 400]]],
    ["bottom", "inside", [[0, 0], [0, 400], [600, 0], [600, 400]]],
    ["door", "inside", [[0, 0], [0, 400], [600, 0], [600, 400]]],
    ["side", "inside", [[0, 0], [0, 400], [600, 0], [600, 400]]],
  ] as const)("orders a single rectangular layer for %s", (order, from, positions) => {
    const container = loaded([placement(600, 400), placement(0, 0), placement(600, 0), placement(0, 400)]);
    const steps = buildLoadingGuide(container, order satisfies PackOrder, [carton]);
    expect(steps).toHaveLength(1);
    expect(steps[0]).toMatchObject({ index: 1, layer: 1, count: 4, dims: [600, 400], orientation: "LWH", cols: 2, rows: 2, from, regular: true });
    expect(steps[0].positions.map(({ x, y }) => [x, y])).toEqual(positions);
    expect(steps[0].rects).toEqual(positions.map(([x, y]) => ({ x, y, w: 600, h: 400 })));
    expectCoverage(container, steps);
  });

  it("ignores the packing route and separates interrupted runs by their start", () => {
    const container = loaded([placement(600, 0), placement(1800, 0), placement(0, 0, { L: 400, W: 600 }),
      placement(1300, 0, { L: 400, W: 600, z: 400 })]);
    expect(buildLoadingGuide(container, "door", [carton]).map(({ positions }) => positions[0].x)).toEqual([0, 600, 1300, 1800]);
    expect(buildLoadingGuide(container, "inside", [carton]).map(({ positions }) => positions[0].x)).toEqual([0, 600, 1300, 1800]);
    const mixed = loaded([placement(100, 0, { L: 400, W: 600 }), placement(0, 600)]);
    expect(buildLoadingGuide(mixed, "door", [carton]).map(({ positions }) => positions[0].x)).toEqual([0, 100]);
  });

  it("describes actual grid spacing and identifies partially filled rows", () => {
    const items = [placement(10, 10), placement(10, 425), placement(620, 10), placement(620, 425)];
    const container = { ...loaded(items), gap: 10 };
    const [step] = buildLoadingGuide(container, "inside", [carton]);
    expect(step).toMatchObject({ regular: true, spacing: { length: 10, width: 15 } });
    expect(loadingGuideStepText("zh-CN", step).instructions[1]).toContain("列间留 10 mm，排间留 15 mm。");
    expect(buildLoadingGuide({ ...container, items: items.slice(0, 3) }, "inside", [carton])[0].regular).toBe(false);
  });

  it("covers empty containers, one box, and aggregated pallet counts", () => {
    expect(buildLoadingGuide(loaded([]), "inside")).toEqual([]);
    expect(buildLoadingGuide(loaded([placement(0, 0, { orient: "LWH" })]), "inside")).toMatchObject([
      { count: 1, cols: 1, rows: 1, orientation: "LWH", zFrom: 0, zTo: 400, rects: [{ x: 0, y: 0, w: 600, h: 400 }] },
    ]);
    const pallets = loaded([placement(0, 0, { isPallet: true, count: 24 }), placement(600, 0, { isPallet: true, count: 17 })]);
    const steps = buildLoadingGuide(pallets, "inside");
    expect(steps).toMatchObject([{ count: 41, orientation: "pallet", cols: 2, rows: 1 }]);
    expectCoverage(pallets, steps);
  });

  it("loads the far carton first even when the engine chooses door-first packing", () => {
    const narrow = { ...spec, l: 1200, w: 400, h: 400, doorW: 400, doorH: 400 };
    const container = { ...loaded([placement(600, 0, { name: "A" }), placement(0, 0, { name: "B" })]), spec: narrow };
    const steps = buildLoadingGuide(container, "door");
    expect(steps.map(({ name, start, accessWarning }) => [name, start.length, accessWarning])).toEqual([
      ["B", 0, undefined], ["A", 600, undefined],
    ]);
    expectCoverage(container, steps);
  });

  it("keeps the doorway free for an upper carton and warns if the fourth carton creates a deadlock", () => {
    const lowDoor = { ...spec, l: 1200, w: 400, h: 800, doorW: 400, doorH: 400 };
    const items = [placement(0, 0), placement(600, 0), placement(0, 0, { z: 400 })];
    const container = { ...loaded(items), spec: lowDoor };
    const steps = buildLoadingGuide(container, "inside");
    expect(steps.map(({ zFrom, start, accessWarning }) => [start.length, zFrom, accessWarning])).toEqual([
      [0, 0, undefined], [0, 400, undefined], [600, 0, undefined],
    ]);
    expect(loadingGuideStepText("zh-CN", steps[1]).notes.join(" ")).toContain("再铺靠门的下层");
    expectCoverage(container, steps);
    const blocked = { ...container, items: [...items, placement(600, 0, { z: 400 })] };
    const blockedSteps = buildLoadingGuide(blocked, "inside");
    expect(blockedSteps.every(({ accessWarning }) => accessWarning)).toBe(true);
    expect(loadingGuideStepText("zh-CN", blockedSteps[0])).toMatchObject({ warning: expect.stringContaining("装货通道警告"), instructions: [] });
    expectCoverage(blocked, blockedSteps);
  });

  it("shows actual paired wedge profiles and opposing sloped faces in all languages", () => {
    const good = makeGood({ id: 444, name: "Triangle", l: 600, w: 400, h: 400, shape: "triangle", h2: 0, qty: 2 });
    const narrow = { ...spec, l: 600, w: 400, h: 400, doorW: 400, doorH: 400, singleContainer: true };
    const { result, goods } = runPackingJob({ ...makeJob([good], narrow), palletCartonRules: true });
    const steps = buildLoadingGuide(result.containers[0], "door", goods);
    expect(steps).toMatchObject([
      { wedge: { flipped: false, facesPositive: true, pairSteps: [2] }, accessWarning: undefined },
      { wedge: { flipped: true, facesPositive: false, pairSteps: [1] }, accessWarning: undefined },
    ]);
    const layers = groupGuideLayers(steps);
    const profiles = steps.map((step) => buildGuideDiagram(narrow, layers, step).shapes.filter(({ stroke, points }) => stroke === "active" && points.length === 3));
    expect(profiles.map((faces) => faces.length)).toEqual([2, 2]);
    expect(profiles[0]).not.toEqual(profiles[1]);
    for (const [lang, base, flipped, pairing] of [
      ["zh-CN", "斜面朝柜顶", "斜面朝柜底", "第 1 步的正扣箱"],
      ["en", "toward the ceiling", "toward the floor", "base cartons in step 1"],
      ["ja", "斜面は天井を向き", "斜面は床を向き", "手順 1 の正向きの箱"],
    ] as const) {
      expect(loadingGuideStepText(lang, steps[0]).instructions[0]).toContain(base);
      expect(loadingGuideStepText(lang, steps[1]).instructions[0]).toContain(flipped);
      expect(loadingGuideStepText(lang, steps[1]).notes.join(" ")).toContain(pairing);
    }
  });

  it("routes complementary L cartons by their solid sections and warns when the base blocks the lift", () => {
    const lShape = {
      refId: 882, name: "L carton", L: 600, W: 400, H: 400, x: 0, y: 0, z: 0,
      count: 1, weight: 10000, priority: 2, group: "", isPallet: false, stackable: true,
      maxTopWeight: 0, maxLayers: 0, shape: "l_shaped" as const, h1: 400, h2: 200, l1: 600, l2: 300,
      wedgeAxis: "x" as const, wedgeHeightAxis: "z" as const, wedgeSlopeReversed: false,
      wedgeHeightReversed: false, pairId: "882:1",
    };
    const pair: PackedItem[] = [lShape, { ...lShape, z: 200, wedgeFlip: true }];
    const narrow = { ...spec, l: 1200, w: 400, h: 600, doorW: 400, doorH: 600, balanceLength: false };
    expect(revalidateContainer({ items: pair }, narrow, 0).ok).toBe(true);
    expect(loaderSequence(pair, narrow)).toHaveLength(2);
    expect(sweptPrismsOverlap(pair[0], pair[1], "x", 0, 300)).toBe(true);
    expect(loaderSequence([...pair].reverse(), narrow)).toEqual(pair);
    expect(buildLoadingGuide({ ...loaded(pair), spec: narrow }, "inside").some(({ accessWarning }) => accessWarning)).toBe(false);

    const blockedDoor = { ...narrow, l: 600, doorH: 400 };
    expect(revalidateContainer({ items: pair }, blockedDoor, 0).ok).toBe(true);
    expect(loaderSequence(pair, blockedDoor)).toBeNull();
    expect(buildLoadingGuide({ ...loaded(pair), spec: blockedDoor }, "inside").every(({ accessWarning }) => accessWarning)).toBe(true);
  });

  it("names the empty cell in both figure labels and the instruction for an irregular 2 × 2 layer", () => {
    const steps = buildLoadingGuide(loaded([placement(0, 0), placement(0, 400), placement(600, 0)]), "inside");
    const [step] = steps;
    const expected = "Row 2 from the left wall fills column positions 1, numbered from the far end. Leave the rest empty.";
    expect(loadingGuideStepText("en", step).instructions.join(" ")).toContain(expected);
    expect(loadingGuideImageLabel("en", steps)).toContain(expected);
    expect(loadingGuideImageLabel("en", steps, step)).toContain(expected);
  });

  it("inflects box, layer, column and row in the singular in English", () => {
    const [step] = buildLoadingGuide(loaded([placement(0, 0)]), "inside");
    expect(loadingGuideSummary("en", groupGuideLayers([step]))).toBe("Load 1 box in 1 layer, to a height of 400 mm");
    expect(loadingGuideStepText("en", step)).toMatchObject({ heading: "1 box · 普通箱",
      instructions: expect.arrayContaining(["Place 1 column along the length and 1 row across the width."]) });
  });

  it("reorders a door-sealed plan instead of warning, at any door height", () => {
    // Three full-height cartons and one more: loading the door-end cartons first
    // seals the opening. The lift is modelled anywhere fully inside the door, so
    // the far carton goes in before the doorway is closed. No door-height
    // threshold may waive the sweep check: a tall door does not make a blocked
    // carton reachable.
    for (const doorH of [1800, 1801, 2585]) {
      const tall = { ...spec, l: 2400, w: 2400, h: doorH, doorW: 2400, doorH, balanceLength: false };
      const a = makeGood({ id: 501, name: "A", l: 1200, w: 1200, h: doorH, weight: 100, qty: 3, allowRotate: false, thisWayUp: true, orientation: "LWH" });
      const b = { ...a, id: 502, name: "B", qty: 1 };
      const { result, goods } = runPackingJob({ ...makeJob([a, b], tall, { order: "door" }), palletCartonRules: true });
      const steps = buildLoadingGuide(result.containers[0], result.wonOrder ?? "door", goods);
      expect(steps.some(({ accessWarning }) => accessWarning)).toBe(false);
      expect(steps.flatMap(({ name, positions }) => positions.map(({ x, y }) => [name, x, y]))).toEqual([
        ["A", 0, 0], ["B", 0, 1200], ["A", 1200, 0], ["A", 1200, 1200],
      ]);
    }
  });

  it("warns and hides steps when an upper carton cannot pass the header", () => {
    // A 1,200 mm cube above a 1,800 mm door cannot be lifted inside: the row at
    // the threshold leaves only 600 mm of opening. Hiding the steps is the only
    // honest output; the previous walk-in rule printed four unloadable steps.
    for (const doorH of [1800, 1801]) {
      const tier = { ...spec, l: 12000, w: 1200, h: 4800, doorW: 1200, doorH, balanceLength: false };
      const cube = makeGood({ id: 601, name: "Cube", l: 1200, w: 1200, h: 1200, weight: 200, qty: 40, allowRotate: false, thisWayUp: true, orientation: "LWH" });
      const { result, goods } = runPackingJob({ ...makeJob([cube], tier, { order: "inside" }), palletCartonRules: true });
      const steps = buildLoadingGuide(result.containers[0], result.wonOrder ?? "inside", goods);
      expect(steps.every(({ accessWarning }) => accessWarning)).toBe(true);
      expect(loadingGuideStepText("zh-CN", steps[0])).toMatchObject({ warning: expect.stringContaining("装货通道警告"), instructions: [] });
    }
  });

  it("does not print unloadable steps for the standard 146 plan whose top end cartons are boxed in", () => {
    // The 146 layout puts two top cartons at the door end above the last middle
    // cartons. Those middle cartons block the lift, yet the top cartons need
    // them for support, so no push-and-lift order exists. The guide must say so
    // rather than describe five steps the crew cannot follow.
    const good = makeGood({ name: "1440×760×450", l: 1440, w: 760, h: 450, qty: 146, weight: 34.5,
      thisWayUp: false, allowedOrientations: [...ORIENTATION_CODES] });
    const { result, goods } = runPackingJob(makeJob([good], spec, { order: "inside" }));
    const steps = buildLoadingGuide(result.containers[0], "inside", goods);
    expect(steps.every(({ accessWarning }) => accessWarning)).toBe(true);
    expect(steps.reduce((sum, step) => sum + step.count, 0)).toBe(146);
    for (const step of steps) {
      expect(loadingGuideStepText("zh-CN", step, spec)).toMatchObject({ index: "", progress: "", instructions: [], notes: [] });
      expect(step.firstEntry).toBeUndefined();
    }
    expect(loadingGuideSummary("zh-CN", groupGuideLayers(steps))).toContain("计划 146 箱");
  });

  it("keeps the low-door warning for a sealed four-carton plan", () => {
    const low = { ...spec, l: 1200, w: 400, h: 800, doorW: 400, doorH: 400 };
    const sealed = buildLoadingGuide({ ...loaded([placement(0, 0), placement(600, 0),
      placement(0, 0, { z: 400 }), placement(600, 0, { z: 400 })]), spec: low }, "inside");
    expect(sealed.every(({ accessWarning }) => accessWarning)).toBe(true);
  });

  it("keeps the low approach to an interior lift clear of a full doorway blocker", () => {
    const low = { ...spec, l: 3000, w: 1000, h: 1500, doorW: 1000, doorH: 1000, balanceLength: false };
    const lower = placement(0, 0, { L: 500, W: 1000, H: 500 });
    const middle = { ...lower, z: 500 };
    const top = { ...lower, z: 1000 };
    const door = { ...lower, refId: -1, name: "Door blocker", x: 2500, H: 1000 };
    const sequence = [lower, middle, top, door];
    expect(loaderSequence([lower, door, middle, top], low)).toEqual(sequence);
    expect(loaderSequence(sequence, low)).toEqual(sequence);
    const steps = buildLoadingGuide({ ...loaded([lower, door, middle, top]), spec: low }, "inside");
    expect(steps.some(({ accessWarning }) => accessWarning)).toBe(false);
    expect(steps.map(({ positions }) => positions.map(({ x, z }) => [x, z]))).toEqual([[[0, 0]], [[0, 500]], [[0, 1000]], [[2500, 0]]]);
  });
});
