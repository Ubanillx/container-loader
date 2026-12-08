import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { jsPDF } from "jspdf";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";
import { POST } from "@/app/api/codex/files/route";
import { DELETE, GET } from "@/app/api/codex/files/[fileId]/route";
import { uploadCodexFile } from "@/lib/ai/client";
import { deleteUploadedFile, ensureClientWorkspace, extractUploadedFileContent, getUploadedFile, listUploadedFiles, saveUploadedFile, stageUploadedFileInWorkspace } from "@/lib/server/uploadedFiles";

const directory = mkdtempSync(path.join(tmpdir(), "container-loader-upload-"));
const endpoint = "http://127.0.0.1:33771/api/codex/files";

beforeAll(() => {
  vi.stubEnv("UPLOAD_DIR", directory);
  vi.stubEnv("CODEX_WORKSPACE_ROOT", path.join(directory, "workspaces"));
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
afterAll(() => {
  vi.unstubAllEnvs();
  rmSync(directory, { recursive: true, force: true });
});

function save(clientId: string, name: string, bytes: Buffer) {
  return saveUploadedFile(clientId, { name, bytes, mimeType: "application/octet-stream" });
}

function uploadRequest(clientId: string, file: File, headers?: HeadersInit) {
  const form = new FormData();
  form.set("clientId", clientId);
  form.set("file", file);
  return new NextRequest(endpoint, { method: "POST", body: form, headers });
}

function fileRequest(clientId: string, fileId: string, method = "GET") {
  return new NextRequest(`${endpoint}/${fileId}?clientId=${encodeURIComponent(clientId)}`, { method });
}

it("uploads original binary bytes from the client and exposes same-workspace, no-sniff downloads", async () => {
  const clientId = "binary-upload";
  const original = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 255, 128, 9);
  const file = new File([original], "货物 图片.png", { type: "image/png" });
  const fetch = vi.fn<typeof globalThis.fetch>(async (_url, init) => {
    expect(init?.headers).toBeUndefined();
    expect(init?.body).toBeInstanceOf(FormData);
    const response = await POST(new NextRequest(new Request(endpoint, init)));
    expect(response.status).toBe(201);
    return response;
  });
  vi.stubGlobal("fetch", fetch);
  const uploaded = await uploadCodexFile(clientId, file);
  expect(uploaded).toEqual({ fileId: expect.any(String), name: file.name, kind: "image", mimeType: "image/png",
    sizeBytes: original.length, sha256: createHash("sha256").update(original).digest("hex") });
  const folder = path.join(directory, clientId, uploaded.fileId);
  expect(readFileSync(path.join(folder, file.name))).toEqual(Buffer.from(original));
  expect(JSON.parse(readFileSync(path.join(folder, "meta.json"), "utf8"))).toMatchObject(uploaded);
  vi.resetModules();
  const repository = await import("@/lib/server/uploadedFiles");
  expect(repository.getUploadedFile(clientId, uploaded.fileId)).toMatchObject(uploaded);
  const ctx = { params: Promise.resolve({ fileId: uploaded.fileId }) };
  const response = await GET(fileRequest(clientId, uploaded.fileId), ctx);
  expect(response.status).toBe(200);
  expect(response.headers.get("Content-Disposition")).toContain("attachment; filename*=UTF-8''");
  expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(original);
  expect((await GET(fileRequest("other-workspace", uploaded.fileId), ctx)).status).toBe(404);
  expect((await GET(fileRequest(clientId.toUpperCase(), uploaded.fileId), ctx)).status).toBe(404);
  expect((await DELETE(fileRequest("other-workspace", uploaded.fileId, "DELETE"), ctx)).status).toBe(404);
  expect((await DELETE(fileRequest(clientId, uploaded.fileId, "DELETE"), ctx)).status).toBe(204);
  expect(existsSync(folder)).toBe(false);
});

it("validates type, request size and origin and rejects escaping IDs", async () => {
  expect((await POST(uploadRequest("../client", new File(["text"], "cargo.txt")))).status).toBe(400);
  expect((await POST(uploadRequest("client", new File(["text"], "cargo.exe")))).status).toBe(415);
  expect((await POST(uploadRequest("client", new File(["not-a-png"], "corrupt.png", { type: "image/png" })))).status).toBe(422);
  expect((await POST(uploadRequest("client", new File(["not-a-jpeg"], "corrupt.jpg", { type: "image/jpeg" })))).status).toBe(422);
  expect((await POST(uploadRequest("client", new File(["not-a-webp"], "corrupt.webp", { type: "image/webp" })))).status).toBe(422);
  expect((await POST(uploadRequest("client", new File([], "cargo.txt")))).status).toBe(400);
  expect((await POST(uploadRequest("client", new File(["text"], "cargo.txt"), { "Content-Length": String(26 * 1024 * 1024) }))).status).toBe(413);
  expect((await POST(uploadRequest("client", new File(["text"], "cargo.txt"), { Origin: "https://elsewhere.example" }))).status).toBe(403);
  expect(getUploadedFile("client", "../outside")).toBeNull();
  expect(() => getUploadedFile("../client", randomUUID())).toThrow("clientId 无效");
  expect(() => save("client", "big.txt", Buffer.alloc(25 * 1024 * 1024 + 1))).toThrow("25 MiB");
});

it("keeps the latest 50 uploads and removes expired files from disk", () => {
  const clientId = "retention";
  const clock = Date.now();
  const now = vi.spyOn(Date, "now").mockReturnValue(clock);
  const first = save(clientId, "0.txt", Buffer.from("cargo"));
  const evicted = stageUploadedFileInWorkspace(first);
  const files = [first, ...Array.from({ length: 50 }, (_, index) => save(clientId, `${index + 1}.txt`, Buffer.from("cargo")))];
  const expired = stageUploadedFileInWorkspace(files[50]);
  expect(listUploadedFiles(clientId).map(({ fileId }) => fileId)).toEqual(files.slice(1).reverse().map(({ fileId }) => fileId));
  expect(existsSync(path.join(directory, clientId, files[0].fileId))).toBe(false);
  expect(existsSync(path.dirname(evicted.absolutePath))).toBe(false);
  now.mockReturnValue(clock + 25 * 60 * 60 * 1000);
  expect(listUploadedFiles(clientId)).toEqual([]);
  expect(existsSync(path.join(directory, clientId, files[50].fileId))).toBe(false);
  expect(existsSync(path.dirname(expired.absolutePath))).toBe(false);
  expect(deleteUploadedFile(clientId, files[50].fileId)).toBe(false);
});

it("stages original bytes in private, case-distinct workspaces and removes copies on deletion", () => {
  const clientId = "Client-One";
  const workspace = ensureClientWorkspace(clientId);
  const other = ensureClientWorkspace(clientId.toLowerCase());
  expect(workspace.toLowerCase()).not.toBe(other.toLowerCase());
  expect(() => ensureClientWorkspace("../outside")).toThrow("clientId 无效");
  if (process.platform !== "win32") {
    for (const folder of [workspace, path.join(workspace, "uploads"), path.join(workspace, "artifacts")]) {
      expect(statSync(folder).mode & 0o777).toBe(0o700);
    }
  }
  const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const file = save(clientId, "cargo [] 图.png", bytes);
  const staged = stageUploadedFileInWorkspace(file);
  expect(staged.relativePath).toBe(`uploads/${file.fileId}/cargo [] 图.png`);
  expect(readFileSync(staged.absolutePath)).toEqual(bytes);
  const initial = statSync(staged.absolutePath).mtimeMs;
  expect(stageUploadedFileInWorkspace(file)).toEqual(staged);
  expect(statSync(staged.absolutePath).mtimeMs).toBe(initial);
  expect(() => stageUploadedFileInWorkspace({ ...file, clientId: clientId.toLowerCase() })).toThrow("附件不存在");
  expect(existsSync(path.join(other, staged.relativePath))).toBe(false);
  writeFileSync(staged.absolutePath, "incomplete copy");
  expect(readFileSync(stageUploadedFileInWorkspace(file).absolutePath)).toEqual(bytes);
  expect(deleteUploadedFile(clientId, file.fileId)).toBe(true);
  expect(existsSync(path.dirname(staged.absolutePath))).toBe(false);
});

it.each(["xlsx", "xls"] as const)("extracts every nonempty sheet from a binary %s", async (format) => {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([["Alpha", 120]]), "First");
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([]), "Blank");
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([["Beta", 210]]), "Second");
  const bytes = XLSX.write(workbook, { type: "buffer", bookType: format === "xls" ? "biff8" : format }) as Buffer;
  const file = save("formats", `cargo.${format}`, bytes);
  const content = await extractUploadedFileContent(file);
  expect(content.text).toBe("[Sheet: First]\nAlpha,120\n\n[Sheet: Second]\nBeta,210");
  expect(content.workbook?.SheetNames).toEqual(["First", "Blank", "Second"]);
});

it("extracts Word ZIP paragraphs, entities and table columns", async () => {
  const zip = XLSX.CFB.utils.cfb_new();
  const row = (cells: string[]) => `<w:tr>${cells.map((cell) => `<w:tc><w:p><w:r><w:t>${cell}</w:t></w:r></w:p></w:tc>`).join("")}</w:tr>`;
  const xml = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
    <w:p><w:r><w:t>货物 &amp; &#x42;</w:t></w:r><w:r><w:t>oxes</w:t></w:r></w:p>
    <w:tbl>${row(["Name", "L", "W", "H"])}${row(["Crate", "300", "200", "180"])}</w:tbl></w:body></w:document>`;
  XLSX.CFB.utils.cfb_add(zip, "word/document.xml", Buffer.from(xml));
  const bytes = XLSX.CFB.write(zip, { fileType: "zip", type: "buffer", compression: true }) as Buffer;
  expect(await extractUploadedFileContent(save("formats", "cargo.docx", bytes))).toEqual({
    text: "货物 & Boxes\n| Name | L | W | H |\n| Crate | 300 | 200 | 180 |",
  });
});

it("extracts PDF text from disk and flags PDFs with no embedded text", async () => {
  const document = new jsPDF();
  document.text("Crate 600 x 400 x 300 mm", 10, 10);
  for (let page = 2; page <= 21; page++) document.addPage().text(`Page ${page} of the packing list`, 10, 10);
  const content = await extractUploadedFileContent(save("formats", "cargo.pdf", Buffer.from(document.output("arraybuffer"))));
  expect(content).toMatchObject({ isScannedPdf: false, truncated: true });
  expect(content.text).toContain("Crate 600 x 400 x 300 mm");
  expect(content.text).toContain("Page 20 of the packing list");
  expect(content.text).not.toContain("Page 21");

  const scan = new jsPDF().rect(10, 10, 20, 20, "F");
  const response = await POST(uploadRequest("formats", new File([scan.output("arraybuffer")], "scan.pdf")));
  expect(response.status).toBe(201);
  expect(await response.json()).toMatchObject({ kind: "file", scannedPdf: true });
});

it("decodes UTF-8 text without its BOM", async () => {
  expect(await extractUploadedFileContent(save("formats", "cargo.txt", Buffer.from("\uFEFF货物\n")))).toEqual({ text: "货物\n" });
});
