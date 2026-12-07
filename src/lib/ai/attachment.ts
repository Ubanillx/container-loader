export const DOCUMENT_ACCEPT = ".txt,.csv,.md,.xlsx,.xls,.pdf";
export const IMAGE_ACCEPT = "image/png,image/jpeg,image/webp";
const imageExtensions = [".png", ".jpg", ".jpeg", ".webp"];

const MAX_TEXT_CHARS = 24_000;
const MAX_PDF_PAGES = 20;

export type CodexAttachment = { name: string; truncated: boolean } & (
  { kind: "text"; content: string } | { kind: "image"; dataUrl: string }
);

export function isCodexImage(file: File) {
  return imageExtensions.some((extension) => file.name.toLowerCase().endsWith(extension)) || IMAGE_ACCEPT.split(",").includes(file.type);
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

/**
 * 压缩图片并返回 JPEG data URL（最长边 ≤2048、编码后 ≤2 MiB）。
 * 透明区域以白底填充，避免 JPEG 编码后变黑。
 */
async function compressImageToDataUrl(file: File): Promise<string> {
  const image = await loadImage(file);
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("当前浏览器不支持 Canvas，无法压缩图片");
    }

    const scale = Math.min(1, MAX_SIDE_PX / Math.max(image.width, image.height));
    let width = Math.max(1, Math.round(image.width * scale));
    let height = Math.max(1, Math.round(image.height * scale));

    for (;;) {
      canvas.width = width;
      canvas.height = height;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(image.source, 0, 0, width, height);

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
  } finally {
    image.release();
  }
}

type PdfJs = typeof import("pdfjs-dist");

async function extractPdfText(file: File) {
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
    for (let index = 1; index <= pages; index++) {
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
    if (!content.trim()) throw new AttachmentError("scannedPdf");
    return { content, extraPages: document.numPages > MAX_PDF_PAGES };
  } finally {
    await task.destroy().catch(() => {});
  }
}

export async function readCodexAttachment(file: File): Promise<CodexAttachment> {
  const name = file.name.slice(0, 255);
  const extension = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
  const image = isCodexImage(file);
  if (!image && !DOCUMENT_ACCEPT.split(",").includes(extension)) throw new AttachmentError("unsupported");
  if (!file.size) throw new AttachmentError("empty");
  if (image) {
    return { name, kind: "image", dataUrl: await compressImageToDataUrl(file), truncated: false };
  }
  let content: string;
  let extraPages = false;
  if (extension === ".pdf") {
    ({ content, extraPages } = await extractPdfText(file));
  } else if (extension === ".xlsx" || extension === ".xls") {
    const XLSX = await import("xlsx");
    const workbook = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: "array", sheets: 0, dense: true });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    content = sheet ? XLSX.utils.sheet_to_csv(sheet, { blankrows: false }) : "";
  } else {
    content = await file.text();
  }
  const truncated = extraPages || content.length > MAX_TEXT_CHARS;
  if (content.length > MAX_TEXT_CHARS) {
    const endOfRow = content.lastIndexOf("\n", MAX_TEXT_CHARS);
    content = content.slice(0, endOfRow > 0 ? endOfRow : MAX_TEXT_CHARS);
  }
  if (!content.trim()) throw new AttachmentError("empty");
  return { name, kind: "text", content, truncated };
}
