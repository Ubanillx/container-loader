"use client";

import type { ReactNode } from "react";

/** 分节卡头（对应旧版 section.tool-card 的 sec-head 结构） */
export function SectionCard({
  id,
  num,
  title,
  hint,
  children,
  className,
  headExtra,
}: {
  id?: string;
  num?: ReactNode;
  title: ReactNode;
  hint?: ReactNode;
  headExtra?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section id={id} className={className ? `tool-card ${className}` : "tool-card"}>
      <div className="sec-head">
        {num !== undefined ? <span className="sec-num">{num}</span> : null}
        <h2>{title}</h2>
        {hint !== undefined ? <span className="sec-hint hidden xl:inline">{hint}</span> : null}
        {headExtra}
      </div>
      {children}
    </section>
  );
}
