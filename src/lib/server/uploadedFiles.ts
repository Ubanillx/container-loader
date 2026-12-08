import "server-only";

import { createHash, randomUUID } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import * as XLSX from "xlsx";
import { isUploadedFileId, MAX_UPLOAD_BYTES, uploadedFileMimeType, type UploadedFile } from "@/lib/ai/file-types";
import { isClientId } from "@/lib/mcp/workspace-bridge";
import { extractDocxText } from "./docxText";
import { RequestInputError } from "./workbenchRequest";

const FILE_TTL = 24 * 60 * 60 * 1000;
const MAX_FILES = 50;
const META = "meta.json";

export interface UploadedFileRecord extends UploadedFile {
  clientId: string;
  storedName: string;
  createdAt: number;
}

function uploadRoot() {
  return process.env.UPLOAD_DIR ? path.resolve(process.env.UPLOAD_DIR) : path.join(process.cwd(), "data", "uploads");
}

function clientDirectory(clientId: string, root = uploadRoot()) {
  if (!isClientId(clientId)) throw new RequestInputError("clientId 无效");
  // Escape uppercase characters and Windows device names without merging distinct client IDs.
  const escaped = clientId.replace(/[A-Z]/g, (letter) => `.${letter.toLowerCase()}`);
  const directory = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(escaped) ? `_${escaped}.id` : escaped;
  return path.join(root, directory);
}

function workspaceRoot() {
  return process.env.CODEX_WORKSPACE_ROOT ? path.resolve(process.env.CODEX_WORKSPACE_ROOT) : path.join(process.cwd(), "data", "workspaces");
}

export function clientWorkspacePath(clientId: string) {
  return clientDirectory(clientId, workspaceRoot());
}

function ensurePrivateDirectory(directory: string) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  if (!stat(directory)?.isDirectory()) throw new Error("Codex 工作目录不可用");
}

export function ensureClientWorkspace(clientId: string): string {
  const directory = clientWorkspacePath(clientId);
  ensurePrivateDirectory(workspaceRoot());
  ensurePrivateDirectory(directory);
  ensurePrivateDirectory(path.join(directory, "uploads"));
  ensurePrivateDirectory(path.join(directory, "artifacts"));
  return directory;
}

export function stageUploadedFileInWorkspace(record: UploadedFileRecord): { absolutePath: string; relativePath: string } {
  const current = getUploadedFile(record.clientId, record.fileId);
  if (!current) throw new RequestInputError("附件不存在或已过期", 404);
  const workspace = ensureClientWorkspace(current.clientId);
  const relativePath = path.posix.join("uploads", current.fileId, current.storedName);
  const directory = path.join(workspace, "uploads", current.fileId);
  ensurePrivateDirectory(directory);
  const absolutePath = path.join(directory, current.storedName);
  const existing = stat(absolutePath);
  if (existing?.isFile() && existing.size === current.sizeBytes) return { absolutePath, relativePath };
  const pending = path.join(directory, `.pending-${randomUUID()}`);
  try {
    writeFileSync(pending, readUploadedFileBytes(current), { flag: "wx", mode: 0o600 });
    renameSync(pending, absolutePath);
  } finally {
    rmSync(pending, { force: true });
  }
  return { absolutePath, relativePath };
}

function safeFilename(name: string) {
  const base = name.split(/[/\\]/).at(-1)?.replace(/[\u0000-\u001f\u007f<>:"|?*]/gu, "_").trim() ?? "";
  const dot = base.lastIndexOf(".");
  const extension = dot < 0 ? "" : base.slice(dot).toLowerCase();
  const stem = dot < 0 ? base : base.slice(0, dot);
  const reserved = /^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:[. ]|$)/i.test(stem);
  const shortened = Array.from(`${reserved ? "_" : ""}${stem}`).slice(0, 55).join("").replace(/[. ]+$/, "");
  return `${shortened || "upload"}${extension}`;
}

function stat(target: string) {
  return lstatSync(target, { throwIfNoEntry: false });
}

function readRecord(directory: string, fileId: string): UploadedFileRecord | null {
  const folder = path.join(directory, fileId);
  if (!stat(folder)?.isDirectory() || !stat(path.join(folder, META))?.isFile()) return null;
  try {
    const record = JSON.parse(readFileSync(path.join(folder, META), "utf8")) as UploadedFileRecord;
    if (!record || record.fileId !== fileId || typeof record.name !== "string" || !isClientId(record.clientId) ||
      clientDirectory(record.clientId) !== directory || !Number.isFinite(record.createdAt) ||
      typeof record.storedName !== "string" || record.storedName !== safeFilename(record.storedName) || record.storedName === META ||
      !record.mimeType || record.mimeType !== uploadedFileMimeType(record.storedName)) return null;
    const file = stat(path.join(folder, record.storedName));
    return file?.isFile() && file.size === record.sizeBytes ? record : null;
  } catch (error) {
    if (error instanceof SyntaxError || (error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

function removeFileDirectory(directory: string, fileId: string) {
  // Callers supply a validated client directory and a UUID produced by this repository.
  rmSync(path.join(directory, fileId), { recursive: true, force: true });
}

function removeUploadedFile(record: UploadedFileRecord) {
  removeFileDirectory(clientDirectory(record.clientId), record.fileId);
  try {
    const workspace = clientWorkspacePath(record.clientId);
    const uploads = path.join(workspace, "uploads");
    if ([workspaceRoot(), workspace, uploads].every((folder) => stat(folder)?.isDirectory())) {
      removeFileDirectory(uploads, record.fileId);
    }
  } catch { /* The original deletion succeeds even if a staged copy cannot be removed. */ }
}

export function listUploadedFiles(clientId: string): UploadedFileRecord[] {
  const directory = clientDirectory(clientId);
  if (!stat(uploadRoot())?.isDirectory() || !stat(directory)?.isDirectory()) return [];
  const now = Date.now();
  const records: UploadedFileRecord[] = [];
  for (const fileId of readdirSync(directory).filter(isUploadedFileId)) {
    const record = readRecord(directory, fileId);
    if (record?.clientId !== clientId) continue;
    if (now - record.createdAt >= FILE_TTL) removeUploadedFile(record);
    else records.push(record);
  }
  return records.sort((a, b) => b.createdAt - a.createdAt);
}

function sweepExpiredFiles() {
  const root = uploadRoot();
  if (!stat(root)?.isDirectory()) return;
  const cutoff = Date.now() - FILE_TTL;
  for (const client of readdirSync(root, { withFileTypes: true })) {
    if (!client.isDirectory()) continue;
    const directory = path.join(root, client.name);
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const folder = path.join(directory, entry.name);
      if (entry.name.startsWith(".pending-")) {
        if (isUploadedFileId(entry.name.slice(9)) && (stat(folder)?.mtimeMs ?? Infinity) < cutoff) removeFileDirectory(directory, entry.name);
      } else if (isUploadedFileId(entry.name)) {
        const record = readRecord(directory, entry.name);
        if (record && record.createdAt <= cutoff) removeUploadedFile(record);
      }
    }
  }
}

const host = globalThis as typeof globalThis & { containerLoaderUploadSweep?: ReturnType<typeof setInterval> };

function hasValidImageSignature(mimeType: string, bytes: Buffer): boolean {
  switch (mimeType) {
    case "image/png":
      return bytes.length >= 8 &&
        bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
        bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
    case "image/jpeg":
      return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    case "image/webp":
      return bytes.length >= 12 && bytes.subarray(0, 4).toString("ascii") === "RIFF" && bytes.subarray(8, 12).toString("ascii") === "WEBP";
    case "image/gif":
      return bytes.length >= 6 && (bytes.subarray(0, 6).toString("ascii") === "GIF87a" || bytes.subarray(0, 6).toString("ascii") === "GIF89a");
    default:
      return true;
  }
}

export function saveUploadedFile(clientId: string, file: { name: string; mimeType: string; bytes: Buffer }): UploadedFileRecord {
  const directory = clientDirectory(clientId);
  const name = file.name.split(/[/\\]/).at(-1)?.trim().toWellFormed() ?? "";
  const mimeType = uploadedFileMimeType(name);
  if (!mimeType || name.length > 255) throw new RequestInputError("不支持的文件格式或文件名", 415);
  if (!file.bytes.length) throw new RequestInputError("文件不能为空");
  if (file.bytes.length > MAX_UPLOAD_BYTES) throw new RequestInputError("单个文件不能超过 25 MiB", 413);
  if (mimeType.startsWith("image/") && !hasValidImageSignature(mimeType, file.bytes)) {
    throw new RequestInputError("图片文件内容无效或已损坏", 422);
  }
  if (!host.containerLoaderUploadSweep) {
    sweepExpiredFiles();
    host.containerLoaderUploadSweep = setInterval(() => {
      try { sweepExpiredFiles(); } catch { /* Retry on the next scheduled sweep. */ }
    }, 60 * 60 * 1000).unref();
  }
  const root = uploadRoot();
  mkdirSync(root, { recursive: true });
  if (!stat(root)?.isDirectory()) throw new Error("上传根目录不可用");
  mkdirSync(directory, { recursive: true });
  if (!stat(directory)?.isDirectory()) throw new Error("上传目录不可用");
  const existing = listUploadedFiles(clientId);
  const fileId = randomUUID();
  const filename = safeFilename(name);
  const storedName = filename === META ? "upload.json" : filename;
  // Derive the response type from the accepted extension, independent of the submitted MIME header.
  const record: UploadedFileRecord = { clientId, fileId, name, storedName, mimeType,
    kind: mimeType.startsWith("image/") ? "image" : "file", createdAt: Math.max(Date.now(), (existing[0]?.createdAt ?? 0) + 1), sizeBytes: file.bytes.length,
    sha256: createHash("sha256").update(file.bytes).digest("hex") };
  const staging = path.join(directory, `.pending-${fileId}`);
  mkdirSync(staging);
  try {
    writeFileSync(path.join(staging, storedName), file.bytes, { flag: "wx" });
    writeFileSync(path.join(staging, META), JSON.stringify(record), { flag: "wx" });
    renameSync(staging, path.join(directory, fileId));
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
  for (const stale of existing.slice(MAX_FILES - 1)) removeUploadedFile(stale);
  return record;
}

export function getUploadedFile(clientId: string, fileId: string): UploadedFileRecord | null {
  const directory = clientDirectory(clientId);
  if (!isUploadedFileId(fileId) || !stat(uploadRoot())?.isDirectory() || !stat(directory)?.isDirectory()) return null;
  const record = readRecord(directory, fileId);
  if (record?.clientId !== clientId) return null;
  if (Date.now() - record.createdAt >= FILE_TTL) {
    removeUploadedFile(record);
    return null;
  }
  return record;
}

export function deleteUploadedFile(clientId: string, fileId: string): boolean {
  const record = getUploadedFile(clientId, fileId);
  if (!record) return false;
  removeUploadedFile(record);
  return true;
}

export function readUploadedFileBytes(record: UploadedFileRecord): Buffer {
  const current = getUploadedFile(record.clientId, record.fileId);
  if (!current) throw new RequestInputError("附件不存在或已过期", 404);
  return readFileSync(path.join(clientDirectory(current.clientId), current.fileId, current.storedName));
}

async function extractPdfText(bytes: Buffer) {
  const pdf = await import("pdfjs-dist/legacy/build/pdf.js");
  const require = createRequire(import.meta.url);
  const pdfRoot = path.dirname(require.resolve(/* turbopackIgnore: true */ "pdfjs-dist/package.json"));
  const task = pdf.getDocument({ data: Uint8Array.from(bytes), isEvalSupported: false, stopAtErrors: true,
    cMapUrl: path.join(pdfRoot, "cmaps") + path.sep, cMapPacked: true,
    standardFontDataUrl: path.join(pdfRoot, "standard_fonts") + path.sep,
  });
  try {
    const document = await task.promise;
    const pages: string[] = [];
    for (let index = 1; index <= Math.min(document.numPages, 20); index++) {
      const page = await document.getPage(index);
      const { items } = await page.getTextContent();
      let previousY: number | undefined;
      let text = "";
      for (const item of items) {
        if (!("str" in item)) continue;
        const y = item.transform[5];
        if (previousY !== undefined && Math.abs(y - previousY) > 2) text += "\n";
        text += item.str;
        if (item.hasEOL) text += "\n";
        previousY = item.hasEOL ? undefined : y;
      }
      pages.push(text.trim());
      page.cleanup();
    }
    const text = pages.filter(Boolean).join("\n\n");
    return { text, isScannedPdf: !text, truncated: document.numPages > 20 };
  } finally {
    await task.destroy();
  }
}

interface ExtractedContent {
  text: string;
  workbook?: XLSX.WorkBook;
  isScannedPdf?: boolean;
  truncated?: boolean;
}

export async function extractUploadedFileContent(record: UploadedFileRecord, includeSpreadsheetText = true): Promise<ExtractedContent> {
  const bytes = readUploadedFileBytes(record);
  try {
    switch (path.extname(record.storedName).toLowerCase()) {
      case ".xlsx":
      case ".xls": {
        const workbook = XLSX.read(bytes, { type: "buffer", raw: true, dense: true, nodim: true });
        const sheets = includeSpreadsheetText ? workbook.SheetNames.flatMap((name) => {
          const sheet = workbook.Sheets[name];
          const csv = sheet && XLSX.utils.sheet_to_csv(sheet, { blankrows: false }).trim();
          return csv ? [{ name, csv }] : [];
        }) : [];
        const text = sheets.length === 1 ? sheets[0].csv : sheets.map(({ name, csv }) => `[Sheet: ${name}]\n${csv}`).join("\n\n");
        return { text, workbook };
      }
      case ".pdf": return await extractPdfText(bytes);
      case ".docx": return { text: extractDocxText(bytes) };
      case ".pptx": return { text: "" };
      default: return { text: record.kind === "image" ? "" : new TextDecoder().decode(bytes) };
    }
  } catch {
    throw new RequestInputError(`无法解析附件 ${record.name}，请检查文件格式及内容`, 422);
  }
}
