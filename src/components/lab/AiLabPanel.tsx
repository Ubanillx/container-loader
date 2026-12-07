"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUpRight, ChevronDown, CircleAlert, MessageSquare, PanelRightClose, Plug, Sparkles, SquarePen } from "lucide-react";
import { Dialog, Tabs } from "radix-ui";
import { Button } from "@/components/ui/Button";
import { Splitter } from "@/components/ui/Splitter";
import { AttachmentError, isCodexImage, readCodexFileAttachments } from "@/lib/ai/attachment";
import { fetchCodexStatus, interruptCodexTurn, resetCodexThread, streamCodexChat, type CodexStatus, type CodexToolStep } from "@/lib/ai/client";
import { useT } from "@/lib/i18n/useT";
import { clamp } from "@/lib/layoutStore";
import { acceptWorkspaceEvent } from "@/lib/mcp/useMcpWorkbenchSync";
import { buildWorkspaceSnapshot, getClientId } from "@/lib/persistence";
import { useAppStore } from "@/lib/store";
import { CodexAttachmentPreview, CodexComposer, efforts, type AttachmentPreview, type ChatAttachment, type Effort } from "./CodexComposer";
import { CodexConnection } from "./CodexConnection";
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
const MAX_IMAGES = 4;

function readPreference(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function savePreference(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* The current choice still applies. */ }
}

const quickActions = ["calculate", "explain", "optimize", "demo"] as const;
const quickPrompts = {
  calculate: "读取当前货物和可用柜源。根据体积、限重和柜门条件配柜，保留可用库存和总开柜上限，调用 run_packing 生成 3D 装柜方案。比较各柜装载率和未装载情况。",
  explain: "读取当前工作台的实际装柜结果。按货柜解读装载率、重量、SKU 分布、告警和未装载原因。保留当前货物和配置。",
  optimize: "读取当前装柜方案，分析未装货的结构化原因。在保留货物数据和库存上限的前提下，调整可行的配柜及装柜选项，并调用 run_packing 重新计算。对比原有与新方案，说明仍未装载的货物。",
  demo: codexDemoPrompt,
};

export function AiLabPanel() {
  const { t, lang } = useT();
  const isMobile = useAppStore((s) => s.isMobile);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState("chat");
  const [status, setStatus] = useState<CodexStatus | null>(null);
  const [statusFailed, setStatusFailed] = useState(false);
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  const [model, setModel] = useState("");
  const [effort, setEffort] = useState<Effort>("low");
  const [prompt, setPrompt] = useState("");
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [readingAttachment, setReadingAttachment] = useState(false);
  const [attachmentError, setAttachmentError] = useState("");
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [busy, setBusy] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState("");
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
      const preference = readPreference(EFFORT_KEY);
      const storedEffort = efforts.find((value) => value === preference);
      setEffort(storedEffort ?? "low");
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

  async function send(message: string, display = message, attached: ChatAttachment[] = []) {
    if (stream.current || resettingRef.current || readingRef.current || !message.trim()) return;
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
    setTurns((current) => [...current, { id, prompt: display.trim(), startedAt, attachments: previews, items: [] }]);
    setBusy(true);
    ids.current.turnId = undefined;
    try {
      const document = attached.find((file) => file.kind === "text");
      const images = attached.flatMap((file) => file.kind === "image" ? [file.dataUrl] : []);
      await streamCodexChat({ clientId: getClientId(), threadId: ids.current.threadId, prompt: message.trim(),
        model: selectedModel || undefined, effort, workspace: buildWorkspaceSnapshot(),
        ...(document ? { attachment: { name: document.name, content: document.content } } : {}),
        ...(images.length ? { images } : {}),
      }, (event) => {
        switch (event.type) {
          case "meta":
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
    }
  }

  async function addFiles(files: File[]) {
    if (!files.length || stream.current || resettingRef.current || readingRef.current) return;
    const incomingImages = files.filter(isCodexImage).length;
    const existingImages = attachments.filter((file) => file.kind === "image").length;
    if (existingImages + incomingImages > MAX_IMAGES || files.length - incomingImages > 1) {
      setAttachmentError(t("lab.attachment.limit"));
      return;
    }
    readingRef.current = true;
    setAttachmentError("");
    setReadingAttachment(true);
    try {
      const added: ChatAttachment[] = [];
      let imageSlots = MAX_IMAGES - existingImages - incomingImages;
      for (const file of files) {
        const items = await readCodexFileAttachments(file, isCodexImage(file) ? 1 : Math.max(0, imageSlots));
        if (!isCodexImage(file)) {
          imageSlots -= items.filter((item) => item.kind === "image").length;
        }
        for (const item of items) added.push({ ...item, bytes: file.size });
      }
      const replacingDocument = added.some((item) => item.kind === "text");
      setAttachments((current) => [...current.filter((file) => !replacingDocument || file.kind === "image"), ...added]);
    } catch (failure) {
      setAttachmentError(t(`lab.attachment.${failure instanceof AttachmentError ? failure.reason : "unreadable"}`));
    } finally {
      readingRef.current = false;
      setReadingAttachment(false);
    }
  }

  function submit() {
    if ((!prompt.trim() && !attachments.length) || stream.current || resettingRef.current || readingRef.current) return;
    const modalities = status?.models.find((entry) => entry.model === selectedModel)?.inputModalities;
    if (attachments.some((file) => file.kind === "image") && modalities && !modalities.includes("image")) {
      setAttachmentError(t("lab.attachment.visionRequired"));
      return;
    }
    const message = prompt.trim() || t("lab.attachment.defaultPrompt");
    setPrompt("");
    setAttachments([]);
    setAttachmentError("");
    void send(message, message, attachments);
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
      const next = await resetCodexThread(getClientId(), selectedModel || undefined);
      ids.current = { threadId: next.threadId };
      setTurns([]);
      setPrompt("");
      setAttachments([]);
      setAttachmentError("");
      setView("chat");
      stickToBottom.current = true;
      scrollTop.current = 0;
      requestAnimationFrame(() => textarea.current?.focus());
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t("lab.requestFailed"));
    } finally {
      resettingRef.current = false;
      setResetting(false);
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
        <Sparkles size={16} strokeWidth={1.75} aria-hidden="true" />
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
              <Sparkles size={15} strokeWidth={1.85} aria-hidden="true" />
              <span className="codex-state-dot" data-state={state} role="img" aria-label={t(`lab.state.${state}`)} title={t(`lab.state.${state}`)} />
              <span>{t("lab.cardTitle")}</span>
            </Dialog.Title>
            <Tabs.List className="codex-tab-list" aria-label={t("lab.views")}>
              <Tabs.Trigger value="chat" asChild><Button variant="ghost" className="codex-tab" aria-label={t("lab.chatTab")} title={t("lab.chatTab")}>
                <MessageSquare size={16} aria-hidden="true" />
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
            <CodexComposer textarea={textarea} prompt={prompt} setPrompt={setPrompt} attachments={attachments}
              addFiles={(files) => void addFiles(files)} removeFile={(index) => {
                setAttachments((current) => current.filter((_, position) => position !== index));
                setAttachmentError("");
              }} reading={readingAttachment} error={attachmentError || error || status?.error || (statusFailed ? t("lab.statusFailed") : "")}
              busy={busy} stopping={stopping} resetting={resetting} model={selectedModel} models={options} setModel={(value) => {
                setModel(value);
                savePreference(MODEL_KEY, value);
                setAttachmentError("");
              }} effort={effort} setEffort={(value) => {
                setEffort(value);
                savePreference(EFFORT_KEY, value);
              }} submit={submit} stop={() => void stop()} />
          </Tabs.Content>
        </Tabs.Root>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
