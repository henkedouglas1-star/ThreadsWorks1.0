import React, { useCallback, useEffect, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { Loader2 } from "lucide-react";
import { auth } from "../../firebase";
import AuthScreen from "../AuthScreen";
import type { MarketplaceProfileResponse } from "../../types/freeMarketplace";
import { fetchMyMarketplaceProfile } from "../../lib/marketplaceClient";
import { MarketplaceShell, type MarketplaceSection } from "./MarketplaceShell";
import { MarketplaceDiscoveryView } from "./MarketplaceDiscoveryView";
import { MarketplaceProductDetailView } from "./MarketplaceProductDetailView";
import { CreatorStorefrontView } from "./CreatorStorefrontView";
import { MyProductsDashboardView } from "./MyProductsDashboardView";
import { PublishAndImportView } from "./PublishAndImportView";

interface ParsedMarketplaceRoute {
  section: MarketplaceSection;
  productId?: string;
  creatorId?: string;
  editListingId?: string;
  source?: "productworks" | "upload";
  importProductId?: string;
  requiresAuth: boolean;
}

function parseMarketplaceLocation(loc: Location): ParsedMarketplaceRoute {
  const path = loc.pathname.replace(/\/+$/, "") || "/marketplace";
  const params = new URLSearchParams(loc.search);

  if (path === "/marketplace/my-products") {
    return { section: "my-products", requiresAuth: true };
  }
  if (path === "/marketplace/publish") {
    const src = params.get("source");
    return {
      section: "publish",
      source: src === "upload" ? "upload" : src === "productworks" ? "productworks" : undefined,
      importProductId: params.get("importProduct") || undefined,
      requiresAuth: true
    };
  }
  const editMatch = path.match(/^\/marketplace\/edit\/([a-zA-Z0-9_-]+)$/);
  if (editMatch) {
    return {
      section: "publish",
      editListingId: decodeURIComponent(editMatch[1]),
      requiresAuth: true
    };
  }
  const productMatch = path.match(/^\/marketplace\/products\/([a-zA-Z0-9_-]+)$/);
  if (productMatch) {
    return {
      section: "detail",
      productId: decodeURIComponent(productMatch[1]),
      requiresAuth: false
    };
  }
  const creatorMatch = path.match(/^\/marketplace\/creators\/([a-zA-Z0-9_-]+)$/);
  if (creatorMatch) {
    return {
      section: "storefront",
      creatorId: decodeURIComponent(creatorMatch[1]),
      requiresAuth: false
    };
  }
  return { section: "discover", requiresAuth: false };
}

export default function FreeMarketplace() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [routeState, setRouteState] = useState<ParsedMarketplaceRoute>(() =>
    parseMarketplaceLocation(window.location)
  );
  const [showAuthScreen, setShowAuthScreen] = useState(false);
  const [myProfile, setMyProfile] = useState<MarketplaceProfileResponse | null>(null);

  useEffect(() => onAuthStateChanged(auth, (u) => setUser(u)), []);

  useEffect(() => {
    const onPopState = () => {
      setRouteState(parseMarketplaceLocation(window.location));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    if (!user) {
      setMyProfile(null);
      return;
    }
    let active = true;
    fetchMyMarketplaceProfile(user)
      .then((prof) => {
        if (active) setMyProfile(prof);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user]);

  const navigate = useCallback((targetPath: string) => {
    if (targetPath.startsWith("/marketplace")) {
      window.history.pushState(null, "", targetPath);
      setRouteState(parseMarketplaceLocation(window.location));
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    window.location.assign(targetPath);
  }, []);

  if ((routeState.requiresAuth && user === null) || (showAuthScreen && !user)) {
    return (
      <AuthScreen
        onSuccess={() => {
          setUser(auth.currentUser);
          setShowAuthScreen(false);
        }}
        onBackToMarketing={() => {
          setShowAuthScreen(false);
          if (routeState.requiresAuth) navigate("/marketplace");
        }}
      />
    );
  }

  return (
    <MarketplaceShell
      activeSection={routeState.section}
      user={user}
      myCreatorId={myProfile?.id}
      myCreatorName={myProfile?.name || user?.displayName || undefined}
      myCreatorAvatar={myProfile?.avatarUrl || user?.photoURL || undefined}
      onNavigate={navigate}
      onRequestSignIn={() => setShowAuthScreen(true)}
    >
      {routeState.requiresAuth && user === undefined ? (
        <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-600 dark:text-zinc-400">
          <Loader2 className="h-4 w-4 animate-spin text-violet-600 dark:text-violet-400" aria-hidden="true" />
          <span>Checking your account…</span>
        </div>
      ) : routeState.section === "my-products" && user ? (
        <MyProductsDashboardView
          key={`my-products-${user.uid}`}
          user={user}
          onNavigate={navigate}
          onProfileLoaded={setMyProfile}
        />
      ) : routeState.section === "publish" && user ? (
        <PublishAndImportView
          key={`publish-${user.uid}-${routeState.editListingId || routeState.importProductId || "new"}`}
          user={user}
          editListingId={routeState.editListingId}
          initialSource={routeState.source}
          initialImportProductId={routeState.importProductId}
          onNavigate={navigate}
          onProfileUpdated={setMyProfile}
        />
      ) : routeState.section === "detail" && routeState.productId ? (
        <MarketplaceProductDetailView
          listingId={routeState.productId}
          user={user || null}
          myCreatorId={myProfile?.id}
          onNavigate={navigate}
        />
      ) : routeState.section === "storefront" && routeState.creatorId ? (
        <CreatorStorefrontView
          creatorId={routeState.creatorId}
          user={user || null}
          myCreatorId={myProfile?.id}
          onNavigate={navigate}
        />
      ) : (
        <MarketplaceDiscoveryView user={user || null} onNavigate={navigate} />
      )}
    </MarketplaceShell>
  );
}
