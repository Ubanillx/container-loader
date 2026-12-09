import type { WorkspaceSnapshot } from "@/lib/persistence";
import type { DockTab } from "@/lib/layoutStore";
import type { ManualRowError } from "@/lib/packing/types";
import type { HistorySummary } from "@/lib/server/historyDb";

export type WorkbenchCommand =
  | { type: "select_container"; index?: number; viewScope?: "single" | "all" }
  | { type: "focus_sku"; index: number; goodId: number }
  | { type: "workspace_settings"; patch: Partial<Pick<WorkspaceSnapshot, "unit" | "shade" | "hudCollapsed" | "detailCollapsed" | "selectedGoodId">> }
  | { type: "open_panel"; dockTab?: DockTab; dockCollapsed?: boolean; leftCollapsed?: boolean; dockMaximized?: boolean; manualTab?: "goods" | "manual" }
  | { type: "manual_validation"; errors: ManualRowError[]; okCount: number; errorKeys: number[] }
  | { type: "clear_manual_validation" }
  | { type: "show_result" }
  | { type: "refresh_history"; deletedId?: string; clearUnpinned?: boolean; deletedIds?: string[]; updated?: HistorySummary };

export function isViewSelection(commands: WorkbenchCommand[]): boolean {
  const changesView = ({ type }: WorkbenchCommand) => type === "select_container" || type === "focus_sku" || type === "workspace_settings";
  return commands.some(changesView) && commands.every((command) =>
    changesView(command) || command.type === "open_panel" || command.type === "refresh_history");
}

interface WorkspaceEventBase {
  clientId: string;
  updatedAt: number;
  uiCommands: WorkbenchCommand[];
  sourceTool: string;
  summary: string;
}

export type WorkspaceEvent = WorkspaceEventBase & (
  | { type: "workspace_sync"; snapshot: WorkspaceSnapshot; restoreSnapshot?: boolean }
  | { type: "ui_command"; persisted?: boolean }
);
