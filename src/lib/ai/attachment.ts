import { DOCUMENT_ACCEPT, uploadedFileMimeType } from "./file-types";

const MAX_TEXT_CHARS = 24_000;
const MAX_PDF_PAGES = 20;

export type CodexAttachment = { name: string; truncated: boolean } & (
  { kind: "text"; content: string } | { kind: "image"; dataUrl: string }
);

export function isCodexImage(file: File) {
  return uploadedFileMimeType(file.name)?.startsWith("image/") ?? false;
}

export class AttachmentError extends Error {
  constructor(readonly reason: "unsupported" | "empty" | "scannedPdf" | "unreadable") { super(reason); }
}

const MAX_SIDE_PX = 2048;
const MAX_DATA_URL_BYTES = 2 * 1024 * 1024;
const QUALITIES = [0.85, 0.8, 0.75, 0.7, 0.6];
const MIN_SHRINK_SIDE_PX = 640;

interface LoadedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
}

async function loadImage(file: File): Promise<LoadedImage> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      if (bitmap.width > 0 && bitmap.height > 0) {
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          release: () => bitmap.close(),
        };
      }
      bitmap.close();
    } catch {
      // 某些浏览器对 HEIC/异常文件不支持 createImageBitmap，回退 <img>。
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("无法读取图片文件，请换一张 PNG/JPG/WebP 图片"));
      el.src = objectUrl;
    });
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (!(width > 0) || !(height > 0)) {
      throw new Error("图片尺寸无效，请换一张图片");
    }
    return {
      source: img,
      width,
      height,
      release: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw error;
  }
}

function compressCanvasToDataUrl(canvas: HTMLCanvasElement, source: CanvasImageSource, sourceW: number, sourceH: number): string {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("当前浏览器不支持 Canvas，无法压缩图片");

  const scale = Math.min(1, MAX_SIDE_PX / Math.max(sourceW, sourceH));
  let width = Math.max(1, Math.round(sourceW * scale));
  let height = Math.max(1, Math.round(sourceH * scale));

  for (;;) {
    canvas.width = width;
    canvas.height = height;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(source, 0, 0, width, height);

    for (const quality of QUALITIES) {
      const dataUrl = canvas.toDataURL("image/jpeg", quality);
      if (dataUrl.length <= MAX_DATA_URL_BYTES) {
        return dataUrl;
      }
    }

    if (Math.max(width, height) <= MIN_SHRINK_SIDE_PX) {
      throw new AttachmentError("unreadable");
    }
    width = Math.max(1, Math.round(width * 0.8));
    height = Math.max(1, Math.round(height * 0.8));
  }
}

/**
 * 压缩图片并返回 JPEG data URL（最长边 ≤2048、编码后 ≤2 MiB）。
 * 透明区域以白底填充，避免 JPEG 编码后变黑。
 */
export async function compressImageToDataUrl(file: File): Promise<string> {
  const image = await loadImage(file);
  try {
    const canvas = document.createElement("canvas");
    return compressCanvasToDataUrl(canvas, image.source, image.width, image.height);
  } finally {
    image.release();
  }
}

type PdfJs = typeof import("pdfjs-dist");

async function extractPdfAttachments(file: File, name: string, maxImages: number, renderOnly = false): Promise<CodexAttachment[]> {
  // Load the UMD build as a static asset so the browser bundle excludes its Node canvas dependency.
  const scope = globalThis as typeof globalThis & { pdfjsLib?: PdfJs };
  if (!scope.pdfjsLib) {
    const url = new URL("pdfjs-dist/build/pdf.min.js", import.meta.url).toString();
    await import(/* turbopackIgnore: true */ url);
  }
  const pdf = scope.pdfjsLib;
  if (!pdf) throw new AttachmentError("unreadable");
  pdf.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.js", import.meta.url).toString();
  const task = pdf.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false });
  try {
    const document = await task.promise;
    const pages = Math.min(document.numPages, MAX_PDF_PAGES);
    let content = "";
    for (let index = 1; !renderOnly && index <= pages; index++) {
      const page = await document.getPage(index);
      const { items } = await page.getTextContent();
      let lastY: number | undefined;
      for (const item of items) {
        if (!("str" in item)) continue;
        const y = item.transform[5];
        if (lastY !== undefined) content += Math.abs(y - lastY) > 2 ? "\n" : " ";
        content += item.str;
        lastY = item.hasEOL ? undefined : y;
        if (item.hasEOL) content += "\n";
      }
      content += "\n";
      if (content.length > MAX_TEXT_CHARS) break;
    }
    if (content.trim()) {
      const truncated = document.numPages > MAX_PDF_PAGES || content.length > MAX_TEXT_CHARS;
      if (content.length > MAX_TEXT_CHARS) {
        const endOfRow = content.lastIndexOf("\n", MAX_TEXT_CHARS);
        content = content.slice(0, endOfRow > 0 ? endOfRow : MAX_TEXT_CHARS);
      }
      return [{ name, kind: "text", content, truncated }];
    }
    // Scanned / image-only PDF: render pages to compressed images for Codex vision.
    if (typeof window === "undefined" || maxImages <= 0) throw new AttachmentError("scannedPdf");
    const renderCount = Math.min(document.numPages, maxImages);
    const rendered: CodexAttachment[] = [];
    for (let index = 1; index <= renderCount; index++) {
      const page = await document.getPage(index);
      const baseViewport = page.getViewport({ scale: 1 });
      const scale = Math.min(2, MAX_SIDE_PX / Math.max(baseViewport.width, baseViewport.height, 1));
      const viewport = page.getViewport({ scale });
      const rawCanvas = window.document.createElement("canvas");
      rawCanvas.width = Math.max(1, Math.round(viewport.width));
      rawCanvas.height = Math.max(1, Math.round(viewport.height));
      const rawCtx = rawCanvas.getContext("2d");
      if (!rawCtx) throw new AttachmentError("scannedPdf");
      rawCtx.fillStyle = "#ffffff";
      rawCtx.fillRect(0, 0, rawCanvas.width, rawCanvas.height);
      await page.render({ canvasContext: rawCtx, viewport }).promise;
      const outCanvas = window.document.createElement("canvas");
      const dataUrl = compressCanvasToDataUrl(outCanvas, rawCanvas, rawCanvas.width, rawCanvas.height);
      const pageName = renderCount > 1 ? `${name} (p.${index})` : name;
      rendered.push({ name: pageName, kind: "image", dataUrl, truncated: document.numPages > renderCount });
    }
    return rendered;
  } finally {
    await task.destroy().catch(() => {});
  }
}

export async function renderScannedPdf(file: File, maxPages: number) {
  const pages = await extractPdfAttachments(file, file.name, maxPages, true);
  return pages.flatMap((page) => page.kind === "image" ? [page.dataUrl] : []);
}

export async function readCodexFileAttachments(file: File, maxImages = 4): Promise<CodexAttachment[]> {
  const name = file.name.slice(0, 255);
  const dot = file.name.lastIndexOf(".");
  const extension = dot >= 0 ? file.name.slice(dot).toLowerCase() : "";
  const image = isCodexImage(file);
  if (!image && !DOCUMENT_ACCEPT.split(",").includes(extension)) throw new AttachmentError("unsupported");
  if (!file.size) throw new AttachmentError("empty");
  if (image) {
    return [{ name, kind: "image", dataUrl: await compressImageToDataUrl(file), truncated: false }];
  }
  if (extension === ".pdf") {
    return extractPdfAttachments(file, name, maxImages);
  }
  let content: string;
  if (extension === ".xlsx" || extension === ".xls") {
    const XLSX = await import("xlsx");
    const workbook = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: "array", dense: true });
    const sections = workbook.SheetNames.flatMap((sheetName) => {
      const sheet = workbook.Sheets[sheetName];
      const csv = sheet ? XLSX.utils.sheet_to_csv(sheet, { blankrows: false }).trim() : "";
      return csv ? [{ sheetName, csv }] : [];
    });
    content = sections.length === 1
      ? sections[0].csv
      : sections.map(({ sheetName, csv }) => `[Sheet: ${sheetName}]\n${csv}`).join("\n\n");
  } else {
    content = await file.text();
  }
  const truncated = content.length > MAX_TEXT_CHARS;
  if (content.length > MAX_TEXT_CHARS) {
    const endOfRow = content.lastIndexOf("\n", MAX_TEXT_CHARS);
    content = content.slice(0, endOfRow > 0 ? endOfRow : MAX_TEXT_CHARS);
  }
  if (!content.trim()) throw new AttachmentError("empty");
  return [{ name, kind: "text", content, truncated }];
}

export async function readCodexAttachment(file: File): Promise<CodexAttachment> {
  const [first] = await readCodexFileAttachments(file, 1);
  return first;
}
