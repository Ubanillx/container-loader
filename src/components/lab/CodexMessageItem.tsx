"use client";

import { useId, useState } from "react";
import { CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";
import { CollapsibleBlock } from "@/components/ui/CollapsibleBlock";
import { useT } from "@/lib/i18n/useT";
import type { CodexToolStep } from "@/lib/ai/client";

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

export function CodexToolCard({ step }: { step: CodexToolStep }) {
  const { t } = useT();
  const id = useId();
  const [open, setOpen] = useState(false);
  const Icon = step.status === "inProgress" ? LoaderCircle : step.status === "completed" ? CircleCheck : CircleAlert;
  const translationKey = `lab.tool.${step.tool}`;
  const translated = t(translationKey);
  return <article className="codex-step" data-status={step.status}>
    <div className="codex-step-head">
      <Icon className="codex-step-icon" size={15} aria-label={t(`lab.step.${step.status}`)} role="img" />
      <span className="codex-step-name">
        <strong>{translated === translationKey ? step.tool : translated}</strong>
        <code>{step.server === "container_loader" ? step.tool : `${step.server}/${step.tool}`}</code>
      </span>
      {step.durationMs !== undefined && <span className="codex-step-duration">{step.durationMs} ms</span>}
    </div>
    {(step.arguments !== undefined || step.summary || step.error) && <CollapsibleBlock id={`${id}-tool`} triggerId={`${id}-toggle`}
      label={t("lab.step.details")} open={open} onOpenChange={setOpen}>
      {step.arguments !== undefined && <div><span>{t("lab.step.arguments")}</span><pre>{JSON.stringify(step.arguments, null, 2)}</pre></div>}
      {(step.summary || step.error) && <div><span>{t(step.error ? "lab.step.failed" : "lab.step.result")}</span><pre>{step.error || step.summary}</pre></div>}
    </CollapsibleBlock>}
  </article>;
}
