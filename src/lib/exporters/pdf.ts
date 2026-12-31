import { jsPDF } from "jspdf";
import { loadingGuideClearance, loadingGuideDiagramLabels, loadingGuideStepText, loadingGuideSummary } from "@/lib/i18n/loadingGuideText";
import { translate } from "@/lib/i18n/translate";
import { containerGuide, fleetGuideRoutes, groupGuideLayers, type ContainerGuide } from "@/lib/packing/loadingGuide";
import { buildGuideDiagram, buildGuideViews, GUIDE_DIAGRAM_HEIGHT, GUIDE_DIAGRAM_WIDTH, type GuideDiagram, type GuideShape } from "@/lib/packing/loadingGuideDiagram";
import type { Goods, Lang, PackingResult, PackOrder } from "@/lib/packing/types";
import { getViewerCapture } from "@/lib/viewerCapture";
import { buildExportModel, formatKgPrecise } from "./exportData";
import {
  CONTENT_BOTTOM, CONTENT_W, FIGURE_H, FOOTER_H, MARGIN, PAGE_H, PAGE_W,
  containImage, linesThatFit, normalizeColumnWidths, wrapText,
} from "./pdfLayout";

const ACCENT = "#1677ff";
const INK = "#0f172a";
const MUTED = "#475569";
const BORDER = "#e5e8ef";
const ROW_LINE = 34;
const CELL_PADDING = 10;
const PARAGRAPH_LINE = 34;
const MISSING = "-";
const GUIDE_FIGURE_SCALE = 1.5;
const GUIDE_FIGURE_HEIGHT = GUIDE_DIAGRAM_HEIGHT * GUIDE_FIGURE_SCALE;
const GUIDE_FIGURE_LEFT = PAGE_W - MARGIN - GUIDE_DIAGRAM_WIDTH * GUIDE_FIGURE_SCALE;
const GUIDE_COPY_WIDTH = GUIDE_FIGURE_LEFT - MARGIN - 24;
const WARNING = "#a64500";
const GUIDE_STROKES = { frame: MUTED, door: MUTED, done: "#cbd5e1", active: ACCENT, clearance: WARNING };
const GUIDE_FILLS = { done: "#f1f5f9", light: "#e6f4ff", medium: "#91caff", strong: ACCENT, clearance: "#ffdb98" };

type Cell = string | number;
type Column = readonly [label: string, weight: number, numeric?: boolean];

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

function createCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("Could not create the PDF canvas");
  return { canvas, context };
}

export async function exportPdf(lang: Lang, result: PackingResult, goods?: Goods[], order: PackOrder = "inside",
  edition: "full" | "warehouse" = "full"): Promise<void> {
  const t = (key: string, vars?: Record<string, string | number>) => translate(lang, `results.${key}`, vars);
  const guides = result.containers.map((c, index) => containerGuide(c, index, goods, result.wonOrder ?? order));
  const { containers, details, slipSheets, totals, unplaced, warnings, weightNotice } = buildExportModel(lang, result, goods, guides);
  const blocked = guides.filter((guide) => guide.blocked);
  const review = blocked.length > 0;
  const warehouse = edition === "warehouse";
  const capture = getViewerCapture();
  const { canvas, context: ctx } = createCanvas(PAGE_W, PAGE_H);
  const pdf = new jsPDF("p", "mm", "a4");
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const fontStack = lang === "ja"
    ? '"Yu Gothic", "Hiragino Sans", "Noto Sans CJK JP", sans-serif'
    : '"Segoe UI", "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif';
  const font = (size: number, bold = false) => `${bold ? 700 : 400} ${size}px ${fontStack}`;
  const kg = (value: number | null) => value === null ? MISSING : formatKgPrecise(Math.round(value * 1000));
  const percent = (value: number) => `${(value * 100).toFixed(1)}%`;
  const payload = (loaded: number, max: number) => `${kg(loaded)} / ${kg(max)}`;
  const measure = (text: string) => ctx.measureText(text).width;
  const wrap = (value: Cell, width = CONTENT_W) => wrapText(String(value), width, measure);

  let pageCount = 0;
  let y = MARGIN;
  const startPage = () => {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
    ctx.textBaseline = "top";
    y = MARGIN;
  };
  const finishPage = () => {
    if (pageCount) pdf.addPage();
    pdf.addImage(canvas.toDataURL("image/jpeg", 0.9), "JPEG", 0, 0, pageWidth, pageHeight);
    pageCount++;
  };
  const nextPage = () => {
    finishPage();
    startPage();
  };
  const ensure = (height: number) => {
    if (y + height > CONTENT_BOTTOM && y > MARGIN) nextPage();
  };
  const writeLines = (lines: string[], size: number, lineHeight: number, color: string, bold = false) => {
    for (const line of lines) {
      ensure(lineHeight);
      ctx.font = font(size, bold);
      ctx.fillStyle = color;
      ctx.textAlign = "left";
      ctx.fillText(line, MARGIN, y);
      y += lineHeight;
    }
  };
  const text = (value: string, size: number, lineHeight: number, color: string, bold = false) => {
    ctx.font = font(size, bold);
    writeLines(wrap(value), size, lineHeight, color, bold);
  };

  function drawTable(columns: Column[], rows: Cell[][], options: { title: string; legend?: string; total?: boolean }) {
    const widths = normalizeColumnWidths(columns.map(([, weight]) => weight));
    const lefts = widths.map((_, index) => MARGIN + widths.slice(0, index).reduce((sum, width) => sum + width, 0));
    const prepareRow = (row: Cell[], bold = false) => {
      ctx.font = font(23, bold);
      return row.map((value, index) => wrap(value, widths[index] - 2 * CELL_PADDING));
    };
    const heightOf = (lines: string[][]) => Math.max(...lines.map((cell) => cell.length));
    const header = prepareRow(columns.map(([key]) => t(key)), true);
    const headerHeight = heightOf(header) * ROW_LINE + 2 * CELL_PADDING;

    const paintRow = (lines: string[][], offset: number, count: number, background: string, color: string, bold = false) => {
      const height = count * ROW_LINE + 2 * CELL_PADDING;
      ctx.fillStyle = background;
      ctx.fillRect(MARGIN, y, CONTENT_W, height);
      ctx.fillStyle = color;
      ctx.font = font(23, bold);
      lines.forEach((cell, column) => {
        const numeric = columns[column][2];
        ctx.textAlign = numeric ? "right" : "left";
        const x = lefts[column] + (numeric ? widths[column] - CELL_PADDING : CELL_PADDING);
        for (let line = 0; line < count && offset + line < cell.length; line++) {
          ctx.fillText(cell[offset + line], x, y + CELL_PADDING + line * ROW_LINE);
        }
      });
      y += height;
    };
    const drawHeader = () => paintRow(header, 0, heightOf(header), ACCENT, "#fff", true);
    const continueTable = () => {
      nextPage();
      drawHeader();
    };

    ctx.font = font(31, true);
    const titleLines = wrap(t(options.title));
    ctx.font = font(23);
    const legendLines = options.legend ? wrap(t(options.legend)) : [];
    const maxBodyLines = linesThatFit(MARGIN + headerHeight, CELL_PADDING, ROW_LINE);
    const introHeight = titleLines.length * 44 + legendLines.length * PARAGRAPH_LINE + headerHeight;
    const firstRowCapacity = linesThatFit(MARGIN + introHeight, CELL_PADDING, ROW_LINE);
    const firstRowLines = rows.length ? Math.min(heightOf(prepareRow(rows[0], options.total && rows.length === 1)), firstRowCapacity) : 0;
    ensure(introHeight + firstRowLines * ROW_LINE + (rows.length ? 2 * CELL_PADDING : 0));
    writeLines(titleLines, 31, 44, INK, true);
    writeLines(legendLines, 23, PARAGRAPH_LINE, MUTED);
    drawHeader();

    rows.forEach((row, index) => {
      const total = options.total && index === rows.length - 1;
      const lines = prepareRow(row, total);
      const lineCount = heightOf(lines);
      const background = total ? "#e6f4ff" : index % 2 ? "#f8fafc" : "#fff";
      const available = linesThatFit(y, CELL_PADDING, ROW_LINE);
      const fitsOnNewPage = lineCount <= maxBodyLines && (index > 0 || lineCount <= firstRowCapacity);
      if (!available || (lineCount > available && fitsOnNewPage)) continueTable();
      // Exceptionally long cells can continue across several pages.
      for (let offset = 0; offset < lineCount;) {
        const count = Math.min(lineCount - offset, linesThatFit(y, CELL_PADDING, ROW_LINE));
        paintRow(lines, offset, count, background, INK, total);
        offset += count;
        if (offset < lineCount) continueTable();
      }
    });
    y += 28;
  }

  function drawGuideDiagram(diagram: GuideDiagram, views?: GuideShape[]) {
    const x = (value: number) => GUIDE_FIGURE_LEFT + value * GUIDE_FIGURE_SCALE;
    const top = (value: number) => y + value * GUIDE_FIGURE_SCALE;
    function paint({ points, stroke, fill, open }: GuideShape, offset: number) {
      const [[firstX, firstY], ...rest] = points;
      ctx.beginPath();
      ctx.moveTo(x(firstX), top(firstY + offset));
      for (const [px, py] of rest) ctx.lineTo(x(px), top(py + offset));
      if (!open) ctx.lineTo(x(firstX), top(firstY + offset));
      if (fill) {
        ctx.fillStyle = GUIDE_FILLS[fill];
        ctx.fill();
      }
      ctx.strokeStyle = GUIDE_STROKES[stroke];
      ctx.lineWidth = stroke === "active" ? 0.8 : 1.25;
      ctx.stroke();
    }
    for (const shape of diagram.shapes) paint(shape, 0);
    ctx.lineWidth = 1;
    ctx.font = font(15);
    ctx.fillStyle = MUTED;
    ctx.textAlign = "center";
    for (const { at: [px, py], text: label } of [
      { at: diagram.door, text: t("guide.doorLabel") }, ...loadingGuideDiagramLabels(lang, diagram),
    ]) ctx.fillText(label, x(px), top(py - 9));
    if (views) {
      for (const shape of views) paint(shape, GUIDE_DIAGRAM_HEIGHT);
      ctx.fillStyle = MUTED;
      ctx.fillText(t("guide.topView"), x(81), top(GUIDE_DIAGRAM_HEIGHT + 68));
      ctx.fillText(t("guide.doorView"), x(201), top(GUIDE_DIAGRAM_HEIGHT + 68));
    }
    ctx.textAlign = "left";
  }

  function drawLoadingGuide() {
    if (!result.containers.length) return;
    const routes = fleetGuideRoutes(guides);
    if (result.spec.manualGroupOrder && guides.length > 1 && !review) {
      text(t("guide.fleetOrder"), 31, 44, INK, true);
      text(t("guide.finishStage"), 23, PARAGRAPH_LINE, MUTED);
      for (const { guide, steps } of routes) {
        const factory = steps[0].factory!;
        const load = t("guide.stageLoad", { n: guide.index + 1, count: factory.total });
        text(factory.stage + ". " + factory.name + " · " + load, 23, PARAGRAPH_LINE, INK);
      }
    }
    function overview({ index, container, steps, blocked: warning }: ContainerGuide, layers: ReturnType<typeof groupGuideLayers>) {
      ctx.font = font(27, true);
      const caption = wrap(`${t("containerNumber", { n: index + 1 })} · ${containers[index].type}`, GUIDE_COPY_WIDTH);
      ctx.font = font(23);
      const summary = steps.length ? [loadingGuideSummary(lang, layers), loadingGuideClearance(lang, container.spec, steps),
        warning ? "" : t("guide.legend")].filter(Boolean).flatMap((s) => wrap(s, GUIDE_COPY_WIDTH)) : [translate(lang, "empty.noPlacement")];
      ctx.font = font(23, true);
      const notice = warning ? wrap(t("guide.accessWarning"), GUIDE_COPY_WIDTH) : [];
      const overviewHeight = Math.max(steps.length ? GUIDE_FIGURE_HEIGHT : 0, caption.length * 38 + (summary.length + notice.length) * PARAGRAPH_LINE);
      ensure(overviewHeight + (index === 0 ? 44 : 0));
      if (index === 0) text(t("guide.title"), 31, 44, INK, true);
      const overviewTop = y;
      if (steps.length) drawGuideDiagram(buildGuideDiagram(container.spec, layers));
      writeLines(caption, 27, 38, INK, true);
      writeLines(notice, 23, PARAGRAPH_LINE, WARNING, true);
      writeLines(summary, 23, PARAGRAPH_LINE, MUTED);
      y = overviewTop + overviewHeight + 12;
    }
    const introduced = new Set<number>();
    const layersByContainer = guides.map(g => groupGuideLayers(g.steps));
    for (const { guide, steps: batch } of routes) {
      const { index, container, steps } = guide;
      const layers = layersByContainer[index];
      if (!introduced.has(index)) {
        overview(guide, layers);
        introduced.add(index);
      }
      if (guide.blocked) continue;
      for (const step of batch) {
        const copy = loadingGuideStepText(lang, step, container.spec);
        ctx.font = font(23);
        const lines = [copy.layer, ...copy.instructions, ...copy.notes, copy.progress, `□  ${t("guide.check")}`]
          .flatMap((line) => wrap(line, GUIDE_COPY_WIDTH));
        ctx.font = font(25, true);
        const heading = wrap(`${t("containerNumber", { n: index + 1 })} · ${copy.index} · ${copy.heading}`, GUIDE_COPY_WIDTH);
        const graphicHeight = GUIDE_FIGURE_HEIGHT + 84 * GUIDE_FIGURE_SCALE;
        ensure(Math.max(graphicHeight, heading.length * 38 + lines.length * PARAGRAPH_LINE) + 22);
        const stepTop = y;
        const startOnPage = pageCount;
        drawGuideDiagram(buildGuideDiagram(container.spec, layers, step), buildGuideViews(container.spec, steps, step));
        writeLines(heading, 25, 38, INK, true);
        writeLines(lines, 23, PARAGRAPH_LINE, MUTED);
        if (startOnPage === pageCount) y = Math.max(y, stepTop + graphicHeight);
        y += 22;
        if (y > CONTENT_BOTTOM) continue;
        ctx.strokeStyle = BORDER;
        ctx.beginPath();
        ctx.moveTo(MARGIN, y - 10);
        ctx.lineTo(PAGE_W - MARGIN, y - 10);
        ctx.stroke();
      }
      y += 16;
    }
  }

  startPage();
  text(t("pdfTitle"), 44, 60, INK, true);
  text(t(warehouse ? "guide.warehouse" : "guide.full"), 25, 38, ACCENT, true);
  if (review) text(`${t("guide.reference")} · ${blocked.map(({ index }) => t("containerNumber", { n: index + 1 })).join(", ")}`, 26, 38, WARNING, true);
  text(t("pdfExportedAt", { date: new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" }).format(new Date()) }), 24, 38, MUTED);
  text([
    t("pdfContainers", { n: totals.containerCount }),
    t("guide.planned", { n: totals.boxCount }),
    t("fleetWeight", { n: kg(totals.usedWeightKg) }),
    t("fleetAverage", { n: percent(totals.loadRate) }),
    t("fleetUnplaced", { n: totals.unplacedCount }),
  ].join("  ·  "), 26, 38, INK, true);
  y += 16;
  if (weightNotice) {
    const padding = 16;
    ctx.font = font(25);
    const lines = wrap(weightNotice, CONTENT_W - 2 * padding);
    const height = lines.length * 36 + 2 * padding;
    ensure(height);
    ctx.fillStyle = "#fffbe6";
    ctx.fillRect(MARGIN, y, CONTENT_W, height);
    ctx.fillStyle = "#d46b08";
    ctx.textAlign = "left";
    lines.forEach((line, index) => ctx.fillText(line, MARGIN + padding, y + padding + index * 36));
    y += height + 24;
  }

  const summaryRows: Cell[][] = containers.map((container) => [
    container.containerNo, container.type, `${container.boxCount} (${container.unitCount})`,
    payload(container.usedWeightKg, container.maxLoadKg), container.usedVolM3.toFixed(3), percent(container.loadRate),
    container.innerWeightKg === null ? MISSING : `${kg(container.innerWeightKg)} / ${kg(container.doorWeightKg)}`,
    container.status,
  ]);
  summaryRows.push([
    t("exportTotal"), t("pdfContainers", { n: totals.containerCount }), `${totals.boxCount} (${totals.unitCount})`,
    payload(totals.usedWeightKg, totals.maxLoadKg), totals.usedVolM3.toFixed(3), percent(totals.loadRate), MISSING,
    t(totals.needsReview ? "xlsStatusReview" : "xlsStatusNormal"),
  ]);
  drawTable([
    ["pdfContainerNo", 78, true], ["xlsSumType", 100], ["pdfBoxesUnits", 164, true],
    ["pdfPayload", 200, true], ["xlsSumVolume", 178, true], ["xlsSumLoadRate", 98, true],
    ["pdfHalfWeight", 198, true], ["xlsSumStatus", 88],
  ], summaryRows, { title: "title", total: true });

  for (const container of containers) {
    let image: HTMLImageElement | null = null;
    try {
      const imageSrc = capture?.captureContainer(container.containerNo - 1, result);
      if (imageSrc) image = await loadImage(imageSrc);
    } catch {
      // The report can still show the data when the viewer cannot render a figure.
    }
    ctx.font = font(31, true);
    const titleLines = wrap(t("pdfFigureTitle", { n: container.containerNo, type: container.type }));
    ctx.font = font(24);
    const infoLines = wrap([
      t("guide.planned", { n: container.boxCount }), `${t("xlsSumLoadRate")} ${percent(container.loadRate)}`,
      `${t("pdfPayload")} ${payload(container.usedWeightKg, container.maxLoadKg)}`,
    ].join("  ·  "));
    ensure(titleLines.length * 44 + infoLines.length * 36 + (image ? 8 + FIGURE_H : PARAGRAPH_LINE));
    writeLines(titleLines, 31, 44, INK, true);
    writeLines(infoLines, 24, 36, MUTED);
    if (image?.naturalWidth && image.naturalHeight) {
      y += 8;
      ensure(FIGURE_H);
      const frame = { x: MARGIN, y, width: CONTENT_W, height: FIGURE_H };
      ctx.fillStyle = "#fff";
      ctx.fillRect(frame.x, frame.y, frame.width, frame.height);
      const rect = containImage(image.naturalWidth, image.naturalHeight, frame);
      ctx.drawImage(image, rect.x, rect.y, rect.width, rect.height);
      ctx.strokeStyle = BORDER;
      ctx.strokeRect(frame.x + 0.5, frame.y + 0.5, frame.width - 1, frame.height - 1);
      y += FIGURE_H;
    } else {
      text(t("pdfFigureUnavailable"), 23, PARAGRAPH_LINE, MUTED);
    }
    y += 28;
  }

  if (warehouse && details.length) {
    const cargo = new Map<string, Cell[]>();
    for (const row of details) {
      const dimensions = `${row.L}×${row.W}×${row.H}`;
      const key = JSON.stringify([row.containerNo, row.name, dimensions, row.loadForm, row.group]);
      const line = cargo.get(key) ?? [row.containerNo, row.name, dimensions, row.loadForm, row.group || MISSING, 0];
      line[5] = Number(line[5]) + row.boxCount;
      cargo.set(key, line);
    }
    drawTable([["pdfContainerNo", 90], ["colName", 225], ["pdfPlacedDims", 245], ["exportLoadForm", 184], ["colGroup", 160],
      ["exportBoxQuantity", 140, true]], [...cargo.values()], { title: "guide.cargoList" });
  }
  if (slipSheets.length) {
    drawTable([["pdfContainerNo", 64], ["sheetId", 84], ["sheetCartonNo", 120], ["exportBoxQuantity", 88], ["sheetGroup", 192],
      ["sheetBlank", 146], ["sheetExtension", 98], ["sheetAngle", 108], ["sheetSides", 144]],
      slipSheets.map((sheet) => [sheet.containerNo, sheet.id, sheet.cartonNumbers, sheet.itemIndices.length, sheet.groupDims,
        sheet.blankDims, sheet.overhangMm, sheet.angleDeg, sheet.edges.replaceAll(" · ", "\n")]), { title: "sheetList" });
  }
  drawLoadingGuide();
  if (!warehouse && details.length) {
    drawTable([
      ["pdfContainerNo", 68, true], ["colName", 172], ["pdfPlacedDims", 214], ["exportBoxQuantity", 108, true],
      ["exportRowWeight", 136, true], ["pdfCoordinates", 164], ["exportLoadForm", 122], ["colGroup", 120],
    ], details.map((row) => [
      row.containerNo, row.itemIndex === undefined ? row.name : `#${row.itemIndex + 1} · ${row.name}`,
      `${row.L}×${row.W}×${row.H}`, row.boxCount, kg(row.rowWeightKg),
      `${row.x}, ${row.y}, ${row.z}`, row.loadForm, row.group || MISSING,
    ]), { title: "detailTitle", legend: "pdfCoordinatesLegend" });
  }
  if (unplaced.length) {
    drawTable([
      ["colName", 185], ["exportReasonCategory", 160], ["exportPieceQuantity", 120, true],
      ["xlsUnplacedWeight", 130, true], ["xlsUnplacedReason", 509],
    ], unplaced.map((group) => [group.name, group.codeLabel, group.count, kg(group.weightKg), group.reason]),
    { title: "unplacedList" });
  }

  if (!review) {
    ensure(44 + PARAGRAPH_LINE);
    text(t("pdfWarehouseTitle"), 31, 44, INK, true);
    const checks = warehouse ? ["Check", "Plan"] : ["Order", "Priority", "Groups", "Pallets", "Check", "Plan"];
    checks.forEach((key, index) => text(`${index + 1}. ${t(`pdfWarehouse${key}`)}`, 24, PARAGRAPH_LINE, INK));
  }
  y += 28;
  if (warnings.length) {
    drawTable([["exportScope", 189], ["exportDescription", 915]], warnings.map(({ scope, message }) => [scope, message]),
      { title: "exportWarnings" });
  }
  finishPage();

  const { canvas: footer, context: footerCtx } = createCanvas(PAGE_W, FOOTER_H);
  for (let page = 1; page <= pageCount; page++) {
    footerCtx.fillStyle = "#fff";
    footerCtx.fillRect(0, 0, PAGE_W, FOOTER_H);
    footerCtx.strokeStyle = BORDER;
    footerCtx.beginPath();
    footerCtx.moveTo(MARGIN, 8.5);
    footerCtx.lineTo(PAGE_W - MARGIN, 8.5);
    footerCtx.stroke();
    footerCtx.font = font(20);
    footerCtx.fillStyle = review ? WARNING : MUTED;
    footerCtx.textBaseline = "top";
    footerCtx.textAlign = "left";
    footerCtx.fillText(review ? t("guide.reference") : t("pdfFooter"), MARGIN, 20);
    footerCtx.textAlign = "right";
    footerCtx.fillText(t("pdfPage", { current: page, total: pageCount }), PAGE_W - MARGIN, 20);
    pdf.setPage(page);
    pdf.addImage(footer.toDataURL("image/jpeg", 0.9), "JPEG", 0, pageHeight * CONTENT_BOTTOM / PAGE_H,
      pageWidth, pageHeight * FOOTER_H / PAGE_H);
  }
  pdf.save(t(warehouse ? "guide.warehouseFile" : "pdfFile"));
}
