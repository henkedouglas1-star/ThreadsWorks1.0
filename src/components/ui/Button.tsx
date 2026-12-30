import React from "react";
import { Loader2 } from "lucide-react";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "tertiary"
  | "ghost"
  | "destructive"
  | "premium"
  | "ai";

export type ButtonSize = "sm" | "md" | "lg" | "icon";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "tw-surface-satin text-white font-semibold border border-indigo-500/30",
  secondary:
    "bg-bg-card hover:bg-bg-card-hover text-text-primary border border-border-primary shadow-2xs font-semibold",
  tertiary:
    "bg-brand-surface hover:bg-brand-surface-hover text-brand-text-strong border border-brand-border font-semibold",
  ghost:
    "bg-transparent hover:bg-bg-card-hover text-text-secondary hover:text-text-primary font-medium",
  destructive:
    "bg-status-danger-bg hover:brightness-95 text-status-danger-text border border-status-danger-border font-semibold",
  premium:
    "tw-gradient-pro text-white font-bold shadow-md shadow-indigo-600/25 hover:brightness-105 border border-violet-400/30",
  ai:
    "tw-gradient-ai text-white font-bold shadow-md shadow-violet-600/25 hover:brightness-105 border border-cyan-300/30"
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "min-h-[36px] px-3 py-1.5 text-xs rounded-[10px] gap-1.5",
  md: "min-h-[44px] px-4 py-2.5 text-sm rounded-[11px] gap-2",
  lg: "min-h-[48px] px-6 py-3 text-sm sm:text-base rounded-[12px] gap-2",
  icon: "h-10 w-10 p-0 rounded-[10px]"
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = "primary",
    size = "md",
    loading = false,
    disabled,
    leftIcon,
    rightIcon,
    className = "",
    children,
    type = "button",
    ...rest
  },
  ref
) {
  const isDisabled = Boolean(disabled || loading);

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      className={`inline-flex items-center justify-center whitespace-nowrap transition-all duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.99] ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
      ) : (
        leftIcon
      )}
      {children}
      {!loading && rightIcon}
    </button>
  );
});
