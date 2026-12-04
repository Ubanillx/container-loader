import type { Unit } from "./packing/types";

/** 数值取整：>=0，四舍五入（对应原版 N()） */
export function num(v: unknown): number {
  return Math.max(0, Math.round(Number(v) || 0));
}

/** 数量：>=0，向下取整（对应原版 C()） */
export function count(v: unknown): number {
  return Math.max(0, Math.floor(Number(v) || 0));
}

/** kg → 克（对应原版 A()，用于 Worker 内部整克计算） */
export function kgToGrams(v: unknown): number {
  return Math.max(0, Math.round((Number(v) || 0) * 1000));
}

/** 克 → kg（对应原版 F()） */
export function gramsToKg(g: unknown): number {
  return (+(g as number) || 0) / 1000;
}

/** kg 文本（对应原版 O()，输入为克） */
export function formatKgText(grams: unknown, digits = 0): string {
  return gramsToKg(grams).toFixed(digits);
}

/** 尺寸录入值按单位换算为显示值（对应原版 v()，b 集合字段专用） */
export function dimToDisplay(mm: unknown, unit: Unit): number | "" {
  if (mm === "" || mm == null) return "";
  const n = Number(mm);
  if (!Number.isFinite(n)) return "";
  return unit === "cm" ? Number((n / 10).toFixed(1)) : n;
}

/** 尺寸输入（显示单位）→ mm 整数（对应原版 number 分支换算） */
export function dimInputToMm(raw: number, unit: Unit): number {
  return Math.max(0, Math.round(raw * (unit === "cm" ? 10 : 1)));
}

/** 带单位的字段标签（对应原版 M()） */
export function dimLabel(base: string, unit: Unit): string {
  return `${base} (${unit})`;
}

/** HTML 转义（对应原版 Ee()；React 渲染路径不需要，导出/字符串场景可用） */
export function escapeHtml(v: unknown): string {
  return String(v ?? "").replace(/[&<>"']/g, (c) => {
    switch (c) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });
}
