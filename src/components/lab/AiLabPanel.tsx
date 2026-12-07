"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Bot, CircleAlert, LoaderCircle, MessageSquarePlus, Send, Square, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { Button } from "@/components/ui/Button";
import { SelectField } from "@/components/ui/SelectField";
import { fetchCodexStatus, interruptCodexTurn, resetCodexThread, streamCodexChat, type CodexStatus, type CodexToolStep } from "@/lib/ai/client";
import { useT } from "@/lib/i18n/useT";
import { acceptWorkspaceEvent } from "@/lib/mcp/useMcpWorkbenchSync";
import { buildWorkspaceSnapshot, getClientId } from "@/lib/persistence";
import { useAppStore } from "@/lib/store";
import { CodexMessageText, CodexToolCard } from "./CodexMessageItem";
import { McpInfoPopover } from "./McpInfoPopover";
import { codexDemoPrompt } from "./codexDemo";

interface ChatTurn {
  id: number;
  prompt: string;
  replies: { id: string; text: string }[];
  tools: CodexToolStep[];
  failed?: string;
  interrupted?: boolean;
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
  const setAiStatus = useAppStore((s) => s.setAiStatus);
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<CodexStatus | null>(null);
  const [model, setModel] = useState("");
  const [prompt, setPrompt] = useState("");
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [busy, setBusy] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState("");
  const turnCounter = useRef(0);
  const stream = useRef<AbortController | null>(null);
  const stopRequested = useRef(false);
  const resettingRef = useRef(false);
  const ids = useRef<{ threadId?: string; turnId?: string }>({});
  const textarea = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const selectedModel = model || status?.model || "";

  useEffect(() => {
    const abort = new AbortController();
    const refresh = () => void fetchCodexStatus(abort.signal).then((value) => {
      if (abort.signal.aborted) return;
      setStatus(value);
      setAiStatus(value.configured, value.model);
    }).catch(() => {
      if (!abort.signal.aborted) setStatus(null);
    });
    refresh();
    const interval = open ? setInterval(refresh, 30_000) : undefined;
    return () => { clearInterval(interval); abort.abort(); };
  }, [open, setAiStatus]);

  useEffect(() => () => stream.current?.abort(), []);
  useEffect(() => {
    if (stickToBottom.current && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [turns, busy, open]);

  function updateTurn(id: number, update: (turn: ChatTurn) => ChatTurn) {
    setTurns((current) => current.map((turn) => turn.id === id ? update(turn) : turn));
  }

  async function send(message: string, display = message) {
    if (stream.current || resettingRef.current || !message.trim()) return;
    setError("");
    const controller = new AbortController();
    stream.current = controller;
    stopRequested.current = false;
    stickToBottom.current = true;
    const id = ++turnCounter.current;
    setTurns((current) => [...current, { id, prompt: display.trim(), replies: [], tools: [] }]);
    setBusy(true);
    ids.current.turnId = undefined;
    try {
      await streamCodexChat({ clientId: getClientId(), threadId: ids.current.threadId, prompt: message.trim(),
        model: selectedModel || undefined, workspace: buildWorkspaceSnapshot() }, (event) => {
        switch (event.type) {
          case "meta":
            ids.current = { threadId: event.threadId, turnId: event.turnId };
            break;
          case "delta": updateTurn(id, (turn) => {
            const existing = turn.replies.some((reply) => reply.id === event.itemId);
            const replies = existing ? turn.replies.map((reply) => reply.id === event.itemId ? { ...reply, text: reply.text + event.delta } : reply)
              : [...turn.replies, { id: event.itemId, text: event.delta }];
            return { ...turn, replies };
          }); break;
          case "tool_started":
          case "tool_completed": updateTurn(id, (turn) => {
            const previous = turn.tools.findIndex((tool) => tool.id === event.id);
            const tools = [...turn.tools];
            if (previous === -1) tools.push(event);
            else tools[previous] = { ...tools[previous], ...event, arguments: event.arguments ?? tools[previous].arguments };
            return { ...turn, tools };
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

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!prompt.trim() || busy || resetting) return;
    setPrompt("");
    void send(prompt);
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
    if (stream.current || resettingRef.current) return;
    resettingRef.current = true;
    setResetting(true);
    setError("");
    try {
      const next = await resetCodexThread(getClientId(), selectedModel || undefined);
      ids.current = { threadId: next.threadId };
      setTurns([]);
      setPrompt("");
      textarea.current?.focus();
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

  return <Dialog.Root open={open} onOpenChange={setOpen} modal={isMobile}>
    <Dialog.Trigger asChild>
      <Button className="workspace-icon codex-trigger" variant="ghost" size="xs" title={`${t("lab.cardTitle")} · ${t(`lab.state.${state}`)}`}
        aria-label={t("lab.cardTitle")}>
        <Bot size={17} aria-hidden="true" />
        <span className="codex-state-dot" data-state={state} aria-hidden="true" />
      </Button>
    </Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Content className="history-drawer codex-drawer" aria-describedby={undefined}
        onInteractOutside={(event) => { if (!isMobile) event.preventDefault(); }}
        onOpenAutoFocus={(event) => { event.preventDefault(); if (!isMobile) textarea.current?.focus(); }}>
        <div className="history-drawer-head codex-head">
          <Dialog.Title className="history-drawer-title"><Bot size={17} aria-hidden="true" />{t("lab.cardTitle")}</Dialog.Title>
          <McpInfoPopover status={status} />
          <SelectField className="codex-model" variant="compact" ariaLabel={t("lab.model")} placeholder={t("lab.model")}
            value={selectedModel} options={options} onValueChange={setModel} disabled={busy || resetting || !options.length} />
          <Button variant="ghost" size="xs" className="workspace-icon" aria-label={t("lab.newThread")} title={t("lab.newThread")}
            disabled={busy || resetting} onClick={() => void newThread()}><MessageSquarePlus size={16} aria-hidden="true" /></Button>
          <Dialog.Close asChild><Button variant="ghost" size="xs" className="workspace-icon" aria-label={t("lab.close")} title={t("lab.close")}>
            <X size={17} aria-hidden="true" /></Button></Dialog.Close>
        </div>
        <div className="codex-quick" aria-label={t("lab.quickActions")}>
          {quickActions.map((action) => <Button key={action} className="codex-quick-chip" size="xs" disabled={busy || resetting}
            onClick={() => void send(quickPrompts[action] + `\nrun_packing 的 lang 参数使用 ${lang}。`, t(`lab.quick.${action}`))}>
            {t(`lab.quick.${action}`)}
          </Button>)}
        </div>
        <div className="codex-log nice-scroll" role="log" aria-label={t("lab.conversation")} aria-live="off" ref={log}
          onScroll={(event) => { const node = event.currentTarget; stickToBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < 48; }}>
          {!turns.length && <div className="codex-empty"><Bot size={22} aria-hidden="true" /><p>{t("lab.empty")}</p></div>}
          {turns.map((turn, index) => <section className="codex-turn" key={turn.id}>
            <div className="codex-user"><span className="sr-only">{t("lab.userMessage")}</span>{turn.prompt}</div>
            <div className="codex-answer">
              {turn.tools.map((tool) => <CodexToolCard step={tool} key={tool.id} />)}
              {turn.replies.map((reply) => <CodexMessageText key={reply.id} text={reply.text} />)}
              {turn.failed && <p className="codex-error" role="alert"><CircleAlert size={15} />{turn.failed}</p>}
              {turn.interrupted && <p className="codex-muted">{t("lab.interrupted")}</p>}
              {busy && index === turns.length - 1 && !turn.replies.length && !turn.tools.length && !turn.failed && !turn.interrupted &&
                <p className="codex-pending" role="status"><LoaderCircle size={15} />{t("lab.state.running")}</p>}
            </div>
          </section>)}
        </div>
        <form className="codex-compose" onSubmit={submit}>
          {(error || status?.error) && <p className="codex-error" role="alert"><CircleAlert size={14} />{error || status?.error}</p>}
          <div className="codex-compose-row">
            <textarea ref={textarea} className="codex-input" rows={2} value={prompt} aria-label={t("lab.input")}
              placeholder={t("lab.input")} maxLength={30_000} onChange={(event) => setPrompt(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  if (!busy) event.currentTarget.form?.requestSubmit();
                }
              }} />
            {busy ? <Button type="button" variant="danger" onClick={() => void stop()} disabled={stopping}>
              <Square size={14} aria-hidden="true" />{t(stopping ? "lab.stopping" : "lab.stop")}
            </Button> : <Button type="submit" variant="primary" disabled={!prompt.trim() || resetting}>
              <Send size={14} aria-hidden="true" />{t("lab.send")}
            </Button>}
          </div>
        </form>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
