"use client";

import { Sparkles, CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { stripLeadingEmoji } from "@/components/ui/uiText";

/**
 * AI 读单按钮（货物工具栏，常显）。
 * 旧版逻辑见 app.deobf.js:4009-4098；文件解析与压缩见 @/lib/ai/readDocument。
 * 成功后整体替换货物清单并提示核对；失败只影响本次读单，不影响手动录入与计算。
 */

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useT } from "@/lib/i18n/useT";
import { useAppStore } from "@/lib/store";
import { fetchAiStatus } from "@/lib/ai/client";
import { readDocumentToGoods } from "@/lib/ai/readDocument";
import { recomputeTheoryNow, syncAllPalletGoods, withInternalWrite } from "@/lib/goodsReducer";

interface DocStatus {
  text: string;
  error: boolean;
}

const FILE_ACCEPT = ".pdf,.txt,.csv,.md,.png,.jpg,.jpeg,.webp";
const SUCCESS_TOAST_MS = 5000;

export function AiDocButton() {
  const { t, lang } = useT();
  const aiConfigured = useAppStore((s) => s.aiConfigured);
  const setAiStatus = useAppStore((s) => s.setAiStatus);

  const inputRef = useRef<HTMLInputElement>(null);
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMobile = useAppStore((s) => s.isMobile);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<DocStatus | null>(null);

  useEffect(() => () => {
    if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
  }, []);

  const clearDismissTimer = () => {
    if (dismissTimerRef.current) {
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
  };

  const handleClick = async () => {
    if (busy) return;
    clearDismissTimer();

    let configured = aiConfigured;
    if (configured !== true) {
      try {
        const info = await fetchAiStatus();
        setAiStatus(info.configured, info.model);
        configured = info.configured;
      } catch {
        // 状态接口偶发失败时放行；聊天接口会返回更具体的中文错误。
        configured = true;
      }
    }
    if (configured === false) {
      setStatus({ text: t("lab.notConfigured"), error: true });
      return;
    }
    inputRef.current?.click();
  };

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    clearDismissTimer();
    setBusy(true);
    setStatus({ text: t("lab.parseStatus"), error: false });
    try {
      const goods = await readDocumentToGoods(file, lang);
      withInternalWrite(() => {
        const store = useAppStore.getState();
        store.replaceGoodsList(goods);
        store.setSelectedGoodId(goods[0]?.id ?? null);
        store.setManual([]);
        store.setLastAuto(null);
        store.resetAfterResult(null);
        store.setCalcState("");
      });
      syncAllPalletGoods();
      recomputeTheoryNow();
      setStatus({ text: t("lab.parseOk", { n: goods.length.toLocaleString() }), error: false });
      dismissTimerRef.current = setTimeout(() => setStatus(null), SUCCESS_TOAST_MS);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setStatus({ text: message, error: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button
        type="button"
        id="btnAiDoc"
        variant="ghost"
        size="xs"
        title={stripLeadingEmoji(t("lab.docBtn"))}
        aria-busy={busy}
        disabled={busy}
        onClick={handleClick}
      >
        <Sparkles strokeWidth={1.75} size={13} aria-hidden="true" />
        {stripLeadingEmoji(t("lab.docBtn"))}
      </Button>
      <input
        ref={inputRef}
        id="aiFileIn"
        type="file"
        accept={FILE_ACCEPT}
        className="hidden"
        aria-label={stripLeadingEmoji(t("lab.docBtn"))}
        onChange={handleFile}
      />
      {status ? (
        <div
          id="aiDocStatus"
          role="status"
          aria-live="polite"
          className={`ai-status${status.error ? " err" : ""}`}
          style={{
            position: "fixed",
            left: "50%",
            bottom: isMobile ? "calc(var(--mobile-dock-height) + 8px + env(safe-area-inset-bottom))" : 16,
            transform: "translateX(-50%)",
            zIndex: 60,
            width: "max-content",
            maxWidth: "min(92vw, 560px)",
            marginTop: 0,
            padding: "8px 12px",
            borderRadius: 6,
            border: "1px solid var(--border)",
            background: "var(--surface)",
            boxShadow: "0 10px 30px rgba(15, 23, 42, 0.18)",
            pointerEvents: "none",
          }}
        >
          {busy ? <span className="ai-spin" /> : null}
          {status.error ? <CircleAlert strokeWidth={1.75} size={13} aria-hidden="true" /> : null}
          {stripLeadingEmoji(status.text)}
        </div>
      ) : null}
    </>
  );
}
