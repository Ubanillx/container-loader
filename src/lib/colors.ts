/**
 * SKU 配色（对应旧版 ie/re）。
 * 旧版卡片色点用 ie(good.id)、HUD 用 ie(name)，两者可能不一致（旧版缺陷）；
 * 本项目统一用 good.id 作为颜色键（跨面板一致，属有意的缺陷修复）。
 */
const palette = new Map<number, string>();
const INDUSTRIAL_HUES = [211, 30, 166, 266, 346, 192, 86, 14];
const INDUSTRIAL_SATURATION = [42, 50, 48, 46, 48, 52, 46, 52];

export function colorForGood(id: number): string {
  let c = palette.get(id);
  if (!c) {
    const index = palette.size % INDUSTRIAL_HUES.length;
    c = `hsl(${INDUSTRIAL_HUES[index]}, ${INDUSTRIAL_SATURATION[index]}%, ${index % 2 ? 57 : 50}%)`;
    palette.set(id, c);
  }
  return c;
}

/** 按层排奇偶交替明度，保持柔和的结构深度。 */
export function shadedColor(base: string, item: { z: number; H: number; x: number; L: number; wedgeFlip?: boolean }): string {
  const parity = (Math.round(item.z / Math.max(1, item.H)) + Math.round(item.x / Math.max(1, item.L))) & 1;
  return base.replace(/\d+%\)$/, item.wedgeFlip ? "64%)" : parity ? "57%)" : "50%)");
}

/** 测试/调试用：清空色表 */
export function resetPalette(): void {
  palette.clear();
}
