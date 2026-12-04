"use client";

import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { Collapsible } from "radix-ui";

export function SkuSection({ title, summary, action, open, disabled, onOpenChange, children }: {
  title: string;
  summary?: ReactNode;
  action?: ReactNode;
  open: boolean;
  disabled?: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <Collapsible.Root className="sku-section" open={open} onOpenChange={onOpenChange}>
      <div className="sku-section-head">
        <Collapsible.Trigger className="sku-section-trigger" disabled={disabled}>
          <ChevronRight className="sku-section-chevron" size={13} aria-hidden="true" />
          <span>{title}</span>
          {summary && <span className="sku-section-summary">{summary}</span>}
        </Collapsible.Trigger>
        {action}
      </div>
      <Collapsible.Content className="sku-section-content" forceMount hidden={!open}>{children}</Collapsible.Content>
    </Collapsible.Root>
  );
}
