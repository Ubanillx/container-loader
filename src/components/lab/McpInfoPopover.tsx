"use client";

import { useState } from "react";
import { Copy, CircleCheck } from "lucide-react";
import { Popover } from "radix-ui";
import { Button } from "@/components/ui/Button";
import { useT } from "@/lib/i18n/useT";
import type { CodexStatus } from "@/lib/ai/client";

export function McpInfoPopover({ status }: { status: CodexStatus | null }) {
  const { t } = useT();
  const [copy, setCopy] = useState<"url" | "stdio" | "error" | null>(null);
  const endpoint = status?.mcpUrl ?? "/api/mcp";
  const stdio = "node scripts/mcp-server.mjs";
  async function copyText(value: string, type: "url" | "stdio") {
    try { await navigator.clipboard.writeText(value); setCopy(type); }
    catch { setCopy("error"); }
  }
  return <Popover.Root onOpenChange={(open) => { if (open) setCopy(null); }}>
    <Popover.Trigger asChild>
      <Button size="xs" className="codex-mcp-chip" data-connected={Boolean(status?.mcpConnected)}>
        <span className="codex-state-dot" data-state={status?.mcpConnected ? "online" : "offline"} />
        {status?.mcpConnected ? t("lab.mcpTools", { n: status.mcpToolCount }) : t("lab.mcpOffline")}
      </Button>
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Content className="codex-mcp-popover" align="end" sideOffset={8} collisionPadding={12} aria-label={t("lab.mcpConnection")}>
        <strong>{t("lab.mcpConnection")}</strong>
        <div className="codex-copy-row">
          <code>{endpoint}</code>
          <Button size="xs" variant="ghost" aria-label={t("lab.copyEndpoint")} onClick={() => void copyText(endpoint, "url")}>
            {copy === "url" ? <CircleCheck size={14} /> : <Copy size={14} />}
          </Button>
        </div>
        <span>{t("lab.stdioHint")}</span>
        <div className="codex-copy-row">
          <code>{stdio}</code>
          <Button size="xs" variant="ghost" aria-label={t("lab.copyStdio")} onClick={() => void copyText(stdio, "stdio")}>
            {copy === "stdio" ? <CircleCheck size={14} /> : <Copy size={14} />}
          </Button>
        </div>
        <p>{t("lab.stdioEnv", { endpoint })}</p>
        {copy === "error" && <p role="status">{t("lab.copyError")}</p>}
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>;
}
