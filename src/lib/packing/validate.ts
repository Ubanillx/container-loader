/**
 * 主线程校验 / 重算全套 + Worker 共用的空间索引与支撑检查。
 * 逐函数对应旧版：
 *   - validateGoodsInput        Z(709)
 *   - SpatialHash               ae(900)
 *   - overlapArea2D             oe(957)
 *   - computeWeightBalance      le(960)
 *   - recomputeContainer        se(1004)
 *   - revalidateContainer       K(632)
 *   - 支撑/间隙 q/U/G/V/Y/X(503-617)
 *   - sideTopDims / syncSideTop J/Q(618-631)
 *
 * 逻辑零改动：判断顺序、循环、常数、文案保持旧版。
 * 时间预算：旧版主线程 `_ = Infinity`，Worker 在 runPackingJob 内设置 deadline；
 * 这里以模块级 deadline 共享，主线程默认 Infinity 与旧版一致。
 */
import { MIN_SUPPORT_RATIO, MAX_PACKING_ITEMS, PACKING_EPS } from "./constants";
import type { ContainerResult, ContainerSpec, Goods, PackedItem, WeightBalance } from "./types";
import { kgText, usableHeight } from "./units";

// ---------------------------------------------------------------------------
// 时间预算（旧 j() / checkPackingTime）
// ---------------------------------------------------------------------------

let packingDeadline = Infinity;

export function getPackingDeadline(): number {
  return packingDeadline;
}

export function setPackingDeadline(deadline: number): void {
  packingDeadline = deadline;
}

export function checkPackingTime(): void {
  if (Date.now() > packingDeadline) {
    const err = new Error("计算达到时间预算，请减少货物数量或改用托盘模式") as Error & { code?: string };
    err.code = "PACKING_TIMEOUT";
    throw err;
  }
}

// ---------------------------------------------------------------------------
// 空间索引（ae）
// ---------------------------------------------------------------------------

export interface HashBox {
  x: number;
  y: number;
  z: number;
  L: number;
  W: number;
  H: number;
}

export class SpatialHash {
  cell: number;
  map: Map<string, PackedItem[]>;
  static _tag = 0;

  constructor(cell: number) {
    this.cell = cell;
    this.map = new Map();
  }

  private _k(x: number, y: number, z: number): string {
    return x + "," + y + "," + z;
  }

  insert(item: PackedItem): void {
    const cell = this.cell;
    const x0 = Math.floor(item.x / cell);
    const x1 = Math.floor((item.x + item.L) / cell);
    const y0 = Math.floor(item.y / cell);
    const y1 = Math.floor((item.y + item.W) / cell);
    const z0 = Math.floor(item.z / cell);
    const z1 = Math.floor((item.z + item.H) / cell);
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++)
        for (let z = z0; z <= z1; z++) {
          const key = this._k(x, y, z);
          const bucket = this.map.get(key);
          if (bucket) bucket.push(item);
          else this.map.set(key, [item]);
        }
  }

  query(box: HashBox): PackedItem[] {
    const cell = this.cell;
    const tag = ++SpatialHash._tag;
    const result: PackedItem[] = [];
    const x0 = Math.floor(box.x / cell);
    const x1 = Math.floor((box.x + box.L) / cell);
    const y0 = Math.floor(box.y / cell);
    const y1 = Math.floor((box.y + box.W) / cell);
    const z0 = Math.floor(box.z / cell);
    const z1 = Math.floor((box.z + box.H) / cell);
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++)
        for (let z = z0; z <= z1; z++) {
          const bucket = this.map.get(this._k(x, y, z));
          if (!bucket) continue;
          for (const item of bucket) {
            if (item._tag !== tag) {
              item._tag = tag;
              result.push(item);
            }
          }
        }
    return result;
  }
}

// ---------------------------------------------------------------------------
// 几何（q / oe / inside / overlaps）
// ---------------------------------------------------------------------------

/** 水平间隙不足判定（q）：z 向存在重叠时才检查 x/y 间距 */
export function clearanceOverlap(a: PackedItem, b: PackedItem, gap: number): boolean {
  if (Math.min(a.z + a.H, b.z + b.H) - Math.max(a.z, b.z) <= PACKING_EPS) return false;
  const dx = Math.max(a.x, b.x) - Math.min(a.x + a.L, b.x + b.L);
  const dy = Math.max(a.y, b.y) - Math.min(a.y + a.W, b.y + b.W);
  return dx < gap - PACKING_EPS && dy < gap - PACKING_EPS;
}

export function clearanceNeighbors(state: SupportState, box: PackedItem, gap: number): PackedItem[] {
  return state.hash.query({
    x: box.x - gap,
    y: box.y - gap,
    z: box.z,
    L: box.L + 2 * gap,
    W: box.W + 2 * gap,
    H: box.H,
  });
}

export function overlaps(a: PackedItem, b: PackedItem): boolean {
  return (
    a.x < b.x + b.L &&
    a.x + a.L > b.x &&
    a.y < b.y + b.W &&
    a.y + a.W > b.y &&
    a.z < b.z + b.H &&
    a.z + a.H > b.z
  );
}

export function inside(x: number, y: number, z: number, box: HashBox): boolean {
  return x > box.x && x < box.x + box.L && y > box.y && y < box.y + box.W && z > box.z && z < box.z + box.H;
}

export function overlapArea2D(a: HashBox, b: HashBox): number {
  return (
    Math.max(0, Math.min(a.x + a.L, b.x + b.L) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.W, b.y + b.W) - Math.max(a.y, b.y))
  );
}

// ---------------------------------------------------------------------------
// 支撑（G / V / Y / X）
// ---------------------------------------------------------------------------

export interface SupportLink {
  box: PackedItem;
  area: number;
}

export interface SupportResult {
  ratio: number;
  centerSupported: boolean;
  supporters: SupportLink[];
  depth: number;
}

export interface SupportState {
  items: PackedItem[];
  hash: SpatialHash;
  supportLinks: Map<PackedItem, SupportLink[]>;
}

/** 支撑面积/中心/堆码深度（G / packingSupport） */
export function packingSupport(state: SupportState, box: PackedItem): SupportResult {
  if (box.z <= PACKING_EPS) {
    return { ratio: 1, centerSupported: true, supporters: [], depth: 1 };
  }
  const supporters: SupportLink[] = [];
  let areaSum = 0;
  let centerSupported = false;
  let depth = 1;
  const cx = box.x + box.L / 2;
  const cy = box.y + box.W / 2;
  for (const below of state.hash.query({
    x: box.x,
    y: box.y,
    z: box.z - PACKING_EPS,
    L: box.L,
    W: box.W,
    H: 2 * PACKING_EPS,
  })) {
    if (Math.abs(below.z + below.H - box.z) > PACKING_EPS) continue;
    const area = overlapArea2D(box, below);
    if (!(area > 0)) continue;
    supporters.push({ box: below, area });
    areaSum += area;
    depth = Math.max(depth, (Number(below.stackDepth) || 1) + 1);
    if (
      cx >= below.x - PACKING_EPS &&
      cx <= below.x + below.L + PACKING_EPS &&
      cy >= below.y - PACKING_EPS &&
      cy <= below.y + below.W + PACKING_EPS
    ) {
      centerSupported = true;
    }
  }
  return {
    ratio: Math.min(1, areaSum / (box.L * box.W)),
    centerSupported,
    supporters,
    depth,
  };
}

/** 支撑安全判定（V / supportIsSafe） */
export function supportIsSafe(
  support: SupportResult,
  box: PackedItem,
  sameSkuStackOnly = false,
  noLooseOnPallet = false
): boolean {
  return (
    support.ratio + 1e-6 >= MIN_SUPPORT_RATIO &&
    support.centerSupported &&
    support.supporters.every((s) => s.box.stackable !== false) &&
    (!sameSkuStackOnly || support.supporters.every((s) => s.box.refId === box.refId)) &&
    (!noLooseOnPallet || !!box.isPallet || support.supporters.every((s) => !s.box.isPallet)) &&
    (!(Number(box.maxLayers) > 0) || support.depth <= Number(box.maxLayers))
  );
}

/** 支承载荷向下传递并校验上层承重（Y / packingLoadDeltas） */
export function packingLoadDeltas(
  state: SupportState,
  box: PackedItem,
  support: SupportResult,
  sameSkuStackOnly = false,
  noLooseOnPallet = false,
  strictStackLayers = false
): Map<PackedItem, number> | null {
  if (!supportIsSafe(support, box, sameSkuStackOnly, noLooseOnPallet)) return null;
  const deltas = new Map<PackedItem, number>();
  if (!support.supporters.length || (!strictStackLayers && !(box.weight > 0))) return deltas;
  const supportingArea = support.supporters.reduce((sum, s) => sum + s.area, 0);
  const layers = strictStackLayers ? new Map<PackedItem, number>() : undefined;
  for (const s of support.supporters) {
    deltas.set(s.box, (deltas.get(s.box) || 0) + (box.weight * s.area) / supportingArea);
    layers?.set(s.box, 2);
  }
  const chain = new Set<PackedItem>();
  const stack = support.supporters.map((s) => s.box);
  while (stack.length) {
    const below = stack.pop() as PackedItem;
    if (!chain.has(below)) {
      chain.add(below);
      for (const link of state.supportLinks.get(below) || []) stack.push(link.box);
    }
  }
  const ordered = [...chain].sort((a, b) => b.z - a.z);
  for (const below of ordered) {
    const load = deltas.get(below) || 0;
    const depth = layers?.get(below) ?? 0;
    if (strictStackLayers && Number(below.maxLayers) > 0 && depth > Number(below.maxLayers)) return null;
    if (below.stackable === false) return null;
    if (Number(below.maxTopWeight) > 0 && (Number(below.loadAbove) || 0) + load > Number(below.maxTopWeight) + 1e-6) {
      return null;
    }
    const links = state.supportLinks.get(below) || [];
    const linkArea = links.reduce((sum, l) => sum + l.area, 0);
    for (const link of links) {
      deltas.set(link.box, (deltas.get(link.box) || 0) + (load * link.area) / linkArea);
      layers?.set(link.box, Math.max(layers.get(link.box) ?? 0, depth + 1));
    }
  }
  return deltas;
}

/** 落位后提交支撑关系（X / commitPackingSupport） */
export function commitPackingSupport(
  state: SupportState,
  box: PackedItem,
  support: SupportResult,
  deltas: Map<PackedItem, number>
): void {
  for (const [target, load] of deltas) {
    target.loadAbove = (Number(target.loadAbove) || 0) + load;
  }
  box.loadAbove = 0;
  box.stackDepth = support.depth;
  state.supportLinks.set(box, support.supporters);
}

// ---------------------------------------------------------------------------
// 侧放（J / Q）
// ---------------------------------------------------------------------------

/** 允许侧放时的尺寸组合（J） */
export function sideTopDims(l: number, w: number, h: number): [number, number, number][] {
  return Math.abs(w - h) > PACKING_EPS
    ? [
        [l, h, w],
        [h, l, w],
      ]
    : [];
}

/** 落位后回写 sideTop / stackable（Q / syncSideTop） */
export function syncSideTop(item: PackedItem): PackedItem {
  const dims = item.sideTopDims;
  if (item && dims && dims.length) {
    item.sideTop = dims.some(
      (d) =>
        Math.abs(d[0] - item.L) <= PACKING_EPS &&
        Math.abs(d[1] - item.W) <= PACKING_EPS &&
        Math.abs(d[2] - item.H) <= PACKING_EPS
    );
    item.stackable = item.baseStackable !== false && !item.sideTop;
  }
  return item;
}

// ---------------------------------------------------------------------------
// 重量分布（le）
// ---------------------------------------------------------------------------

export function computeWeightBalance(
  container: { items: PackedItem[] },
  spec: { l: number; w: number },
  offset = 0
): WeightBalance | null {
  let total = 0;
  let mx = 0;
  let my = 0;
  let mz = 0;
  let innerWeight = 0;
  let doorWeight = 0;
  let leftWeight = 0;
  let rightWeight = 0;
  for (const item of container.items) {
    const weight = Number(item.weight) || 0;
    if (!(weight > 0)) continue;
    const x = item.x + offset;
    total += weight;
    mx += weight * (x + item.L / 2);
    my += weight * (item.y + item.W / 2);
    mz += weight * (item.z + item.H / 2);
    const innerRatio =
      Math.max(0, Math.min(x + item.L, spec.l / 2) - Math.max(x, 0)) / item.L;
    const leftRatio =
      Math.max(0, Math.min(item.y + item.W, spec.w / 2) - Math.max(item.y, 0)) / item.W;
    innerWeight += weight * innerRatio;
    doorWeight += weight * (1 - innerRatio);
    leftWeight += weight * leftRatio;
    rightWeight += weight * (1 - leftRatio);
  }
  if (!total) return null;
  return {
    lengthRatio: Math.max(innerWeight, doorWeight) / total,
    widthRatio: Math.max(leftWeight, rightWeight) / total,
    innerWeight,
    doorWeight,
    leftWeight,
    rightWeight,
    cg: { x: mx / total, y: my / total, z: mz / total },
  };
}

// ---------------------------------------------------------------------------
// 校验与最终化（K / se）
// ---------------------------------------------------------------------------

export interface ValidationResult {
  ok: boolean;
  errors: string[];
  items: PackedItem[];
  usedWeight: number;
  usedVol: number;
}

/** 已装清单安全校验（K / revalidateContainer） */
export function revalidateContainer(
  container: { items: PackedItem[] },
  spec: ContainerSpec,
  gap: number
): ValidationResult {
  const errors: string[] = [];
  const sameSku = !!spec.sameSkuStackOnly;
  const noLoose = !!spec.noLooseOnPallet;
  const height = usableHeight(spec);
  const state: SupportState = {
    items: [],
    hash: new SpatialHash(500),
    supportLinks: new Map(),
  };
  const ordered = container.items
    .map((item, index) => ({ item: syncSideTop({ ...item, loadAbove: 0 }), index }))
    .sort((a, b) => a.item.z - b.item.z);
  const out = new Array<PackedItem>(ordered.length);
  let usedWeight = 0;
  let usedVol = 0;

  for (const { item, index } of ordered) {
    // 保留旧版的 256 件采样节流
    if (!(index & 255)) checkPackingTime();
    const fail = (msg: string) => {
      errors.push("货物「" + item.name + "」：" + msg);
    };
    if (
      ![item.x, item.y, item.z, item.L, item.W, item.H, item.weight].every(Number.isFinite) ||
      item.L <= 0 ||
      item.W <= 0 ||
      item.H <= 0 ||
      item.weight < 0
    ) {
      fail("尺寸、位置或重量无效");
      break;
    }
    if (
      item.x < gap - PACKING_EPS ||
      item.y < gap - PACKING_EPS ||
      item.z < -PACKING_EPS ||
      item.x + item.L > spec.l - gap + PACKING_EPS ||
      item.y + item.W > spec.w - gap + PACKING_EPS ||
      item.z + item.H > height + PACKING_EPS
    ) {
      fail("超出柜内空间或墙边间隙");
      break;
    }
    if (item.W > (spec.doorW || spec.w) + PACKING_EPS || item.H > (spec.doorH || spec.h) + PACKING_EPS) {
      fail("当前朝向无法通过柜门");
      break;
    }
    if (
      item.allowedOrientations &&
      !item.allowedOrientations.some(
        (d) =>
          Math.abs(d[0] - item.L) <= PACKING_EPS &&
          Math.abs(d[1] - item.W) <= PACKING_EPS &&
          Math.abs(d[2] - item.H) <= PACKING_EPS
      )
    ) {
      fail("不符合允许朝向或进叉方向");
      break;
    }
    if (clearanceNeighbors(state, item, gap).some((other) => clearanceOverlap(item, other, gap))) {
      fail("与其他货物重叠或水平间隙不足");
      break;
    }
    const support = packingSupport(state, item);
    if (!supportIsSafe(support, item, sameSku, noLoose)) {
      fail("支撑不足、违反禁止堆叠或堆码层数限制");
      break;
    }
    const deltas = packingLoadDeltas(state, item, support, sameSku, noLoose, spec.strictStackLayers);
    if (!deltas) {
      fail(spec.strictStackLayers ? "累计上层承重或下层堆码层数超过限制" : "累计上层承重超过限制");
      break;
    }
    commitPackingSupport(state, item, support, deltas);
    state.items.push(item);
    state.hash.insert(item);
    out[index] = item;
    usedWeight += item.weight;
    usedVol += item.L * item.W * item.H;
  }
  if (usedWeight > spec.maxLoad + 1e-6) errors.push("本柜总重量超过限重");
  return { ok: errors.length === 0, errors, items: out, usedWeight, usedVol };
}

/** 校验失败异常（packingValidationError） */
export function packingValidationError(errors: string[]): Error & { code: string } {
  const err = new Error(errors.slice(0, 3).join("；")) as Error & { code: string };
  err.code = "INVALID_PACKING_LAYOUT";
  return err;
}

/**
 * 最终化单柜：重心微调 → 安全校验 → 统计/告警（se / finalizeContainer）。
 * balance=true 时按 balanceLength 做纵向配平平移。
 */
export function recomputeContainer(
  container: ContainerResult,
  spec: ContainerSpec,
  gap: number,
  interiorVol: number,
  maxLoad: number,
  balance = false
): void {
  if (
    balance &&
    spec.balanceLength &&
    !spec.zonePacking &&
    container.items.length &&
    container.items.every((item) => item.weight > 0)
  ) {
    let lo = Math.ceil(gap - Math.min(...container.items.map((item) => item.x)));
    let hi = Math.floor(spec.l - gap - Math.max(...container.items.map((item) => item.x + item.L)));
    let best = 0;
    let bestRatio = computeWeightBalance(container, spec)?.lengthRatio ?? 0;
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      const balanceAtMid = computeWeightBalance(container, spec, mid);
      if (balanceAtMid && balanceAtMid.lengthRatio < bestRatio) {
        bestRatio = balanceAtMid.lengthRatio;
        best = mid;
      }
      if (balanceAtMid && balanceAtMid.innerWeight === balanceAtMid.doorWeight) break;
      if (balanceAtMid && balanceAtMid.innerWeight > balanceAtMid.doorWeight) lo = mid + 1;
      else hi = mid - 1;
    }
    if (best) {
      for (const item of container.items) item.x += best;
    }
  }
  const validation = revalidateContainer(container, spec, gap);
  if (!validation.ok) throw packingValidationError(validation.errors);
  container.items = validation.items;
  container.usedWeight = validation.usedWeight;
  container.usedVol = validation.usedVol;
  for (const item of container.items) delete (item as unknown as Record<string, unknown>)._tag;
  if (container.items.some((item) => !(item.weight > 0))) {
    container.warnings.push("部分货物未填写单重，重量与累计承重校验不完整，请装柜前补齐实测重量");
  }
  container.loadRate = container.usedVol / interiorVol;
  container.interiorVol = interiorVol;
  container.spec = spec;
  container.gap = gap;
  if (container.usedWeight > maxLoad) {
    container.warnings.push("超重: 本柜 " + kgText(container.usedWeight) + "kg / 限重 " + kgText(maxLoad) + "kg");
  }
  container.weightBalance = computeWeightBalance(container, spec);
  const wb = container.weightBalance;
  if (wb) {
    if (wb.lengthRatio > 0.600001) {
      container.warnings.push(
        "纵向重量分布不均: 最重半柜 " + (wb.lengthRatio * 100).toFixed(1) + "%（建议≤60%）"
      );
    }
    if (wb.widthRatio > 0.600001) {
      container.warnings.push(
        "左右重量分布不均: 较重一侧 " + (wb.widthRatio * 100).toFixed(1) + "%（建议≤60%）"
      );
    }
  }
  const pallets = container.items.filter(
    (item) => item.isPallet && Math.abs((Number(item.L) || 0) - (Number(item.W) || 0)) > 0.5
  );
  if (pallets.length > 1) {
    const turned = pallets.filter((item) => Number(item.W) > Number(item.L)).length;
    const other = pallets.length - turned;
    const mixed = Math.min(turned, other);
    if (mixed > 0) {
      container.warnings.push(
        "托盘混向: 有 " +
          mixed +
          " 托需 90° 转向摆放（叉车无法在柜内转向，需柜外预先转好或改用四向进叉托盘；可在托盘设置里指定「进叉方向」统一朝向）"
      );
    }
  }
}

// ---------------------------------------------------------------------------
// 输入校验（Z / validateGoodsInput）
// ---------------------------------------------------------------------------

export function validateGoodsInput(goods: Goods[]): void {
  if (!Array.isArray(goods) || goods.length > 200) {
    throw new Error("每次最多计算 200 种货物，请分批计算");
  }
  for (const good of goods) {
    const fields = ["l", "w", "h", "weight", "qty", "maxTopWeight", "maxLayers"];
    if (good.isPallet) {
      fields.push(
        "palletL",
        "palletW",
        "palletH",
        "palletWeight",
        "palletMaxLoad",
        "palletPerLayer",
        "palletLayers",
        "perPalletManual"
      );
    }
    const record = good as unknown as Record<string, unknown>;
    if (
      fields.some(
        (field) =>
          record[field] !== undefined &&
          record[field] !== "" &&
          (!Number.isFinite(Number(record[field])) || Number(record[field]) < 0)
      )
    ) {
      throw new Error("货物「" + good.name + "」含无效或负数输入");
    }
    if (good.qty !== "" && good.qty !== undefined && !Number.isSafeInteger(Number(good.qty))) {
      throw new Error("货物数量必须为非负整数");
    }
    if (!good.isPallet && Number(good.qty) > MAX_PACKING_ITEMS) {
      throw new Error("单次最多计算 " + MAX_PACKING_ITEMS + " 件，请改用托盘或分批计算");
    }
  }
}
