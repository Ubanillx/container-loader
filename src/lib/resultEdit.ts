/**
 * 3D 选中浮层的旋转 / 删除（对应旧版 nt / at，app.deobf.js:2097-2162）。
 *
 * 语义与旧版一致：
 * - 旋转：交换该箱 L/W → K(revalidateContainer) 整柜重校验 → 成功后 se(recomputeContainer)
 *   重算汇总，清空 orderComparison、删除 _plans；失败返回校验错误（组件层 alert「旋转未生效：…」）。
 * - 删除：先做 K 校验（旧版先校验后 confirm），成功后移出 items、回写 usedWeight/usedVol、
 *   重算汇总，并把被删箱推入 unplaced（原因「手动从装载方案移除」）。
 *
 * 状态更新采用结构化复制，不修改传入的 result；返回新的 PackingResult 供 setResult。
 * alert / confirm 交互留在组件层（PickInfo）。
 */
import { recomputeContainer, revalidateContainer } from "@/lib/packing/validate";
import { loaderSequence } from "@/lib/packing/loadingGuideRoute";
import type { ContainerResult, PackedItem, PackingAxis, PackingResult } from "@/lib/packing/types";
import { isWedgeItem, matchingWedgeMate } from "@/lib/packing/wedge";
import { remapSlipSheets } from "@/lib/packing/slipSheets";

export const manualRemovalReason = "手动从装载方案移除";

/** 校验失败（errors 为旧版 K/se 的中文错误数组） */
export class ResultEditError extends Error {
  errors: string[];

  constructor(errors: string[]) {
    super(errors.join("；"));
    this.name = "ResultEditError";
    this.errors = errors;
  }
}

function fail(errors: string[]): never {
  throw new ResultEditError(errors);
}

function errorsOf(err: unknown): string[] {
  if (err instanceof ResultEditError) return err.errors;
  if (err && typeof err === "object" && Array.isArray((err as { errors?: unknown }).errors)) {
    return (err as { errors: string[] }).errors;
  }
  return [err instanceof Error ? err.message : String(err)];
}

/** 复制结果外壳与目标以外的容器；目标容器 item 全部浅拷贝（recompute 会原地写 item） */
function cloneResult(result: PackingResult): PackingResult {
  return {
    ...result,
    containers: result.containers.map((container) => ({
      ...container,
      items: container.items.map((item) => ({ ...item })),
      warnings: [...container.warnings],
    })),
    unplaced: result.unplaced.map((item) => ({ ...item })),
    warnings: [...result.warnings],
  };
}

/** K 校验 + se 重算（旧版：warnings 清空后重算） */
function applyRevalidated(container: ContainerResult, result: PackingResult, validation: ReturnType<typeof revalidateContainer>): void {
  container.items = validation.items;
  container.usedWeight = validation.usedWeight;
  container.usedVol = validation.usedVol;
  container.warnings = [];
  try {
    const { spec } = container;
    recomputeContainer(container, spec, container.gap ?? result.gap ?? 0,
      container.interiorVol ?? spec.l * spec.w * spec.h, container.maxLoad ?? spec.maxLoad);
    if (spec.strictGroups && !loaderSequence(container.items, spec)) {
      fail(["调整后无法按分组顺序逐组装完，请为后续分组保留入柜通道"]);
    }
  } catch (err) {
    fail(errorsOf(err));
  }
}

/** 标记为手动编辑并清空方案对比（旧版 c.manualEdited = true; orderComparison = []; delete _plans） */
function markEdited(result: PackingResult): void {
  (result as PackingResult & { manualEdited?: boolean }).manualEdited = true;
  result.orderComparison = [];
  delete result._plans;
}

/** 旋转 90°（交换 L/W）；成功返回新结果，失败抛 ResultEditError */
export function rotateItem(result: PackingResult, cIdx: number, iIdx: number): PackingResult {
  const next = cloneResult(result);
  const container = next.containers[cIdx];
  const item = container?.items[iIdx];
  if (!container || !item) fail(["未找到目标货物"]);

  const pair = isWedgeItem(item) && item.pairId ? container.items.find((other) => matchingWedgeMate(item, other)) : undefined;
  const members = pair ? [item, pair] : [item];
  if (members.some((member) => member.faceLock)) fail(["当前托盘已锁定进叉方向"]);
  if (members.some((member) => member.allowRotate === false || member.doNotRoll)) fail(["当前货物禁止水平旋转"]);
  const cx = (Math.min(...members.map((member) => member.x)) + Math.max(...members.map((member) => member.x + member.L))) / 2;
  const cy = (Math.min(...members.map((member) => member.y)) + Math.max(...members.map((member) => member.y + member.W))) / 2;
  const rotatedAxis = (axis: PackingAxis): PackingAxis => axis === "x" ? "y" : axis === "y" ? "x" : "z";
  const rotateWedge = (it: PackedItem): PackedItem => {
    if (!isWedgeItem(it)) return it;
    return { ...it, x: cx + cy - it.y - it.W, y: cy - cx + it.x, L: it.W, W: it.L,
      wedgeAxis: rotatedAxis(it.wedgeAxis), wedgeHeightAxis: rotatedAxis(it.wedgeHeightAxis),
      wedgeSlopeReversed: Boolean(it.wedgeSlopeReversed) !== (it.wedgeAxis === "y"),
      wedgeHeightReversed: Boolean(it.wedgeHeightReversed) !== (it.wedgeHeightAxis === "y") };
  };
  const candidate = {
    ...container,
    items: container.items.map((it, idx) => isWedgeItem(it) && members.includes(it) ? rotateWedge(it) :
      idx === iIdx ? { ...it, L: it.W, W: it.L } : it),
  };
  const validation = revalidateContainer(candidate, container.spec, container.gap ?? next.gap ?? 0);
  if (!validation.ok) fail(validation.errors);

  applyRevalidated(container, next, validation);
  markEdited(next);
  return next;
}

/** 从装载方案移除；成功返回新结果（被删项进入 unplaced），失败抛 ResultEditError */
export function deleteItem(result: PackingResult, cIdx: number, iIdx: number): PackingResult {
  const next = cloneResult(result);
  const container = next.containers[cIdx];
  const removed = container?.items[iIdx];
  if (!container || !removed) fail(["未找到目标货物"]);
  const mate = removed.pairId && container.items.find((other) => matchingWedgeMate(removed, other));

  const removeMate = removed.shape === "l_shaped" && mate;
  const kept = container.items.filter((item, idx) => idx !== iIdx && item !== removeMate);
  remapSlipSheets(container, kept);
  const candidate = {
    ...container,
    items: kept.map((item) => {
      if (item !== mate) return item;
      const loose = { ...item };
      delete loose.pairId;
      return loose;
    }),
  };
  const validation = revalidateContainer(candidate, container.spec, container.gap ?? next.gap ?? 0);
  if (!validation.ok) fail(validation.errors);

  applyRevalidated(container, next, validation);
  next.unplaced.push({ ...removed, reason: manualRemovalReason });
  if (removeMate) next.unplaced.push({ ...removeMate, reason: manualRemovalReason });
  markEdited(next);
  return next;
}
