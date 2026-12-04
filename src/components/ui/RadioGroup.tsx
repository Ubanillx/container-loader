"use client";

import type { ComponentProps } from "react";
import { RadioGroup as RadixRadioGroup } from "radix-ui";

export const RadioGroup = RadixRadioGroup.Root;

export function RadioItem(props: Omit<ComponentProps<typeof RadixRadioGroup.Item>, "className" | "children">) {
  return (
    <RadixRadioGroup.Item {...props} className="radio-field">
      <RadixRadioGroup.Indicator className="radio-dot" />
    </RadixRadioGroup.Item>
  );
}
