import React from "react";
import {
  AtSign,
  Award,
  BarChart3,
  Brain,
  Briefcase,
  Calendar,
  Compass,
  Crosshair,
  DollarSign,
  FileText,
  FlaskConical,
  FolderKanban,
  GraduationCap,
  Handshake,
  Info,
  Layers,
  Link2,
  Lock,
  Megaphone,
  MessageCircle,
  MessageSquareReply,
  MessagesSquare,
  Package,
  Rocket,
  Search,
  Send,
  Settings,
  Share2,
  Sparkles,
  Star,
  Store,
  Tag,
  TrendingUp,
  UserCheck,
  Users,
  UsersRound,
  Video,
  Wand2,
  Workflow
} from "lucide-react";
import type {
  AppHubAccent,
  AppHubEntry,
  AppHubIconName,
  AppHubMembershipState
} from "../../data/appHubRegistry";

export const APP_HUB_ICON_MAP: Record<AppHubIconName, React.ComponentType<{ className?: string }>> = {
  rocket: Rocket,
  handshake: Handshake,
  "share-2": Share2,
  "folder-kanban": FolderKanban,
  "graduation-cap": GraduationCap,
  brain: Brain,
  settings: Settings,
  sparkles: Sparkles,
  "wand-2": Wand2,
  "message-square-reply": MessageSquareReply,
  "message-circle": MessageCircle,
  users: Users,
  crosshair: Crosshair,
  calendar: Calendar,
  "bar-chart-3": BarChart3,
  "user-check": UserCheck,
  package: Package,
  store: Store,
  layers: Layers,
  tag: Tag,
  briefcase: Briefcase,
  send: Send,
  "file-text": FileText,
  "at-sign": AtSign,
  "messages-square": MessagesSquare,
  video: Video,
  award: Award,
  "users-round": UsersRound,
  "link-2": Link2,
  search: Search,
  "trending-up": TrendingUp,
  megaphone: Megaphone,
  "dollar-sign": DollarSign,
  workflow: Workflow,
  "flask-conical": FlaskConical,
  compass: Compass
};

export function getAccentContainerClass(accent: AppHubAccent): string {
  switch (accent) {
    case "purple":
      return "bg-gradient-to-br from-violet-600 to-purple-700 text-white shadow-sm shadow-violet-600/20";
    case "indigo":
      return "bg-gradient-to-br from-indigo-600 to-violet-700 text-white shadow-sm shadow-indigo-600/20";
    case "blue":
      return "bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-sm shadow-blue-600/20";
    case "teal":
      return "bg-gradient-to-br from-teal-600 to-cyan-700 text-white shadow-sm shadow-teal-600/20";
  }
}

interface AppHubIconTileProps {
  entry: AppHubEntry;
  membershipState: AppHubMembershipState;
  accessState?: string;
  isFavorite: boolean;
  customAriaLabel?: string;
  badgeText?: string;
  onLaunch: (entry: AppHubEntry) => void;
  onToggleFavorite: (entryId: string) => void;
  onInspect: (entry: AppHubEntry) => void;
}

export function AppHubIconTile({
  entry,
  membershipState,
  accessState,
  isFavorite,
  customAriaLabel,
  badgeText,
  onLaunch,
  onToggleFavorite,
  onInspect
}: AppHubIconTileProps) {
  const Icon = APP_HUB_ICON_MAP[entry.icon] || Sparkles;
  const isInDev = membershipState === "In Development";
  const isLocked = membershipState === "Membership Required";
  const isLimitReached = accessState === "Limit Reached";
  const isIncludedInBundle = accessState === "Included in Bundle";
  const isProOwned = accessState === "Pro";

  const statusPill = isLimitReached
    ? { label: "Limit Reached", cls: "text-rose-600 dark:text-rose-400" }
    : isLocked
      ? { label: "Upgrade", cls: "text-amber-700 dark:text-amber-400" }
      : isInDev
        ? { label: "Beta", cls: "text-indigo-700 dark:text-indigo-400" }
        : isIncludedInBundle
          ? { label: "Bundle", cls: "text-purple-700 dark:text-purple-400" }
          : isProOwned
            ? { label: "Pro", cls: "text-emerald-700 dark:text-emerald-400" }
            : null;

  return (
    <div className="group relative flex flex-col items-center">
      {/* Main App Launch Tile (accessible >= 44px touch target) */}
      <button
        type="button"
        data-apphub-id={entry.id}
        aria-label={customAriaLabel || `Launch ${entry.name}`}
        onClick={() => onLaunch(entry)}
        className="w-full min-h-[104px] rounded-2xl border border-slate-200/90 dark:border-zinc-800/90 bg-white dark:bg-zinc-900/85 hover:bg-slate-50 dark:hover:bg-zinc-800/80 hover:border-violet-400/70 dark:hover:border-violet-500/50 active:scale-[0.98] px-2 py-3 flex flex-col items-center justify-start gap-2 text-center transition-all cursor-pointer shadow-2xs dark:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
      >
        {/* Rounded OS Icon Container */}
        <div className="relative">
          <div
            className={`flex h-12 w-12 sm:h-13 sm:w-13 items-center justify-center rounded-2xl transition-transform duration-150 group-hover:scale-105 ${getAccentContainerClass(entry.accent)}`}
          >
            <Icon className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />
          </div>

          {/* Subtle Status Dot */}
          {isLocked && (
            <span
              title="Upgrade available"
              className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-amber-500 text-white ring-2 ring-white dark:ring-zinc-900"
            >
              <Lock className="h-2.5 w-2.5" aria-hidden="true" />
            </span>
          )}
          {!isLocked && isInDev && (
            <span
              title="In Development"
              className="absolute -top-1 -right-1 h-3 w-3 rounded-full bg-indigo-500 ring-2 ring-white dark:ring-zinc-900"
            />
          )}
          {badgeText && (
            <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 rounded-full bg-slate-900 dark:bg-zinc-100 text-white dark:text-zinc-900 px-1.5 py-0.2 text-[9px] font-bold leading-tight whitespace-nowrap shadow-xs">
              {badgeText}
            </span>
          )}
        </div>

        {/* Concise App Name Underneath */}
        <span className="text-[11px] sm:text-xs font-semibold text-slate-900 dark:text-zinc-100 leading-tight line-clamp-2 w-full px-0.5">
          {entry.shortName}
        </span>

        {/* Ultra-compact accurate access state sub-label */}
        {statusPill && (
          <span className={`text-[9px] font-semibold uppercase tracking-wide leading-none ${statusPill.cls}`}>
            {statusPill.label}
          </span>
        )}
      </button>

      {/* Subtle Corner Actions: Favorite Star & Info Detail Trigger */}
      <button
        type="button"
        aria-label={isFavorite ? `Remove ${entry.name} from favorites` : `Favorite ${entry.name}`}
        onClick={(e) => {
          e.stopPropagation();
          onToggleFavorite(entry.id);
        }}
        className={`absolute top-1.5 left-1.5 flex h-6 w-6 items-center justify-center rounded-lg transition cursor-pointer ${
          isFavorite
            ? "text-amber-500 opacity-100 bg-amber-50/90 dark:bg-amber-950/50"
            : "text-slate-400 dark:text-zinc-500 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-amber-500 hover:bg-slate-100 dark:hover:bg-zinc-800"
        }`}
      >
        <Star className={`h-3.5 w-3.5 ${isFavorite ? "fill-amber-400" : ""}`} aria-hidden="true" />
      </button>

      <button
        type="button"
        aria-label={`Details for ${entry.name}`}
        onClick={(e) => {
          e.stopPropagation();
          onInspect(entry);
        }}
        className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-lg text-slate-400 dark:text-zinc-500 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-violet-600 dark:hover:text-violet-300 hover:bg-slate-100 dark:hover:bg-zinc-800 transition cursor-pointer"
      >
        <Info className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
