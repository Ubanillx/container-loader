import type { CodexHistoryAttachment, CodexHistoryTurn, CodexThreadSummary, CodexToolStep } from "./types";

const LEGACY_UPLOADED_DOCUMENT_HINT = "可用 import_cargo_document({ clientId, fileId }) 导入原始文件，或调用 read_uploaded_file({ clientId, fileId, offset, limit }) 分段读取提取出的全文。";
export const UPLOADED_DOCUMENT_HINT = '先用 import_cargo_document({ clientId, fileId, dryRun: true }) 预览原始文件，核对后显式指定 mode: "replace" 或 "append" 再导入。可用 read_uploaded_file({ clientId, fileId, offset, limit }) 分段读取全文。';
export const SCANNED_DOCUMENT_HINT = "视觉输入先列出独立图片，再按单据顺序列出扫描 PDF 页图。";
export const STAGED_IMAGE_PATHS_PREFIX = "[Staged image paths in input order: ";

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function timestamp(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;
}

export function parsePromptAndAttachments(rawText: string, rawImages: string[] = []) {
  const attachments: CodexHistoryAttachment[] = [];
  const quoted = '"(?:[^"\\\\]|\\\\.)*"';
  const metadata = new RegExp(`^fileId=(${quoted}), name=(${quoted})(?:, size=(\\d+))?`);
  function addDocument(header: string) {
    const match = metadata.exec(header);
    if (!match) return;
    try {
      attachments.push({ kind: "file", fileId: JSON.parse(match[1]), name: JSON.parse(match[2]),
        ...(match[3] ? { sizeBytes: Number(match[3]) } : {}) });
    } catch { /* An incomplete JSON escape in a preview cannot provide an attachment name. */ }
  }
  let prompt = rawText.replace(/\[Uploaded document: ([^\r\n]*)\]\r?\n[\s\S]*?(?:\[End uploaded document\]|$)/g, (_block, header: string) => {
    addDocument(header);
    return "";
  });
  // Older workbench messages embedded document text directly in the prompt.
  prompt = prompt.replace(/\[Document attachment: ("(?:[^"\\]|\\.)*")\]\r?\n[\s\S]*?(?:\[End document attachment\]|$)/g, (_block, name: string) => {
    try { attachments.push({ kind: "file", name: JSON.parse(name) }); } catch { /* Ignore malformed legacy metadata. */ }
    return "";
  });
  const imagePathsStart = prompt.lastIndexOf(`\n\n${STAGED_IMAGE_PATHS_PREFIX}`);
  if (imagePathsStart >= 0) prompt = prompt.slice(0, imagePathsStart);
  prompt = prompt.trim();
  if (rawText.includes("[Uploaded document:")) {
    for (const hint of [SCANNED_DOCUMENT_HINT, UPLOADED_DOCUMENT_HINT, LEGACY_UPLOADED_DOCUMENT_HINT]) {
      if (prompt.endsWith(hint)) prompt = prompt.slice(0, -hint.length).trimEnd();
    }
  }
  // Previews can end in the middle of an injected document header.
  prompt = prompt.replace(/\[Uploaded document: ([\s\S]*)$/, (_block, header: string) => { addDocument(header); return ""; });
  prompt = prompt.replace(/\[Document attachment:[\s\S]*$/, "").trim();
  rawImages.forEach((url, index) => {
    attachments.push({ kind: "image", name: `image-${index + 1}`, url });
  });
  return { prompt, attachments };
}

export function cleanThreadPreview(raw: string): string {
  const { prompt, attachments } = parsePromptAndAttachments(raw);
  return (prompt || attachments.map(({ name }) => name).join(" · ")).replace(/\s+/g, " ").trim();
}

export function mapThreadSummary(raw: unknown): CodexThreadSummary | null {
  if (!record(raw) || raw.originator !== "container_loader" || typeof raw.id !== "string" || !raw.id.trim()) return null;
  return {
    id: raw.id,
    name: typeof raw.name === "string" ? raw.name.trim() || null : null,
    preview: cleanThreadPreview(typeof raw.preview === "string" ? raw.preview : ""),
    model: typeof raw.model === "string" ? raw.model : null,
    reasoningEffort: typeof raw.reasoningEffort === "string" ? raw.reasoningEffort : null,
    createdAt: timestamp(raw.createdAt),
    updatedAt: timestamp(raw.updatedAt),
  };
}

export function parseThreadTurns(rawTurns: unknown[], mapToolStep: (item: Record<string, unknown>) => CodexToolStep): CodexHistoryTurn[] {
  const turns: CodexHistoryTurn[] = [];
  for (const raw of rawTurns) {
    if (!record(raw) || typeof raw.id !== "string") continue;
    const turn: CodexHistoryTurn = {
      id: raw.id, prompt: "", attachments: [], items: [], startedAt: timestamp(raw.startedAt),
      status: raw.status === "failed" || raw.status === "interrupted" || raw.status === "inProgress" ? raw.status : "completed",
    };
    for (const item of Array.isArray(raw.items) ? raw.items : []) {
      if (!record(item)) continue;
      if (item.type === "userMessage") {
        const content = Array.isArray(item.content) ? item.content.filter(record) : [];
        const text = content.filter((part) => part.type === "text" && typeof part.text === "string").map((part) => part.text).join("\n");
        const images = content.filter((part) => part.type === "image" && typeof part.url === "string").map((part) => part.url as string);
        const parsed = parsePromptAndAttachments(text, images);
        turn.prompt = [turn.prompt, parsed.prompt].filter(Boolean).join("\n");
        turn.attachments.push(...parsed.attachments);
      } else if (item.type === "commandExecution" || (item.type === "mcpToolCall" && item.server === "container_loader")) {
        const step = mapToolStep(item);
        turn.items.push({ kind: "tool", id: step.id, step });
      } else if (item.type === "agentMessage" && typeof item.id === "string" && typeof item.text === "string") {
        turn.items.push({ kind: "reply", id: item.id, text: item.text });
      }
    }
    if (turn.status === "failed" && record(raw.error) && typeof raw.error.message === "string") turn.failed = raw.error.message;
    turns.push(turn);
  }
  return turns;
}
