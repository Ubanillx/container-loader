import type { ContainerResult, ManualBox, PackedItem, PackingResult, SlipSheet, SlipSheetSide } from "./types";

export const DEFAULT_OVERHANG_MM = 180;
export const DEFAULT_SHEET_ANGLE_DEG = 10;
export const SLIP_SHEET_SIDES: SlipSheetSide[] = ["door", "yMax", "inner", "yMin"];
export const DEFAULT_SHEET_SIDES: SlipSheetSide[] = ["door", "yMax"];

type SheetSettings = Omit<SlipSheet, "id">;
export type SlipSheetFlaps = Pick<SlipSheet, "overhangMm" | "sides" | "angleDeg">;
export const DEFAULT_SHEET_FLAPS: SlipSheetFlaps = {
  overhangMm: DEFAULT_OVERHANG_MM, angleDeg: DEFAULT_SHEET_ANGLE_DEG, sides: DEFAULT_SHEET_SIDES,
};
export type SlipSheetEdit =
  | ({ action: "create"; itemIndices: number[] } & Partial<SheetSettings>)
  | ({ action: "update"; sheetId: number } & Partial<SheetSettings>)
  | { action: "remove"; sheetId: number };

export function canUseSlipSheet(item: PackedItem | undefined): boolean {
  return !!item && !item.isPallet && item.count === 1;
}

export function sheetMembership(sheets: SlipSheet[] = []) {
  const membership = new Map<number, SlipSheet>();
  for (const sheet of sheets) {
    for (const index of sheet.itemIndices) membership.set(index, sheet);
  }
  return membership;
}

/** Compact one-based numbers for the warehouse list and the assistant's current selection. */
export function cartonNumbers(itemIndices: number[]): string {
  const ordered = [...itemIndices].sort((a, b) => a - b);
  const ranges: string[] = [];
  for (let end = 0; end < ordered.length; end++) {
    const first = ordered[end] + 1;
    while (ordered[end + 1] === ordered[end] + 1) end++;
    const last = ordered[end] + 1;
    ranges.push(first === last ? String(first) : first + "–" + last);
  }
  return ranges.join(", ");
}

export function validOverhang(value: number) {
  return Number.isSafeInteger(value) && value > 0 && value <= 1_000_000;
}

type ManualSheet = NonNullable<ManualBox["slipSheet"]>;

export function validSheetAngle(value = DEFAULT_SHEET_ANGLE_DEG) {
  return Number.isFinite(value) && value >= 0 && value <= 90;
}

export function validSheetFlaps(sheet: SlipSheetFlaps) {
  return validOverhang(sheet.overhangMm) && validSheetAngle(sheet.angleDeg) &&
    Array.isArray(sheet.sides) && sheet.sides.length > 0 && sheet.sides.length <= SLIP_SHEET_SIDES.length &&
    new Set(sheet.sides).size === sheet.sides.length && sheet.sides.every((side) => SLIP_SHEET_SIDES.includes(side));
}

export function validSheetSettings(sheet: ManualSheet) {
  return !!sheet && Number.isSafeInteger(sheet.id) && sheet.id > 0 && validSheetFlaps(sheet);
}

export function sameSheetSettings(a: ManualSheet, b: ManualSheet) {
  return a.id === b.id && a.overhangMm === b.overhangMm && a.sides.length === b.sides.length &&
    (a.angleDeg ?? DEFAULT_SHEET_ANGLE_DEG) === (b.angleDeg ?? DEFAULT_SHEET_ANGLE_DEG) &&
    a.sides.every((side) => b.sides.includes(side));
}

/** Verify the per-row associations against the current result before exporting or editing a manual plan. */
export function matchesManualSlipSheets(rows: ManualBox[], container: ContainerResult) {
  if (!container.slipSheets?.length) return !rows.some((row) => row.slipSheet);
  const owners = sheetMembership(container.slipSheets);
  return rows.every(({ slipSheet }, index) => {
    const owner = owners.get(index);
    if (!slipSheet || !owner) return !slipSheet && !owner;
    return sameSheetSettings(slipSheet, owner);
  });
}

/** Validate the whole container so a carton cannot be counted on two sheets. */
export function validateSlipSheets(items: PackedItem[], sheets: SlipSheet[]): string | null {
  const ids = new Set<number>();
  const claimed = new Set<number>();
  for (const sheet of sheets) {
    if (!validSheetSettings(sheet) || ids.has(sheet.id)) return "请核对纸滑托编号、翻边长度、夹角及方向，编号和方向各自须唯一";
    ids.add(sheet.id);
    if (!Array.isArray(sheet.itemIndices) || !sheet.itemIndices.length) return "请至少选择一个箱子";
    for (const index of sheet.itemIndices) {
      if (!Number.isSafeInteger(index) || !canUseSlipSheet(items[index])) return "纸滑托只能选择本柜内的散箱，请核对箱号";
      if (claimed.has(index)) return "箱号重复或已分配给其他纸滑托";
      claimed.add(index);
    }
  }
  return null;
}

/** Metadata only. Cartons remain individual placements with their original support and mass. */
export function editSlipSheet(result: PackingResult, containerIndex: number, edit: SlipSheetEdit) {
  const container = result.containers[containerIndex];
  if (!container) throw new Error("柜号超出当前装柜结果");
  const sheets = container.slipSheets ?? [];
  const sheetIndex = edit.action === "create" ? -1 : sheets.findIndex((sheet) => sheet.id === edit.sheetId);
  const previous = sheets[sheetIndex];
  if (edit.action !== "create" && !previous) throw new Error("本柜中找不到指定纸滑托");
  const id = previous?.id ?? sheets.reduce((max, sheet) => Math.max(max, sheet.id), 0) + 1;
  const sheet: SlipSheet | null = edit.action === "remove" ? null : {
    id,
    itemIndices: [...(edit.itemIndices ?? previous?.itemIndices ?? [])].sort((a, b) => a - b),
    sides: [...(edit.sides ?? previous?.sides ?? DEFAULT_SHEET_SIDES)],
    overhangMm: edit.overhangMm ?? previous?.overhangMm ?? DEFAULT_OVERHANG_MM,
    angleDeg: edit.angleDeg ?? previous?.angleDeg ?? DEFAULT_SHEET_ANGLE_DEG,
  };
  const next = sheets.slice();
  if (!sheet) next.splice(sheetIndex, 1);
  else if (previous) next[sheetIndex] = sheet;
  else next.push(sheet);
  return { result: withContainerSlipSheets(result, containerIndex, next), sheetId: id, sheet };
}

export function withContainerSlipSheets(result: PackingResult, containerIndex: number, next: SlipSheet[]): PackingResult {
  const container = result.containers[containerIndex];
  const error = validateSlipSheets(container.items, next);
  if (error) throw new Error(error);
  const updated = { ...container };
  if (next.length) updated.slipSheets = next;
  else delete updated.slipSheets;
  const containers = result.containers.slice();
  containers[containerIndex] = updated;
  return { ...result, containers };
}

export function sheetSettings(sheet: SlipSheet): ManualSheet {
  return { id: sheet.id, overhangMm: sheet.overhangMm, angleDeg: sheet.angleDeg ?? DEFAULT_SHEET_ANGLE_DEG, sides: sheet.sides };
}

/** A validated manual plan has one packed item per row in input order. */
export function slipSheetWorkspacePatch(result: PackingResult, manual: ManualBox[]) {
  if (!result.manual) return { result, lastAuto: result };
  const owners = sheetMembership(result.containers[0].slipSheets);
  const rows = manual.map((row, index) => {
    const sheet = owners.get(index);
    if (sheet) return { ...row, slipSheet: sheetSettings(sheet) };
    if (!row.slipSheet) return row;
    const updated = { ...row };
    delete updated.slipSheet;
    return updated;
  });
  return { result, manual: rows };
}

export function manualSlipSheets(rows: ManualBox[], items: PackedItem[]) {
  const sheets = new Map<number, SlipSheet>();
  items.forEach((item, index) => {
    const settings = rows[Number(item._row) - 1]?.slipSheet;
    if (!settings || !validSheetSettings(settings)) return;
    const sheet = sheets.get(settings.id) ?? { ...settings, itemIndices: [] };
    sheet.itemIndices.push(index);
    sheets.set(settings.id, sheet);
  });
  return Array.from(sheets.values()).sort((a, b) => a.id - b.id);
}

/** Remap by the actual surviving placements, including deletion of a paired item. */
export function remapSlipSheets(container: ContainerResult, kept: PackedItem[]) {
  if (!container.slipSheets) return;
  const indices = new Map(kept.map((item, index) => [item, index]));
  const sheets = container.slipSheets.flatMap((sheet) => {
    const itemIndices = sheet.itemIndices.flatMap((index) => indices.get(container.items[index]) ?? []);
    return itemIndices.length ? [{ ...sheet, itemIndices }] : [];
  });
  if (sheets.length) container.slipSheets = sheets;
  else delete container.slipSheets;
}

/** The blank is the full cut size. Each flap pivots about its bottom edge without changing length. */
export function slipSheetLayout(container: ContainerResult, sheet: SheetSettings) {
  let x = Infinity, y = Infinity, z = Infinity;
  let endX = -Infinity, endY = -Infinity, top = -Infinity;
  for (const index of sheet.itemIndices) {
    const item = container.items[index];
    x = Math.min(x, item.x);
    y = Math.min(y, item.y);
    z = Math.min(z, item.z);
    endX = Math.max(endX, item.x + item.L);
    endY = Math.max(endY, item.y + item.W);
    top = Math.max(top, item.z + item.H);
  }
  const { sides, overhangMm, angleDeg = DEFAULT_SHEET_ANGLE_DEG } = sheet;
  const group = { x, y, z, L: endX - x, W: endY - y, H: top - z };
  const extension = (side: SlipSheetSide) => sides.includes(side) ? overhangMm : 0;
  const blank = {
    x: x - extension("inner"),
    y: y - extension("yMin"),
    z,
    L: group.L + extension("inner") + extension("door"),
    W: group.W + extension("yMin") + extension("yMax"),
  };
  const radians = angleDeg * Math.PI / 180;
  const riseMm = angleDeg === 90 ? 0 : overhangMm * Math.cos(radians);
  const projectionMm = overhangMm * Math.sin(radians);
  return { group, blank, angleDeg, riseMm, projectionMm };
}
