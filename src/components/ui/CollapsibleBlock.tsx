"use client";

import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Collapsible } from "radix-ui";

export function CollapsibleBlock({ id, triggerId, open, onOpenChange, label, children }: {
  id: string;
  triggerId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  label: string;
  children: ReactNode;
}) {
  return (
    <Collapsible.Root id={id} className={open ? "adv-box is-open" : "adv-box"} open={open} onOpenChange={onOpenChange}>
      <Collapsible.Trigger id={triggerId} className="adv-toggle">
        {label}
        <ChevronDown strokeWidth={1.75} size={13} aria-hidden="true" />
      </Collapsible.Trigger>
      <Collapsible.Content className="adv-body grid grid-cols-2 gap-3" forceMount hidden={!open}>
        {children}
      </Collapsible.Content>
    </Collapsible.Root>
  );
}
