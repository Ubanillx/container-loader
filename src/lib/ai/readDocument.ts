/**
 * AI 读单管线（对照旧版 app.deobf.js:4009-4098）：
 * pdf（前 20 页文本 / ≤24000 字符）或 txt/csv/md（≤24000 字符）或图片（客户端压缩为 1 张 dataURL）
 * → 读单提示词 → /api/ai/chat（temperature 0.1 / maxTokens 1400 / timeout 240s）
 * → 解析 JSON 数组 → 转为 Goods[]（≤50 行，替换清单）。
 */

import { count, num } from "@/lib/format";
import { createGoods } from "@/lib/goods";
import type { Goods, Lang } from "@/lib/packing/types";
import { newGoodsId } from "@/lib/store";
import { aiChat } from "./client";
import { compressImageToDataUrl } from "./image";
import {
  buildDocExtractPrompt,
  DOC_EXTRACT_IMAGE_CONTENT,
} from "./prompts";

const MAX_PDF_PAGES = 20;
const MAX_TEXT_CHARS = 24_000;
const MAX_GOODS_ROWS = 50;
const AI_TIMEOUT_MS = 240_000;
const AI_MAX_TOKENS = 1_400;
const AI_TEMPERATURE = 0.1;

const INVALID_LIST_MESSAGE = "AI 未返回有效的货物清单，请重试或换更清晰的单据";
const SCANNED_PDF_MESSAGE =
  "该 PDF 没有可提取的文字（可能是扫描件/图片型 PDF）；当前模型不支持图片，请改用文字版 PDF 或复制文本另存为 .txt";
const NO_VALID_GOODS_MESSAGE = "未能识别出有效货物（至少需要长/宽/高，单位毫米）";

// ---- pdfjs 3.11.174 的最小类型（库以 UMD 形式运行时加载，见 loadPdfJs） ----
interface PdfJsTextItem {
  str?: string;
}
interface PdfJsTextContent {
  items: PdfJsTextItem[];
}
interface PdfJsPage {
  getTextContent(): Promise<PdfJsTextContent>;
}
interface PdfJsDocument {
  numPages: number;
  getPage(pageNumber: number): Promise<PdfJsPage>;
  destroy(): Promise<void>;
}
interface PdfJsLib {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument(source: { data: ArrayBuffer }): { promise: Promise<PdfJsDocument> };
}

/**
 * pdfjs-dist 3.11.174 的 UMD 构建内含 `require("canvas")`（Node 渲染路径），
 * 直接被 Turbopack 打包会因缺少 canvas 依赖而构建失败；改为同源静态资源运行时加载：
 * Turbopack 会把 new URL(package 内文件) 复制到 /_next/static/media，浏览器动态 import 执行 UMD。
 * Worker 同样由 new URL 产出，并作为 pdfjs 的 workerSrc。
 */
async function loadPdfJs(): Promise<PdfJsLib> {
  const scope = globalThis as typeof globalThis & { pdfjsLib?: PdfJsLib };
  if (scope.pdfjsLib) return scope.pdfjsLib;

  const libUrl = new URL("pdfjs-dist/build/pdf.min.js", import.meta.url).toString();
  await import(/* turbopackIgnore: true */ libUrl);

  if (!scope.pdfjsLib) {
    throw new Error("PDF 组件加载失败，请刷新页面后重试");
  }
  return scope.pdfjsLib;
}

/** 提取 PDF 前 20 页文本（页内 items 以空格拼接，页间换行），截断到 24000 字符。 */
async function extractPdfText(file: File): Promise<string> {
  const pdfjsLib = await loadPdfJs();
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.js",
    import.meta.url
  ).toString();

  const data = await file.arrayBuffer();
  const doc = await pdfjsLib.getDocument({ data }).promise;
  try {
    let text = "";
    const pages = Math.min(doc.numPages, MAX_PDF_PAGES);
    for (let pageNo = 1; pageNo <= pages; pageNo++) {
      const page = await doc.getPage(pageNo);
      const content = await page.getTextContent();
      text += content.items.map((item) => item.str || "").join(" ") + "\n";
    }
    return text.slice(0, MAX_TEXT_CHARS);
  } finally {
    await doc.destroy().catch(() => {});
  }
}

/** 从模型文本中截取 JSON 数组并解析；失败统一抛中文错误。 */
function parseGoodsRows(text: string): unknown[] {
  const match = /(\[[\s\S]*\])/.exec(text);
  if (!match) {
    throw new Error(INVALID_LIST_MESSAGE);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(match[1]);
  } catch {
    throw new Error(INVALID_LIST_MESSAGE);
  }
  if (!Array.isArray(parsed)) {
    throw new Error(INVALID_LIST_MESSAGE);
  }
  return parsed;
}

/** 行 → Goods（至少长/宽/高 > 0 才保留；缺省名按旧版「货物{id}」；最多 50 行）。 */
function rowsToGoods(rows: unknown[]): Goods[] {
  const goods: Goods[] = [];
  for (const raw of rows) {
    if (!raw || typeof raw !== "object") continue;
    const row = raw as Record<string, unknown>;
    const l = num(row.l);
    const w = num(row.w);
    const h = num(row.h);
    if (!(l > 0) || !(w > 0) || !(h > 0)) continue;

    const id = newGoodsId();
    const g = createGoods(id);
    g.name = String(row.name || "货物" + id).slice(0, 40);
    g.l = l;
    g.w = w;
    g.h = h;
    g.weight = Math.max(0, Number(row.weight) || 0);
    g.qty = count(row.qty);
    goods.push(g);
    if (goods.length >= MAX_GOODS_ROWS) break;
  }
  return goods;
}

/**
 * 读取单据文件并转换为货物清单。错误文案为旧版原文（中文-only）。
 * lang 仅为与调用方签名对齐：旧版读单的默认名/错误提示均固定中文，不随界面语言变化。
 */
export async function readDocumentToGoods(file: File, lang: Lang): Promise<Goods[]> {
  void lang;

  let content: string;
  let images: string[] | undefined;
  if (/\.pdf$/i.test(file.name)) {
    const pdfText = await extractPdfText(file);
    if (!pdfText.trim()) {
      throw new Error(SCANNED_PDF_MESSAGE);
    }
    content = pdfText;
  } else if (/\.(png|jpe?g|webp)$/i.test(file.name)) {
    images = [await compressImageToDataUrl(file)];
    content = DOC_EXTRACT_IMAGE_CONTENT;
  } else {
    content = (await file.text()).slice(0, MAX_TEXT_CHARS);
  }

  const text = await aiChat({
    messages: [
      {
        role: "user",
        content: buildDocExtractPrompt(content),
        ...(images ? { images } : {}),
      },
    ],
    temperature: AI_TEMPERATURE,
    maxTokens: AI_MAX_TOKENS,
    timeoutMs: AI_TIMEOUT_MS,
  });

  const goods = rowsToGoods(parseGoodsRows(text));
  if (goods.length === 0) {
    throw new Error(NO_VALID_GOODS_MESSAGE);
  }
  return goods;
}
