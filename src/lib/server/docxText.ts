import "server-only";

import { inflateRawSync } from "node:zlib";

const MAX_XML_BYTES = 32 * 1024 * 1024;
const ENTRY = "word/document.xml";

function documentXml(zip: Buffer): string {
  // The end record can be followed by a ZIP comment of at most 65535 bytes.
  const minimum = Math.max(0, zip.length - 22 - 65535);
  let end = zip.length - 22;
  for (; end >= minimum; end--) {
    if (zip.readUInt32LE(end) === 0x06054b50 && end + 22 + zip.readUInt16LE(end + 20) === zip.length) break;
  }
  if (end < minimum || zip.readUInt32LE(end + 4) !== 0 || zip.readUInt16LE(end + 8) !== zip.readUInt16LE(end + 10)) {
    throw new Error("Invalid DOCX directory");
  }
  const entries = zip.readUInt16LE(end + 10);
  const directory = zip.readUInt32LE(end + 16);
  const boundary = directory + zip.readUInt32LE(end + 12);
  if (boundary > end) throw new Error("Invalid DOCX directory size");

  let cursor = directory;
  for (let index = 0; index < entries; index++) {
    if (cursor + 46 > boundary || zip.readUInt32LE(cursor) !== 0x02014b50) throw new Error("Invalid DOCX entry");
    const nameEnd = cursor + 46 + zip.readUInt16LE(cursor + 28);
    const next = nameEnd + zip.readUInt16LE(cursor + 30) + zip.readUInt16LE(cursor + 32);
    if (next > boundary) throw new Error("Invalid DOCX entry length");
    if (zip.toString("utf8", cursor + 46, nameEnd) === ENTRY) {
      const flags = zip.readUInt16LE(cursor + 8);
      const method = zip.readUInt16LE(cursor + 10);
      const compressedSize = zip.readUInt32LE(cursor + 20);
      const size = zip.readUInt32LE(cursor + 24);
      const local = zip.readUInt32LE(cursor + 42);
      if (flags & 1 || size > MAX_XML_BYTES || (method !== 0 && method !== 8) ||
        local + 30 > directory || zip.readUInt32LE(local) !== 0x04034b50 || zip.readUInt16LE(local + 8) !== method) {
        throw new Error("Unsupported DOCX document entry");
      }
      const localNameEnd = local + 30 + zip.readUInt16LE(local + 26);
      const start = localNameEnd + zip.readUInt16LE(local + 28);
      if (start + compressedSize > directory || zip.toString("utf8", local + 30, localNameEnd) !== ENTRY) {
        throw new Error("Invalid DOCX document bounds");
      }
      const compressed = zip.subarray(start, start + compressedSize);
      const xml = method === 0 ? compressed : inflateRawSync(compressed, { maxOutputLength: MAX_XML_BYTES });
      if (xml.length !== size) throw new Error("Invalid DOCX document size");
      return xml.toString("utf8");
    }
    cursor = next;
  }
  throw new Error("Missing DOCX document.xml");
}

const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decodeText(text: string) {
  return text.replace(/&(amp|lt|gt|quot|apos|#x[0-9a-f]+|#\d+);/gi, (entity, code: string) => {
    if (!code.startsWith("#")) return entities[code] ?? entity;
    const value = code[1] === "x" ? Number.parseInt(code.slice(2), 16) : Number(code.slice(1));
    return value >= 0 && value <= 0x10ffff ? String.fromCodePoint(value) : entity;
  });
}

export function extractDocxText(zip: Buffer): string {
  // Word paragraphs are text lines. Keep table columns so the cargo parser can recognize headers.
  const tokens = /<w:t(?:\s[^>]*)?>([^<]*)<\/w:t\s*>|<w:(tab|br|cr)\b[^>]*\/>|<(\/?)(?:w:)(tbl|tr|tc|p)\b[^>]*>/g;
  const output: string[] = [];
  let paragraph = "";
  let cell: string[] | undefined;
  let row: string[] | undefined;
  for (const [, text, separator, closing, element] of documentXml(zip).matchAll(tokens)) {
    if (text !== undefined) paragraph += decodeText(text);
    else if (separator) paragraph += cell ? " " : separator === "tab" ? "\t" : "\n";
    else if (element === "tr" && !closing) row = [];
    else if (element === "tc" && !closing) cell = [];
    else if (element === "p" && closing) {
      if (paragraph.trim()) (cell ?? output).push(paragraph.trim());
      paragraph = "";
    } else if (element === "tc" && closing) {
      row?.push(cell?.join(" ").replaceAll("|", "\\|") ?? "");
      cell = undefined;
    } else if (element === "tr" && closing && row) {
      if (row.some(Boolean)) output.push(`| ${row.join(" | ")} |`);
      row = undefined;
    }
  }
  return output.join("\n");
}
