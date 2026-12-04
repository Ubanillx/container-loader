"use client";

import { useT } from "@/lib/i18n/useT";

/** 3D 区空状态（对应原版 #emptyHint，生成方案后隐藏） */
export function EmptyHint() {
  const { t } = useT();
  return (
    <div id="emptyHint" className="empty-hint">
      <div className="empty-ico">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="30"
          height="30"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m7.5 4.27 9 5.15" />
          <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
          <path d="m3.3 7 8.7 5 8.7-5" />
          <path d="M12 22V12" />
        </svg>
      </div>
      <div className="empty-title">{t("empty.title")}</div>
      <div className="empty-desc">{t("empty.desc")}</div>
    </div>
  );
}
