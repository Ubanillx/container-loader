"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CircleCheck, PanelLeftClose } from "lucide-react";
import { Tabs } from "radix-ui";
import { translate, useT } from "@/lib/i18n/useT";
import { useAppStore } from "@/lib/store";
import { cancelAutoCompute } from "@/lib/compute";
import type { Lang } from "@/lib/packing/types";
import { WorkspaceHeader } from "./WorkspaceHeader";
import { MobileActionDock } from "./MobileActionDock";
import { ActionBar } from "./ActionBar";
import { ComputingOverlay } from "./ComputingOverlay";
import { EmptyHint } from "./EmptyHint";
import { LeftRail } from "./LeftRail";
import { useWorkbenchLayout } from "./useWorkbenchLayout";
import { ContainerSetupCard } from "@/components/setup/ContainerSetupCard";
import { GoodsPanel } from "@/components/goods/GoodsPanel";
import { ManualPanel } from "@/components/manual/ManualPanel";
import { Viewer3D } from "@/components/viewer/Viewer3D";
import { ResultsDock } from "@/components/results/ResultsDock";
import { GuideStatus } from "@/components/results/LoadingGuide";
import { useGuideSession } from "@/components/results/useGuideSession";
import { ContainerSwitcher } from "@/components/results/ContainerSwitcher";
import { FleetSummaryBar } from "@/components/results/FleetSummaryBar";
import { deriveSkuDistribution } from "@/components/results/skuDistribution";
import { Button } from "@/components/ui/Button";
import { Splitter } from "@/components/ui/Splitter";
import { DOCK_SNAP, LEFT_SNAP, useLayoutStore } from "@/lib/layoutStore";
import { useWorkspacePersistence } from "@/lib/persistence";
import { useMcpWorkbenchSync } from "@/lib/mcp/useMcpWorkbenchSync";
import type { WorkspaceEvent } from "@/lib/mcp/events";

function parseLang(raw: string | null): Lang {
  const v = (raw || "zh-CN").toLowerCase();
  return v.startsWith("ja") ? "ja" : v.startsWith("en") ? "en" : "zh-CN";
}

export function ContainerLoaderApp() {
  const { t, lang } = useT();
  const setLang = useAppStore((s) => s.setLang);
  const isMobile = useAppStore((s) => s.isMobile);
  const setIsMobile = useAppStore((s) => s.setIsMobile);
  const mobilePanel = useAppStore((s) => s.mobilePanel);
  const mode = useAppStore((s) => s.mode);
  const result = useAppStore((s) => s.result);
  const calcState = useAppStore((s) => s.calcState);
  const computing = useAppStore((s) => s.computing);
  const [manualTab, setManualTab] = useState<"goods" | "manual">("manual");
  const workspaceRef = useRef<HTMLDivElement>(null);
  const [revealDock, setRevealDock] = useState(false);
  useWorkspacePersistence();
  const onMcpEvent = useCallback((event: WorkspaceEvent) => {
    for (const command of event.uiCommands) {
      if (command.type === "open_panel" && command.manualTab && useAppStore.getState().mode === "manual") setManualTab(command.manualTab);
    }
    if (event.uiCommands.some((command) => command.type === "focus_sku" || command.type === "show_result" ||
      (command.type === "open_panel" && (command.dockMaximized || command.dockCollapsed === false || (command.dockTab !== undefined && command.dockCollapsed !== true))))) {
      setRevealDock(true);
    }
  }, []);
  const mcpToast = useMcpWorkbenchSync(onMcpEvent);
  const remoteFocus = useAppStore((s) => s.skuFocus);
  const layout = useWorkbenchLayout({ workspaceRef, manual: mode === "manual", isMobile, hasResult: Boolean(result), revealDock });
  const [editFocus, setEditFocus] = useState<{ id: number; field: "name" | "weight" } | null>(null);
  const [unplacedTarget, setUnplacedTarget] = useState<{ id: number | null } | null>(null);
  const [detailTarget, setDetailTarget] = useState<{ id: number } | null>(null);
  const distribution = useMemo(() => deriveSkuDistribution(result), [result]);
  const guideControl = useGuideSession();
  const urlLang = parseLang(useSearchParams().get("lang"));

  useEffect(() => {
    setLang(urlLang);
  }, [urlLang, setLang]);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = translate(lang, "app.title");
  }, [lang]);

  useEffect(() => {
    const mq = window.matchMedia("(max-width:1023.98px)");
    const apply = () => {
      setIsMobile(mq.matches);
      document.documentElement.classList.toggle("m-ui", mq.matches);
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [setIsMobile]);

  useEffect(() => {
    if (isMobile) {
      document.documentElement.dataset.mPanel = mobilePanel;
    } else {
      delete document.documentElement.dataset.mPanel;
    }
  }, [isMobile, mobilePanel]);

  useEffect(() => {
    const onPageHide = () => cancelAutoCompute();
    window.addEventListener("pagehide", onPageHide);
    return () => window.removeEventListener("pagehide", onPageHide);
  }, []);

  useEffect(() => {
    if (!editFocus) return;
    let focusFrame = 0;
    const frame = requestAnimationFrame(() => {
      focusFrame = requestAnimationFrame(() => {
        const input = document.querySelector<HTMLInputElement>(`#leftCol [data-id="${editFocus.id}"] input[data-f="${editFocus.field}"]`);
        input?.focus({ preventScroll: true });
        input?.scrollIntoView({ block: "nearest", inline: "nearest" });
      });
    });
    return () => { cancelAnimationFrame(frame); cancelAnimationFrame(focusFrame); };
  }, [editFocus]);

  useEffect(() => {
    const target = remoteFocus?.goodId ?? detailTarget?.id;
    if (target === undefined) return;
    const frame = requestAnimationFrame(() => {
      const row = workspaceRef.current?.querySelector<HTMLElement>(`[data-detail-sku="${target}"]`);
      if (row?.getClientRects().length) row.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [detailTarget, remoteFocus]);

  const selectGood = (id: number) => {
    useAppStore.getState().setSelectedGoodId(id);
    setManualTab("goods");
  };

  const editGood = (id: number, field: "name" | "weight" = "name") => {
    selectGood(id);
    layout.setLeftCollapsed(false);
    if (isMobile) useAppStore.getState().setMobilePanel("setup");
    setEditFocus({ id, field });
  };
  const editWeight = (id: number) => editGood(id, "weight");

  const showUnplaced = (id: number | null = null) => {
    if (id !== null) selectGood(id);
    useLayoutStore.setState({ dockTab: "unplaced", dockCollapsed: false });
    setRevealDock(true);
    if (isMobile) useAppStore.getState().setMobilePanel("result");
    setUnplacedTarget({ id });
  };

  const showSkuInContainer = (id: number, index: number, keepPreview = false) => {
    useAppStore.getState().focusSkuInContainer(index, id);
    useLayoutStore.setState({ dockTab: "detail", dockCollapsed: false });
    setRevealDock(true);
    if (isMobile && !keepPreview) useAppStore.getState().setMobilePanel("result");
    setDetailTarget({ id });
  };

  const collapseLeft = () => layout.setLeftCollapsed(true);

  return (
    <div className="tool-shell">
      <WorkspaceHeader
        setup={isMobile ? null : <ContainerSetupCard mobile={false} />}
        actions={isMobile ? null : <ActionBar />}
        onEditWeight={editWeight}
      />
      <div className="workspace" ref={workspaceRef} data-left={layout.leftCollapsed ? "collapsed" : "open"}
        data-dock={layout.dockCollapsed ? "collapsed" : layout.dockMax ? "max" : "open"}>
        <aside
          id="leftCol"
          role={isMobile ? "tabpanel" : undefined}
          aria-labelledby={isMobile ? "mTab-setup" : undefined}
        >
          {isMobile ? <ContainerSetupCard mobile /> : null}
          {layout.leftCollapsed ? <LeftRail onExpand={() => layout.setLeftCollapsed(false)}
            onSelectGood={(id) => { selectGood(id); layout.setLeftCollapsed(false); }} onEditWeight={editWeight} /> : null}
          <Tabs.Root className="rail-tabs" value={mode === "manual" ? manualTab : "goods"} onValueChange={(value) => setManualTab(value === "goods" ? "goods" : "manual")}>
            {mode === "manual" ? (
              <div className="rail-mode-head" data-cargo-active={manualTab === "goods"}>
                <Tabs.List className="segmented-control rail-tab-list" aria-label={t("action.modesAria")}>
                  <Tabs.Trigger className="segmented-item" value="goods">{t("goods.title")}</Tabs.Trigger>
                  <Tabs.Trigger className="segmented-item" value="manual">{t("action.manual")}</Tabs.Trigger>
                </Tabs.List>
                {!isMobile && manualTab === "manual" ? <Button variant="ghost" size="xs" className="workspace-icon" data-left-collapse=""
                  title={t("layout.leftCollapse")} aria-label={t("layout.leftCollapse")} aria-controls="leftCol" aria-expanded
                  onClick={collapseLeft}><PanelLeftClose size={16} aria-hidden="true" /></Button> : null}
              </div>
            ) : null}
            <Tabs.Content value="goods" forceMount className="rail-goods" role={mode === "auto" ? "presentation" : undefined}>
            <GoodsPanel stale={guideControl.stale} onCollapse={collapseLeft} distribution={distribution.skus} onShowContainer={showSkuInContainer} onShowUnplaced={showUnplaced} />
            </Tabs.Content>
            {mode === "manual" ? <Tabs.Content value="manual" forceMount className="rail-manual"><ManualPanel /></Tabs.Content> : null}
          </Tabs.Root>
        </aside>

        <Splitter className="splitter-left" orientation="vertical" targetRef={workspaceRef} cssVar="--left-w"
          value={layout.leftWidth} {...layout.left} collapsed={layout.leftCollapsed} collapseBelow={LEFT_SNAP}
          onCommit={layout.resizeLeft} onCollapse={() => layout.setLeftCollapsed(!layout.leftCollapsed)}
          ariaControls="leftCol" ariaLabel={t("layout.leftResize")} />

        <div className="stage-column">
          {result && <div className="stage-result-bar">
            <FleetSummaryBar result={result} unplacedCount={distribution.unplacedCount} onShowUnplaced={() => showUnplaced()} />
            <div className="stage-current">
              <ContainerSwitcher containers={result.containers} />
              <GuideStatus control={guideControl} open={() => {
                useLayoutStore.setState({ dockTab: "guide", dockCollapsed: false });
                setRevealDock(true);
                if (isMobile) useAppStore.getState().setMobilePanel("result");
              }} />
            </div>
          </div>}
          <div id="midCol" role={isMobile ? "tabpanel" : undefined} aria-labelledby={isMobile ? "mTab-preview" : undefined}>
            {result && result.containers.length > 0 ? <Viewer3D distribution={distribution.skus} guideFrame={guideControl.frame}
              onShowContainer={(id, index) => showSkuInContainer(id, index, true)} onShowUnplaced={showUnplaced} /> : <EmptyHint noPlacement={!!result} result={guideControl.stale ? null : result} />}
          </div>
          {result ? <Splitter className="splitter-dock" orientation="horizontal" reverse targetRef={workspaceRef} cssVar="--dock-h"
            value={layout.dockHeight} {...layout.dock} collapsed={layout.dockCollapsed} collapseBelow={DOCK_SNAP} disabled={!layout.dock.fits}
            onCommit={layout.resizeDock} onCollapse={layout.toggleDock} ariaControls="evidenceDock" ariaLabel={t("layout.dockResize")} /> : null}
          <ResultsDock control={guideControl} collapsed={layout.dockCollapsed} maximized={layout.dockMax} canExpand={layout.dock.fits || revealDock} onToggle={layout.toggleDock}
            onToggleMax={layout.toggleDockMax} onSelectGood={selectGood} onEditGood={editGood} distribution={distribution} unplacedTarget={unplacedTarget} />
          <ComputingOverlay />
        </div>
      </div>
      <p id="calcState" className={!computing && calcState && !calcState.startsWith(t("calc.complete")) ? "workspace-status" : "sr-only"} role="status">{calcState}</p>
      <div className="mcp-toast-region" role="status" aria-live="polite">
        {mcpToast && <div className="mcp-toast"><CircleCheck size={16} aria-hidden="true" />{t("lab.mcpToast", { tool: t(`lab.tool.${mcpToast.sourceTool}`) })}</div>}
      </div>
      {isMobile ? <MobileActionDock control={guideControl} /> : null}
    </div>
  );
}
