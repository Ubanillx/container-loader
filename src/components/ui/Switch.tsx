"use client";

import { Switch as RadixSwitch } from "radix-ui";

interface SwitchProps {
  id?: string;
  ariaLabel?: string;
  dataF?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  variant?: "default" | "dark";
}

export function Switch({ id, ariaLabel, dataF, checked, onCheckedChange, disabled, variant = "default" }: SwitchProps) {
  return (
    <RadixSwitch.Root id={id} aria-label={ariaLabel} data-f={dataF} className="switch-field" data-variant={variant}
      checked={checked} onCheckedChange={onCheckedChange} disabled={disabled}>
      <RadixSwitch.Thumb className="switch-thumb" />
    </RadixSwitch.Root>
  );
}
