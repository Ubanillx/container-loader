"use client";

import { useState } from "react";
import { useT } from "@/lib/i18n/useT";

type FeedbackStatus =
  | { kind: "sending" }
  | { kind: "ok" }
  | { kind: "err"; message: string };

const EMAIL_RE = /^[^ @]+@[^ @]+[.][^ @]+$/;
const FALLBACK_MESSAGE = "提交未成功，请稍后重试";

/** 需求反馈（原 #fbArea + btnFbSend，app.deobf.js:4350-4396） */
export function FeedbackCard() {
  const { t } = useT();
  const [text, setText] = useState("");
  const [contact, setContact] = useState("");
  const [status, setStatus] = useState<FeedbackStatus | null>(null);
  const [sending, setSending] = useState(false);

  const handleSubmit = async () => {
    const trimmed = text.trim();
    if (!trimmed) {
      alert("请先填写需求或问题内容");
      return;
    }
    const contactTrim = contact.trim();
    const validEmail = EMAIL_RE.test(contactTrim) && contactTrim.length <= 160;
    // 旧版在客户端拼接联系方式/来源页面/提交时间并截断到 4900
    const message = (
      trimmed +
      "\n\n联系方式：" +
      (contactTrim || "未填写") +
      "\n来源页面：" +
      location.href +
      "\n提交时间：" +
      new Date().toLocaleString("zh-CN", { hour12: false })
    ).slice(0, 4900);

    setSending(true);
    setStatus({ kind: "sending" });
    try {
      const response = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: message,
          email: validEmail ? contactTrim.toLowerCase() : "",
          page: location.href,
        }),
      });
      const data = (await response.json().catch(() => null)) as
        | { success?: boolean; message?: string }
        | null;
      if (response.ok && data && data.success === true) {
        setStatus({ kind: "ok" });
        setText("");
        setContact("");
      } else {
        setStatus({
          kind: "err",
          message: data && data.message ? data.message : FALLBACK_MESSAGE,
        });
      }
    } catch {
      setStatus({ kind: "err", message: FALLBACK_MESSAGE });
    }
    setSending(false);
  };

  return (
    <section id="fbArea" className="tool-card">
      <div className="sec-head">
        <span className="sec-num">💬</span>
        <h2>{t("app.feedbackTitle")}</h2>
        <span className="sec-hint hidden xl:inline">{t("app.feedbackHint")}</span>
      </div>
      <textarea
        id="fbText"
        className="fb-input"
        rows={4}
        placeholder={t("app.feedbackPlaceholder")}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <input
        id="fbContact"
        className="fb-input mt-2"
        type="text"
        placeholder={t("app.feedbackContact")}
        value={contact}
        onChange={(e) => setContact(e.target.value)}
      />
      <button
        id="btnFbSend"
        type="button"
        className="btn btn-primary btn-xs w-full mt-2"
        disabled={sending}
        onClick={handleSubmit}
      >
        {t("app.feedbackSubmit")}
      </button>
      {status ? (
        <div id="fbStatus" className={`ai-status${status.kind === "err" ? " err" : ""}`}>
          {status.kind === "sending" ? (
            <>
              <span className="ai-spin"></span>正在提交…
            </>
          ) : status.kind === "ok" ? (
            "✅ 已提交成功，感谢反馈！"
          ) : (
            "❌ " + status.message
          )}
        </div>
      ) : null}
    </section>
  );
}
