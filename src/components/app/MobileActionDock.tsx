"use client";

import { ActionBar } from "./ActionBar";

/** 移动端底部操作坞（原版把桌面操作栏整体移入 #mActionDock） */
export function MobileActionDock() {
  return (
    <div id="mActionDock">
      <ActionBar />
    </div>
  );
}
