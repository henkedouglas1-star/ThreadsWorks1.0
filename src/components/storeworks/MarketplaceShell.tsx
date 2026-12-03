import React from "react";
import type { User } from "firebase/auth";
import {
  Compass,
  FolderKanban,
  LayoutGrid,
  LogIn,
  Moon,
  PlusCircle,
  Sparkles,
  Store,
  Sun,
  UserCircle2
} from "lucide-react";
import ThreadsWorksLogo from "../ThreadsWorksLogo";
import { useTheme } from "../../context/ThemeContext";
import { ResponsiveBrandHeader } from "../shared/ResponsiveBrandHeader";
import { CreatorAvatar } from "./marketplaceStyles";

export type MarketplaceSection = "discover" | "my-products" | "publish" | "storefront" | "detail";

interface MarketplaceShellProps {
  activeSection: MarketplaceSection;
  user: User | null | undefined;
  myCreatorId?: string;
  myCreatorName?: string;
  myCreatorAvatar?: string;
  onNavigate: (path: string) => void;
  onRequestSignIn: () => void;
  children: React.ReactNode;
}

export function MarketplaceShell({
  activeSection,
  user,
  myCreatorId,
  myCreatorName,
  myCreatorAvatar,
  onNavigate,
  onRequestSignIn,
  children
}: MarketplaceShellProps) {
  const { theme, toggleTheme } = useTheme();

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(path);
  };

  const navItemClass = (active: boolean) =>
    `inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-lg px-2.5 sm:px-3 py-1.5 text-xs font-semibold transition border whitespace-nowrap cursor-pointer ${
      active
        ? "bg-brand-surface text-brand-text-strong border-brand-border shadow-xs"
        : "border-transparent text-slate-700 dark:text-zinc-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800/80"
    }`;

  return (
    <div
      className={`min-h-screen flex flex-col bg-bg-app text-text-primary transition-colors duration-200 ${theme}`}
    >
      {/* Shared ResponsiveBrandHeader + Unclipped StoreWorks Sub-Navigation */}
      <header
        data-testid="marketplace-header"
        className="sticky top-0 z-40 w-full max-w-full overflow-x-clip border-b border-slate-200 dark:border-zinc-800/90 bg-white/95 dark:bg-zinc-950/92 backdrop-blur-xl"
      >
        <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
          <div className="py-2 sm:py-2.5">
            <ResponsiveBrandHeader
              testId="marketplace-brand-header"
              brand={
                <a
                  href="/create"
                  className="flex items-center shrink-0 hover:opacity-90 transition-opacity"
                  aria-label="ThreadsWorks Home"
                >
                  <ThreadsWorksLogo variant="full" size="sm" />
                </a>
              }
              brandAccessory={
                <>
                  <span className="h-5 w-px bg-slate-200 dark:bg-zinc-800 mr-2.5" />
                  <a
                    href="/marketplace"
                    onClick={(e) => handleLinkClick(e, "/marketplace")}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-brand-surface border border-brand-border px-2.5 py-1 text-xs font-bold text-brand-text-strong whitespace-nowrap"
                  >
                    <Store className="h-3.5 w-3.5 text-brand-text shrink-0" aria-hidden="true" />
                    <span>StoreWorks</span>
                  </a>
                </>
              }
              badges={
                <nav
                  className="hidden md:flex items-center gap-1.5"
                  aria-label="Ecosystem Navigation"
                >
                  <a
                    href="/create"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-zinc-200 transition"
                  >
                    <Sparkles
                      className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400"
                      aria-hidden="true"
                    />
                    <span>Content</span>
                  </a>
                  <a
                    href="/app-hub"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-zinc-200 transition"
                  >
                    <LayoutGrid
                      className="h-3.5 w-3.5 text-slate-500 dark:text-zinc-400"
                      aria-hidden="true"
                    />
                    <span>App Hub</span>
                  </a>
                  <a
                    href="/apps/productworks"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-zinc-200 transition"
                  >
                    <span>ProductWorks</span>
                  </a>
                </nav>
              }
              actions={
                <>
                  <button
                    type="button"
                    onClick={toggleTheme}
                    aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
                    title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition cursor-pointer shrink-0"
                  >
                    {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                  </button>

                  {user ? (
                    <button
                      type="button"
                      onClick={() => onNavigate("/marketplace/my-products")}
                      className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-zinc-100 transition cursor-pointer shrink-0"
                    >
                      <CreatorAvatar
                        name={myCreatorName || user.displayName || "Creator"}
                        avatarUrl={myCreatorAvatar || user.photoURL || undefined}
                        size="xs"
                      />
                      <span className="hidden sm:inline max-w-[120px] truncate">
                        {myCreatorName || user.displayName || "My Account"}
                      </span>
                    </button>
                  ) : user === null ? (
                    <button
                      type="button"
                      onClick={onRequestSignIn}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-violet-600 hover:bg-violet-700 px-3 py-1.5 text-xs font-semibold text-white transition cursor-pointer shrink-0"
                    >
                      <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Sign in</span>
                    </button>
                  ) : null}
                </>
              }
            />
          </div>

          {/* StoreWorks Sub-Navigation Bar — wraps cleanly on small viewports so Publish & Import is NEVER clipped */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 dark:border-zinc-800/80 py-2">
            <nav
              data-testid="marketplace-subnav"
              className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full"
              aria-label="StoreWorks Marketplace Navigation"
            >
              <a
                href="/marketplace"
                data-testid="marketplace-nav-discover"
                onClick={(e) => handleLinkClick(e, "/marketplace")}
                className={navItemClass(activeSection === "discover")}
              >
                <Compass className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Discover</span>
              </a>
              <a
                href="/marketplace/my-products"
                data-testid="marketplace-nav-my-products"
                onClick={(e) => handleLinkClick(e, "/marketplace/my-products")}
                className={navItemClass(activeSection === "my-products")}
              >
                <FolderKanban className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>My Products</span>
              </a>
              <a
                href="/marketplace/publish"
                data-testid="marketplace-nav-publish"
                onClick={(e) => handleLinkClick(e, "/marketplace/publish")}
                className={navItemClass(activeSection === "publish")}
              >
                <PlusCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Publish &amp; Import</span>
              </a>
              {myCreatorId && (
                <a
                  href={`/marketplace/creators/${encodeURIComponent(myCreatorId)}`}
                  data-testid="marketplace-nav-storefront"
                  onClick={(e) =>
                    handleLinkClick(e, `/marketplace/creators/${encodeURIComponent(myCreatorId)}`)
                  }
                  className={navItemClass(activeSection === "storefront")}
                >
                  <UserCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Storefront</span>
                </a>
              )}
            </nav>

            <div className="hidden lg:flex items-center gap-2 text-[11px] font-medium text-slate-600 dark:text-zinc-400 shrink-0">
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-700/40 px-2.5 py-0.5 text-emerald-800 dark:text-emerald-300 font-semibold">
                Free Digital Products
              </span>
              <span>Connected with ProductWorks &amp; ThreadsWorks</span>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 mx-auto w-full max-w-7xl px-3.5 sm:px-6 lg:px-8 py-5 sm:py-8 pb-24 md:pb-12">
        {children}
      </main>

      {/* Mobile Bottom Marketplace Bar */}
      <nav
        aria-label="Mobile Marketplace Navigation"
        className="fixed bottom-0 left-0 right-0 z-40 md:hidden border-t border-slate-200 dark:border-zinc-800 bg-white/95 dark:bg-zinc-950/95 backdrop-blur-md px-2 pt-2 pb-[max(0.65rem,env(safe-area-inset-bottom))]"
      >
        <div className="grid grid-cols-4 gap-1 max-w-md mx-auto">
          <a
            href="/marketplace"
            onClick={(e) => handleLinkClick(e, "/marketplace")}
            className={`flex flex-col items-center gap-1 py-1 rounded-lg text-[10px] font-semibold ${
              activeSection === "discover"
                ? "text-violet-700 dark:text-violet-400"
                : "text-slate-600 dark:text-zinc-400"
            }`}
          >
            <Compass className="h-4 w-4" aria-hidden="true" />
            <span>Discover</span>
          </a>
          <a
            href="/marketplace/my-products"
            onClick={(e) => handleLinkClick(e, "/marketplace/my-products")}
            className={`flex flex-col items-center gap-1 py-1 rounded-lg text-[10px] font-semibold ${
              activeSection === "my-products"
                ? "text-violet-700 dark:text-violet-400"
                : "text-slate-600 dark:text-zinc-400"
            }`}
          >
            <FolderKanban className="h-4 w-4" aria-hidden="true" />
            <span>My Products</span>
          </a>
          <a
            href="/marketplace/publish"
            onClick={(e) => handleLinkClick(e, "/marketplace/publish")}
            className={`flex flex-col items-center gap-1 py-1 rounded-lg text-[10px] font-semibold ${
              activeSection === "publish"
                ? "text-violet-700 dark:text-violet-400"
                : "text-slate-600 dark:text-zinc-400"
            }`}
          >
            <PlusCircle className="h-4 w-4" aria-hidden="true" />
            <span>Publish</span>
          </a>
          <a
            href="/app-hub"
            className="flex flex-col items-center gap-1 py-1 rounded-lg text-[10px] font-semibold text-slate-600 dark:text-zinc-400"
          >
            <LayoutGrid className="h-4 w-4" aria-hidden="true" />
            <span>App Hub</span>
          </a>
        </div>
      </nav>
    </div>
  );
}
