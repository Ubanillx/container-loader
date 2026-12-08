"use client";

import { useEffect, useState } from "react";
import { ChevronDown, CircleCheck, CircleX, LoaderCircle } from "lucide-react";
import { Collapsible } from "radix-ui";
import { Button } from "@/components/ui/Button";
import { useT } from "@/lib/i18n/useT";
import type { CodexToolStep } from "@/lib/ai/client";
import { percent } from "@/components/results/resultMetrics";

function inline(text: string) {
  return text.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g).map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) return <code key={index}>{part.slice(1, -1)}</code>;
    return part;
  });
}

export function CodexMessageText({ text }: { text: string }) {
  const lines = text.split("\n");
  const blocks: React.ReactNode[] = [];
  for (let index = 0; index < lines.length; index++) {
    if (!lines[index].trim()) continue;
    const bullet = /^\s*[-*+]\s+/;
    const number = /^\s*\d+[.)]\s+/;
    const expression = bullet.test(lines[index]) ? bullet : number.test(lines[index]) ? number : null;
    if (!expression) {
      blocks.push(<p key={index}>{inline(lines[index])}</p>);
      continue;
    }
    const List = expression === number ? "ol" : "ul";
    const start = index;
    const items = [];
    for (; index < lines.length && expression.test(lines[index]); index++) {
      items.push(<li key={index}>{inline(lines[index].replace(expression, ""))}</li>);
    }
    index--;
    blocks.push(<List key={start}>{items}</List>);
  }
  return <div className="codex-message-text">{blocks}</div>;
}

export function CodexToolRow({ step, interrupted }: { step: CodexToolStep; interrupted: boolean }) {
  const { t, lang } = useT();
  const status = interrupted && step.status === "inProgress" ? "interrupted" : step.status;
  const Icon = status === "inProgress" ? LoaderCircle : status === "completed" ? CircleCheck : CircleX;
  const translationKey = `lab.tool.${step.tool}`;
  const translated = t(translationKey);
  const values = Object.fromEntries(Object.entries(step.outcome?.values ?? {}).map(([key, value]) => [
    key, key === "rate" ? percent(value) : value.toLocaleString(lang),
  ]));
  const summary = step.error || (step.outcome && t(`lab.outcome.${step.outcome.key}`, values));
  const hasDetails = step.arguments !== undefined || Boolean(step.summary || step.error);
  const head = <>
    <span className="codex-step-head">
      <Icon className="codex-step-icon" size={15} aria-hidden="true" />
      <strong className="codex-step-name">{translated === translationKey ? step.tool : translated}</strong>
      <span className="codex-step-state">{t(`lab.step.${status}`)}
        {step.durationMs !== undefined && ` · ${step.durationMs.toLocaleString(lang)} ms`}
      </span>
      {hasDetails && <ChevronDown className="codex-step-chevron" size={13} aria-hidden="true" />}
    </span>
    {summary && <span className="codex-step-summary">{summary}</span>}
  </>;
  if (!hasDetails) return <div className="codex-step" data-status={status}>{head}</div>;
  return <Collapsible.Root className="codex-step" data-status={status}>
    <Collapsible.Trigger asChild><Button variant="ghost" className="codex-step-trigger">{head}</Button></Collapsible.Trigger>
    <Collapsible.Content className="codex-step-details">
      <code>{`${step.server}/${step.tool}`}</code>
      {step.arguments !== undefined && <div><span>{t("lab.step.arguments")}</span><ToolJson value={step.arguments} /></div>}
      {step.error && <div><span>{t("lab.step.failed")}</span><pre>{step.error}</pre></div>}
      {step.summary && <div>
        <span>{t("lab.step.result")}</span>
        <pre>{formatResult(step.summary)}</pre>
      </div>}
    </Collapsible.Content>
  </Collapsible.Root>;
}

function ToolJson({ value }: { value: unknown }) {
  return <pre>{JSON.stringify(value, null, 2)}</pre>;
}

function formatResult(text: string) {
  try { return JSON.stringify(JSON.parse(text), null, 2); } catch { return text; }
}

export function CodexWorkingMessage({ startedAt }: { startedAt: number }) {
  const { t } = useT();
  const [seconds, setSeconds] = useState(() => Math.floor((Date.now() - startedAt) / 1000));
  useEffect(() => {
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [startedAt]);
  return <div className="codex-working">
    <p className="codex-pending">
      <LoaderCircle className="codex-pending-icon" size={15} aria-hidden="true" />
      <span className="codex-pending-label" role="status">{t("lab.working")}</span>
      {seconds >= 5 && <span className="codex-pending-time">{t("lab.waited", { n: seconds })}</span>}
    </p>
    {seconds >= 30 && <p className="codex-working-note">{t("lab.waitingLong")}</p>}
  </div>;
}
