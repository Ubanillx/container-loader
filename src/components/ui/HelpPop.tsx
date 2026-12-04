"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { CircleHelp } from "lucide-react";
import { Popover } from "radix-ui";

export function HelpPop({ ariaLabel, children }: { ariaLabel: string; children: ReactNode }) {
  const [state, setState] = useState<"closed" | "preview" | "pinned">("closed");
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const cancelPreviewClose = () => clearTimeout(closeTimer.current);
  const preview = () => {
    cancelPreviewClose();
    setState((current) => current === "closed" ? "preview" : current);
  };
  const closePreview = () => {
    cancelPreviewClose();
    closeTimer.current = setTimeout(() => {
      setState((current) => current === "preview" ? "closed" : current);
    }, 150);
  };

  useEffect(() => () => clearTimeout(closeTimer.current), []);

  return (
    <Popover.Root open={state !== "closed"} onOpenChange={(open) => setState(open ? "pinned" : "closed")}>
      <Popover.Trigger
        className={state === "pinned" ? "help-dot open" : "help-dot"}
        aria-label={ariaLabel}
        onPointerEnter={(event) => { if (event.pointerType === "mouse") preview(); }}
        onPointerLeave={(event) => { if (event.pointerType === "mouse" && !event.currentTarget.matches(":focus-visible")) closePreview(); }}
        onFocus={(event) => { if (event.currentTarget.matches(":focus-visible")) preview(); }}
        onClick={(event) => {
          event.preventDefault();
          cancelPreviewClose();
          setState((current) => current === "pinned" ? "closed" : "pinned");
        }}
      >
        <CircleHelp strokeWidth={1.75} size={11} aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="help-pop help-pop-surface"
          aria-label={ariaLabel}
          side="top"
          align="center"
          sideOffset={6}
          collisionPadding={12}
          hideWhenDetached
          onPointerEnter={cancelPreviewClose}
          onPointerLeave={closePreview}
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => event.preventDefault()}
        >
          {children}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
