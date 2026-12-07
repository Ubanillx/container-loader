"use client";

import { Check } from "lucide-react";
import { Checkbox as RadixCheckbox } from "radix-ui";

interface CheckboxProps {
  id?: string;
  ariaLabel?: string;
  dataF?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
}

export function Checkbox({ id, ariaLabel, dataF, checked, onCheckedChange, disabled }: CheckboxProps) {
  return (
    <RadixCheckbox.Root id={id} aria-label={ariaLabel} data-f={dataF} className="check-field" checked={checked}
      onCheckedChange={(next) => onCheckedChange(next === true)} disabled={disabled}>
      <RadixCheckbox.Indicator><Check size={11} strokeWidth={2.5} aria-hidden="true" /></RadixCheckbox.Indicator>
    </RadixCheckbox.Root>
  );
}
