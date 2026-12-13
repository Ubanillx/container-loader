"use client";

import { ActionBar } from "./ActionBar";
import { GuideControls } from "@/components/results/LoadingGuide";
import type { GuideSession } from "@/components/results/useGuideSession";

/** 移动端底部操作坞（原版把桌面操作栏整体移入 #mActionDock） */
export function MobileActionDock({ control }: { control: GuideSession }) {
  return (
    <div id="mActionDock">
      {control.session ? <GuideControls control={control} /> : <ActionBar />}
    </div>
  );
}
