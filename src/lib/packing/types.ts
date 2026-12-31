export type Lang = "zh-CN" | "en" | "ja";
export type Unit = "mm" | "cm";

export const ORIENTATION_CODES = ["LWH", "WLH", "LHW", "HLW", "WHL", "HWL"] as const;
export type OrientationCode = (typeof ORIENTATION_CODES)[number];
export type Orientation = "auto" | OrientationCode;
export type PackOrder = "bottom" | "inside" | "door" | "side";
export type CargoShape = "box" | "triangle" | "trapezoid" | "l_shaped";
export type PackingAxis = "x" | "y" | "z";

/**
 * 货物（store 中尺寸恒为 mm；weight/palletWeight/palletMaxLoad/maxTopWeight 为 kg；
 * 数量 qty 为件数，''/0 表示自动装满单柜）。
 * 对应旧版 app.deobf.js 的货物工厂 k() 与 S() 归一化后的形状。
 */
export interface Goods {
  id: number;
  name: string;
  /** mm */
  l: number;
  /** mm */
  w: number;
  /** mm */
  h: number;
  shape?: CargoShape;
  /** Low-end height for wedges, upper-corner cutout height for L shaped cartons (mm). */
  h2?: number;
  /** Upper-corner cutout length (mm), for L shaped cartons only. */
  l2?: number;
  allowWedgePair?: boolean;
  /** 单重 kg */
  weight: number;
  /** 件数；'' 或 0 = 自动装满单柜（每次仅允许一个自动项） */
  qty: number | "";
  isPallet: boolean;
  /** mm */
  palletL: number;
  /** mm */
  palletW: number;
  /** mm */
  palletH: number;
  /** 每层箱数（>0 会按托盘排布 clamp 回写） */
  palletPerLayer: number;
  /** 每托层数（>0 时作为输入上限） */
  palletLayers: number;
  /** 托盘规划后的有效层数（UI/Worker 回写） */
  palletResolvedLayers: number;
  /** 每托总箱数（UI 回写） */
  perPallet: number;
  /** 每托总数手动值（>0 时反算层数） */
  perPalletManual: number;
  /** 托盘自重 kg */
  palletWeight: number;
  /** 托盘最大承重 kg */
  palletMaxLoad: number;
  palletFace?: "" | "long" | "short";
  allowRotate: boolean;
  thisWayUp: boolean;
  doNotStack: boolean;
  doNotRoll: boolean;
  noSideLay: boolean;
  noStand: boolean;
  sideTopOnly: boolean;
  /** 1 后卸/深处、2 普通、3 先卸/靠门；导入可为任意数字 */
  priority: number;
  group: string;
  /** 顶承重 kg（0=不限） */
  maxTopWeight: number;
  /** 堆码层数上限（0=不限） */
  maxLayers: number;
  orientation: Orientation;
  /** Custom multi-selection; default and single orientations use the existing fields. */
  allowedOrientations?: OrientationCode[];
  /** UI 侧托盘排布提示文案 */
  palletLayerNote?: string;
  // ---- S()/applyHandlingMarks 派生字段（transient，随归一化写入） ----
  allowSide?: boolean;
  allowSideTop?: boolean;
  allowSideW?: boolean;
  allowStandL?: boolean;
  stackable?: boolean;
  /** Worker 侧按运输标记解析出的锁定朝向 [L,W,H]（ne()/resolveOrientationLock 产物） */
  lockedOrientation?: [number, number, number] | null;
}

export interface ContainerSpec {
  name: string;
  /** mm */
  l: number;
  /** mm */
  w: number;
  /** mm */
  h: number;
  /** 克（主线程 kg 输入经 A() 转换，Worker 全程用克） */
  maxLoad: number;
  /** mm */
  doorW: number;
  /** mm */
  doorH: number;
  /** mm reserved below the container roof */
  topGap?: number;
  strictStackLayers?: boolean;
  sameSkuStackOnly?: boolean;
  uniformOrientation?: boolean;
  zonePacking?: boolean;
  keepSkuTogether?: boolean;
  strictGroups?: boolean;
  /** Inside-to-door order of the factory zones for this load. */
  groupOrder?: string[];
  /** Apply one inside-to-door boundary across the entire container width. */
  manualGroupOrder?: boolean;
  /** Stage numbers are local to this container's pickup route. */
  independentOrder?: boolean;
  /** mm，仅 zonePacking 且自定义时有效 */
  zoneOverlap?: number;
  noLooseOnPallet?: boolean;
  singleContainer?: boolean;
  balanceLength?: boolean;
}

export interface FleetOption {
  type: string;
  spec: ContainerSpec;
  maxCount: number;
  cost?: number;
}

export interface FleetPlanEntry { type: string; count: number }

export interface AssignedLoad {
  type: string;
  quantities: Record<number, number>;
  order: string[];
}

export interface LoadPlan {
  loads: AssignedLoad[];
  sharedOrder?: string[];
}

export interface PackingJob {
  loadPlan?: LoadPlan;
  fleet?: FleetOption[];
  /** Legacy single-container callers can omit this to keep their rectangular pallet contract. */
  palletCartonRules?: boolean;
  /** 柜队总数上限；省略时只受各柜型库存与计算预算约束 */
  fleetMaxTotal?: number;
  /** 深拷贝快照；结果返回后需与主线程当前值比较，不一致则丢弃结果 */
  goods: Goods[];
  spec: ContainerSpec;
  /** mm */
  gap: number;
  order: PackOrder;
  sameSkuStackOnly: boolean;
  uniformOrientation: boolean;
  topGap?: number;
  strictStackLayers?: boolean;
  lang: Lang;
  planIndex: number;
  /** Distinguishes selecting the first card from requesting the default plan. */
  explicitPlanSelection?: boolean;
  /** 搜索预算：单柜默认 20000ms，柜队默认 12000ms、最多 20000ms */
  timeBudgetMs: number;
}

/**
 * 已装单元。单位：L/W/H/x/y/z = mm；weight/maxTopWeight = 克；count = 件数（托盘为该托箱数）。
 * 字段以 worker.beauty.js buildItems/pack 输出为准。
 */
export interface PackedItem {
  refId: number;
  name: string;
  orient?: Exclude<Orientation, "auto">;
  L: number;
  W: number;
  H: number;
  shape?: CargoShape;
  h1?: number;
  h2?: number;
  l1?: number;
  l2?: number;
  wedgeAxis?: PackingAxis;
  wedgeHeightAxis?: PackingAxis;
  wedgeFlip?: boolean;
  wedgeSlopeReversed?: boolean;
  wedgeHeightReversed?: boolean;
  allowWedgePair?: boolean;
  doNotRoll?: boolean;
  /** Axis permutations for shapes whose lengths alone do not identify orientation. */
  allowedWedgeOrientations?: Exclude<Orientation, "auto">[];
  pairId?: string;
  wedgePallet?: {
    shape: Exclude<CargoShape, "box">;
    l: number;
    w: number;
    h1: number;
    h2: number;
    l2?: number;
    volume: number;
    length: number;
    width: number;
    /** Grams. */
    tareWeight: number;
    cartonStackable?: boolean;
    cartonAllowRotate?: boolean;
    cartonAllowFlip?: boolean;
    cartons: Pick<PackedItem, "x" | "y" | "z" | "L" | "W" | "H" | "shape" | "l1" | "l2" | "h1" | "h2" | "wedgeAxis" | "wedgeHeightAxis" | "wedgeFlip" | "wedgeSlopeReversed" | "wedgeHeightReversed" | "pairId">[];
  };
  x: number;
  y: number;
  z: number;
  count: number;
  /** 克 */
  weight: number;
  priority: number;
  group: string;
  isPallet: boolean;
  colorKey?: string | number;
  palletH?: number;
  goodsH?: number;
  faceLock?: "" | "long" | "short" | null;
  palletL?: number;
  palletW?: number;
  overhangL?: number;
  overhangW?: number;
  stackable?: boolean;
  /** 克 */
  maxTopWeight?: number;
  maxLayers?: number;
  allowRotate?: boolean;
  allowSide?: boolean;
  allowSideW?: boolean;
  allowStandL?: boolean;
  allowSideTop?: boolean;
  lockedOrientation?: [number, number, number] | null;
  allowedOrientations?: [number, number, number][];
  baseStackable?: boolean;
  sideTopDims?: [number, number, number][] | null;
  sideTop?: boolean;
  loadAbove?: number;
  stackDepth?: number;
  _zone?: number;
  _zoneIdx?: number;
  [key: string]: unknown;
}

export interface WeightBalance {
  lengthRatio: number;
  widthRatio: number;
  /** 克 */
  innerWeight: number;
  /** 克 */
  doorWeight: number;
  /** 克 */
  leftWeight: number;
  /** 克 */
  rightWeight: number;
  cg: { x: number; y: number; z: number };
}

export type SlipSheetSide = "door" | "yMax" | "inner" | "yMin";

/** One sheet under a set of loose cartons in this container. All lengths are mm. */
export interface SlipSheet {
  id: number;
  itemIndices: number[];
  /** Flap length measured on the unfolded rectangular blank. */
  overhangMm: number;
  /** Outward angle from the vertical carton face. Older sheets use the default. */
  angleDeg?: number;
  sides: SlipSheetSide[];
}

export interface ContainerResult {
  index: number;
  items: PackedItem[];
  slipSheets?: SlipSheet[];
  /** 克 */
  usedWeight: number;
  /** mm³ */
  usedVol: number;
  /** 0..1 = usedVol / interiorVol */
  loadRate: number;
  warnings: string[];
  spec: ContainerSpec;
  /** mm */
  gap?: number;
  /** mm³ */
  interiorVol?: number;
  /** 克 */
  maxLoad?: number;
  weightBalance?: WeightBalance | null;
  /** Quoted rate for this container, when available in fleet mode. */
  fleetUnitCost?: number;
  [key: string]: unknown;
}

export type UnplacedReasonCode =
  | "exceeds_dimensions"
  | "exceeds_door"
  | "exceeds_weight"
  | "fleet_limit"
  | "pallet_invalid"
  | "timeout"
  | "no_space";

/** 未装载项：聚合 item + 原因（可能包含被手动删除的已装项，带 x/y/z） */
export interface UnplacedItem extends Partial<PackedItem> {
  assignedContainer?: number;
  name: string;
  refId: number;
  /** 克 */
  weight: number;
  count: number;
  reason: string;
  reasonCode?: UnplacedReasonCode;
}

export interface OrderComparisonRow {
  order: PackOrder;
  loadable?: boolean;
  containers: number;
  unplaced: number;
  loadRate: number;
  balance: number | null;
}

export interface PlanOption {
  /** 三语文案（Worker 按 job.lang 生成） */
  desc: string;
  total: number;
  loadRate: number;
  loadable?: boolean;
  recommended?: boolean;
  /** Actual fixed demand can clear the door even if the full card cannot. */
  orderLoadable?: boolean;
  /** Cartons requiring an in-container lift at the advertised single-container capacity. */
  liftCount?: number;
}

export interface PackingResult {
  /** Local order edits belong to the saved layout, independently of the next calculation's inputs. */
  containerOrderEdited?: boolean;
  interiorPreview?: import("./interiorPreview").InteriorPreview;
  fleetPlan?: FleetPlanEntry[];
  fleetCost?: number;
  fleetBudgetExhausted?: boolean;
  fleetBenchmark?: {
    minContainers: number;
    minCost: number;
    costComplete: boolean;
    hasExplicitCosts: boolean;
  };
  containers: ContainerResult[];
  unplaced: UnplacedItem[];
  warnings: string[];
  spec: ContainerSpec;
  gap?: number;
  /** mm³ */
  interiorVol: number;
  /** 克 */
  maxLoad: number;
  orderComparison?: OrderComparisonRow[];
  wonOrder?: PackOrder;
  autoFilled?: { name: string; qty: number } | null;
  budgetExhausted?: boolean;
  rejectedOrders?: PackOrder[];
  /** 仅同规格网格排布（packUniformGrid）产生，≤3 个候选，非混装方案 */
  _plans?: PlanOption[];
  _planSel?: number;
  /** 手动校验结果标记 */
  manual?: boolean;
}

export type PackingStepId = "prepare" | "auto" | "baseline" | "search" | "recovery" | "consolidate" | "validate";

export interface PackingStep {
  id: PackingStepId;
  status: "pending" | "active" | "done" | "skipped";
  detail?: string;
  durationMs?: number;
}

export interface PackingProgress {
  phase: "auto" | "packing" | "done";
  completed: number;
  total: number;
  mode?: "single" | "fleet";
  stepId?: PackingStepId;
  steps?: PackingStep[];
  /** Proportion of measured work. Open-ended stages report null. */
  ratio?: number | null;
  metrics?: {
    trials?: number;
    bestContainers?: number;
    bestCost?: number;
    hasExplicitCosts?: boolean;
    placedUnits?: number;
    totalUnits?: number;
  };
}

export interface ContainerOrderRequest {
  result: PackingResult;
  index: number;
  order: string[];
  job: PackingJob;
}

export type WorkerInMessage = PackingJob | ContainerOrderRequest;
export type WorkerOutMessage =
  | { type: "ready"; version: string }
  | { type: "progress"; progress: PackingProgress }
  | { type: "result"; goods: Goods[]; result: PackingResult }
  | { type: "error"; message: string; code?: string };

export interface ManualBox {
  key: number;
  goodId: number;
  /** Follows this row through edits, even while its coordinates are incomplete. */
  slipSheet?: Omit<SlipSheet, "itemIndices">;
  x: string;
  y: string;
  z: string;
  orient: string;
  wedgeFlip?: boolean;
  wedgeSlopeReversed?: boolean;
  wedgeHeightReversed?: boolean;
}

export interface TheoryCapacityBoxResult {
  interiorOnly?: true;
  layerCounts?: number[];
  loadable?: boolean;
  unit: "箱";
  total: number;
  perLayer: number;
  layers: number;
}

export interface TheoryCapacityPalletResult {
  unit: "托";
  total: number;
  perLayer: number;
  layers: number;
  boxEquiv: number;
  palletHmm: number;
  boxLayers: number;
  perLayer0: number;
}

export type TheoryCapacityResult = TheoryCapacityBoxResult | TheoryCapacityPalletResult;

/** 手动模式逐行校验错误 */
export interface ManualRowError {
  row: number;
  name?: string;
  message: string;
}

/** 柜型预设 */
export interface ContainerPreset {
  l: number;
  w: number;
  h: number;
  doorW: number;
  doorH: number;
  maxLoad: number;
}
