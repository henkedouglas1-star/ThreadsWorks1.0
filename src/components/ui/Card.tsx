import React from "react";

export type CardVariant =
  | "default"
  | "elevated"
  | "interactive"
  | "ai"
  | "editorial"
  | "empty";

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  padding?: "none" | "sm" | "md" | "lg";
}

const VARIANT_CLASSES: Record<CardVariant, string> = {
  default:
    "bg-bg-card border border-border-primary shadow-[var(--shadow-level-1)]",
  elevated:
    "tw-surface-elevated",
  interactive:
    "tw-surface-elevated hover:border-indigo-400/60 dark:hover:border-indigo-400/50 hover:-translate-y-0.5 transition-all duration-200 cursor-pointer",
  ai:
    "tw-surface-ai",
  editorial:
    "tw-surface-editorial",
  empty:
    "bg-bg-card/60 border border-dashed border-border-primary text-center"
};

const PADDING_CLASSES: Record<NonNullable<CardProps["padding"]>, string> = {
  none: "",
  sm: "p-3.5 sm:p-4",
  md: "p-5 sm:p-6",
  lg: "p-6 sm:p-8"
};

export function Card({
  variant = "default",
  padding = "md",
  className = "",
  children,
  ...rest
}: CardProps) {
  return (
    <div
      className={`rounded-2xl ${VARIANT_CLASSES[variant]} ${PADDING_CLASSES[padding]} ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}
