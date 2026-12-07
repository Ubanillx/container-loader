"use client";

import { Check, ChevronDown } from "lucide-react";
import { Select } from "radix-ui";
import type { ReactNode } from "react";

interface SelectFieldProps {
  id?: string;
  ariaLabel?: string;
  dataF?: string;
  value: string;
  onValueChange: (value: string) => void;
  options: Array<{ value: string; label: string; disabled?: boolean }>;
  disabled?: boolean;
  variant?: "default" | "header" | "compact";
  className?: string;
  placeholder?: string;
  icon?: ReactNode;
  side?: "top" | "bottom";
  menuClassName?: string;
}

export function SelectField({
  id, ariaLabel, dataF, value, onValueChange, options, disabled, variant = "default", className, placeholder,
  icon, side, menuClassName,
}: SelectFieldProps) {
  return (
    <Select.Root value={value} onValueChange={onValueChange} disabled={disabled}>
      <Select.Trigger id={id} aria-label={ariaLabel} data-f={dataF} data-variant={variant}
        className={className ? `select-field ${className}` : "select-field"}>
        {icon}
        <span className="select-field-value">
          <Select.Value placeholder={placeholder}>{options.find((option) => option.value === value)?.label}</Select.Value>
        </span>
        <Select.Icon asChild><ChevronDown size={13} aria-hidden="true" /></Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content className={menuClassName ? `select-menu ${menuClassName}` : "select-menu"}
          position="popper" align="start" side={side} sideOffset={4} collisionPadding={10}>
          <Select.ScrollUpButton className="select-scroll"><ChevronDown size={13} aria-hidden="true" /></Select.ScrollUpButton>
          <Select.Viewport className="select-viewport">
            {options.map((option) => (
              <Select.Item key={option.value} className="select-option" value={option.value} disabled={option.disabled}>
                <Select.ItemText>{option.label}</Select.ItemText>
                <Select.ItemIndicator><Check size={13} aria-hidden="true" /></Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
          <Select.ScrollDownButton className="select-scroll"><ChevronDown size={13} aria-hidden="true" /></Select.ScrollDownButton>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
