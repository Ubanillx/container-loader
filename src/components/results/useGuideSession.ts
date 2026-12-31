import { useCallback, useEffect, useMemo, useState } from "react";
import { useLayoutStore } from "@/lib/layoutStore";
import { containerGuide, fleetGuideRoutes, type ContainerGuide } from "@/lib/packing/loadingGuide";
import { isPackingResultExportable } from "@/lib/packing/resultSignature";
import { useAppStore } from "@/lib/store";

interface Playback {
  guide: ContainerGuide;
  index: number;
  playing: boolean;
  checked: Set<number>;
}

export function useGuideSession() {
  const result = useAppStore((s) => s.result);
  const goods = useAppStore((s) => s.goods);
  const active = useAppStore((s) => s.activeContainer);
  const overview = useAppStore((s) => s.viewScope === "all" && (s.result?.containers.length ?? 0) > 1);
  const stale = useAppStore((s) => Boolean(s.result && !isPackingResultExportable(s)));
  const computing = useAppStore((s) => s.computing);
  const panel = useAppStore((s) => s.isMobile && s.mobilePanel);
  const tab = useLayoutStore((s) => s.dockTab);
  const collapsed = useLayoutStore((s) => s.dockCollapsed);
  const [playback, setPlayback] = useState<Playback | null>(null);
  const fleetOrder = Boolean(result?.spec.manualGroupOrder && result.containers.length > 1);
  const single = overview || fleetOrder ? null : active;
  const available = useMemo(() => {
    if (!result || stale) return [];
    const build = (container: NonNullable<typeof result>['containers'][number], index: number) =>
      containerGuide(container, index, goods, result.wonOrder);
    if (single === null) return result.containers.map(build);
    const container = result.containers[single];
    return container ? [build(container, single)] : [];
  }, [single, goods, result, stale]);
  const guides = overview ? available : available.filter(g => g.index === active);
  const routes = useMemo(() => fleetOrder && !available.some(g => g.blocked)
    ? fleetGuideRoutes(available) : [], [available, fleetOrder]);
  const timeline = useMemo(() => routes.flatMap(({ guide, steps }) => steps.map(step => ({ guide, step }))), [routes]);
  const guide = overview ? undefined : guides[0];
  const visible = tab === "guide" && (panel ? panel !== "setup" : !collapsed) && !computing;
  const session = visible && guide && playback?.guide === guide ? playback : null;
  const step = session ? timeline[session.index]?.step ?? session.guide.steps[session.index] : undefined;
  const total = timeline.length || guide?.steps.length || 0;
  const last = session?.index === total - 1;
  const frame = useMemo(() => {
    if (!step || !guide) return;
    const done = new Set(guide.steps.slice(0, step.index - 1).flatMap((part) => part.itemIndices));
    return { done, current: new Set(step.itemIndices), step };
  }, [guide, step]);

  const go = useCallback((index: number, playing = false) => {
    const target = timeline[index]?.guide ?? guide;
    if (!target || target.blocked || index < 0 || index >= total || computing) return;
    const store = useAppStore.getState();
    if (store.activeContainer !== target.index || overview) store.setActiveContainer(target.index);
    store.setSelection(null);
    const previous = session ?? (playback?.guide === target ? playback : null);
    setPlayback({ guide: target, index, playing, checked: previous?.checked ?? new Set() });
  }, [computing, guide, overview, playback, session, timeline, total]);

  function start(item: ContainerGuide["steps"][number]) {
    go(timeline.length ? timeline.findIndex(frame => frame.step === item) : item.index - 1);
  }

  useEffect(() => {
    if (!session?.playing) return;
    const timer = window.setTimeout(() => {
      go(session.index + 1, session.index + 2 < total);
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [go, session, total]);

  function toggleCheck() {
    if (!session) return;
    const checked = new Set(session.checked);
    if (checked.has(session.index)) checked.delete(session.index);
    else checked.add(session.index);
    setPlayback({ ...session, playing: false, checked });
  }
  return { guides, routes, total, start, stale, computing, session, step, frame, last, go, toggleCheck, close: () => setPlayback(null) };
}

export type GuideSession = ReturnType<typeof useGuideSession>;
