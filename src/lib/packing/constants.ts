import type { PackOrder } from "./types";

export const MIN_SUPPORT_RATIO = 0.8;
export const PALLET_OVERHANG_PER_SIDE = 20;
export const PACKING_EPS = 0.01;
export const AUTO_QUANTITY_NOTICE = "自动数量为当前启发式策略找到的单柜可行数量，不是全局最优证明；实际装柜仍需现场复核";
export const MAX_PACKING_ITEMS = 12000;
export const MAX_AUTO_QUANTITY = 12000;
export const PACK_ORDERS: PackOrder[] = ["bottom", "inside", "door", "side"];

/** app 与 worker 共享的版本令牌，不匹配时提示强制刷新（沿用原版机制） */
export const PACKING_WORKER_VERSION = "cl-next-2";

/** Worker 结果看门狗（原版 30s） */
export const WORKER_TIMEOUT_MS = 30000;
/** 单次计算时间预算（原版 20s） */
export const DEFAULT_TIME_BUDGET_MS = 20000;
export const DEFAULT_FLEET_TIME_BUDGET_MS = 12000;
