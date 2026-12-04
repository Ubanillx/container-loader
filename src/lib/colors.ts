/**
 * SKU 配色（对应旧版 ie/re）。
 * 旧版卡片色点用 ie(good.id)、HUD 用 ie(name)，两者可能不一致（旧版缺陷）；
 * 本项目统一用 good.id 作为颜色键（跨面板一致，属有意的缺陷修复）。
 */
const palette = new Map<number, string>();

export function colorForGood(id: number): string {
  let c = palette.get(id);
  if (!c) {
    const hue = (palette.size * 47 + 214) % 360;
    c = `hsl(${hue}, 58%, 60%)`;
    palette.set(id, c);
  }
  return c;
}

/** 层排交替色（对应旧版 re()：shade 开启时按 z/H + x/L 奇偶交替 46%/62% 明度） */
export function shadedColor(base: string, item: { z: number; H: number; x: number; L: number }): string {
  const hue = (base.match(/\d+/) || ["0"])[0];
  const parity = (Math.round(item.z / Math.max(1, item.H)) + Math.round(item.x / Math.max(1, item.L))) & 1;
  return `hsl(${hue}, 58%, ${parity ? "46%" : "62%"})`;
}

/** 测试/调试用：清空色表 */
export function resetPalette(): void {
  palette.clear();
}
