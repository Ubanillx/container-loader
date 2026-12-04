"use client";

import type { ComponentProps } from "react";

const variants = {
  primary: "btn-primary",
  soft: "btn-soft",
  danger: "btn-danger",
  excel: "btn-xls",
  pdf: "btn-pdf",
  ghost: "btn-ghost",
};

const sizes = { xs: "btn-xs", sm: "btn-sm", lg: "btn-lg" };

type ButtonProps = ComponentProps<"button"> & {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
};

export function Button({ variant = "soft", size = "sm", type = "button", className, ...props }: ButtonProps) {
  return <button type={type} className={["btn", variants[variant], sizes[size], className].filter(Boolean).join(" ")} {...props} />;
}
