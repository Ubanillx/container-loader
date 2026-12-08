import { Check, Copy } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/Button";
import type { CodexStatus } from "@/lib/ai/client";
import { useT } from "@/lib/i18n/useT";

// A document's origin stays fixed for its lifetime.
const subscribeToOrigin = () => () => {};
const browserMcpEndpoint = () => `${window.location.origin}/api/mcp`;

function CopyCommand({ label, value }: { label: string; value: string }) {
  const { t } = useT();
  const [copy, setCopy] = useState<{ value: string; success: boolean }>();
  const copied = copy?.value === value && copy.success;
  async function copyText() {
    try {
      await navigator.clipboard.writeText(value);
      setCopy({ value, success: true });
    } catch {
      setCopy({ value, success: false });
    }
  }
  return <>
    <div className="codex-copy-row">
      <code>{value}</code>
      <Button size="xs" variant="ghost" aria-label={label} title={label} onClick={() => void copyText()}>
        {copied ? <Check size={15} className="codex-copied" aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
      </Button>
    </div>
    {copy?.value === value && <p role="status" className={copied ? "sr-only" : "codex-error"}>
      {t(copied ? "lab.copied" : "lab.copyError")}
    </p>}
  </>;
}

export function CodexConnection({ status, failed }: { status: CodexStatus | null; failed: boolean }) {
  const { t } = useT();
  const endpoint = useSyncExternalStore(subscribeToOrigin, browserMcpEndpoint, () => status?.mcpUrl ?? "/api/mcp");
  const checking = !status && !failed;
  return <div className="codex-connection nice-scroll">
    <section>
      <h3>{t("lab.connectionOverview")}</h3>
      <dl className="codex-connection-status">
        <div>
          <dt>Codex</dt>
          <dd><span className="codex-state-dot" data-state={status?.connected ? "online" : "offline"} />
            {t(checking ? "lab.state.checking" : status?.connected ? "lab.state.online" : "lab.state.offline")}
            {status?.version && <code>{status.version}</code>}
          </dd>
        </div>
        <div>
          <dt>MCP</dt>
          <dd><span className="codex-state-dot" data-state={status?.mcpConnected ? "online" : "offline"} />
            <code>container_loader</code>
            {t(checking ? "lab.state.checking" : status?.mcpConnected ? "lab.mcpTools" : "lab.mcpOffline", { n: status?.mcpToolCount ?? 0 })}
          </dd>
        </div>
      </dl>
      {(status?.error || failed) && <p className="codex-error" role="status">{status?.error || t("lab.statusFailed")}</p>}
    </section>
    <section>
      <h3>{t("lab.externalConnection")}</h3>
      <div className="codex-connection-command">
        <p>{t("lab.httpEndpoint")}</p>
        <CopyCommand value={endpoint} label={t("lab.copyEndpoint")} />
      </div>
      <div className="codex-connection-command">
        <p>{t("lab.stdioHint")}</p>
        <CopyCommand value="node scripts/mcp-server.mjs" label={t("lab.copyStdio")} />
        <p className="codex-muted">{t("lab.stdioEnv", { endpoint })}</p>
      </div>
    </section>
    {!!status?.mcpToolNames?.length && <section>
      <h3>{t("lab.availableTools")}</h3>
      <ul className="codex-tool-list">
        {status.mcpToolNames.map((tool) => <li key={tool}>
          <span>{t(`lab.tool.${tool}`)}</span><code>{tool}</code>
        </li>)}
      </ul>
    </section>}
  </div>;
}
