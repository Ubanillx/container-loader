/**
 * Parity fixtures：固定场景 + 种子随机 fuzz。
 * 所有场景仅使用 mm / 克 / kg（与 PackingJob 契约一致：maxLoad 用克）。
 */
import type { ContainerSpec, Goods, PackOrder, PackingJob } from "@/lib/packing/types";
import { CONTAINER_TYPES } from "@/lib/goods";

let nextId = 0;

export function makeGood(partial: Partial<Goods> = {}): Goods {
  nextId += 1;
  const id = partial.id ?? nextId;
  return {
    id,
    name: `货物${id}`,
    l: 600,
    w: 400,
    h: 400,
    weight: 10,
    qty: 10,
    isPallet: false,
    palletL: 1200,
    palletW: 1000,
    palletH: 150,
    palletPerLayer: 0,
    palletLayers: 0,
    palletResolvedLayers: 0,
    perPallet: 0,
    perPalletManual: 0,
    palletWeight: 0,
    palletMaxLoad: 0,
    palletFace: "",
    allowRotate: true,
    thisWayUp: true,
    doNotStack: false,
    doNotRoll: false,
    noSideLay: false,
    noStand: false,
    sideTopOnly: false,
    priority: 2,
    group: "",
    maxTopWeight: 0,
    maxLayers: 0,
    orientation: "auto",
    ...partial,
  };
}

export function containerSpec(
  type: keyof typeof CONTAINER_TYPES,
  overrides: Partial<ContainerSpec> = {}
): ContainerSpec {
  const preset = CONTAINER_TYPES[type];
  return {
    name: type,
    l: preset.l,
    w: preset.w,
    h: preset.h,
    // 预设 maxLoad 为 kg，job 契约用克
    maxLoad: preset.maxLoad * 1000,
    doorW: preset.doorW,
    doorH: preset.doorH,
    ...overrides,
  };
}

export function makeJob(
  goods: Goods[],
  spec: ContainerSpec,
  overrides: Partial<Pick<PackingJob, "gap" | "order" | "sameSkuStackOnly" | "uniformOrientation" | "lang" | "planIndex" | "timeBudgetMs">> = {}
): PackingJob {
  return {
    goods,
    spec,
    gap: 0,
    order: "bottom",
    sameSkuStackOnly: false,
    uniformOrientation: false,
    lang: "zh-CN",
    planIndex: 0,
    timeBudgetMs: 20000,
    ...overrides,
  };
}

function palletGood(partial: Partial<Goods> = {}): Goods {
  return makeGood({
    name: "托盘货",
    l: 400,
    w: 300,
    h: 250,
    weight: 5,
    qty: 60,
    isPallet: true,
    palletPerLayer: 10,
    palletWeight: 15,
    palletMaxLoad: 800,
    ...partial,
  });
}

// ---------------------------------------------------------------------------
// 固定场景（≥20）
// ---------------------------------------------------------------------------

export interface FixtureScenario {
  name: string;
  job: PackingJob;
}

function fixtureList(): FixtureScenario[] {
  const carton = makeGood({ name: "纸箱A", l: 1000, w: 800, h: 600, weight: 12, qty: 18 });
  const small = makeGood({ name: "纸箱B", l: 600, w: 400, h: 400, weight: 8, qty: 30 });

  const scenarios: FixtureScenario[] = [
    {
      name: "20GP / bottom / 单一纸箱",
      job: makeJob([carton], containerSpec("20GP"), { order: "bottom" }),
    },
    {
      name: "40GP / inside / 单一纸箱",
      job: makeJob([carton], containerSpec("40GP"), { order: "inside" }),
    },
    {
      name: "40HQ / door / 单一纸箱",
      job: makeJob([carton], containerSpec("40HQ"), { order: "door" }),
    },
    {
      name: "45HQ / side / 单一纸箱",
      job: makeJob([carton], containerSpec("45HQ"), { order: "side" }),
    },
    {
      name: "混装两规格",
      job: makeJob([carton, small], containerSpec("40HQ"), { order: "inside" }),
    },
    {
      name: "托盘整托",
      job: makeJob([palletGood()], containerSpec("40HQ"), { order: "bottom" }),
    },
    {
      name: "托盘进叉方向 long",
      job: makeJob([palletGood({ palletFace: "long" })], containerSpec("40HQ")),
    },
    {
      name: "托盘进叉方向 short",
      job: makeJob([palletGood({ palletFace: "short" })], containerSpec("40HQ")),
    },
    {
      name: "托盘每托手动 37 箱",
      job: makeJob([palletGood({ perPalletManual: 37 })], containerSpec("40HQ")),
    },
    {
      name: "托盘层数上限 2",
      job: makeJob([palletGood({ palletLayers: 2 })], containerSpec("40HQ")),
    },
    {
      name: "托盘每层输入超限被 clamp",
      job: makeJob([palletGood({ l: 700, w: 500, palletPerLayer: 99, qty: 80 })], containerSpec("40HQ")),
    },
    {
      name: "显式朝向 LHW / WLH",
      job: makeJob(
        [
          makeGood({ name: "朝向A", l: 800, w: 600, h: 500, weight: 9, qty: 8, orientation: "LHW" }),
          makeGood({ name: "朝向B", l: 800, w: 600, h: 500, weight: 9, qty: 8, orientation: "WLH" }),
        ],
        containerSpec("40HQ")
      ),
    },
    {
      name: "uniformOrientation",
      job: makeJob([makeGood({ name: "统一朝向", l: 900, w: 700, h: 500, weight: 14, qty: 24 })], containerSpec("40HQ"), {
        uniformOrientation: true,
      }),
    },
    {
      name: "运输标记组合（thisWayUp/noSideLay/noStand/sideTopOnly/doNotRoll/doNotStack）",
      job: makeJob(
        [
          makeGood({ name: "向上", l: 600, w: 400, h: 300, weight: 9, qty: 12, thisWayUp: true, noSideLay: true, noStand: true }),
          makeGood({ name: "可侧放顶层", l: 600, w: 400, h: 300, weight: 9, qty: 10, sideTopOnly: true }),
          makeGood({ name: "不可滚", l: 700, w: 500, h: 400, weight: 11, qty: 8, doNotRoll: true }),
          makeGood({ name: "不可叠", l: 500, w: 400, h: 300, weight: 7, qty: 6, doNotStack: true }),
        ],
        containerSpec("40HQ")
      ),
    },
    {
      name: "maxLayers + maxTopWeight",
      job: makeJob(
        [
          makeGood({ name: "限三层", l: 500, w: 400, h: 300, weight: 20, qty: 24, maxLayers: 3 }),
          makeGood({ name: "顶承重", l: 500, w: 400, h: 300, weight: 18, qty: 12, maxTopWeight: 40 }),
        ],
        containerSpec("40HQ")
      ),
    },
    {
      name: "zonePacking 自动 overlap",
      job: makeJob(
        [
          makeGood({ name: "分区A", l: 900, w: 700, h: 500, weight: 15, qty: 12, priority: 2, group: "" }),
          makeGood({ name: "分区B", l: 500, w: 400, h: 400, weight: 9, qty: 20, priority: 1, group: "" }),
        ],
        containerSpec("40HQ", { zonePacking: true })
      ),
    },
    {
      name: "zonePacking 自定义 overlap=150",
      job: makeJob(
        [
          makeGood({ name: "分区A", l: 900, w: 700, h: 500, weight: 15, qty: 12 }),
          makeGood({ name: "分区B", l: 500, w: 400, h: 400, weight: 9, qty: 20 }),
        ],
        containerSpec("40HQ", { zonePacking: true, zoneOverlap: 150 })
      ),
    },
    {
      name: "sameSkuStackOnly（散货 + 托盘）",
      job: makeJob(
        [
          makeGood({ name: "散货", l: 500, w: 400, h: 300, weight: 10, qty: 10 }),
          palletGood({ name: "托盘", qty: 30 }),
        ],
        containerSpec("40HQ"),
        { sameSkuStackOnly: true }
      ),
    },
    {
      name: "限定单柜",
      job: makeJob([makeGood({ name: "单柜纸箱", l: 600, w: 400, h: 400, weight: 8, qty: 200 })], containerSpec("40HQ", { singleContainer: true })),
    },
    {
      name: "自动数量",
      job: makeJob([makeGood({ name: "自动货物", l: 400, w: 300, h: 300, weight: 3, qty: "" })], containerSpec("40HQ")),
    },
    {
      name: "超门：显式朝向无法过门（错误）",
      job: makeJob(
        [makeGood({ name: "超门货物", l: 3000, w: 2400, h: 1000, weight: 50, qty: 1, orientation: "LWH" })],
        containerSpec("40HQ")
      ),
    },
    {
      name: "超重：限重 5kg",
      job: makeJob([makeGood({ name: "重货", l: 600, w: 400, h: 400, weight: 100, qty: 10 })], containerSpec("40HQ", { maxLoad: 5000 })),
    },
    {
      name: "不可装：单件超过柜宽",
      job: makeJob([makeGood({ name: "超大件", l: 5000, w: 5000, h: 5000, weight: 80, qty: 1 })], containerSpec("40HQ")),
    },
    {
      name: "同规格网格 _plans（planIndex 0）",
      job: makeJob([makeGood({ name: "网格箱", l: 600, w: 400, h: 300, weight: 9, qty: 100 })], containerSpec("40HQ"), {
        planIndex: 0,
      }),
    },
    {
      name: "同规格网格 _plans（planIndex 1）",
      job: makeJob([makeGood({ name: "网格箱", l: 600, w: 400, h: 300, weight: 9, qty: 100 })], containerSpec("40HQ"), {
        planIndex: 1,
      }),
    },
    {
      name: "同规格网格 _plans（planIndex 2）",
      job: makeJob([makeGood({ name: "网格箱", l: 600, w: 400, h: 300, weight: 9, qty: 100 })], containerSpec("40HQ"), {
        planIndex: 2,
      }),
    },
    {
      name: "混装不触发 _plans",
      job: makeJob([carton, small], containerSpec("40HQ"), { order: "door" }),
    },
    {
      name: "柜内间隙 gap=10",
      job: makeJob([carton, small], containerSpec("40HQ"), { gap: 10, order: "inside" }),
    },
    {
      name: "balanceLength 纵向配平",
      job: makeJob(
        [
          makeGood({ name: "重前", l: 900, w: 700, h: 600, weight: 60, qty: 6, priority: 3 }),
          makeGood({ name: "轻后", l: 600, w: 500, h: 400, weight: 8, qty: 20, priority: 1 }),
        ],
        containerSpec("40HQ", { balanceLength: true })
      ),
    },
    {
      name: "noLooseOnPallet",
      job: makeJob(
        [palletGood({ name: "托盘", qty: 20 }), makeGood({ name: "散货", l: 500, w: 400, h: 300, weight: 9, qty: 10 })],
        containerSpec("40HQ", { noLooseOnPallet: true })
      ),
    },
    {
      name: "分组/优先级",
      job: makeJob(
        [
          makeGood({ name: "组A1", l: 600, w: 500, h: 400, weight: 12, qty: 10, group: "A", priority: 2 }),
          makeGood({ name: "组A2", l: 600, w: 500, h: 400, weight: 12, qty: 10, group: "A", priority: 2 }),
          makeGood({ name: "组B", l: 700, w: 600, h: 500, weight: 15, qty: 8, group: "B", priority: 1 }),
        ],
        containerSpec("40HQ")
      ),
    },
    {
      name: "两个自动数量项（错误）",
      job: makeJob(
        [
          makeGood({ name: "自动1", l: 400, w: 300, h: 300, weight: 3, qty: "" }),
          makeGood({ name: "自动2", l: 500, w: 400, h: 300, weight: 4, qty: "" }),
        ],
        containerSpec("40HQ")
      ),
    },
    {
      name: "托盘配置无效（错误）",
      job: makeJob(
        [palletGood({ name: "坏托盘", palletL: 500, palletW: 400, l: 900, w: 800, h: 700, qty: 20 })],
        containerSpec("20GP")
      ),
    },
  ];
  return scenarios;
}

export const fixtureScenarios: FixtureScenario[] = fixtureList();

// ---------------------------------------------------------------------------
// 种子随机 fuzz
// ---------------------------------------------------------------------------

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function fuzzJobs(count = 60, seed = 0x5eed2026): FixtureScenario[] {
  const rng = mulberry32(seed);
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(rng() * list.length)];
  const int = (min: number, max: number) => min + Math.floor(rng() * (max - min + 1));
  const containerKeys = ["20GP", "40GP", "40HQ", "45HQ"] as const;
  const orders: PackOrder[] = ["bottom", "inside", "door", "side"];
  const langs = ["zh-CN", "en", "ja"] as const;

  const jobs: FixtureScenario[] = [];
  for (let index = 0; index < count; index++) {
    const kind = rng();
    const spec = containerSpec(pick(containerKeys), {
      zonePacking: rng() < 0.18,
      zoneOverlap: rng() < 0.5 ? 0 : int(0, 200),
      singleContainer: rng() < 0.1,
      sameSkuStackOnly: false,
      noLooseOnPallet: rng() < 0.1,
      balanceLength: rng() < 0.35,
    });
    const goods: Goods[] = [];
    const goodsCount = kind < 0.2 ? 1 : int(1, 3);
    let autoAssigned = false;
    for (let k = 0; k < goodsCount; k++) {
      const isPallet = rng() < 0.25;
      const dims = {
        l: int(150, 1300),
        w: int(150, 1200),
        h: int(120, 1200),
      };
      const qty = int(1, isPallet ? 40 : 24);
      let assignedQty: number | "" = qty;
      if (!autoAssigned && rng() < 0.12) {
        assignedQty = "";
        autoAssigned = true;
      }
      goods.push(
        makeGood({
          name: `F${index}-${k + 1}`,
          ...dims,
          weight: int(0, 90),
          qty: assignedQty,
          isPallet,
          palletL: pick([1200, 1000, 1100]),
          palletW: pick([1000, 800, 1200]),
          palletH: pick([150, 120, 180]),
          palletPerLayer: isPallet ? int(0, 14) : 0,
          palletLayers: isPallet && rng() < 0.4 ? int(0, 4) : 0,
          perPalletManual: isPallet && rng() < 0.2 ? int(0, 80) : 0,
          palletWeight: isPallet ? int(0, 30) : 0,
          palletMaxLoad: isPallet ? pick([0, 500, 1000, 1500]) : 0,
          palletFace: isPallet ? pick(["", "long", "short"] as const) : "",
          allowRotate: rng() < 0.75,
          thisWayUp: rng() < 0.6,
          doNotStack: rng() < 0.12,
          doNotRoll: rng() < 0.08,
          noSideLay: rng() < 0.08,
          noStand: rng() < 0.08,
          sideTopOnly: rng() < 0.08,
          priority: pick([1, 2, 3]),
          group: rng() < 0.2 ? pick(["A", "B"]) : "",
          maxTopWeight: rng() < 0.25 ? int(1, 200) : 0,
          maxLayers: rng() < 0.25 ? int(1, 5) : 0,
          orientation: rng() < 0.2 ? pick(["LWH", "WLH", "LHW", "HLW", "HWL", "WHL"] as const) : "auto",
        })
      );
    }
    jobs.push({
      name: `fuzz#${index + 1}`,
      job: makeJob(goods, spec, {
        gap: pick([0, 0, 0, 10]),
        order: pick(orders),
        uniformOrientation: rng() < 0.2,
        lang: pick(langs),
        planIndex: int(0, 3),
      }),
    });
  }
  return jobs;
}
