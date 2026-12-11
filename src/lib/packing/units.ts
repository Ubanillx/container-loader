/**
 * 数值 / 单位工具（旧版 Worker toMm/toCount/toGrams/kgValue/kgText/fitCount，
 * 与主线程 N/C/A/F/O 逐字一致）。
 *
 * 之所以单独成模块：engine / validate / pallet / orientation / theory 共用同一份取整
 * 语义，避免各处复制导致偏差。行为唯一准绳仍是旧代码。
 */

/** 尺寸：>=0 四舍五入（旧 N / toMm） */
export function toMm(v: unknown): number {
  return Math.max(0, Math.round(Number(v) || 0));
}

/** 数量：>=0 向下取整（旧 C / toCount） */
export function toCount(v: unknown): number {
  return Math.max(0, Math.floor(Number(v) || 0));
}

/**
 * kg → 克：>=0 四舍五入（旧 A / toGrams）。
 * 必须与冻结的旧 worker 逐字一致：装箱结果依赖这个取值，改用精确十进制解析会在
 * 小数边界改变装箱数（例如 0.5005 kg）。所以转换保留旧语义，精度问题只在显示侧处理。
 */
export function toGrams(v: unknown): number {
  return Math.max(0, Math.round(1e3 * (Number(v) || 0)));
}

/** 克 → kg（旧 F / kgValue） */
export function kgValue(v: unknown): number {
  return (+(v as number) || 0) / 1e3;
}

/** 克 → kg 文本（旧 O / kgText） */
export function kgText(v: unknown, digits = 0): string {
  return kgValue(v).toFixed(digits);
}

/**
 * 一维可放数量（旧 fitCount / ee）。
 * gap > 0 时按“两端留 gap、件间留 gap”计算。
 */
export function fitCount(total: number, unit: number, gap: number): number {
  if (!(unit > 0)) return 0;
  if (!(gap > 0)) return Math.floor(total / unit);
  const n = (total - 2 * gap - unit) / (unit + gap);
  return n < 0 ? 0 : Math.floor(n) + 1;
}
export function usableHeight(spec: { h: number; topGap?: number }): number {
  const gap = spec.topGap ?? 0;
  return gap > 0 ? Math.max(0, spec.h - gap) : +spec.h;
}
