import "server-only";

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parse as parseToml } from "smol-toml";
import { CodexClient, safeCodexError } from "./client";
import type { CodexModel, CodexStatus } from "./types";

interface Page<T> { data: T[]; nextCursor?: string | null }
interface McpStatus { name: string; tools?: object; runtimeStatus?: string | null; serverCapabilities?: object | null; toolsError?: string | null }
interface AccountStatus { account: unknown; requiresOpenaiAuth: boolean }
interface RuntimeConfig { model?: string; model_reasoning_effort?: string; mcp_servers?: Record<string, unknown> }
interface CatalogPathCache { configPath: string; configStat: string; catalogPath: string | null }

let catalogPathCache: CatalogPathCache | undefined;

function statSignature(filePath: string): string {
  try {
    const stat = fs.statSync(filePath);
    return `${stat.ino}:${stat.size}:${stat.mtimeMs}`;
  } catch {
    return "missing";
  }
}

function resolveCatalogPath(home: string, configPath: string, configStat: string): string | null {
  if (configStat === "missing") return null;
  if (catalogPathCache?.configPath === configPath && catalogPathCache.configStat === configStat) {
    return catalogPathCache.catalogPath;
  }
  let catalogPath: string | null = null;
  try {
    const parsed = parseToml(fs.readFileSync(configPath, "utf8")) as { model_catalog_json?: unknown };
    if (typeof parsed.model_catalog_json === "string" && parsed.model_catalog_json.trim()) {
      const configured = parsed.model_catalog_json.trim();
      catalogPath = path.isAbsolute(configured) ? configured : path.resolve(home, configured);
    }
  } catch {
    catalogPath = null;
  }
  catalogPathCache = { configPath, configStat, catalogPath };
  return catalogPath;
}

export function readCodexConfigFingerprint(codexHome?: string): string {
  const home = codexHome ?? (process.env.CODEX_HOME?.trim() || path.join(os.homedir(), ".codex"));
  const configPath = path.join(home, "config.toml");
  const configStat = statSignature(configPath);
  const catalogPath = resolveCatalogPath(home, configPath, configStat) ?? path.join(home, "imported-model-catalog.json");
  const catalogStat = statSignature(catalogPath);
  return `${home}|${configStat}|${catalogPath}|${catalogStat}`;
}

export class ProcessManager {
  private current?: {
    url: string;
    client: CodexClient;
    ready: Promise<CodexClient>;
    status?: Promise<CodexStatus>;
    checkedAt?: number;
    configFingerprint: string;
  };
  private cachedModels?: { client: CodexClient; models: Promise<CodexModel[]> };
  private cachedConfig?: { client: CodexClient; config: Promise<RuntimeConfig> };
  private activeWork = 0;
  private readonly clientFactory: (endpoint: string) => CodexClient;
  private readonly fingerprintReader: () => string;

  constructor(options?: {
    createClient?: (endpoint: string) => CodexClient;
    readConfigFingerprint?: () => string;
  }) {
    this.clientFactory = options?.createClient ?? ((endpoint) => new CodexClient(endpoint));
    this.fingerprintReader = options?.readConfigFingerprint ?? (() => readCodexConfigFingerprint());
  }

  trackWork(): () => void {
    this.activeWork += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.activeWork = Math.max(0, this.activeWork - 1);
      if (this.activeWork === 0) this.recycleIfStale();
    };
  }

  recycleIfStale(): boolean {
    if (!this.current || this.activeWork > 0) return false;
    if (this.fingerprintReader() === this.current.configFingerprint) return false;
    this.dispose();
    return true;
  }

  getClient(mcpUrl: string): Promise<CodexClient> {
    const url = new URL(mcpUrl);
    if (url.hostname === "localhost") url.hostname = "127.0.0.1";
    const endpoint = url.href;
    this.recycleIfStale();
    if (this.current?.url === endpoint && this.current.client.connected) return this.current.ready;
    this.dispose();
    const configFingerprint = this.fingerprintReader();
    const client = this.clientFactory(endpoint);
    client.on("serverRequest", ({ id }) => {
      if (client.connected) client.respond(id, { error: { code: -32601, message: "Interactive requests are unavailable in the workbench" } });
    });
    const ready = client.initialize().then(() => client).catch((error: unknown) => {
      client.close();
      throw error;
    });
    client.once("disconnect", () => client.close());
    this.current = { url: endpoint, client, ready, configFingerprint };
    return ready;
  }

  async listModels(mcpUrl: string): Promise<CodexModel[]> {
    const client = await this.getClient(mcpUrl);
    if (this.cachedModels?.client === client) return this.cachedModels.models;
    const models = this.readModels(client).catch((error: unknown) => {
      if (this.cachedModels?.client === client) this.cachedModels = undefined;
      throw error;
    });
    this.cachedModels = { client, models };
    return models;
  }

  private async readModels(client: CodexClient): Promise<CodexModel[]> {
    const models: CodexModel[] = [];
    const seen = new Set<string>();
    let cursor: string | null | undefined;
    do {
      const page: Page<CodexModel> = await client.request("model/list", { cursor, includeHidden: false, limit: 100 }, 10_000);
      for (const { id, model, displayName, isDefault, hidden, inputModalities, supportedReasoningEfforts, defaultReasoningEffort } of page.data) {
        if (!hidden && !models.some((entry) => entry.model === model)) models.push({ id, model, displayName, isDefault, hidden, inputModalities, supportedReasoningEfforts, defaultReasoningEffort });
      }
      cursor = page.nextCursor;
      if (cursor && seen.has(cursor)) break;
      if (cursor) seen.add(cursor);
    } while (cursor);
    return models;
  }

  getConfig(client: CodexClient): Promise<RuntimeConfig> {
    if (this.cachedConfig?.client === client) return this.cachedConfig.config;
    const config = client.request<{ config: RuntimeConfig }>("config/read", { includeLayers: false }, 10_000)
      .then((response) => response.config).catch((error: unknown) => {
        if (this.cachedConfig?.client === client) this.cachedConfig = undefined;
        throw error;
      });
    this.cachedConfig = { client, config };
    return config;
  }

  async getStatus(mcpUrl: string): Promise<CodexStatus> {
    this.recycleIfStale();
    const ready = this.getClient(mcpUrl);
    const current = this.current!;
    if (current.status && Date.now() - (current.checkedAt ?? 0) < 10_000) return current.status;
    current.checkedAt = Date.now();
    current.status = this.probe(mcpUrl, ready, current.client);
    return current.status;
  }

  private async probe(mcpUrl: string, ready: Promise<CodexClient>, child: CodexClient): Promise<CodexStatus> {
    const base: CodexStatus = {
      runtime: "codex-app-server", connected: false, configured: false, version: null, model: null,
      defaultEffort: null, visionModel: null, models: [], mcpConnected: false, mcpToolCount: 0, mcpUrl,
      configAutoReload: true,
    };
    try {
      const client = await ready;
      const [models, mcp, account, config] = await Promise.allSettled([
        this.listModels(mcpUrl),
        client.request<Page<McpStatus>>("mcpServerStatus/list", { serverName: "container_loader", detail: "toolsAndAuthOnly" }, 10_000),
        client.request<AccountStatus>("account/read", { refreshToken: false }, 10_000),
        this.getConfig(client),
      ]);
      const catalog = models.status === "fulfilled" ? models.value : [];
      const candidate = mcp.status === "fulfilled" ? mcp.value.data.find(({ name }) => name === "container_loader") : undefined;
      const mcpToolCount = Object.keys(candidate?.tools ?? {}).length;
      const mcpConnected = candidate?.runtimeStatus === "connected" || Boolean(candidate && !candidate.toolsError && mcpToolCount);
      const runtime = config.status === "fulfilled" ? config.value : undefined;
      const model = runtime?.model || catalog.find((entry) => entry.isDefault)?.model || catalog[0]?.model || null;
      const defaultModel = catalog.find((entry) => entry.model === model);
      const defaultEffort = runtime?.model_reasoning_effort || defaultModel?.defaultReasoningEffort || null;
      const picture = (entry: CodexModel) => entry.inputModalities?.includes("image");
      const visionModel = (catalog.find((entry) => entry.model === model && picture(entry)) ?? catalog.find(picture))?.model ?? null;
      const authenticated = account.status !== "fulfilled" || !account.value.requiresOpenaiAuth || Boolean(account.value.account);
      return { ...base, connected: client.connected, configured: Boolean(client.connected && model && authenticated), version: client.version,
        model, defaultEffort, visionModel, models: catalog, mcpConnected, mcpToolCount, diagnostics: client.diagnostics,
        ...(!authenticated ? { error: "Codex 登录已失效或尚未登录" } : models.status === "rejected" ? { error: safeCodexError(models.reason) } :
          !mcpConnected ? { error: "Codex 已启动，工作台 MCP 尚未连接" } : {}) };
    } catch (error) {
      return { ...base, error: safeCodexError(error), diagnostics: child.diagnostics };
    }
  }

  dispose() {
    const old = this.current;
    this.current = undefined;
    this.cachedModels = undefined;
    this.cachedConfig = undefined;
    old?.client.close();
  }
}

const host = globalThis as typeof globalThis & { containerLoaderCodexProcess?: ProcessManager };
export const codexProcess = host.containerLoaderCodexProcess ??= (() => {
  const manager = new ProcessManager();
  process.once("exit", () => manager.dispose());
  return manager;
})();
