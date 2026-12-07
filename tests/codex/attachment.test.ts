import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { readCodexAttachment } from "@/lib/ai/attachment";
import { parseCodexChat } from "@/lib/codex/request";

describe("Codex attachments", () => {
  it("passes the bounded attachment separately from the user's prompt to the chat API", () => {
    const prompt = "p".repeat(30_000);
    const attachment = { name: "cargo.csv", content: "x".repeat(24_000) };
    const input = parseCodexChat({ clientId: "attachment-test", prompt, attachment });
    expect(input.prompt).toBe(`${prompt}\n\n[Document attachment: "cargo.csv"]\n${attachment.content}\n[End document attachment]`);
    expect(() => parseCodexChat({ clientId: "attachment-test", prompt, attachment: { ...attachment, content: attachment.content + "x" } })).toThrow("附件文件名或文本长度无效");
  });

  it("reads all non-empty workbook sheets as CSV and supports uppercase, json, and tsv files", async () => {
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["Name", "L", "W", "H"], ["Box, white", 620, 410, 330]]), "Cargo");
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["Second sheet"]]), "Other");
    const bytes = XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    const attachment = await readCodexAttachment(new File([bytes], "Cargo.XLSX"));
    expect(attachment).toEqual({
      name: "Cargo.XLSX",
      kind: "text",
      content: '[Sheet: Cargo]\nName,L,W,H\n"Box, white",620,410,330\n\n[Sheet: Other]\nSecond sheet',
      truncated: false,
    });
    const jsonAttachment = await readCodexAttachment(new File(['[{"name":"A","l":100,"w":100,"h":100}]'], "cargo.json"));
    expect(jsonAttachment).toMatchObject({ name: "cargo.json", kind: "text", truncated: false });
    const tsvAttachment = await readCodexAttachment(new File(["Name\tL\tW\tH\nBox\t500\t400\t300"], "cargo.tsv"));
    expect(tsvAttachment).toMatchObject({ name: "cargo.tsv", kind: "text", truncated: false });
  });

  it("keeps complete text rows within the cap and rejects unreadable selections", async () => {
    const row = "A".repeat(1000);
    const attachment = await readCodexAttachment(new File([`${row}\n`.repeat(30)], "cargo.txt"));
    expect(attachment).toMatchObject({ kind: "text", content: Array(23).fill(row).join("\n"), truncated: true });
    await expect(readCodexAttachment(new File(["   "], "blank.txt"))).rejects.toMatchObject({ reason: "empty" });
    await expect(readCodexAttachment(new File(["x"], "cargo.zip"))).rejects.toMatchObject({ reason: "unsupported" });
  });

  it("accepts image data URLs on the normal Codex chat route", () => {
    const input = parseCodexChat({ clientId: "attachment-image", prompt: "Import the attached list", images: ["data:image/png;base64,AA=="] });
    expect(input.images).toEqual(["data:image/png;base64,AA=="]);
  });
});
