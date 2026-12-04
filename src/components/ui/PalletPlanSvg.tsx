"use client";

import { palletPlanSvg, type PalletLayout } from "@/lib/packing/pallet";

export interface PalletPlanSvgProps {
  layout: PalletLayout | null;
  /** mm */
  palletL: number;
  /** mm */
  palletW: number;
  /** 画布边长，旧版货物卡片固定 220 */
  size?: number;
  className?: string;
}

/**
 * 打托方案俯视图（旧版 Lt 的 React 复用版）。
 * 直接渲染 palletPlanSvg 生成的字符串，保证 SVG 细节与旧版完全一致。
 */
export function PalletPlanSvg({ layout, palletL, palletW, size = 220, className }: PalletPlanSvgProps) {
  return (
    <div
      className={className}
      dangerouslySetInnerHTML={{ __html: palletPlanSvg(layout, palletL, palletW, { size }) }}
    />
  );
}
