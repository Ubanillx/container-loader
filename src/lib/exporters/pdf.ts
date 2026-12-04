"use client";

/**
 * PDF 导出（原 btnPdf，app.deobf.js:4531-4733）——忠实旧版：
 * A4 竖版，每页 Canvas 1140×1662 手绘（标题/汇总/明细/未装载/仓库作业说明/告警），
 * 逐柜 3D 截图（经 viewerCapture.captureContainer）贴入；全部文案中文，固定文件名。
 * 截图期间的选中高亮抑制由 Viewer3D 的 captureContainer 负责（旧版 qe=-1）。
 */
import { jsPDF } from "jspdf";
import { formatKgText } from "@/lib/format";
import type { Lang, PackingResult, UnplacedItem } from "@/lib/packing/types";
import { getViewerCapture } from "@/lib/viewerCapture";

const PAGE_W = 1140;
const PAGE_H = 1662;
const MARGIN = 60;
const FONT_STACK =
  '"Microsoft YaHei","微软雅黑","SimHei","黑体","PingFang SC","Heiti SC",sans-serif';

interface UnplacedGroup {
  name: string;
  reason: string;
  count: number;
  weight: number;
}

function aggregateUnplaced(unplaced: UnplacedItem[] | undefined): UnplacedGroup[] {
  const groups = new Map<string, UnplacedGroup>();
  for (const item of unplaced ?? []) {
    const key = (item.refId || item.name) + "|" + item.reason;
    let group = groups.get(key);
    if (!group) {
      group = { name: item.name, reason: item.reason, count: 0, weight: 0 };
      groups.set(key, group);
    }
    group.count += Number(item.count) || 1;
    group.weight += Number(item.weight) || 0;
  }
  return [...groups.values()];
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

export async function exportPdf(lang: Lang, result: PackingResult): Promise<void> {
  // 旧版 PDF 全链路中文-only，不随语言切换
  void lang;

  const pages: HTMLCanvasElement[] = [];
  let canvas: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;
  let cursorY = MARGIN;

  const newPage = () => {
    if (canvas) pages.push(canvas);
    canvas = document.createElement("canvas");
    canvas.width = PAGE_W;
    canvas.height = PAGE_H;
    const context = canvas.getContext("2d");
    if (!context) return;
    ctx = context;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
    ctx.fillStyle = "#111";
    ctx.textBaseline = "top";
    cursorY = MARGIN;
  };

  const ensure = (height: number) => {
    if (!canvas || !ctx || cursorY + height > PAGE_H) newPage();
  };

  const drawText = (text: string, size: number, bold: boolean, color?: string) => {
    const lineHeight = size * 1.4 * 6;
    ensure(lineHeight);
    if (!ctx) return;
    ctx.fillStyle = color || "#111";
    ctx.font = (bold ? "bold " : "") + size * 6 + "px " + FONT_STACK;
    ctx.fillText(text, MARGIN, cursorY);
    cursorY += lineHeight;
  };

  const wrapLines = (text: string, size: number): string[] => {
    const lines: string[] = [];
    if (!ctx) return lines;
    ctx.font = size * 6 + "px " + FONT_STACK;
    let current = "";
    for (const char of text) {
      if (char === "\n") {
        lines.push(current);
        current = "";
        continue;
      }
      const next = current + char;
      if (ctx.measureText(next).width > 1020 && current) {
        lines.push(current);
        current = char;
      } else {
        current = next;
      }
    }
    if (current) lines.push(current);
    return lines;
  };

  const drawParagraph = (text: string, size: number, color?: string) => {
    for (const line of wrapLines(text, size)) {
      drawText(line, size, false, color);
    }
  };

  const drawTable = (
    headers: string[],
    rows: (string | number)[][],
    widths: number[],
    size: number
  ) => {
    const rowHeight = size * 1.5 * 6 + 36;
    const columnX: number[] = [];
    let x = MARGIN;
    for (const width of widths) {
      columnX.push(x);
      x += width * 6;
    }
    const totalWidth = x - MARGIN;

    const fitCell = (value: unknown, column: number, bold: boolean) => {
      const maxWidth = widths[column] * 6 - 24;
      let text = String(value ?? "");
      let fontSize = size * 6;
      if (!ctx) return { text, size: fontSize };
      ctx.font = (bold ? "bold " : "") + fontSize + "px " + FONT_STACK;
      if (ctx.measureText(text).width <= maxWidth) return { text, size: fontSize };
      while (fontSize > 24) {
        fontSize -= 3;
        ctx.font = (bold ? "bold " : "") + fontSize + "px " + FONT_STACK;
        if (ctx.measureText(text).width <= maxWidth) return { text, size: fontSize };
      }
      ctx.font = (bold ? "bold " : "") + "24px " + FONT_STACK;
      while (text.length > 1 && ctx.measureText(text + "…").width > maxWidth) {
        text = text.slice(0, -1);
      }
      return { text: text + "…", size: 24 };
    };

    const drawHeader = () => {
      ensure(rowHeight);
      if (!ctx) return;
      ctx.fillStyle = "#2563eb";
      ctx.fillRect(MARGIN, cursorY, totalWidth, rowHeight);
      ctx.fillStyle = "#fff";
      for (let i = 0; i < headers.length; i++) {
        const fitted = fitCell(headers[i], i, true);
        ctx.font = "bold " + fitted.size + "px " + FONT_STACK;
        ctx.fillText(fitted.text, columnX[i] + 12, cursorY + (rowHeight - fitted.size) / 2);
      }
      cursorY += rowHeight;
    };

    drawHeader();
    for (const row of rows) {
      if (cursorY + rowHeight > PAGE_H) {
        newPage();
        drawHeader();
      }
      if (!ctx) continue;
      for (let i = 0; i < row.length; i++) {
        const fitted = fitCell(row[i], i, false);
        ctx.font = fitted.size + "px " + FONT_STACK;
        ctx.fillStyle = "#111";
        ctx.fillText(fitted.text, columnX[i] + 12, cursorY + (rowHeight - fitted.size) / 2);
      }
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 1;
      for (let i = 0; i <= columnX.length; i++) {
        const lineX = i < columnX.length ? columnX[i] : MARGIN + totalWidth;
        ctx.beginPath();
        ctx.moveTo(lineX, cursorY);
        ctx.lineTo(lineX, cursorY + rowHeight);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(MARGIN, cursorY);
      ctx.lineTo(MARGIN + totalWidth, cursorY);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(MARGIN, cursorY + rowHeight);
      ctx.lineTo(MARGIN + totalWidth, cursorY + rowHeight);
      ctx.stroke();
      cursorY += rowHeight;
    }
  };

  newPage();
  drawText("集装箱装柜作业指引", 12, true);

  // ---- 柜汇总表 ----
  drawTable(
    ["柜号", "件数", "总重(kg)", "体积(m³)", "装载率", "里端/门端(kg)", "状态"],
    result.containers.map((container, idx) => {
      const balance = container.weightBalance;
      return [
        "柜" + (idx + 1),
        container.items.length,
        formatKgText(container.usedWeight),
        (container.usedVol / 1000000000).toFixed(2),
        (container.loadRate * 100).toFixed(1) + "%",
        balance
          ? formatKgText(balance.innerWeight) +
            "/" +
            formatKgText(balance.doorWeight) +
            "(" +
            (balance.lengthRatio * 100).toFixed(0) +
            "%)"
          : "-",
        container.warnings.length ? "需复核" : "正常",
      ];
    }),
    [16, 14, 26, 22, 20, 66, 26],
    7
  );

  // ---- 逐柜 3D 截图（旧版 ht(i) 渲染后 drawImage(renderer.domElement)） ----
  const currentContext = (): CanvasRenderingContext2D | null => ctx;
  const capture = getViewerCapture();
  for (let i = 0; i < result.containers.length; i++) {
    const type = result.fleetPlan ? ` · ${result.containers[i].spec.name}` : "";
    drawText(`柜${i + 1}${type} · 3D 装柜示意图`, 11, true);
    ensure(100 * 6);
    let dataUrl: string | null = null;
    try {
      dataUrl = capture ? capture.captureContainer(i) : null;
    } catch {
      dataUrl = null;
    }
    const context = currentContext();
    if (dataUrl && context) {
      const image = await loadImage(dataUrl);
      if (image) {
        try {
          context.drawImage(image, MARGIN, cursorY, 190 * 6, 100 * 6);
        } catch {
          // 截图失败容错跳过（旧版 try/catch 静默）
        }
      }
    }
    cursorY += 100 * 6 + 48;
  }

  // ---- 货物明细 ----
  drawText("货物明细", 11, true);
  const detailRows: (string | number)[][] = [];
  result.containers.forEach((container, containerIdx) => {
    for (const item of container.items) {
      detailRows.push([
        "柜" + (containerIdx + 1),
        item.name,
        item.L + "×" + item.W + "×" + item.H,
        item.x.toFixed(0) + "," + item.y.toFixed(0) + "," + item.z.toFixed(0),
        item.group || "-",
        item.isPallet ? "是" : "否",
      ]);
    }
  });
  drawTable(
    ["柜号", "名称", "尺寸(mm)", "坐标(x,y,z)", "分组", "托盘"],
    detailRows,
    [14, 30, 50, 58, 18, 20],
    5.5
  );

  // ---- 未装载清单 ----
  const unplacedGroups = aggregateUnplaced(result.unplaced);
  if (unplacedGroups.length) {
    drawText("未装载清单", 11, true, "#dc2626");
    drawTable(
      ["名称", "数量", "重量(kg)", "未装原因"],
      unplacedGroups.map((group) => [
        group.name,
        group.count,
        formatKgText(group.weight, 3),
        group.reason,
      ]),
      [45, 18, 32, 95],
      6
    );
  }

  // ---- 仓库作业说明（固定 6 条） ----
  drawText("仓库作业说明", 11, true);
  [
    "1. 按柜号顺序逐柜装柜，先装柜内里侧、底层货物。",
    "2. 优先级1(后卸/深处)货物先装；优先级3(先卸/靠门)货物最后装入。",
    "3. 同分组货物尽量同柜，跨柜时以明细表为准。",
    "4. 托盘货物按「托盘长×宽」整托码放，注意托盘朝向与纸箱一致性。",
    "5. 装柜前核对清单尺寸/重量；柜门、支撑、承重或重量分布告警须现场复核。",
    "6. 本方案为模拟估算，实际装柜以现场操作为准。",
  ].forEach((line) => drawParagraph("• " + line, 8.5));

  // ---- 告警（全局 + 逐柜，柜N 前缀） ----
  const warnings: string[] = [...result.warnings];
  result.containers.forEach((container) => {
    container.warnings.forEach((warning) => {
      warnings.push("柜" + (container.index + 1) + ": " + warning);
    });
  });
  if (warnings.length) {
    drawText("告警", 11, true, "#dc2626");
    warnings.forEach((warning) => drawParagraph("[告警] " + warning, 8.5, "#dc2626"));
  }

  if (canvas) pages.push(canvas);

  const pdf = new jsPDF("p", "mm", "a4");
  pages.forEach((page, idx) => {
    if (idx > 0) pdf.addPage();
    // 旧版用 PNG；大方案（百页级）下 PNG 直嵌会超过 V8 字符串上限导致 save() 崩溃，
    // 改用 JPEG 原样嵌入（jsPDF 不再重编码），视觉差异仅为抗锯齿级。
    pdf.addImage(page.toDataURL("image/jpeg", 0.9), "JPEG", 10, 10, 190, 277);
  });
  pdf.save("装柜作业指引.pdf");
}
