"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUpRight, ChevronDown, CircleAlert, History, MessageSquare, PanelRightClose, Plug, SquarePen } from "lucide-react";
import { Dialog, Tabs } from "radix-ui";
import { Button } from "@/components/ui/Button";
import { Splitter } from "@/components/ui/Splitter";
import { compressImageToDataUrl, isCodexImage, renderScannedPdf } from "@/lib/ai/attachment";
import { CodexHttpError, deleteCodexFile, deleteCodexThreads, fetchCodexStatus, fetchCodexThreads, interruptCodexTurn, openCodexThread, resetCodexThread, streamCodexChat, uploadCodexFile, type CodexStatus, type CodexThreadSummary, type CodexToolStep } from "@/lib/ai/client";
import { MAX_DOCUMENTS, MAX_IMAGES, MAX_SCAN_PAGES, MAX_UPLOAD_BYTES, MAX_VISION_BYTES, uploadedFileMimeType } from "@/lib/ai/file-types";
import { modelReasoning } from "@/lib/ai/reasoning";
import { dimToDisplay } from "@/lib/format";
import { dict as labLabels } from "@/lib/i18n/modules/lab";
import { useT } from "@/lib/i18n/useT";
import { clamp } from "@/lib/layoutStore";
import { acceptWorkspaceEvent } from "@/lib/mcp/useMcpWorkbenchSync";
import { buildWorkspaceSnapshot, getClientId } from "@/lib/persistence";
import { useAppStore } from "@/lib/store";
import { validBatchCounts } from "@/lib/packing/slipSheetBatch";
import { cartonNumbers, DEFAULT_SHEET_ANGLE_DEG, validSheetFlaps } from "@/lib/packing/slipSheets";
import { CodexAttachmentPreview, CodexComposer, type AttachmentPreview, type ChatAttachment } from "./CodexComposer";
import { CodexConnection } from "./CodexConnection";
import { CodexIcon } from "./CodexIcon";
import { CodexHistoryView } from "./CodexHistoryView";
import { CodexMessageText, CodexToolRow, CodexWorkingMessage } from "./CodexMessageItem";
import { codexDemoPrompt } from "./codexDemo";

interface ChatTurn {
  id: number;
  prompt: string;
  startedAt: number;
  attachments: AttachmentPreview[];
  items: ({ kind: "reply"; id: string; text: string } | { kind: "tool"; id: string; step: CodexToolStep })[];
  failed?: string;
  interrupted?: boolean;
}

const WIDTH_KEY = "cl-codex-panel-width";
const MODEL_KEY = "cl-codex-model";
const EFFORT_KEY = "cl-codex-effort";
const MIN_WIDTH = 360;
const MAX_WIDTH = 640;
const DEFAULT_WIDTH = 420;

function readPreference(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function savePreference(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* The current choice still applies. */ }
}

function forgetPreference(key: string) {
  try { localStorage.removeItem(key); } catch { /* The current session remains usable. */ }
}

const quickActions = ["calculate", "explain", "optimize", "slipSheet", "demo"] as const;
const quickPrompts = {
  calculate: "读取当前货物和可用柜源。根据体积、限重和柜门条件配柜，保留可用库存和总开柜上限，调用 run_packing 生成 3D 装柜方案。比较各柜装载率和未装载情况。",
  explain: "读取当前工作台的实际装柜结果。按货柜解读装载率、重量、SKU 分布、告警和未装载原因。保留当前货物和配置。",
  optimize: "读取当前装柜方案，分析未装货的结构化原因。在保留货物数据和库存上限的前提下，调整可行的配柜及装柜选项，并调用 run_packing 重新计算。对比原有与新方案，说明仍未装载的货物。",
  demo: codexDemoPrompt,
  slipSheet: "只读查询当前工作台，说明手动选箱和整柜批量添加纸滑托的用法。有有效装柜结果时，按消息里的整柜草稿或默认每层 3 箱、叠 2 层，用 batch_add_slip_sheets 的 dryRun:true 预览本柜，说明可新增张数、覆盖箱数和未成组箱号。给出可直接用的整柜指令和按界面箱号选箱的示例，说明如何设置翻边长度、方向、与箱壁夹角和移除纸滑托。",
};

export function AiLabPanel() {
  const { t, lang } = useT();
  const isMobile = useAppStore((s) => s.isMobile);
  const selection = useAppStore((state) => {
    const draft = state.slipSheetDraft;
    if (!draft || draft.container !== state.result?.containers[state.activeContainer]) return "";
    const batch = draft.mode === "batch" ? draft.batch : undefined;
    if (!batch && !draft.itemIndices.length) return "";
    const flaps = batch ?? draft;
    if ((batch && !validBatchCounts(batch)) || !validSheetFlaps(flaps)) return t("lab.sheetDraftInvalid");
    const container = state.activeContainer + 1;
    const cartons = batch ? t("lab.sheetBatchSelection", { container, perLayer: batch.cartonsPerLayer, layers: batch.layersPerSheet })
      : t("lab.sheetSelection", { container, numbers: cartonNumbers(draft.itemIndices) });
    return [
      cartons,
      batch ? t("sheet.perSheet", { n: batch.cartonsPerLayer * batch.layersPerSheet }) : draft.id ? t("sheet.number", { id: draft.id }) : t("sheet.new"),
      t("sheet.overhang") + " " + dimToDisplay(flaps.overhangMm, state.unit) + " " + state.unit,
      t("sheet.angle") + " " + (flaps.angleDeg ?? DEFAULT_SHEET_ANGLE_DEG) + "°",
      ...flaps.sides.map((side) => t(`sheet.side.${side}`)),
    ].filter(Boolean).join(" · ");
  });
  const [open, setOpen] = useState(false);
  const [view, setView] = useState("chat");
  const [status, setStatus] = useState<CodexStatus | null>(null);
  const [statusFailed, setStatusFailed] = useState(false);
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  const [model, setModel] = useState("");
  const [effortPreference, setEffortPreference] = useState<string | null>(null);
  const [prompt, setPrompt] = useState("");
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [pendingAttachments, setPendingAttachments] = useState<AttachmentPreview[]>([]);
  const [readingAttachment, setReadingAttachment] = useState(false);
  const [attachmentError, setAttachmentError] = useState("");
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [busy, setBusy] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState("");
  const [threads, setThreads] = useState<CodexThreadSummary[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [currentThreadId, setCurrentThreadId] = useState<string>();
  const historyRequest = useRef(0);
  const restoreAttempted = useRef(false);
  const turnCounter = useRef(0);
  const stream = useRef<AbortController | null>(null);
  const stopRequested = useRef(false);
  const resettingRef = useRef(false);
  const readingRef = useRef(false);
  const ids = useRef<{ threadId?: string; turnId?: string }>({});
  const textarea = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const resizeTarget = useRef<HTMLElement>(null);
  const stickToBottom = useRef(true);
  const scrollTop = useRef(0);
  const [showScrollButton, setShowScrollButton] = useState(false);
  const selectedModel = model && (!status?.models.length || status.models.some((entry) => entry.model === model)) ? model : status?.model ?? "";
  const { effort, efforts } = modelReasoning(status, selectedModel, effortPreference);

  const rememberThread = useCallback((threadId?: string) => {
    ids.current = { threadId };
    setCurrentThreadId(threadId);
    const key = `cl-codex-thread:${getClientId()}`;
    if (threadId) savePreference(key, threadId);
    else forgetPreference(key);
  }, []);

  const refreshHistory = useCallback(async (clearError = true) => {
    const request = ++historyRequest.current;
    setHistoryLoading(true);
    try {
      const result = await fetchCodexThreads(getClientId());
      if (request !== historyRequest.current) return;
      setThreads(result);
      if (clearError) setHistoryError("");
    } catch (failure) {
      if (request === historyRequest.current) setHistoryError(failure instanceof Error ? failure.message : "");
    } finally {
      if (request === historyRequest.current) setHistoryLoading(false);
    }
  }, []);

  const resumeThread = useCallback(async (threadId: string, silent = false) => {
    if (stream.current || resettingRef.current || readingRef.current) return;
    resettingRef.current = true;
    setResetting(true);
    try {
      const result = await openCodexThread(getClientId(), threadId, selectedModel || undefined);
      rememberThread(result.thread.id);
      setTurns(result.turns.map((turn) => ({
        id: ++turnCounter.current, prompt: turn.prompt, startedAt: turn.startedAt * 1000,
        attachments: turn.attachments.map((file) => ({ name: file.name, kind: file.kind, bytes: file.sizeBytes, dataUrl: file.url })),
        items: turn.items, failed: turn.failed, interrupted: turn.status === "interrupted",
      })));
      setHistoryError("");
      setError("");
      if (!silent) setView("chat");
      stickToBottom.current = true;
      scrollTop.current = 0;
      requestAnimationFrame(() => {
        if (log.current) log.current.scrollTop = log.current.scrollHeight;
        if (!silent) textarea.current?.focus();
      });
    } catch (failure) {
      if (silent) {
        if (failure instanceof CodexHttpError && (failure.status === 404 || failure.status === 400)) rememberThread();
      } else setHistoryError(failure instanceof Error ? failure.message : t("lab.requestFailed"));
    } finally {
      resettingRef.current = false;
      setResetting(false);
    }
  }, [rememberThread, selectedModel, t]);

  useEffect(() => {
    if (open && status?.connected) void refreshHistory();
  }, [open, view, status?.connected, refreshHistory]);

  useEffect(() => {
    if (!open || !status?.connected || restoreAttempted.current || turns.length || ids.current.threadId) return;
    restoreAttempted.current = true;
    const threadId = readPreference(`cl-codex-thread:${getClientId()}`);
    if (threadId) void resumeThread(threadId, true);
  }, [open, status?.connected, turns.length, resumeThread]);

  useEffect(() => {
    const abort = new AbortController();
    const refresh = () => void fetchCodexStatus(abort.signal).then((value) => {
      if (abort.signal.aborted) return;
      setStatus(value);
      setStatusFailed(false);
    }).catch(() => {
      if (abort.signal.aborted) return;
      setStatus(null);
      setStatusFailed(true);
    });
    refresh();
    const interval = open ? setInterval(refresh, 30_000) : undefined;
    return () => { clearInterval(interval); abort.abort(); };
  }, [open]);

  useEffect(() => () => stream.current?.abort(), []);
  useLayoutEffect(() => {
    if (!open) return;
    resizeTarget.current = document.documentElement;
    resizeTarget.current.style.setProperty("--codex-w", `${width}px`);
  }, [open, width]);

  useLayoutEffect(() => {
    if (open && view === "chat" && stickToBottom.current && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [open, view, turns.length]);

  const observeLog = useCallback((content: HTMLDivElement | null) => {
    const node = content?.parentElement;
    if (!content || !node) return;
    node.scrollTop = stickToBottom.current ? node.scrollHeight : scrollTop.current;
    const update = () => {
      if (!node.clientHeight) return;
      if (stickToBottom.current) node.scrollTop = node.scrollHeight;
      setShowScrollButton(node.scrollHeight - node.scrollTop - node.clientHeight >= 48);
    };
    const observer = new ResizeObserver(update);
    observer.observe(node);
    observer.observe(content);
    return () => observer.disconnect();
  }, []);

  function changeOpen(next: boolean) {
    if (next) {
      const storedWidth = readPreference(WIDTH_KEY);
      const parsedWidth = storedWidth === null ? DEFAULT_WIDTH : Number(storedWidth);
      setWidth(Number.isFinite(parsedWidth) ? clamp(parsedWidth, MIN_WIDTH, MAX_WIDTH) : DEFAULT_WIDTH);
      setModel(readPreference(MODEL_KEY) ?? "");
      setEffortPreference(readPreference(EFFORT_KEY));
    }
    setOpen(next);
  }

  function resize(value: number | null) {
    const next = value ?? DEFAULT_WIDTH;
    setWidth(next);
    resizeTarget.current?.style.setProperty("--codex-w", `${next}px`);
    savePreference(WIDTH_KEY, String(next));
  }

  function updateTurn(id: number, update: (turn: ChatTurn) => ChatTurn) {
    setTurns((current) => current.map((turn) => turn.id === id ? update(turn) : turn));
  }

  async function send(message: string, quickActionLabel?: string) {
    if (stream.current || resettingRef.current || readingRef.current || !message.trim()) return;
    const text = message.trim();
    const withSelection = selection ? text + "\n\n[" + selection + "]" : text;
    if (withSelection.length > 30_000) {
      setError(t("lab.sheetMessageTooLong"));
      return;
    }
    const attached = quickActionLabel ? [] : attachments;
    if (!quickActionLabel) {
      setPrompt("");
      setAttachments([]);
      setAttachmentError("");
    }
    setError("");
    const controller = new AbortController();
    stream.current = controller;
    stopRequested.current = false;
    stickToBottom.current = true;
    const id = ++turnCounter.current;
    const startedAt = Date.now();
    const previews = attached.map((file) => ({
      name: file.name,
      bytes: file.bytes,
      kind: file.kind,
      dataUrl: file.kind === "image" ? file.dataUrl : undefined,
    }));
    setTurns((current) => [...current, { id, prompt: quickActionLabel ?? withSelection, startedAt, attachments: previews, items: [] }]);
    setBusy(true);
    ids.current.turnId = undefined;
    try {
      const images = attached.flatMap((file) => file.scanPages ?? []);
      const imagePreviews = Object.fromEntries(attached.flatMap((file) =>
        file.kind === "image" && file.bytes > MAX_VISION_BYTES && file.dataUrl ? [[file.fileId, file.dataUrl]] : []));
      await streamCodexChat({ clientId: getClientId(), threadId: ids.current.threadId, prompt: withSelection,
        model: selectedModel || undefined, effort, workspace: buildWorkspaceSnapshot(),
        ...(attached.length ? { fileIds: attached.map((file) => file.fileId) } : {}),
        ...(Object.keys(imagePreviews).length ? { imagePreviews } : {}),
        ...(images.length ? { images } : {}),
      }, (event) => {
        switch (event.type) {
          case "meta":
            rememberThread(event.threadId);
            ids.current = { threadId: event.threadId, turnId: event.turnId };
            break;
          case "delta": updateTurn(id, (turn) => {
            const items = [...turn.items];
            const previous = items.findIndex((item) => item.kind === "reply" && item.id === event.itemId);
            const reply = items[previous];
            if (reply?.kind === "reply") items[previous] = { ...reply, text: reply.text + event.delta };
            else items.push({ kind: "reply", id: event.itemId, text: event.delta });
            return { ...turn, items };
          }); break;
          case "tool_started":
          case "tool_completed": updateTurn(id, (turn) => {
            const items = [...turn.items];
            const previous = items.findIndex((item) => item.kind === "tool" && item.id === event.id);
            const tool = items[previous];
            if (tool?.kind === "tool") items[previous] = { ...tool, step: { ...tool.step, ...event, arguments: event.arguments ?? tool.step.arguments } };
            else items.push({ kind: "tool", id: event.id, step: event });
            return { ...turn, items };
          }); break;
          case "workspace_sync":
          case "ui_command": acceptWorkspaceEvent(event); break;
          case "turn_completed":
            if (event.status === "interrupted") updateTurn(id, (turn) => ({ ...turn, interrupted: true }));
            break;
          case "error": updateTurn(id, (turn) => ({ ...turn, failed: event.error })); break;
        }
      }, controller.signal);
    } catch (failure) {
      if (stopRequested.current) updateTurn(id, (turn) => ({ ...turn, interrupted: true }));
      else if (!controller.signal.aborted) updateTurn(id, (turn) => ({ ...turn, failed: failure instanceof Error ? failure.message : t("lab.requestFailed") }));
    } finally {
      stream.current = null;
      ids.current.turnId = undefined;
      setBusy(false);
      setStopping(false);
      void refreshHistory();
    }
  }

  async function addFiles(files: File[]) {
    if (!files.length || stream.current || resettingRef.current || readingRef.current) return;
    if (files.some((file) => !uploadedFileMimeType(file.name))) return setAttachmentError(t("lab.attachment.unsupported"));
    if (files.some((file) => !file.size)) return setAttachmentError(t("lab.attachment.empty"));
    if (files.some((file) => file.size > MAX_UPLOAD_BYTES)) return setAttachmentError(t("lab.attachment.size"));
    const incomingImages = files.filter(isCodexImage).length;
    const existingImages = attachments.filter((file) => file.kind === "image").length;
    const existingDocuments = attachments.length - existingImages;
    if (existingImages + incomingImages > MAX_IMAGES || existingDocuments + files.length - incomingImages > MAX_DOCUMENTS) {
      setAttachmentError(t("lab.attachment.limit"));
      return;
    }
    readingRef.current = true;
    setAttachmentError("");
    setReadingAttachment(true);
    const clientId = getClientId();
    const pending = files.map((file): AttachmentPreview => ({ name: file.name, bytes: file.size, kind: isCodexImage(file) ? "image" : "file" }));
    setPendingAttachments(pending);
    let failed = false;
    try {
      for (const [index, file] of files.entries()) {
        try {
          const uploaded = await uploadCodexFile(clientId, file);
          const attachment: ChatAttachment = { fileId: uploaded.fileId, name: uploaded.name, bytes: uploaded.sizeBytes, kind: uploaded.kind };
          try {
            if (uploaded.kind === "image") attachment.dataUrl = await compressImageToDataUrl(file);
            if (uploaded.scannedPdf) attachment.scanPages = await renderScannedPdf(file, MAX_SCAN_PAGES);
          } catch (failure) {
            if (uploaded.kind === "image" && uploaded.sizeBytes <= MAX_VISION_BYTES) {
              attachment.dataUrl = `/api/codex/files/${uploaded.fileId}?${new URLSearchParams({ clientId })}`;
            } else if (uploaded.scannedPdf) {
              failed = true;
            } else {
              await deleteCodexFile(clientId, uploaded.fileId).catch(() => {});
              throw failure;
            }
          }
          setAttachments((current) => [...current, attachment]);
        } catch {
          failed = true;
        } finally {
          setPendingAttachments(pending.slice(index + 1));
        }
      }
    } finally {
      readingRef.current = false;
      setReadingAttachment(false);
      if (failed) setAttachmentError(t("lab.attachment.unreadable"));
    }
  }

  async function removeFile(index: number) {
    const file = attachments[index];
    if (!file || readingRef.current || stream.current || resettingRef.current) return;
    readingRef.current = true;
    setReadingAttachment(true);
    setAttachmentError("");
    try {
      await deleteCodexFile(getClientId(), file.fileId);
      setAttachments((current) => current.filter((item) => item.fileId !== file.fileId));
    } catch {
      setAttachmentError(t("lab.attachment.removeFailed"));
    } finally {
      readingRef.current = false;
      setReadingAttachment(false);
    }
  }

  function submit() {
    if ((!prompt.trim() && !attachments.length) || stream.current || resettingRef.current || readingRef.current) return;
    const modalities = status?.models.find((entry) => entry.model === selectedModel)?.inputModalities;
    if (attachments.some((file) => file.kind === "image" || file.scanPages?.length) && modalities && !modalities.includes("image")) {
      setAttachmentError(t("lab.attachment.visionRequired"));
      return;
    }
    void send(prompt.trim() || t("lab.attachment.defaultPrompt"));
  }

  async function stop() {
    const controller = stream.current;
    if (!controller || stopRequested.current) return;
    stopRequested.current = true;
    setStopping(true);
    setError("");
    try {
      const { threadId, turnId } = ids.current;
      const interrupted = await interruptCodexTurn(getClientId(), turnId ? threadId : undefined, turnId);
      if (!interrupted && stream.current === controller) {
        controller.abort();
        updateTurn(turnCounter.current, (turn) => ({ ...turn, interrupted: true }));
      }
    } catch (failure) {
      if (stream.current !== controller) return;
      stopRequested.current = false;
      setError(failure instanceof Error ? failure.message : t("lab.requestFailed"));
      setStopping(false);
    }
  }

  async function newThread() {
    if (stream.current || resettingRef.current || readingRef.current) return;
    resettingRef.current = true;
    setResetting(true);
    setError("");
    try {
      const clientId = getClientId();
      await resetCodexThread(clientId, selectedModel || undefined);
      const cleanup = await Promise.allSettled(attachments.map((file) => deleteCodexFile(clientId, file.fileId)));
      rememberThread();
      restoreAttempted.current = true;
      setTurns([]);
      setPrompt("");
      setAttachments([]);
      setAttachmentError(cleanup.some((result) => result.status === "rejected") ? t("lab.attachment.removeFailed") : "");
      setView("chat");
      stickToBottom.current = true;
      scrollTop.current = 0;
      requestAnimationFrame(() => textarea.current?.focus());
      void refreshHistory();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t("lab.requestFailed"));
    } finally {
      resettingRef.current = false;
      setResetting(false);
    }
  }

  function discardDeletedThreads(deleted: string[]) {
    setThreads((current) => current.filter(({ id }) => !deleted.includes(id)));
    if (ids.current.threadId && deleted.includes(ids.current.threadId)) {
      rememberThread();
      setTurns([]);
      setView("chat");
      setError("");
      stickToBottom.current = true;
      scrollTop.current = 0;
      requestAnimationFrame(() => textarea.current?.focus());
    }
  }

  async function removeThreads(threadIds: string[]) {
    if (stream.current || resettingRef.current || readingRef.current) return;
    resettingRef.current = true;
    setResetting(true);
    setHistoryError("");
    try {
      const deleted = await deleteCodexThreads(getClientId(), threadIds);
      discardDeletedThreads(deleted);
    } catch (failure) {
      if (failure instanceof CodexHttpError) discardDeletedThreads(failure.deleted);
      setHistoryError(failure instanceof Error ? failure.message : t("lab.requestFailed"));
    } finally {
      resettingRef.current = false;
      setResetting(false);
      void refreshHistory(false);
    }
  }

  const online = Boolean(status?.connected && status?.mcpConnected);
  const state = busy ? "running" : online ? "online" : "offline";
  const options = status?.models.map((entry) => ({ value: entry.model, label: entry.displayName || entry.model })) ?? [];
  if (selectedModel && !options.some(({ value }) => value === selectedModel)) options.unshift({ value: selectedModel, label: selectedModel });

  return <Dialog.Root open={open} onOpenChange={changeOpen} modal={isMobile}>
    <Dialog.Trigger asChild>
      <Button className="workspace-icon codex-trigger" variant="ghost" size="xs" title={`${t("lab.cardTitle")} · ${t(`lab.state.${state}`)}`}
        aria-label={t("lab.cardTitle")}>
        <CodexIcon size={16} />
        <span className="codex-state-dot" data-state={state} aria-hidden="true" />
      </Button>
    </Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Content className="history-drawer codex-drawer" aria-describedby={undefined}
        onInteractOutside={(event) => { if (!isMobile) event.preventDefault(); }}
        onEscapeKeyDown={(event) => {
          if (document.activeElement?.matches(".codex-splitter[data-dragging]")) event.preventDefault();
        }}
        onOpenAutoFocus={(event) => {
          if (!isMobile && view === "chat") {
            event.preventDefault();
            textarea.current?.focus();
          }
        }}>
        <Splitter className="codex-splitter" orientation="vertical" reverse targetRef={resizeTarget} cssVar="--codex-w"
          value={width} min={MIN_WIDTH} max={MAX_WIDTH} defaultValue={DEFAULT_WIDTH} onCommit={resize}
          ariaLabel={t("lab.resize")} ariaControls="codex-panel" />
        <Tabs.Root id="codex-panel" className="codex-tabs" value={view} onValueChange={setView}>
          <div className="codex-head">
            <Dialog.Title className="codex-title">
              <CodexIcon size={15} />
              <span className="codex-state-dot" data-state={state} role="img" aria-label={t(`lab.state.${state}`)} title={t(`lab.state.${state}`)} />
              <span>{t("lab.cardTitle")}</span>
            </Dialog.Title>
            <Tabs.List className="codex-tab-list" aria-label={t("lab.views")}>
              <Tabs.Trigger value="chat" asChild><Button variant="ghost" className="codex-tab" aria-label={t("lab.chatTab")} title={t("lab.chatTab")}>
                <MessageSquare size={16} aria-hidden="true" />
              </Button></Tabs.Trigger>
              <Tabs.Trigger value="history" asChild><Button variant="ghost" className="codex-tab" aria-label={t("lab.historyTab")} title={t("lab.historyTab")}>
                <History size={16} aria-hidden="true" />
              </Button></Tabs.Trigger>
              <Tabs.Trigger value="connection" asChild><Button variant="ghost" className="codex-tab" aria-label={t("lab.connectionTab")} title={t("lab.connectionTab")}>
                <Plug size={16} aria-hidden="true" />
              </Button></Tabs.Trigger>
            </Tabs.List>
            <div className="codex-head-actions">
              <Button variant="ghost" size="xs" aria-label={t("lab.newThread")} title={t("lab.newThread")}
                disabled={busy || resetting || readingAttachment} onClick={() => void newThread()}>
                <SquarePen size={16} aria-hidden="true" /><span className="codex-new-label">{t("lab.newThreadShort")}</span>
              </Button>
              <Dialog.Close asChild><Button variant="ghost" size="xs" aria-label={t("lab.close")} title={t("lab.close")}>
                <PanelRightClose size={17} aria-hidden="true" />
              </Button></Dialog.Close>
            </div>
          </div>
          <Tabs.Content className="codex-view" value="history">
            <CodexHistoryView threads={threads} activeThreadId={currentThreadId} loading={historyLoading} busy={busy || resetting || readingAttachment}
              connected={Boolean(status?.connected)} error={historyError} onRefresh={() => void refreshHistory()} onNewThread={() => void newThread()}
              onOpenThread={(id) => void resumeThread(id)} onDeleteThreads={(threadIds) => void removeThreads(threadIds)} />
          </Tabs.Content>
          <Tabs.Content className="codex-view" value="connection">
            <CodexConnection status={status} failed={statusFailed} />
            {error && <p className="codex-view-error codex-error" role="alert"><CircleAlert size={15} aria-hidden="true" />{error}</p>}
          </Tabs.Content>
          <Tabs.Content className="codex-view" value="chat" forceMount hidden={view !== "chat"}>
            <div className="codex-feed">
              <div className="codex-log nice-scroll" role="log" aria-label={t("lab.conversation")} aria-live="off" ref={log}
                onScroll={(event) => {
                  const node = event.currentTarget;
                  if (!node.clientHeight) return;
                  scrollTop.current = node.scrollTop;
                  stickToBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < 48;
                  setShowScrollButton(!stickToBottom.current);
                }}>
                <div className="codex-log-content" ref={observeLog}>
                  {!turns.length && <section className="codex-empty">
                    <MessageSquare size={22} strokeWidth={1.5} aria-hidden="true" />
                    <h3>{t("lab.emptyTitle")}</h3>
                    <p>{t("lab.empty")}</p>
                    <ul className="codex-examples" aria-label={t("lab.quickActions")}>
                      {quickActions.map((action) => <li key={action}>
                        <Button variant="ghost" disabled={busy || resetting || readingAttachment}
                          onClick={() => void send(quickPrompts[action] + `\nrun_packing 的 lang 参数使用 ${lang}。`, t(`lab.quick.${action}`))}>
                          {t(`lab.quick.${action}`)}<ArrowUpRight size={14} aria-hidden="true" />
                        </Button>
                      </li>)}
                    </ul>
                  </section>}
                  {turns.map((turn, index) => {
                    const active = busy && index === turns.length - 1 && !turn.failed && !turn.interrupted;
                    const last = turn.items.at(-1);
                    const waiting = active && (!last || (last.kind === "tool" && last.step.status !== "inProgress"));
                    return <section className="codex-turn" key={turn.id}>
                      <div className="codex-user"><span className="sr-only">{t("lab.userMessage")}</span>{turn.prompt}
                        {turn.attachments.length > 0 && <div className="codex-attachments">
                          {turn.attachments.map((file, index) => <CodexAttachmentPreview file={file} key={index} />)}
                        </div>}
                      </div>
                      <div className="codex-answer">
                        {turn.items.map((item) => item.kind === "tool" ? <CodexToolRow step={item.step} key={`tool-${item.id}`} interrupted={!active} />
                          : <CodexMessageText key={`reply-${item.id}`} text={item.text} />)}
                        {turn.failed && <p className="codex-error" role="alert"><CircleAlert size={15} aria-hidden="true" />{turn.failed}</p>}
                        {turn.interrupted && <p className="codex-muted">{t("lab.interrupted")}</p>}
                        {waiting && <CodexWorkingMessage startedAt={turn.startedAt} />}
                      </div>
                    </section>;
                  })}
                </div>
              </div>
              {showScrollButton && <Button className="codex-scroll-bottom" size="xs" variant="ghost"
                title={t("lab.scrollBottom")} aria-label={t("lab.scrollBottom")} onClick={() => {
                  stickToBottom.current = true;
                  if (log.current) log.current.scrollTop = log.current.scrollHeight;
                  setShowScrollButton(false);
                }}><ChevronDown size={16} aria-hidden="true" /></Button>}
            </div>
            {selection && <div className="codex-sheet-selection" title={selection}>{selection}</div>}
            <CodexComposer textarea={textarea} prompt={prompt} setPrompt={(value) => {
              if (error === t("lab.sheetMessageTooLong")) setError("");
              setPrompt(value);
            }} attachments={attachments} pending={pendingAttachments}
              addFiles={(files) => void addFiles(files)} removeFile={(index) => void removeFile(index)}
              reading={readingAttachment} error={attachmentError || error || status?.error || (statusFailed ? t("lab.statusFailed") : "")}
              busy={busy} stopping={stopping} resetting={resetting} model={selectedModel} models={options} setModel={(value) => {
                setModel(value);
                savePreference(MODEL_KEY, value);
                setAttachmentError("");
              }} effort={effort} efforts={efforts.map((value) => ({ value, label: labLabels[`lab.effort.${value}`]?.[lang] ?? value }))} setEffort={(value) => {
                setEffortPreference(value);
                savePreference(EFFORT_KEY, value);
              }} submit={submit} stop={() => void stop()} />
          </Tabs.Content>
        </Tabs.Root>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
