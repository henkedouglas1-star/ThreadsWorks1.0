import React, { useEffect, useState } from "react";
import type { User } from "firebase/auth";
import {
  BookOpen,
  CheckSquare,
  FileText,
  GraduationCap,
  Layers,
  Package,
  Sparkles
} from "lucide-react";
import type { MarketplaceCoverFitMode } from "../../types/freeMarketplace";

/**
 * Shared ThreadsWorks / ContentPaysUs native UI tokens for StoreWorks Marketplace.
 * Strictly explicit light & dark contrast classes so inputs, selects, buttons, and cards
 * remain WCAG AA/AAA legible in both appearance modes.
 */
export const MK_INPUT =
  "w-full rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-zinc-100 placeholder:text-slate-500 dark:placeholder:text-zinc-400 focus:border-violet-500 dark:focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-500/20 transition";

export const MK_INPUT_ERROR =
  "w-full rounded-xl border border-rose-500 dark:border-rose-400 bg-white dark:bg-zinc-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-zinc-100 placeholder:text-slate-500 dark:placeholder:text-zinc-400 focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20 transition";

export const MK_SELECT =
  "w-full rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-zinc-100 focus:border-violet-500 dark:focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-500/20 transition cursor-pointer";

export const MK_OPTION = "bg-white text-slate-900 dark:bg-zinc-950 dark:text-zinc-100";

export const MK_FILE_INPUT =
  "block w-full rounded-xl border border-dashed border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950/70 px-3.5 py-2.5 text-sm text-slate-800 dark:text-zinc-200 file:mr-3 file:rounded-lg file:border-0 file:bg-violet-600 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-violet-700 cursor-pointer transition";

export const MK_CARD =
  "rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 shadow-xs dark:shadow-none";

export const MK_PANEL =
  "rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 p-4 sm:p-6 shadow-xs dark:shadow-none";

export const MK_BTN_PRIMARY =
  "inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl bg-violet-600 hover:bg-violet-700 active:bg-violet-800 px-4 py-2 text-sm font-semibold text-white shadow-xs shadow-violet-600/20 disabled:opacity-50 disabled:cursor-not-allowed transition cursor-pointer";

export const MK_BTN_SECONDARY =
  "inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 px-4 py-2 text-sm font-semibold text-slate-800 dark:text-zinc-100 disabled:opacity-50 disabled:cursor-not-allowed transition cursor-pointer";

export const MK_BTN_GHOST =
  "inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 transition cursor-pointer";

export const MK_BTN_DANGER =
  "inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-950/50 px-3 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300 disabled:opacity-50 transition cursor-pointer";

export const MK_LABEL = "block text-xs font-semibold text-slate-700 dark:text-zinc-200 mb-1.5";

function getCategoryVisual(category: string) {
  switch (category) {
    case "Workbook":
      return {
        gradient:
          "from-violet-600/15 via-fuchsia-500/10 to-indigo-500/15 dark:from-violet-500/25 dark:via-fuchsia-500/15 dark:to-indigo-500/20",
        icon: FileText
      };
    case "Template":
      return {
        gradient:
          "from-indigo-600/15 via-violet-500/10 to-sky-500/15 dark:from-indigo-500/25 dark:via-violet-500/15 dark:to-sky-500/20",
        icon: Layers
      };
    case "Course":
      return {
        gradient:
          "from-purple-600/15 via-violet-500/10 to-emerald-500/15 dark:from-purple-500/25 dark:via-violet-500/15 dark:to-emerald-500/20",
        icon: GraduationCap
      };
    case "Checklist":
      return {
        gradient:
          "from-emerald-600/15 via-teal-500/10 to-violet-500/15 dark:from-emerald-500/25 dark:via-teal-500/15 dark:to-violet-500/20",
        icon: CheckSquare
      };
    case "Toolkit":
      return {
        gradient:
          "from-amber-500/15 via-violet-500/10 to-indigo-500/15 dark:from-amber-500/25 dark:via-violet-500/15 dark:to-indigo-500/20",
        icon: Package
      };
    case "Guide":
      return {
        gradient:
          "from-violet-600/15 via-purple-500/10 to-cyan-500/15 dark:from-violet-500/25 dark:via-purple-500/15 dark:to-cyan-500/20",
        icon: BookOpen
      };
    default:
      return {
        gradient:
          "from-slate-500/15 via-violet-500/10 to-slate-400/15 dark:from-zinc-700/40 dark:via-violet-500/20 dark:to-zinc-800/40",
        icon: Sparkles
      };
  }
}

/**
 * Standardized 16:10 (1600x1000) product cover display honoring fit/fill mode
 * and focal position without ever embedding marketplace badges onto artwork.
 */
export function MarketplaceCoverImage({
  coverUrl,
  title,
  category,
  format,
  user,
  fitMode = "fill",
  focalX = 50,
  focalY = 50,
  className = "aspect-[16/10]"
}: {
  coverUrl?: string | null;
  title: string;
  category: string;
  format?: string;
  user?: User | null;
  fitMode?: MarketplaceCoverFitMode;
  focalX?: number;
  focalY?: number;
  className?: string;
}) {
  const [resolvedSrc, setResolvedSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    if (!coverUrl) {
      setResolvedSrc(null);
      return;
    }
    const needsAuth = coverUrl.startsWith("/api/ecosystem/marketplace/me/");
    if (!needsAuth) {
      setResolvedSrc(coverUrl);
      return;
    }
    if (!user) {
      setResolvedSrc(null);
      return;
    }
    let cancelled = false;
    let objectUrl: string | null = null;
    (async () => {
      try {
        const token = await user.getIdToken();
        const res = await fetch(coverUrl, { headers: { Authorization: `Bearer ${token}` } });
        if (!res.ok) throw new Error("cover unavailable");
        const blob = await res.blob();
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setResolvedSrc(objectUrl);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [coverUrl, user]);

  const visual = getCategoryVisual(category);
  const Icon = visual.icon;

  if (resolvedSrc && !failed) {
    return (
      <div
        className={`relative w-full overflow-hidden border-b border-slate-200/70 dark:border-zinc-800/80 ${
          fitMode === "fit" ? "bg-slate-900 dark:bg-zinc-950" : "bg-slate-100 dark:bg-zinc-950"
        } ${className}`}
      >
        <img
          src={resolvedSrc}
          alt={title}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className={`h-full w-full ${fitMode === "fit" ? "object-contain p-2" : "object-cover"}`}
          style={{ objectPosition: `${focalX}% ${focalY}%` }}
        />
      </div>
    );
  }

  return (
    <div
      className={`relative w-full overflow-hidden bg-gradient-to-br ${visual.gradient} border-b border-slate-200/70 dark:border-zinc-800/80 flex flex-col items-center justify-center p-5 text-center ${className}`}
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/90 dark:bg-zinc-900/90 border border-slate-200/80 dark:border-zinc-700/80 shadow-xs text-violet-600 dark:text-violet-400">
        <Icon className="h-6 w-6" aria-hidden="true" />
      </div>
      <span className="mt-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-700 dark:text-zinc-300">
        {category}
        {format ? ` · ${format.toUpperCase()}` : ""}
      </span>
    </div>
  );
}

export function CreatorAvatar({
  name,
  avatarUrl,
  size = "sm"
}: {
  name: string;
  avatarUrl?: string;
  size?: "xs" | "sm" | "md" | "lg";
}) {
  const [failed, setFailed] = useState(false);
  const sizeCls =
    size === "xs"
      ? "h-6 w-6 text-[10px]"
      : size === "sm"
      ? "h-8 w-8 text-xs"
      : size === "md"
      ? "h-12 w-12 text-base"
      : "h-16 w-16 text-xl";
  const initial = (name || "C").trim().charAt(0).toUpperCase() || "C";

  if (avatarUrl && !failed) {
    return (
      <img
        src={avatarUrl}
        alt={name || "Creator avatar"}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className={`${sizeCls} rounded-full object-cover border border-slate-200 dark:border-zinc-700 shrink-0 bg-slate-100 dark:bg-zinc-900`}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`${sizeCls} rounded-full bg-violet-600/15 dark:bg-violet-500/20 text-violet-700 dark:text-violet-300 border border-violet-300/60 dark:border-violet-500/30 font-bold flex items-center justify-center shrink-0`}
    >
      {initial}
    </div>
  );
}
