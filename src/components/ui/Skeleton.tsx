import React from "react";
import { Card } from "./Card";

export function Skeleton({ className = "h-4 w-full" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-lg bg-bg-card-hover ${className}`}
    />
  );
}

export function EmptyStateCard({
  icon,
  title,
  description,
  action
}: {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <Card variant="empty" padding="lg" className="space-y-3">
      {icon && (
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-surface text-brand-text border border-brand-border">
          {icon}
        </div>
      )}
      <div className="space-y-1 max-w-md mx-auto">
        <h3 className="text-base font-bold text-text-primary">{title}</h3>
        <p className="text-xs sm:text-sm text-text-secondary leading-relaxed">{description}</p>
      </div>
      {action && <div className="pt-1">{action}</div>}
    </Card>
  );
}
