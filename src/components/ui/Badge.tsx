import React from "react";

export type BadgeVariant =
  | "default"
  | "brand"
  | "pro"
  | "ai"
  | "success"
  | "warning"
  | "danger"
  | "info";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

const BADGE_CLASSES: Record<BadgeVariant, string> = {
  default: "bg-bg-card-hover text-text-secondary border-border-primary",
  brand: "bg-brand-surface text-brand-text-strong border-brand-border",
  pro: "tw-gradient-pro text-white border-transparent shadow-xs",
  ai: "tw-gradient-ai text-white border-transparent shadow-xs",
  success: "bg-status-success-bg text-status-success-text border-status-success-border",
  warning: "bg-status-warning-bg text-status-warning-text border-status-warning-border",
  danger: "bg-status-danger-bg text-status-danger-text border-status-danger-border",
  info: "bg-status-info-bg text-status-info-text border-status-info-border"
};

export function Badge({
  variant = "default",
  className = "",
  children,
  ...rest
}: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-tight whitespace-nowrap ${BADGE_CLASSES[variant]} ${className}`}
      {...rest}
    >
      {children}
    </span>
  );
}
