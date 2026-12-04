"use client";

import { useRef, type ReactNode } from "react";
import { Tabs } from "radix-ui";

type Item<Value extends string> = {
  value: Value;
  id?: string;
  label: ReactNode;
  dataPanel?: string;
  className?: string;
  controls?: string;
};

export function SegmentedControl<Value extends string>({
  value, onValueChange, items, id, ariaLabel, variant = "subtle", listClassName, activeClassName, asNav = false,
}: {
  value: Value;
  onValueChange: (value: Value) => void;
  items: Item<Value>[];
  id?: string;
  ariaLabel: string;
  variant?: "subtle" | "accent";
  listClassName?: string;
  activeClassName?: string;
  asNav?: boolean;
}) {
  const selectedBeforePointerDown = useRef<Value | null>(null);

  const select = (next: string) => {
    const item = items.find((item) => item.value === next);
    if (item) onValueChange(item.value);
  };
  const listProps = {
    id,
    "aria-label": ariaLabel,
    "data-variant": variant,
    className: ["segmented-control", listClassName].filter(Boolean).join(" "),
  };
  const triggers = items.map((item) => (
    <Tabs.Trigger
      key={item.value}
      value={item.value}
      id={item.id}
      aria-controls={item.controls}
      data-panel={item.dataPanel}
      className={["segmented-item", item.className, value === item.value && activeClassName].filter(Boolean).join(" ")}
      onPointerDown={() => { selectedBeforePointerDown.current = value; }}
      onClick={(event) => {
        // Radix selects on mouse down. Click also covers reselecting and programmatic activation.
        if (event.detail === 0 || value !== item.value || selectedBeforePointerDown.current === item.value) {
          select(item.value);
        }
        selectedBeforePointerDown.current = null;
      }}
    >
      {item.label}
    </Tabs.Trigger>
  ));

  return (
    <Tabs.Root value={value} onValueChange={select} asChild>
      <div className="segmented-root">
        {asNav ? (
          <Tabs.List asChild {...listProps}><nav>{triggers}</nav></Tabs.List>
        ) : (
          <Tabs.List {...listProps}>{triggers}</Tabs.List>
        )}
      </div>
    </Tabs.Root>
  );
}
