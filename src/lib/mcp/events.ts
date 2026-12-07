import type { WorkspaceSnapshot } from "@/lib/persistence";

export type WorkbenchCommand =
  | { type: "select_container"; index: number }
  | { type: "focus_sku"; index: number; goodId: number }
  | { type: "open_panel"; dockTab?: "summary" | "detail" | "unplaced"; dockCollapsed?: boolean; leftCollapsed?: boolean }
  | { type: "show_result" }
  | { type: "refresh_history" };

interface WorkspaceEventBase {
  clientId: string;
  updatedAt: number;
  uiCommands: WorkbenchCommand[];
  sourceTool: string;
  summary: string;
}

export type WorkspaceEvent = WorkspaceEventBase & (
  | { type: "workspace_sync"; snapshot: WorkspaceSnapshot }
  | { type: "ui_command" }
);
