"use client";

import type { ReactNode } from "react";
import { X, type LucideIcon } from "lucide-react";
import { Dialog } from "radix-ui";
import { Button } from "@/components/ui/Button";
import { useT } from "@/lib/i18n/useT";

export function WorkspaceDialog({ title, icon: Icon, children }: {
  title: string;
  icon: LucideIcon;
  children: ReactNode;
}) {
  const { t } = useT();
  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <Button className="workspace-icon" variant="ghost" size="xs" title={title} aria-label={title}>
          <Icon size={15} strokeWidth={1.75} aria-hidden="true" />
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="workspace-dialog-overlay" />
        <Dialog.Content className="workspace-dialog" aria-describedby={undefined} onCloseAutoFocus={(event) => event.preventDefault()}>
          <header className="workspace-dialog-head">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close asChild>
              <Button size="xs" variant="ghost" className="workspace-icon" aria-label={t("app.closeDialog")}>
                <X size={15} strokeWidth={1.75} aria-hidden="true" />
              </Button>
            </Dialog.Close>
          </header>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
