import "server-only";

import type { WorkspaceEvent } from "@/lib/mcp/events";

export type RpcId = number | string;
export interface RpcNotification { method: string; params?: Record<string, unknown> }
export interface RpcServerRequest extends RpcNotification { id: RpcId }
export interface InitializeResponse { userAgent: string }
export interface CodexModel {
  id: string;
  model: string;
  displayName: string;
  isDefault: boolean;
  hidden: boolean;
  inputModalities?: string[];
  supportedReasoningEfforts?: Array<{ reasoningEffort: string }>;
  defaultReasoningEffort?: string | null;
}
export interface CodexStatus {
  runtime: "codex-app-server";
  connected: boolean;
  configured: boolean;
  version: string | null;
  model: string | null;
  defaultEffort?: string | null;
  visionModel: string | null;
  models: CodexModel[];
  mcpConnected: boolean;
  mcpToolCount: number;
  mcpToolNames?: string[];
  mcpUrl: string;
  configAutoReload?: boolean;
  error?: string;
  diagnostics?: string[];
}
export type TurnStatus = "completed" | "interrupted" | "failed" | "inProgress";
export interface CodexThread { id: string; model: string }
export interface CodexThreadSummary {
  id: string;
  name: string | null;
  preview: string;
  model: string | null;
  reasoningEffort: string | null;
  createdAt: number;
  updatedAt: number;
}
export interface CodexHistoryAttachment {
  kind: "file" | "image";
  name: string;
  fileId?: string;
  sizeBytes?: number;
  url?: string;
}
export interface CodexHistoryTurn {
  id: string;
  prompt: string;
  startedAt: number;
  attachments: CodexHistoryAttachment[];
  items: ({ kind: "reply"; id: string; text: string } | { kind: "tool"; id: string; step: CodexToolStep })[];
  status: TurnStatus;
  failed?: string;
}
export interface CodexTurn {
  id: string;
  status: TurnStatus;
  error?: { message?: string } | null;
}
export interface CodexToolStep {
  id: string;
  server: string;
  tool: string;
  status: "inProgress" | "completed" | "failed";
  arguments?: unknown;
  durationMs?: number;
  summary?: string;
  outcome?: { key: string; values?: Record<string, number> };
  error?: string;
}
export type CodexEvent = WorkspaceEvent |
  { type: "meta"; threadId: string; turnId: string; model: string } |
  { type: "turn_started"; threadId: string; turnId: string } |
  { type: "delta"; itemId: string; delta: string } |
  ({ type: "tool_started" | "tool_completed" } & CodexToolStep) |
  { type: "turn_completed"; threadId: string; turnId: string; status: TurnStatus } |
  { type: "error"; error: string };
export type CodexUserInput = { type: "text"; text: string; text_elements: [] } | { type: "image"; url: string };
