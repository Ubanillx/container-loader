import { ArrowUp, CircleAlert, Cpu, FileText, Gauge, ImagePlus, LoaderCircle, Paperclip, Square, X } from "lucide-react";
import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { Button } from "@/components/ui/Button";
import { SelectField } from "@/components/ui/SelectField";
import { DOCUMENT_ACCEPT, IMAGE_ACCEPT, isCodexImage, type CodexAttachment } from "@/lib/ai/attachment";
import { useT } from "@/lib/i18n/useT";

export type ChatAttachment = CodexAttachment & { bytes: number };
export type AttachmentPreview = Pick<ChatAttachment, "name" | "bytes" | "kind"> & { dataUrl?: string };
export const efforts = ["low", "medium", "high"] as const;
export type Effort = typeof efforts[number];

function resizeTextarea(input: HTMLTextAreaElement) {
  input.style.height = "auto";
  input.style.height = `${input.scrollHeight}px`;
}

export function CodexAttachmentPreview({ file, remove }: { file: AttachmentPreview; remove?: () => void }) {
  const { t, lang } = useT();
  const kb = Math.max(1, Math.round(file.bytes / 1024)).toLocaleString(lang);
  return <div className="codex-attachment" data-kind={file.kind}>
    {file.kind === "image" && file.dataUrl ? (
      // eslint-disable-next-line @next/next/no-img-element -- A local compressed data URL needs no optimization.
      <img src={file.dataUrl} alt={file.name} width={48} height={48} />
    ) : <>
      <FileText size={16} aria-hidden="true" />
      <span className="codex-attachment-label"><strong title={file.name}>{file.name}</strong><small>{kb} KB</small></span>
    </>}
    {remove && <Button variant="ghost" size="xs" className="codex-attachment-remove" aria-label={t("lab.attachment.removeNamed", { name: file.name })}
      title={t("lab.attachment.remove")} onClick={remove}><X size={12} aria-hidden="true" /></Button>}
  </div>;
}

type Props = {
  textarea: RefObject<HTMLTextAreaElement | null>;
  prompt: string;
  setPrompt: (value: string) => void;
  attachments: ChatAttachment[];
  addFiles: (files: File[]) => void;
  removeFile: (index: number) => void;
  reading: boolean;
  error: string;
  busy: boolean;
  stopping: boolean;
  resetting: boolean;
  model: string;
  models: Array<{ value: string; label: string }>;
  setModel: (value: string) => void;
  effort: Effort;
  setEffort: (value: Effort) => void;
  submit: () => void;
  stop: () => void;
};

export function CodexComposer({ textarea, prompt, setPrompt, attachments, addFiles, removeFile, reading, error,
  busy, stopping, resetting, model, models, setModel, effort, setEffort, submit, stop }: Props) {
  const { t } = useT();
  const documents = useRef<HTMLInputElement>(null);
  const images = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const disabled = busy || resetting || reading;
  useLayoutEffect(() => {
    const input = textarea.current;
    if (!input || CSS.supports("field-sizing", "content")) return;
    let width = -1;
    const observer = new ResizeObserver(([entry]) => {
      const nextWidth = entry.contentRect.width;
      if (!nextWidth || nextWidth === width) return;
      width = nextWidth;
      resizeTextarea(input);
    });
    if (input.getClientRects().length) resizeTextarea(input);
    if (input.parentElement) observer.observe(input.parentElement, { box: "content-box" });
    return () => observer.disconnect();
  }, [textarea, prompt]);

  function readSelection(input: HTMLInputElement) {
    const files = Array.from(input.files ?? []);
    input.value = "";
    if (files.length) addFiles(files);
  }

  return <div className="codex-compose">
    {error && <p className="codex-error" role="alert"><CircleAlert size={15} aria-hidden="true" />{error}</p>}
    {reading && <p className="codex-pending" role="status"><LoaderCircle size={14} aria-hidden="true" />{t("lab.attachment.reading")}</p>}
    <div className="codex-composer" data-dragging={dragging || undefined}>
      {attachments.length > 0 && <div className="codex-attachments">
        {attachments.map((file, index) => <CodexAttachmentPreview key={index} file={file}
          remove={disabled ? undefined : () => removeFile(index)} />)}
      </div>}
      {attachments.some((file) => file.truncated) && <p className="codex-muted" role="status">{t("lab.attachment.truncated")}</p>}
      <textarea ref={textarea} className="codex-input nice-scroll" rows={2} value={prompt} aria-label={t("lab.inputLabel")}
        placeholder={t("lab.input")} maxLength={30_000} onChange={(event) => setPrompt(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
            event.preventDefault();
            if (!disabled) submit();
          }
        }}
        onPaste={(event) => {
          const files = Array.from(event.clipboardData.files).filter(isCodexImage);
          if (!files.length || disabled) return;
          event.preventDefault();
          addFiles(files);
        }}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = disabled ? "none" : "copy";
          setDragging(!disabled);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          if (!event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          setDragging(false);
          if (!disabled) addFiles(Array.from(event.dataTransfer.files));
        }} />
      <div className="codex-composer-settings">
        <SelectField className="codex-setting" variant="compact" menuClassName="codex-select-menu" side="top"
          icon={<Cpu size={14} aria-hidden="true" />} ariaLabel={t("lab.model")} placeholder={t("lab.model")}
          value={model} options={models} onValueChange={setModel} disabled={busy || resetting || !models.length} />
        <SelectField className="codex-setting" variant="compact" menuClassName="codex-select-menu" side="top"
          icon={<Gauge size={14} aria-hidden="true" />} ariaLabel={t("lab.effort")} value={effort}
          options={efforts.map((value) => ({ value, label: t(`lab.effort.${value}`) }))}
          onValueChange={(value) => setEffort(value as Effort)} disabled={busy || resetting} />
      </div>
      <div className="codex-composer-actions">
        <input ref={documents} type="file" accept={DOCUMENT_ACCEPT} hidden onChange={(event) => readSelection(event.currentTarget)} />
        <input ref={images} type="file" accept={IMAGE_ACCEPT} multiple hidden onChange={(event) => readSelection(event.currentTarget)} />
        <Button variant="ghost" size="xs" className="codex-composer-action" aria-label={t("lab.attachment.add")} title={t("lab.attachment.add")}
          disabled={disabled} onClick={() => documents.current?.click()}><Paperclip size={17} aria-hidden="true" /></Button>
        <Button variant="ghost" size="xs" className="codex-composer-action" aria-label={t("lab.attachment.addImage")} title={t("lab.attachment.addImage")}
          disabled={disabled} onClick={() => images.current?.click()}><ImagePlus size={17} aria-hidden="true" /></Button>
        {busy ? <Button variant="danger" size="xs" className="codex-composer-action codex-stop"
          aria-label={t(stopping ? "lab.stopping" : "lab.stop")} title={t(stopping ? "lab.stopping" : "lab.stop")}
          onClick={stop} disabled={stopping}><Square size={13} aria-hidden="true" /></Button>
          : <Button variant="primary" size="xs" className="codex-composer-action codex-send" aria-label={t("lab.send")} title={t("lab.send")}
            onClick={submit} disabled={disabled || (!prompt.trim() && !attachments.length)}><ArrowUp size={18} aria-hidden="true" /></Button>}
      </div>
    </div>
  </div>;
}
