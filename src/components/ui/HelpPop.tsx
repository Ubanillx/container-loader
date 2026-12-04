"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

/** 帮助弹层（对应原版 .help-dot/.help-pop：悬停/聚焦显示，点击固定，点外关闭） */
export function HelpPop({
  ariaLabel,
  children,
}: {
  ariaLabel: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);

  const closeOnOutside = useCallback((e: MouseEvent) => {
    if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
  }, []);

  useEffect(() => {
    if (!open) return;
    document.addEventListener("click", closeOnOutside);
    return () => document.removeEventListener("click", closeOnOutside);
  }, [open, closeOnOutside]);

  return (
    <span
      ref={ref}
      className={`help-dot${open ? " open" : ""}`}
      tabIndex={0}
      role="button"
      aria-label={ariaLabel}
      onClick={(e) => {
        e.preventDefault();
        setOpen((v) => !v);
      }}
    >
      ?
      <span className="help-pop">{children}</span>
    </span>
  );
}
