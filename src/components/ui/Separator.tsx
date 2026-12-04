"use client";

import { Separator as RadixSeparator } from "radix-ui";

export function Separator({ className, orientation = "horizontal" }: { className?: string; orientation?: "horizontal" | "vertical" }) {
  return <RadixSeparator.Root decorative orientation={orientation} className={className ?? "hairline"} />;
}
