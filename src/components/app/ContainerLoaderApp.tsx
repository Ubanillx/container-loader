"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { translate, useT } from "@/lib/i18n/useT";
import { useAppStore } from "@/lib/store";
import { cancelAutoCompute } from "@/lib/compute";
import type { Lang } from "@/lib/packing/types";
import { MobileTabs } from "./MobileTabs";
import { MobileActionDock } from "./MobileActionDock";
import { ActionBar } from "./ActionBar";
import { EmptyHint } from "./EmptyHint";
import { ContainerSetupCard } from "@/components/setup/ContainerSetupCard";
import { GoodsPanel } from "@/components/goods/GoodsPanel";
import { ManualPanel } from "@/components/manual/ManualPanel";
import { AiLabPanel } from "@/components/lab/AiLabPanel";
import { Viewer3D } from "@/components/viewer/Viewer3D";
import { FeedbackCard } from "@/components/feedback/FeedbackCard";
import { SummaryArea } from "@/components/results/SummaryArea";
import { DetailArea } from "@/components/results/DetailArea";

function parseLang(raw: string | null): Lang {
  const v = (raw || "zh-CN").toLowerCase();
  return v.startsWith("ja") ? "ja" : v.startsWith("en") ? "en" : "zh-CN";
}

export function ContainerLoaderApp() {
  const { lang } = useT();
  const setLang = useAppStore((s) => s.setLang);
  const isMobile = useAppStore((s) => s.isMobile);
  const setIsMobile = useAppStore((s) => s.setIsMobile);
  const mobilePanel = useAppStore((s) => s.mobilePanel);
  const mode = useAppStore((s) => s.mode);
  const result = useAppStore((s) => s.result);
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

  return (
    <div className="tool-shell w-full p-2 lg:px-3 lg:py-4">
      <MobileTabs />
      <div className="workspace flex flex-col lg:flex-row gap-4 lg:gap-5 items-start">
        <div
          id="leftCol"
          className="nice-scroll w-full lg:w-[360px] xl:w-[380px] lg:shrink-0 lg:self-start lg:max-h-[calc(100vh-3rem)] lg:overflow-y-auto space-y-3.5 lg:pr-1"
        >
          <ContainerSetupCard />
          <GoodsPanel />
          {mode === "manual" ? <ManualPanel /> : null}
          <AiLabPanel />
          {!isMobile ? <ActionBar /> : null}
        </div>

        <div id="midCol" className="flex w-full flex-col gap-4 lg:flex-1 lg:min-w-0">
          {!result ? <EmptyHint /> : null}
          {result && result.containers.length > 0 ? <Viewer3D /> : null}
        </div>

        <div
          id="rightCol"
          className="nice-scroll w-full lg:w-[320px] lg:shrink-0 lg:self-start lg:max-h-[calc(100vh-3rem)] lg:overflow-y-auto space-y-4 lg:pl-1"
        >
          <FeedbackCard />
          {result ? (
            <>
              <SummaryArea />
              <DetailArea />
            </>
          ) : null}
        </div>
      </div>
      {isMobile ? <MobileActionDock /> : null}
    </div>
  );
}
