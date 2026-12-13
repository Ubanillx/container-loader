import { useEffect, useMemo, useState } from "react";
import { useLayoutStore } from "@/lib/layoutStore";
import { containerGuide, type ContainerGuide } from "@/lib/packing/loadingGuide";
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
  const guides = useMemo(() => {
    if (!result || stale) return [];
    const build = (container: NonNullable<typeof result>['containers'][number], index: number) =>
      containerGuide(container, index, goods, result.wonOrder);
    if (overview) return result.containers.map(build);
    const container = result.containers[active];
    return container ? [build(container, active)] : [];
  }, [active, goods, overview, result, stale]);
  const guide = overview ? undefined : guides[0];
  const visible = tab === "guide" && (panel ? panel !== "setup" : !collapsed) && !computing;
  const session = visible && guide && playback?.guide === guide ? playback : null;
  const step = session?.guide.steps[session.index];
  const last = session ? session.index === session.guide.steps.length - 1 : false;
  const frame = useMemo(() => {
    if (!step || !guide) return;
    const done = new Set(guide.steps.slice(0, step.index - 1).flatMap((part) => part.itemIndices));
    return { done, current: new Set(step.itemIndices), step };
  }, [guide, step]);

  useEffect(() => {
    if (!session?.playing) return;
    const timer = window.setTimeout(() => {
      setPlayback((current) => {
        if (current !== session) return current;
        const index = session.index + 1;
        return { ...session, index, playing: index < session.guide.steps.length - 1 };
      });
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [session]);

  function go(index: number, playing = false) {
    if (!guide || guide.blocked || !guide.steps[index] || computing) return;
    setPlayback({ guide, index, playing, checked: playback?.guide === guide ? playback.checked : new Set() });
    useAppStore.getState().setSelection(null);
  }
  function toggleCheck() {
    if (!session) return;
    const checked = new Set(session.checked);
    if (checked.has(session.index)) checked.delete(session.index);
    else checked.add(session.index);
    setPlayback({ ...session, playing: false, checked });
  }
  return { guides, stale, computing, session, step, frame, last, go, toggleCheck, close: () => setPlayback(null) };
}

export type GuideSession = ReturnType<typeof useGuideSession>;
