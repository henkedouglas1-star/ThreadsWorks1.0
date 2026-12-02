import React, { useEffect, useState } from "react";

export interface ResponsiveBrandHeaderProps {
  /** Primary brand mark + wordmark (always Row 1 left on mobile & left on desktop) */
  brand: React.ReactNode;
  /** Optional inline desktop-only subtitle/pill shown beside brand on md+ */
  brandAccessory?: React.ReactNode;
  /** Primary icon controls (e.g. theme toggle, settings) — Row 1 right on mobile, far right on desktop */
  actions: React.ReactNode;
  /** Membership & status badges (e.g. Founder Access, Free Plan, Pro, Threads status) — Row 2 on mobile, inline before actions on desktop */
  badges?: React.ReactNode;
  /** Optional className override for the outer layout grid/flex container */
  className?: string;
  /** Optional test/landmark data attribute */
  testId?: string;
}

/**
 * Shared responsive header bar for ThreadsWorks / ContentPaysUs surfaces.
 *
 * Layout behavior:
 * - Mobile (< 768px): Two distinct rows using CSS Grid (`grid-cols-[minmax(0,1fr)_auto]`):
 *     - Row 1: Brand (logo + wordmark) on the left, primary utility actions (theme toggle + settings) on the right.
 *     - Row 2: Membership and status badges spanning full width with clean wrapping and zero overlap.
 * - Desktop (>= 768px): Single aligned Flexbox row preserving existing desktop branding, badges, and utility controls
 *   with zero duplicated DOM nodes or duplicate button IDs.
 */
export function ResponsiveBrandHeader({
  brand,
  brandAccessory,
  actions,
  badges,
  className = "",
  testId = "responsive-brand-header"
}: ResponsiveBrandHeaderProps) {
  return (
    <div
      data-testid={testId}
      className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-2.5 min-w-0 w-full md:flex md:items-center md:justify-between md:gap-4 ${className}`}
    >
      {/* Row 1 Left (Mobile) | Far Left (Desktop): Brand logo + name */}
      <div
        data-testid={`${testId}-brand`}
        className="order-1 flex items-center gap-2.5 min-w-0 md:order-1 md:shrink-0"
      >
        <div className="min-w-0 shrink">{brand}</div>
        {brandAccessory ? (
          <div className="hidden md:flex items-center shrink-0">{brandAccessory}</div>
        ) : null}
      </div>

      {/* Row 1 Right (Mobile) | Far Right (Desktop): Utility icon controls (Theme toggle, Settings) */}
      <div
        data-testid={`${testId}-actions`}
        className="order-2 flex items-center justify-end gap-1.5 sm:gap-2 shrink-0 md:order-3"
      >
        {actions}
      </div>

      {/* Row 2 Full Width (Mobile) | Inline Right before Actions (Desktop): Membership & Status Badges */}
      {badges ? (
        <div
          data-testid={`${testId}-badges`}
          className="order-3 col-span-2 flex flex-wrap items-center gap-2 min-w-0 w-full pt-0.5 md:order-2 md:col-span-1 md:ml-auto md:w-auto md:flex-nowrap md:justify-end md:pt-0"
        >
          {badges}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Tracks whether the viewport matches a max-width media query (default 767px for mobile).
 * Defaults to mobile-safe compact copy during SSR/non-browser test runs.
 */
export function useResponsiveViewportPlaceholder(
  mobilePlaceholder: string,
  desktopPlaceholder: string,
  desktopMinWidthPx = 1024
): string {
  const [isDesktop, setIsDesktop] = useState<boolean>(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return false;
    }
    return window.matchMedia(`(min-width: ${desktopMinWidthPx}px)`).matches;
  });

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mql = window.matchMedia(`(min-width: ${desktopMinWidthPx}px)`);
    const update = () => setIsDesktop(mql.matches);
    update();
    if (typeof mql.addEventListener === "function") {
      mql.addEventListener("change", update);
      return () => mql.removeEventListener("change", update);
    }
    mql.addListener(update);
    return () => mql.removeListener(update);
  }, [desktopMinWidthPx]);

  return isDesktop ? desktopPlaceholder : mobilePlaceholder;
}
