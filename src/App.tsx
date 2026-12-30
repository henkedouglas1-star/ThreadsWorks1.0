import { normalizeThreadsScopes } from "./lib/threadsScopes";
import React, { useState, useEffect, useRef, useCallback, useMemo, Suspense, lazy } from "react";
import { auth, db, withTimeout, handleFirestoreError, OperationType, ensureGoogleUserProfile } from "./firebase";
import { doc, getDoc, setDoc, addDoc, collection, query, where, onSnapshot, limit } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { UserProfile } from "./types";
import Sidebar from "./components/Sidebar";
import TopNav from "./components/TopNav";
import { Sparkles, CircleIcon } from "lucide-react";
import { ContentPersistenceProvider } from "./context/ContentPersistenceContext";
import { AppEntitlementProvider } from "./context/AppEntitlementContext";
import { UpgradeModal } from "./components/upgrade/UpgradeModal";
import { PrivacyPolicyModal, TermsOfServiceModal } from "./components/LegalModals";
import { ThemeProvider, useTheme } from "./context/ThemeContext";
import { ThreadsConnectionProvider } from "./context/ThreadsConnectionContext";
import { UnifiedToolNavigation } from "./components/unified/UnifiedToolNavigation";
import ContentEngineView from "./components/ContentEngineView";
import { isEntitledAccount } from "./utils/contentLimit";
import { fetchCommerceEntitlements } from "./services/commerceClient";
import { clearThreadsLocalConnection, invalidateThreadsConnectionCache, checkThreadsConnection } from "./utils/threadsApi";
import { useAuthSession } from "./hooks/useAuthSession";
import {
  resolveAppScreen,
  type AppScreen,
  isContentPaysUsPublicPath,
  isContentPaysUsInfoPath,
  getAuthPortalModeFromSearch,
  getSafePostAuthRedirectFromSearch,
} from "./lib/authContract";
import { logAuthDiagnostic, maskUidForDiagnostics } from "./lib/authDiagnostics";
import {
  attachPreviewHandoffResume,
  getPreviewGoogleBridgeHandoffId,
  isEmbeddedAiStudioPreview,
} from "./lib/previewGoogleHandoff";
import PreviewGoogleBridgeView from "./components/PreviewGoogleBridgeView";
import {
  safeGetLocalStorage,
  safeSetLocalStorage,
  safeRemoveLocalStorage,
  safeGetSessionStorage,
  safeSetSessionStorage,
} from "./lib/safeStorage";
import { initGoogleAnalytics, trackEvent } from "./utils/analytics";

// Safe dynamic import helper with automatic retry and stale chunk recovery
function lazyWithRetry<T extends React.ComponentType<any>>(
  componentImport: () => Promise<{ default: T }>,
  retriesLeft = 3,
  interval = 800
): React.LazyExoticComponent<T> {
  return lazy(async () => {
    for (let attempt = 0; attempt <= retriesLeft; attempt++) {
      try {
        return await componentImport();
      } catch (error: any) {
        const msg = String(error?.message || error || "");
        const isChunkOrMimeError =
          msg.includes("MIME type") ||
          msg.includes("Failed to fetch dynamically imported module") ||
          msg.includes("Importing a module script failed");

        if (attempt >= retriesLeft) {
          if (typeof window !== "undefined" && isChunkOrMimeError) {
            const reloadKey = "chunk_lazy_reload_" + window.location.pathname;
            if (!safeGetSessionStorage(reloadKey)) {
              safeSetSessionStorage(reloadKey, Date.now().toString());
              window.location.reload();
            }
          }
          throw error;
        }
        await new Promise((r) => setTimeout(r, interval * (attempt + 1)));
      }
    }
    return await componentImport();
  });
}

import AuthScreen from "./components/AuthScreen";
import ProfileView from "./components/ProfileView";
import MobileBottomNav from "./components/MobileBottomNav";
import DashboardView from "./components/DashboardView";
import MyIdentityView from "./components/MyIdentityView";
import MyBusinessView from "./components/MyBusinessView";
import ContentLibraryView from "./components/ContentLibraryView";
import CalendarView from "./components/CalendarView";
import AnalyticsView from "./components/AnalyticsView";
import PricingView from "./components/PricingView";
import PartnerHubView from "./components/PartnerHub/PartnerHubView";
import InfluencerIntelligenceView from "./components/Influencer/InfluencerIntelligenceView";
import PreviewEditionView from "./components/PreviewEditionView";
const GrowthOperatorView = lazyWithRetry(() => import("./components/GrowthOperatorView"));
const ArticleGeneratorView = lazyWithRetry(() => import("./components/ArticleGeneratorView"));
const ArticleToAudioView = lazyWithRetry(() => import("./components/ArticleToAudioView"));
const CreatorToolkitView = lazyWithRetry(() => import("./components/CreatorToolkitView"));
const ThumbnailStudioView = lazyWithRetry(() => import("./components/ThumbnailStudioView"));
const SocialVideoMakerView = lazyWithRetry(() => import("./components/SocialVideoMakerView"));
const CreatorPhotoStudioView = lazyWithRetry(() => import("./components/CreatorPhotoStudioView"));
const CampaignGeneratorView = lazyWithRetry(() => import("./components/CampaignGeneratorView"));
const ContentRequestGeneratorView = lazyWithRetry(() => import("./components/ContentRequestGeneratorView"));
import PublicMarketingPage from "./components/PublicMarketingPage";
import PublicGuidePage from "./components/PublicGuidePage";
import PublicBlogArticlePage from "./components/PublicBlogArticlePage";
import PublicToolkitPage from "./components/PublicToolkitPage";
import { ContentPaysUsLayout } from "./components/contentpaysus/ContentPaysUsLayout";
import { ContentPaysUsHome } from "./components/contentpaysus/ContentPaysUsHome";
import { ContentPaysUsLearn } from "./components/contentpaysus/ContentPaysUsLearn";
import { ContentPaysUsApplications } from "./components/contentpaysus/ContentPaysUsApplications";
import { ContentPaysUsAppDetail } from "./components/contentpaysus/ContentPaysUsAppDetail";
import { ContentPaysUsAbout } from "./components/contentpaysus/ContentPaysUsAbout";
import { ContentPaysUsHowToStart } from "./components/contentpaysus/ContentPaysUsHowToStart";
import { CONTENT_PAYS_US_APPS } from "./data/contentPaysUsRegistry";
import { trackReferralClick, attributeUserToReferral } from "./services/partnerService";
import {
  DEFAULT_OG_IMAGE,
  SITE_NAME,
  buildStructuredDataForRoute,
  getCanonicalUrl,
  getPublicMarketingRoute,
  normalizeMarketingPath
} from "./marketing/marketingRoutes";
import {
  GUIDES_HUB_META,
  buildGuideStructuredData,
  buildGuidesHubStructuredData,
  getPublicGuideByPath,
  isGuidesHubPath,
  isPublicGuidePath
} from "./marketing/guidesRegistry";
import {
  clearGuestPreservedDrafts,
  loadGuestPreservedDrafts,
  type GuestPreservedDraft
} from "./utils/threadsToolUtils";
import {
  buildAcademyStructuredData,
  getAcademyPublicRoute
} from "./marketing/academyRoutes";
import {
  getMetadataForAppHubEntry,
  resolveAppHubRoute
} from "./lib/appHubRouting";

const urlToTab: Record<string, string> = {
  "/": "engine",
  "/create": "engine",
  "/growth": "growth",
  "/growth-operator": "growth",
  "/article-generator": "article-generator",
  "/dashboard/content": "article-generator",
  "/seo-content-studio": "article-generator",
  "/article-to-audio": "article-to-audio",
  "/audio-studio": "article-to-audio",
  "/article-audio": "article-to-audio",
  "/creator-toolkit": "creator-toolkit",
  "/monetize/creator-toolkit": "creator-toolkit",
  "/my-toolkit": "creator-toolkit",
  "/thumbnail-studio": "thumbnail-studio",
  "/youtube-thumbnails": "thumbnail-studio",
  "/thumbnails": "thumbnail-studio",
  "/social-video-maker": "social-video-maker",
  "/video-maker": "social-video-maker",
  "/short-video": "social-video-maker",
  "/creator-photo-studio": "creator-photo-studio",
  "/photo-studio": "creator-photo-studio",
  "/selfie-studio": "creator-photo-studio",
  "/campaign-generator": "campaign-generator",
  "/campaigns": "campaign-generator",
  "/campaign-studio": "campaign-generator",
  "/content-request-generator": "content-request-generator",
  "/request-generator": "content-request-generator",
  "/one-word-30-days": "content-request-generator",
  "/workspace": "apps",
  "/apps": "apps",
  "/dashboard": "apps",
  "/projects": "apps",
  "/create-best-post": "apps",
  "/content-ideas": "engine",
  "/ai-threads-post-generator": "engine",
  "/profile": "profile",
  "/my-identity": "profile",
  "/identity": "profile",
  "/my-business": "profile",
  "/business": "profile",
  "/strategy": "engine",
  "/strategy-app": "engine",
  "/brand-audit": "engine",
  "/brand-audit-app": "engine",
  "/content-strategy": "engine",
  "/opportunity-engine": "engine",
  "/creator-profile": "profile",
  "/content-profile": "profile",
  "/settings": "apps",
  "/calendar": "calendar",
  "/content-calendar": "calendar",
  "/threads-scheduler": "calendar",
  "/schedule": "calendar",
  "/analytics": "analytics",
  "/threads-analytics": "analytics",
  "/viral-flywheel": "engine",
  "/flywheel": "engine",
  "/overview": "engine",
  "/call-to-action-generator": "profile",
  "/cta-generator": "profile",
  "/cta": "profile",
  "/cta-studio": "profile",
  "/threads-hook-generator": "engine",
  "/saved-content": "library",
  "/content-memory": "apps",
  "/memory": "apps",
  "/memory-workflow": "apps",
  "/memory-workflow-app": "apps",

  "/preview": "preview",
  "/preview-edition": "preview",
  "/pricing": "pricing",
  "/partner": "partner",
  "/partner-hub": "partner",
  "/affiliate": "partner",
  "/affiliates": "partner",
  "/share-earn": "share",
  "/share": "share",
  "/post-responder": "responder",
  "/messenger": "messenger",
  "/app-hub": "apps",
  "/topic-sniper": "apps",
  "/intelligence": "engine",
  "/adaptive-intelligence": "engine",
  "/influencer": "influencer",
  "/influencers": "influencer",
  "/influencer-intelligence": "influencer"
};

function resolveTabForLocation(pathname: string, search = "", hash = ""): string {
  const normalized = normalizeMarketingPath(pathname);
  const resolved = resolveAppHubRoute(normalized, search, hash);
  if (resolved) {
    if (resolved.entry?.id === "partner-hub") return "partner";
    if (resolved.entry?.id === "post-responder") return "responder";
    if (resolved.entry?.id === "messenger") return "messenger";
    if (resolved.entry?.id === "article-generator") return "article-generator";
    if (resolved.entry?.id === "article-to-audio") return "article-to-audio";
    if (resolved.entry?.id === "creator-toolkit") return "creator-toolkit";
    if (resolved.entry?.id === "thumbnail-studio") return "thumbnail-studio";
    if (resolved.entry?.id === "social-video-maker") return "social-video-maker";
    if (resolved.entry?.id === "creator-photo-studio") return "creator-photo-studio";
    if (resolved.entry?.id === "campaign-generator") return "campaign-generator";
    if (resolved.entry?.id === "content-request-generator") return "content-request-generator";
    return resolved.appTab;
  }
  return urlToTab[normalized] || "dashboard";
}

const unifiedCoreEntryByTab: Record<string, string> = {
  engine: "create-content", create: "create-content", responder: "post-responder", messenger: "messenger",
  profile: "memory", calendar: "calendar", library: "calendar", "article-generator": "article-generator",
  "article-to-audio": "article-to-audio", "creator-toolkit": "creator-toolkit", "thumbnail-studio": "thumbnail-studio",
  "social-video-maker": "social-video-maker", "creator-photo-studio": "creator-photo-studio",
  "campaign-generator": "campaign-generator", "content-request-generator": "content-request-generator",
  analytics: "analytics", growth: "growth", influencer: "influencer-intel"
};

const tabToUrl: Record<string, string> = {
  engine: "/create",
  create: "/create",
  growth: "/growth",
  "article-generator": "/article-generator",
  "article-to-audio": "/article-to-audio",
  "creator-toolkit": "/creator-toolkit",
  "thumbnail-studio": "/thumbnail-studio",
  "social-video-maker": "/social-video-maker",
  "creator-photo-studio": "/creator-photo-studio",
  "campaign-generator": "/campaign-generator",
  "content-request-generator": "/content-request-generator",
  responder: "/post-responder",
  messenger: "/messenger",
  apps: "/app-hub",
  dashboard: "/app-hub",
  profile: "/profile",
  identity: "/profile",
  business: "/profile",
  calendar: "/calendar",
  analytics: "/analytics",
  flywheel: "/create",
  library: "/saved-content",
  memory: "/create",
  drive: "/google-drive",
  preview: "/preview",
  pricing: "/pricing",
  intelligence: "/create",
  strategy: "/create",
  partner: "/partner-hub",
  share: "/share-earn",
  influencer: "/influencer"
};

const tabMetadata: Record<string, { title: string; description: string }> = {
  engine: {
    title: "AI Threads Writer Workspace | ThreadsWorks",
    description: "Draft Meta Threads posts, multi-part threads, and opening hooks calibrated to your Creator Profile."
  },
  growth: {
    title: "Growth Operator | ThreadsWorks",
    description: "Daily guided growth mission: recommended content action, real conversation opportunities, AI reply drafts, follow-ups, and results."
  },
  "article-generator": {
    title: "Article Generator & SEO Content Studio | ThreadsWorks",
    description: "Generate, edit, validate, preview, publish, schedule, and repurpose SEO articles directly to threadsworks.com/blog."
  },
  "article-to-audio": {
    title: "Article to Audio Studio | ThreadsWorks",
    description: "Turn your written content into natural, professional audio in minutes with reusable show profiles and downloadable MP3/WAV episodes."
  },
  "creator-toolkit": {
    title: "Creator Toolkit | ThreadsWorks",
    description: "Publish a clean public recommendation page for affiliate tools, products, courses, and resources connected to ThreadsWorks content and analytics."
  },
  "thumbnail-studio": {
    title: "YouTube Thumbnail Studio | ThreadsWorks",
    description: "Turn any photo and video title into high-curiosity, truthful 16:9 YouTube thumbnails with deterministic text and alignment checks."
  },
  "social-video-maker": {
    title: "Free Browser-Based Social Video Maker | ThreadsWorks",
    description: "Turn one content idea into a short social video with scenes, captions, free browser motion effects, and a call to action."
  },
  "creator-photo-studio": {
    title: "Creator Photo Studio — Selfie to Social Content | ThreadsWorks",
    description: "Upload one photo and turn it into a branded visual and meaningful social content while preserving your identity."
  },
  "campaign-generator": {
    title: "Campaign Generator | ThreadsWorks",
    description: "Turn one idea into a complete campaign of posts, articles, images, conversations, and scheduled content."
  },
  "content-request-generator": {
    title: "Content Request Generator — One Word to 30 Days | ThreadsWorks",
    description: "Start with one word or rough idea and generate a 30-day content request calendar or structured ready-to-run request for any ThreadsWorks generator."
  },
  responder: {
    title: "Post Responder | ThreadsWorks",
    description: "Reply to Threads posts and screenshots in your authentic voice."
  },
  messenger: {
    title: "Messenger | ThreadsWorks",
    description: "Draft authentic DMs and buyer conversations inside ThreadsWorks."
  },
  apps: {
    title: "App Hub — ContentPaysUs Creator OS | ThreadsWorks",
    description: "Everything you need to build your creator business in one unified App Hub."
  },
  calendar: {
    title: "Threads Content Calendar & Scheduling | ThreadsWorks",
    description: "Visualize, plan, schedule, and auto-publish your Meta Threads posts on one calendar."
  },
  analytics: {
    title: "Threads Analytics | ThreadsWorks",
    description: "Track real-time Meta Threads performance metrics inside your private workspace."
  },
  profile: {
    title: "Creator Profile & Business Positioning | ThreadsWorks",
    description: "Manage your Voice, Business Offers, CTA Preferences, and Meta Threads Account Connection."
  },
  pricing: {
    title: "ThreadsWorks Pricing — Free & Pro Creator Plans",
    description: "Compare ThreadsWorks Free and Pro plans for AI Threads post writing, hook tools, and scheduling."
  },
  partner: {
    title: "ThreadsWorks Partner Hub",
    description: "Manage your ThreadsWorks affiliate link, referrals, and commissions."
  },
  share: {
    title: "Share & Earn — ThreadsWorks Partner Program",
    description: "Share your personal ThreadsWorks referral link and earn recurring affiliate commissions."
  },
  influencer: {
    title: "Influencer Intelligence | ThreadsWorks",
    description: "Discover relevant creators and manage outreach inside your ThreadsWorks workspace."
  }
};

function upsertMetaTag(attr: "name" | "property", key: string, content: string) {
  let tag = document.querySelector(`meta[${attr}="${key}"]`);
  if (!tag) {
    tag = document.createElement("meta");
    tag.setAttribute(attr, key);
    document.head.appendChild(tag);
  }
  tag.setAttribute("content", content);
}

function clearDynamicStructuredData() {
  const legacy = document.getElementById("structured-data-seo");
  if (legacy) legacy.remove();
  document.querySelectorAll('script[id^="threadsworks-ld-"]').forEach((node) => node.remove());
}

function applyDocumentSeo(pathname: string, isAuthenticatedWorkspace: boolean, activeTab: string) {
  if (typeof document === "undefined") return;
  const normalizedPath = normalizeMarketingPath(pathname);

  // Public blog routes (/blog and /blog/:slug) manage their own SEO metadata, canonical URL,
  // robots indexability, and Blog/BlogPosting JSON-LD via SSR + PublicBlogArticlePage.
  // Never overwrite them with workspace metadata or noindex, regardless of authentication state.
  if (normalizedPath === "/blog" || normalizedPath.startsWith("/blog/")) {
    return;
  }

  const marketingRoute = getPublicMarketingRoute(normalizedPath);
  // Guide pages use a separate registry and must stay indexable after hydration.
  const guide = getPublicGuideByPath(normalizedPath);
  const guideHub = isGuidesHubPath(normalizedPath);
  const publicRoute = guide ?? (guideHub ? GUIDES_HUB_META : marketingRoute);
  const isLegal = normalizedPath === "/privacy" || normalizedPath === "/terms";
  const isPublicInfo = isContentPaysUsInfoPath(normalizedPath);

  if (publicRoute && (guide || guideHub || !isAuthenticatedWorkspace || isLegal || isPublicInfo)) {
    const canonical = getCanonicalUrl(publicRoute.path);
    document.title = publicRoute.title;
    upsertMetaTag("name", "description", publicRoute.description);
    upsertMetaTag("name", "robots", "index, follow");

    let canonicalLink = document.querySelector('link[rel="canonical"]');
    if (!canonicalLink) {
      canonicalLink = document.createElement("link");
      canonicalLink.setAttribute("rel", "canonical");
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.setAttribute("href", canonical);

    upsertMetaTag("property", "og:site_name", SITE_NAME);
    upsertMetaTag("property", "og:type", guide ? "article" : "website");
    upsertMetaTag("property", "og:title", publicRoute.title);
    upsertMetaTag("property", "og:description", publicRoute.description);
    upsertMetaTag("property", "og:url", canonical);
    upsertMetaTag("property", "og:image", DEFAULT_OG_IMAGE);

    upsertMetaTag("name", "twitter:card", "summary_large_image");
    upsertMetaTag("name", "twitter:title", publicRoute.title);
    upsertMetaTag("name", "twitter:description", publicRoute.description);
    upsertMetaTag("name", "twitter:url", canonical);
    upsertMetaTag("name", "twitter:image", DEFAULT_OG_IMAGE);

    clearDynamicStructuredData();
    const schemas = guide ? buildGuideStructuredData(guide)
      : guideHub ? buildGuidesHubStructuredData()
      : marketingRoute ? buildStructuredDataForRoute(marketingRoute) : [];
    schemas.forEach((schema, idx) => {
      const script = document.createElement("script");
      script.setAttribute("type", "application/ld+json");
      script.setAttribute("id", `threadsworks-ld-${idx}`);
      script.textContent = JSON.stringify(schema);
      document.head.appendChild(script);
    });
    return;
  }

  // Dynamic public ContentPaysUs Academy hub & course landing pages (/academy, /academy/:slug)
  const academyRoute = getAcademyPublicRoute(normalizedPath);
  if (academyRoute) {
    const canonical = academyRoute.canonicalUrl;
    document.title = academyRoute.title;
    upsertMetaTag("name", "description", academyRoute.description);
    upsertMetaTag("name", "robots", "index, follow");
    let canonicalLink = document.querySelector('link[rel="canonical"]');
    if (!canonicalLink) {
      canonicalLink = document.createElement("link");
      canonicalLink.setAttribute("rel", "canonical");
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.setAttribute("href", canonical);
    upsertMetaTag("property", "og:site_name", SITE_NAME);
    upsertMetaTag("property", "og:type", "website");
    upsertMetaTag("property", "og:title", academyRoute.title);
    upsertMetaTag("property", "og:description", academyRoute.description);
    upsertMetaTag("property", "og:url", canonical);
    upsertMetaTag("property", "og:image", DEFAULT_OG_IMAGE);
    upsertMetaTag("name", "twitter:card", "summary_large_image");
    upsertMetaTag("name", "twitter:title", academyRoute.title);
    upsertMetaTag("name", "twitter:description", academyRoute.description);
    upsertMetaTag("name", "twitter:url", canonical);
    upsertMetaTag("name", "twitter:image", DEFAULT_OG_IMAGE);
    clearDynamicStructuredData();
    const schemas = buildAcademyStructuredData(academyRoute);
    schemas.forEach((schema, idx) => {
      const script = document.createElement("script");
      script.setAttribute("type", "application/ld+json");
      script.setAttribute("id", `threadsworks-ld-${idx}`);
      script.textContent = JSON.stringify(schema);
      document.head.appendChild(script);
    });
    return;
  }

  // Dynamic public application detail pages (/applications/:id)
  if (normalizedPath.startsWith("/applications/")) {
    const appId = normalizedPath.replace("/applications/", "").trim();
    const app = CONTENT_PAYS_US_APPS.find((entry) => entry.id === appId);
    if (app) {
      const canonical = getCanonicalUrl(normalizedPath);
      const title = `${app.name} (${app.availability}) | ContentPaysUs on ThreadsWorks.com`;
      const description = `${app.headline} ${app.shortDescription}`.slice(0, 160);
      document.title = title;
      upsertMetaTag("name", "description", description);
      upsertMetaTag("name", "robots", "index, follow");
      let canonicalLink = document.querySelector('link[rel="canonical"]');
      if (!canonicalLink) {
        canonicalLink = document.createElement("link");
        canonicalLink.setAttribute("rel", "canonical");
        document.head.appendChild(canonicalLink);
      }
      canonicalLink.setAttribute("href", canonical);
      upsertMetaTag("property", "og:title", title);
      upsertMetaTag("property", "og:description", description);
      upsertMetaTag("property", "og:url", canonical);
      upsertMetaTag("name", "twitter:title", title);
      upsertMetaTag("name", "twitter:description", description);
      upsertMetaTag("name", "twitter:url", canonical);
      clearDynamicStructuredData();
      return;
    }
  }

  // Canonical per-application metadata for all 35 registered App Hub apps & tools
  const resolvedHub = resolveAppHubRoute(
    normalizedPath,
    typeof window !== "undefined" ? window.location.search : "",
    typeof window !== "undefined" ? window.location.hash : ""
  );
  if (resolvedHub?.entry) {
    const appMeta = getMetadataForAppHubEntry(resolvedHub.entry);
    document.title = appMeta.title;
    upsertMetaTag("name", "description", appMeta.description);
    upsertMetaTag("name", "robots", appMeta.robots);
    let canonicalLink = document.querySelector('link[rel="canonical"]');
    if (!canonicalLink) {
      canonicalLink = document.createElement("link");
      canonicalLink.setAttribute("rel", "canonical");
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.setAttribute("href", appMeta.canonicalUrl);
    upsertMetaTag("property", "og:site_name", SITE_NAME);
    upsertMetaTag("property", "og:type", "website");
    upsertMetaTag("property", "og:title", appMeta.shareTitle);
    upsertMetaTag("property", "og:description", appMeta.shareDescription);
    upsertMetaTag("property", "og:url", appMeta.canonicalUrl);
    upsertMetaTag("name", "twitter:title", appMeta.shareTitle);
    upsertMetaTag("name", "twitter:description", appMeta.shareDescription);
    upsertMetaTag("name", "twitter:url", appMeta.canonicalUrl);
    clearDynamicStructuredData();
    return;
  }

  // Private or authenticated workspace route: mark noindex and remove marketing JSON-LD
  const workspaceMeta = tabMetadata[activeTab] || {
    title: "ThreadsWorks Workspace",
    description: "Sign in to your private ThreadsWorks creator workspace."
  };
  document.title = workspaceMeta.title;
  upsertMetaTag("name", "description", workspaceMeta.description);
  upsertMetaTag("name", "robots", "noindex, nofollow");
  const canonicalLink = document.querySelector('link[rel="canonical"]');
  if (canonicalLink) canonicalLink.remove();
  clearDynamicStructuredData();
}

function MainApp() {
  const { theme } = useTheme();

  // Fetch full brand Profile from Firestore for the active user (non-blocking; never invalidates auth)
  const fetchProfileRecord = useCallback(async (uid: string, fallbackEmail: string): Promise<UserProfile | null> => {
    try {
      const cached = safeGetLocalStorage(`profile_${uid}`);
      const docRef = doc(db, "users", uid);
      let docSnap: any;
      try {
        docSnap = await withTimeout(getDoc(docRef), 3000, true);
      } catch (getErr) {
        console.warn("Firestore profile get note:", getErr);
      }

      if (docSnap && docSnap.exists && docSnap.exists()) {
        const data = docSnap.data() as UserProfile;
        if (data.customInstruction === undefined || data.customInstruction === null) {
          const localInst = safeGetLocalStorage(`threads_custom_instruction_${uid}`);
          if (localInst !== null) data.customInstruction = localInst;
        }
        if (data.rawVoice === undefined || data.rawVoice === null) {
          const localVoice = safeGetLocalStorage(`threads_raw_voice_${uid}`);
          if (localVoice !== null) data.rawVoice = localVoice;
        }
        safeSetLocalStorage(`profile_${uid}`, JSON.stringify(data));
        return data;
      }

      if (!cached) {
        const localInst = safeGetLocalStorage(`threads_custom_instruction_${uid}`) || "";
        const localVoice = safeGetLocalStorage(`threads_raw_voice_${uid}`) || "";
        const defaultProfile: UserProfile = {
          uid,
          email: fallbackEmail || auth.currentUser?.email || "",
          offer: "",
          audience: "",
          desiredResult: "",
          writingStyle: "",
          customInstruction: localInst,
          rawVoice: localVoice
        };
        safeSetLocalStorage(`profile_${uid}`, JSON.stringify(defaultProfile));
        try {
          await withTimeout(setDoc(docRef, defaultProfile), 3000, true);
        } catch (setErr) {
          console.warn("Firestore profile default set note:", setErr);
        }
        return defaultProfile;
      }
      return null;
    } catch (err: any) {
      console.warn("Firestore error loading user profile, preserving authenticated session with fallback:", err);
      const cached = safeGetLocalStorage(`profile_${uid}`);
      if (cached) {
        try {
          return JSON.parse(cached) as UserProfile;
        } catch (_) {}
      }
      return {
        uid,
        email: fallbackEmail || auth.currentUser?.email || "",
        offer: "",
        audience: "",
        desiredResult: "",
        writingStyle: "",
        customInstruction: safeGetLocalStorage(`threads_custom_instruction_${uid}`) || "",
        rawVoice: safeGetLocalStorage(`threads_raw_voice_${uid}`) || ""
      };
    }
  }, []);

  const authAdapter = useMemo(() => ({
    getCurrentUser: () => auth.currentUser,
    subscribeAuthState: (onNext: (u: any) => void, onError: (e: unknown) => void) =>
      onAuthStateChanged(auth, onNext, onError),
    waitForAuthStateReady: () =>
      typeof (auth as any).authStateReady === "function"
        ? auth.authStateReady()
        : Promise.resolve(),
    ensureProfile: ensureGoogleUserProfile,
    fetchProfile: fetchProfileRecord,
    attributeReferral: async (refCode: string) => {
      await attributeUserToReferral(refCode);
    },
  }), [fetchProfileRecord]);

  const {
    status: authStatus,
    user,
    authError,
    backendAuthError,
    lastTransitionReason,
    profile,
    setProfile,
    beginAuthenticating,
    failAuthenticating,
    notifyLoginSuccess,
    clearBackendAuthError,
    refreshProfile: handleRefreshProfile,
  } = useAuthSession(authAdapter);
  
  const [currentPath, setCurrentPath] = useState<string>(() =>
    normalizeMarketingPath(typeof window !== "undefined" ? window.location.pathname : "/")
  );
  const [authPortalMode, setAuthPortalMode] = useState<"signin" | "signup" | null>(() => {
    if (typeof window === "undefined") return null;
    return getAuthPortalModeFromSearch(window.location.search);
  });
  const pendingPostAuthRedirectRef = useRef<string | null>(
    typeof window !== "undefined" ? getSafePostAuthRedirectFromSearch(window.location.search) : null
  );
  const authPortalInitiatedFromPublicInfoRef = useRef<boolean>(false);

  const [activeTab, setActiveTabState] = useState<string>(() => {
    if (typeof window === "undefined") return "dashboard";
    return resolveTabForLocation(
      window.location.pathname,
      window.location.search,
      window.location.hash
    );
  });
  const [workspaceResetKey, setWorkspaceResetKey] = useState<number>(0);

  // Redirect legacy StoreWorks aliases (/apps/storeworks, /storeworks) directly to canonical /marketplace
  useEffect(() => {
    if (typeof window === "undefined") return;
    const norm = normalizeMarketingPath(window.location.pathname);
    if (norm === "/apps/storeworks" || norm === "/storeworks") {
      window.location.replace("/marketplace");
    }
  }, [currentPath]);

  const openAuthPortal = useCallback((mode: "signin" | "signup", targetNext?: string | null) => {
    authPortalInitiatedFromPublicInfoRef.current = isContentPaysUsInfoPath(
      typeof window !== "undefined" ? window.location.pathname : currentPath
    );
    if (targetNext) {
      pendingPostAuthRedirectRef.current = targetNext;
    }
    setAuthPortalMode(mode);
    if (typeof window !== "undefined") {
      const nextUrl = targetNext
        ? `/?auth=${mode}&next=${encodeURIComponent(targetNext)}`
        : `/?auth=${mode}`;
      if (`${window.location.pathname}${window.location.search}` !== nextUrl) {
        window.history.pushState(null, "", nextUrl);
      }
      setCurrentPath("/");
    }
  }, [currentPath]);

  const setActiveTab = (tab: string) => {
    if (tab === "how-to-start") {
      handlePublicNavigate("/how-to-start");
      return;
    }
    if (tab === "apps" || tab === "dashboard") {
      setWorkspaceResetKey((prev) => prev + 1);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("reset-workspace-root"));
      }
    }
    setActiveTabState(tab);
    const path = tabToUrl[tab] || "/app-hub";
    setCurrentPath(path);
    if (window.location.pathname !== path || ((tab === "apps" || tab === "dashboard") && window.location.search)) {
      window.history.pushState(null, "", path);
    }
  };

  const handlePublicNavigate = useCallback((targetPath: string) => {
    const [rawPathPart, rawQueryPart] = (targetPath || "/").split("?");
    const search = rawQueryPart ? `?${rawQueryPart}` : "";
    const requestedAuthMode = getAuthPortalModeFromSearch(search);
    const requestedNext = getSafePostAuthRedirectFromSearch(search);
    const normalized = normalizeMarketingPath(rawPathPart || "/");

    if (requestedNext) {
      pendingPostAuthRedirectRef.current = requestedNext;
    }
    authPortalInitiatedFromPublicInfoRef.current = false;
    setAuthPortalMode(requestedAuthMode);
    setCurrentPath(normalized);
    const mappedTab = resolveTabForLocation(normalized, search, "");
    if (mappedTab) {
      setActiveTabState(mappedTab);
    }
    if (typeof window !== "undefined") {
      const targetUrl = search ? `${normalized}${search}` : normalized;
      if (`${window.location.pathname}${window.location.search}` !== targetUrl) {
        window.history.pushState(null, "", targetUrl);
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, []);

  const [subscriptionStatus, setSubscriptionStatus] = useState<string>("free");
  const [handshakeStatus, setHandshakeStatus] = useState<string | null>(null);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);
  const processedCodesRef = useRef(new Set<string>());
  const lastActiveUidRef = useRef<string | null>(user?.uid || null);

  // Isolate per-account state whenever the authenticated UID changes or signs out
  useEffect(() => {
    const nextUid = user?.uid || null;
    if (lastActiveUidRef.current !== nextUid) {
      processedCodesRef.current.clear();
      setHandshakeStatus(null);
      setSubscriptionStatus("free");
      // Remove legacy unscoped keys so they can never leak across accounts
      safeRemoveLocalStorage("profile");
      safeRemoveLocalStorage("threads_custom_instruction");
      safeRemoveLocalStorage("threads_raw_voice");
      if (!nextUid) {
        safeRemoveLocalStorage("threads_last_known_uid");
      }
      lastActiveUidRef.current = nextUid;
    }
  }, [user?.uid]);

  // Synchronize document SEO metadata cleanly for public routes vs authenticated workspace
  useEffect(() => {
    const showingAuthenticatedWorkspace = Boolean(user) || authPortalMode !== null;
    applyDocumentSeo(currentPath, showingAuthenticatedWorkspace, activeTab);
  }, [currentPath, user, authPortalMode, activeTab]);

  // Keep currentPath & SEO metadata live-synced when switching apps inside the unified App Hub
  useEffect(() => {
    const handleAppHubRouteChange = (ev: Event) => {
      const detailPath = (ev as CustomEvent<{ path?: string }>).detail?.path;
      const nextPath = normalizeMarketingPath(
        detailPath || (typeof window !== "undefined" ? window.location.pathname : "/app-hub")
      );
      setCurrentPath(nextPath);
    };
    window.addEventListener("apphub-route-change", handleAppHubRouteChange);
    return () => window.removeEventListener("apphub-route-change", handleAppHubRouteChange);
  }, []);

  // Handle browser popstate events (back/forward history buttons)
  useEffect(() => {
    const handlePopState = () => {
      const path = normalizeMarketingPath(window.location.pathname);
      const portalFromSearch = getAuthPortalModeFromSearch(window.location.search);
      const nextFromSearch = getSafePostAuthRedirectFromSearch(window.location.search);
      logAuthDiagnostic("popstate_navigation", {
        windowPathname: window.location.pathname,
        normalizedPath: path,
      });
      setCurrentPath(path);
      setAuthPortalMode(portalFromSearch);
      if (nextFromSearch) {
        pendingPostAuthRedirectRef.current = nextFromSearch;
      }
      const tab = resolveTabForLocation(path, window.location.search, window.location.hash);
      if (tab) {
        setActiveTabState(tab);
      } else if (path === "/" || path === "") {
        setActiveTabState("dashboard");
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  // Capture incoming referral parameters (?ref= or ?via=) on mount
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const refCode = params.get("ref") || params.get("via");
    const src = params.get("src") || params.get("utm_source") || "";
    if (refCode && refCode.trim() !== "") {
      const cleanRef = refCode.trim();
      safeSetLocalStorage("threadsworks_partner_ref", cleanRef);
      safeSetSessionStorage("threadsworks_partner_ref", cleanRef);
      trackReferralClick(cleanRef, src).catch((e) => {
        console.warn("[PARTNER_REFERRAL] Click track note:", e);
      });
    }
  }, []);

  // Bridge to save generated promotional copy directly into user's content library
  const handleSavePromoToLibrary = async (text: string, title?: string) => {
    if (!user) {
      alert("Please sign in to save promotional posts.");
      return;
    }
    try {
      const currentUid = user.uid;
      const cleanText = text.replace(/\\n/g, "\n").trim();
      const savedDocPayload = {
        userId: currentUid,
        title: title || "Threads Promotional Post",
        hook: cleanText.slice(0, 100),
        singlePost: cleanText,
        threadPosts: [cleanText],
        explanation: "Generated via ThreadsWorks Partner Hub AI Promoter",
        topic: profile?.offer || "Partner Promotion",
        format: "single",
        category: "promotional",
        createdAt: new Date().toISOString()
      };

      await withTimeout(
        addDoc(collection(db, "posts"), savedDocPayload),
        4000,
        true
      );

      // Persist to local offline storage cache so ContentLibraryView renders it immediately
      try {
        const cacheKey = `threads_saved_offline_library_${currentUid}`;
        const existingRaw = localStorage.getItem(cacheKey);
        const existingList = existingRaw ? JSON.parse(existingRaw) : [];
        const newLocalItem = {
          id: "local_" + Date.now(),
          ...savedDocPayload
        };
        localStorage.setItem(cacheKey, JSON.stringify([newLocalItem, ...existingList]));
      } catch (_) {}

    } catch (err: any) {
      console.error("[PARTNER_HUB] Save to library error:", err);
      handleFirestoreError(err, OperationType.CREATE, "posts");
    }
  };

  // Once authenticated, transition cleanly to intended destination while preserving protected routes like '/workspace'
  useEffect(() => {
    if (authStatus !== "authenticated" || !user) return;
    setAuthPortalMode(null);

    const requestedNext = pendingPostAuthRedirectRef.current;
    if (requestedNext) {
      pendingPostAuthRedirectRef.current = null;
      authPortalInitiatedFromPublicInfoRef.current = false;
      const mappedTab = urlToTab[requestedNext] || "apps";
      setCurrentPath(requestedNext);
      setActiveTabState(mappedTab);
      if (typeof window !== "undefined" && `${window.location.pathname}${window.location.search}` !== requestedNext) {
        window.history.replaceState(null, "", requestedNext);
      }
      return;
    }

    if (currentPath === "/" || currentPath === "" || currentPath === "/home") {
      const targetPath = authPortalInitiatedFromPublicInfoRef.current ? "/workspace" : "/create";
      const targetTab = targetPath === "/workspace" ? "apps" : "engine";
      authPortalInitiatedFromPublicInfoRef.current = false;
      setCurrentPath(targetPath);
      setActiveTabState(targetTab);
      if (typeof window !== "undefined" && `${window.location.pathname}${window.location.search}` !== targetPath) {
        window.history.replaceState(null, "", targetPath);
      }
      return;
    }

    // Preserve intended protected destination (e.g. /workspace, /apps, /calendar, /analytics, /profile)
    const mappedTab = urlToTab[currentPath];
    if (mappedTab) {
      setActiveTabState(mappedTab);
    }
    if (typeof window !== "undefined" && getAuthPortalModeFromSearch(window.location.search)) {
      window.history.replaceState(null, "", currentPath);
    }
  }, [authStatus, user, currentPath]);

  // Recover an in-flight AI Studio Preview Google Sign-In handoff if the Preview wrapper
  // navigated/reloaded the iframe via applet-auth-bridge while the user was authenticating.
  // Uses a module-level singleton runner so React <StrictMode> mount/unmount/remount cycles
  // never double-claim or discard the single-use credential.
  useEffect(() => {
    if (user || !isEmbeddedAiStudioPreview()) return;
    return attachPreviewHandoffResume(auth, {
      onAuthenticating: () => {
        beginAuthenticating("google");
      },
      onSuccess: (confirmedUser) => {
        Promise.resolve()
          .then(() => ensureGoogleUserProfile(confirmedUser))
          .catch((e) => {
            console.warn("Non-blocking Google profile initialization note:", e);
          });
        notifyLoginSuccess(confirmedUser);
        setAuthPortalMode(null);
      },
      onError: (message) => {
        failAuthenticating(message);
      },
    });
  }, [user, beginAuthenticating, failAuthenticating, notifyLoginSuccess]);

  // Listen to subscription status in real-time
  useEffect(() => {
    if (!user) {
      setSubscriptionStatus("free");
      return;
    }

    const email = user.email || "";
    if (isEntitledAccount(email)) {
      setSubscriptionStatus("active");
      return;
    }

    const q = query(
      collection(db, "stripe_subscriptions"),
      where("userId", "==", user.uid),
      where("status", "==", "active"),
      limit(1)
    );

    let cancelled = false;
    let hasOwnerAccess = false;
    let hasLegacySubscription = false;
    const updateStatus = () => {
      if (!cancelled) setSubscriptionStatus(hasOwnerAccess || hasLegacySubscription ? "active" : "free");
    };

    updateStatus();
    const refreshEntitlements = async () => {
      try {
        const membership = await fetchCommerceEntitlements();
        hasOwnerAccess = membership.userId === user.uid && membership.isOwner === true;
        updateStatus();
      } catch (error) {
        if (!cancelled) console.warn("[SUBSCRIPTION_LISTENER] Failed to verify membership:", error);
      }
    };
    void refreshEntitlements();

    const unsubscribe = onSnapshot(q, (snapshot) => {
      hasLegacySubscription = !snapshot.empty;
      updateStatus();
    }, (error) => {
      console.warn("[SUBSCRIPTION_LISTENER] Failed to listen to subscription updates:", error);
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [user]);

  // Hook to handle incoming Thread OAuth handshake, postMessage, or redirects on mount
  useEffect(() => {
    if (!user) return;

    const queryParams = new URLSearchParams(window.location.search);
    const code = queryParams.get("code") || queryParams.get("amp;code");
    const cachedPayloadStr = safeGetLocalStorage("threads_oauth_payload");
    const oauthStatus = queryParams.get("oauth_status");

    // Popup and legacy storage messages are notifications only. Never persist credentials from them.
    const handleOAuthMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type === "THREADS_AUTH_SUCCESS" || event.data?.type === "OAUTH_AUTH_SUCCESS") {
        window.dispatchEvent(new CustomEvent("threads-connection-updated"));
        handleRefreshProfile();
      }
    };
    window.addEventListener("message", handleOAuthMessage);

    const processOAuthHandshake = async () => {
      // Scenario A: Check for legacy cached payload
      if (cachedPayloadStr) {
        try {
          setHandshakeStatus("Synchronizing with newly connected Threads profile credentials...");
          window.dispatchEvent(new CustomEvent("threads-connection-updated"));
        } catch (err) {
          console.error("Error processing cached OAuth payload:", err);
        } finally {
          safeRemoveLocalStorage("threads_oauth_payload");
          setHandshakeStatus(null);
          handleRefreshProfile();
        }
      }

      // Scenario B: Direct code param found in the address bar (whole-window redirect flow)
      if (code) {
        const cleanCode = String(code).trim().replace(/#_$/, "");
        if (processedCodesRef.current.has(cleanCode)) {
          console.log("[OAUTH_HANDSHAKE] Skipping duplicate exchange request.");
          return;
        }
        processedCodesRef.current.add(cleanCode);

        let isResolvedSuccessfully = false;
        let returnDestination = "/analytics";
        try {
          setHandshakeStatus("Verifying Threads account and exchanging authorization code...");
          
          const idToken = await user.getIdToken();
          const headers: Record<string, string> = { "Content-Type": "application/json" };
          if (idToken) {
            headers["Authorization"] = `Bearer ${idToken}`;
          }

          const response = await fetch("/api/threads/exchange-code", {
            method: "POST",
            cache: "no-store",
            headers,
            body: JSON.stringify({ 
              code: cleanCode,
              state: queryParams.get("state"),
              userId: user.uid,
              returnTo: window.location.pathname || "/analytics"
            })
          });

          if (response.ok) {
            const data = await response.json();
            returnDestination = data.returnTo || window.location.pathname || "/analytics";
            const targetTab = urlToTab[returnDestination] || "analytics";
            
            const grantedScopes = normalizeThreadsScopes(data.grantedScopes);
            const hasInsights = grantedScopes.includes("threads_manage_insights");
            const hasPublish = grantedScopes.includes("threads_content_publish");

            if (data.threadsUsername && data.threadsUsername !== "threads_user") {
              safeSetLocalStorage(`threads_is_connected_${user.uid}`, "true");
              safeSetLocalStorage(`threads_connected_username_${user.uid}`, data.threadsUsername);
            }
            safeRemoveLocalStorage("is_connected");
            safeRemoveLocalStorage("threads_connected_username");

            // If running inside an OAuth popup window, communicate result to window.opener and close popup
            if (window.opener && window.opener !== window) {
              try {
                window.opener.postMessage({
                  type: "THREADS_AUTH_SUCCESS",
                  payload: {
                    connected: true,
                    threadsUserId: String(data.threadsUserId || ""),
                    threadsUsername: data.threadsUsername || "",
                    threadsProfilePictureUrl: data.threadsProfilePictureUrl || "",
                    threadsBiography: data.threadsBiography || "",
                    grantedScopes,
                    hasInsightsPermission: hasInsights,
                    hasPublishPermission: hasPublish,
                    verificationStatus: "verified"
                  }
                }, window.location.origin);
                window.close();
                return;
              } catch (popupMsgErr) {
                console.warn("[OAUTH_POPUP_POSTMESSAGE_NOTE]", popupMsgErr);
              }
            }

            console.log(`Direct address bar hand-shake completed. Returning to ${returnDestination} (${targetTab}).`);
            isResolvedSuccessfully = true;

            setActiveTabState(targetTab);

            // Dispatch global event so active view components react immediately
            window.dispatchEvent(new CustomEvent("threads-connection-updated"));
          } else {
            const errJson = await response.json().catch(() => ({}));
            const errorText = errJson.error || errJson.message || `HTTP ${response.status}`;
            console.error("[OAUTH_HANDSHAKE_EXCHANGE_ERROR]", { status: response.status, code: errJson.code });
            if (window.opener && window.opener !== window) {
              try {
                window.opener.postMessage({
                  type: "THREADS_AUTH_ERROR",
                  error: errorText,
                  code: errJson.code,
                  returnedUsername: errJson.returnedUsername,
                  existingUsername: errJson.existingUsername
                }, window.location.origin);
                window.close();
                return;
              } catch (_) {}
            }
            throw new Error(errorText);
          }
        } catch (err: any) {
          console.error("Direct code exchange caught exception:", err);
          alert(`Threads Connection Notice: ${err.message || String(err)}`);
        } finally {
          setHandshakeStatus(null);
          window.history.replaceState(null, "", isResolvedSuccessfully ? returnDestination : window.location.pathname);
          handleRefreshProfile();
        }
      }

      // Scenario C: oauth_status query parameter from redirect completion / cancellation / error
      if (oauthStatus === "cancelled" || oauthStatus === "error") {
        const errorMessage = queryParams.get("error_message") || (oauthStatus === "cancelled" ? "Authorization cancelled" : "Connection failed");
        if (window.opener && window.opener !== window) {
          try {
            window.opener.postMessage({
              type: oauthStatus === "cancelled" ? "THREADS_AUTH_CANCELLED" : "THREADS_AUTH_ERROR",
              error: errorMessage
            }, window.location.origin);
            window.close();
            return;
          } catch (_) {}
        }
        window.history.replaceState(null, "", window.location.pathname);
      } else if (oauthStatus === "connected") {
        try {
          invalidateThreadsConnectionCache(user.uid);
          const verified = await checkThreadsConnection(user.uid, true);
          if (verified.connected) {
            window.dispatchEvent(new CustomEvent("threads-connection-updated"));
          }
        } catch (statusErr) {
          console.warn("[OAUTH_STATUS_CHECK] Note:", statusErr);
        } finally {
          const cleanUrl = window.location.pathname;
          window.history.replaceState(null, "", cleanUrl);
        }
      }
    };

    processOAuthHandshake();

    return () => {
      window.removeEventListener("message", handleOAuthMessage);
    };
  }, [user]);

  // Listen for real-time profile update events across views (strictly scoped to active UID)
  useEffect(() => {
    const activeUid = user?.uid;
    const handleProfileUpdated = (event: any) => {
      if (event?.detail && (!event.detail.uid || !activeUid || event.detail.uid === activeUid)) {
        setProfile(event.detail);
      }
    };
    const handleCreatorContextUpdated = (event: any) => {
      if (!activeUid) return;
      const newContext = typeof event?.detail === "string" ? event.detail : "";
      if (typeof event?.detail === "string") {
        setProfile(prev => {
          if (!prev) {
            return {
              uid: activeUid,
              email: user?.email || "",
              customInstruction: newContext,
              rawVoice: newContext,
              writingStyle: "Direct, practical, conversational"
            } as UserProfile;
          }
          if (prev.uid && prev.uid !== activeUid) return prev;
          return {
            ...prev,
            customInstruction: newContext,
            rawVoice: newContext
          };
        });
      }
    };
    window.addEventListener("profile-updated", handleProfileUpdated as EventListener);
    window.addEventListener("creator-context-updated", handleCreatorContextUpdated as EventListener);
    return () => {
      window.removeEventListener("profile-updated", handleProfileUpdated as EventListener);
      window.removeEventListener("creator-context-updated", handleCreatorContextUpdated as EventListener);
    };
  }, [user?.uid, user?.email, setProfile]);

  // Auth state, profile hydration, and sign-out lifecycle are managed by useAuthSession above.

  // Global Google Analytics Initialization & Page View Tracking
  useEffect(() => {
    initGoogleAnalytics();
  }, []);

  const [guestDrafts, setGuestDrafts] = useState<GuestPreservedDraft[]>(() => loadGuestPreservedDrafts());

  const lastTrackedPathRef = useRef<string | null>(null);
  useEffect(() => {
    if (currentPath && lastTrackedPathRef.current !== currentPath) {
      lastTrackedPathRef.current = currentPath;
      trackEvent("page_view", {
        page_path: currentPath,
        page_title: document.title || "ThreadsWorks"
      });
      if (currentPath === "/pricing") {
        trackEvent("pricing_viewed", { page_path: "/pricing" });
      }
    }
  }, [currentPath]);

  const publicMarketingRoute = getPublicMarketingRoute(currentPath);
  const publicGuideArticle = getPublicGuideByPath(currentPath);
  const isGuideRoute = isPublicGuidePath(currentPath);
  const isContentPaysUsPublicRoute = isContentPaysUsPublicPath(currentPath);
  const isContentPaysUsInfoRoute = isContentPaysUsInfoPath(currentPath);
  const activeScreen = resolveAppScreen({
    authStatus,
    user,
    handshakeStatus,
    isPublicMarketingRoute: Boolean(publicMarketingRoute) || isGuideRoute || isContentPaysUsPublicRoute,
    authPortalMode,
  });

  const prevScreenRef = useRef<AppScreen | null>(null);
  useEffect(() => {
    const prevScreen = prevScreenRef.current;
    if (prevScreen !== activeScreen) {
      logAuthDiagnostic("route_guard_decision", {
        fromScreen: prevScreen,
        toScreen: activeScreen,
        authStatus,
        path: currentPath,
        windowPathname: typeof window !== "undefined" ? window.location.pathname : currentPath,
        activeTab,
        authPortalMode,
        isPublicMarketingRoute: Boolean(publicMarketingRoute) || isContentPaysUsPublicRoute,
        hasUser: Boolean(user?.uid),
        uidHint: maskUidForDiagnostics(user?.uid),
        hasAuthError: Boolean(authError),
        reason: lastTransitionReason,
      });
      if (
        prevScreen === "workspace" &&
        activeScreen === "auth" &&
        lastTransitionReason !== "explicit_sign_out"
      ) {
        logAuthDiagnostic(
          "unexpected_login_navigation",
          {
            fromScreen: prevScreen,
            toScreen: activeScreen,
            authStatus,
            path: currentPath,
            windowPathname: typeof window !== "undefined" ? window.location.pathname : currentPath,
            authPortalMode,
            reason: lastTransitionReason,
          },
          { category: "protected_route_redirect_failure", level: "warn" }
        );
      }
      prevScreenRef.current = activeScreen;
    }
  }, [
    activeScreen,
    activeTab,
    authError,
    authPortalMode,
    authStatus,
    currentPath,
    isContentPaysUsPublicRoute,
    lastTransitionReason,
    publicMarketingRoute,
    user?.uid,
  ]);

  // Handshake and OAuth Code Verification Loader Screen
  if (activeScreen === "handshake") {
    return (
      <div className={`flex min-h-screen flex-col items-center justify-center bg-bg-app text-text-primary p-6 text-center ${theme}`}>
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-border-primary bg-bg-card text-brand-text animate-spin mb-6 shadow-xl">
          <Sparkles className="h-7 w-7 text-brand-text" />
        </div>
        <h3 className="text-base font-bold text-text-primary tracking-tight mb-2">Meta Threads Connection</h3>
        <p className="text-xs text-text-secondary max-w-xs leading-relaxed">{handshakeStatus}</p>
      </div>
    );
  }

  // ContentPaysUs Public Website Routes (Home, Learn, Applications, About — NEVER /workspace or ?auth=signin)
  const shouldRenderContentPaysUsPublic =
    (activeScreen === "marketing" && isContentPaysUsPublicRoute) ||
    (activeScreen === "workspace" && isContentPaysUsInfoRoute && authPortalMode === null);

  if (shouldRenderContentPaysUsPublic) {
    let content = (
      <ContentPaysUsHome
        onNavigate={handlePublicNavigate}
        onOpenAuth={(mode, targetNext) => openAuthPortal(mode, targetNext)}
        isAuthenticated={Boolean(user)}
      />
    );
    if (currentPath === "/learn" || currentPath === "/academy") {
      content = (
        <ContentPaysUsLearn
          courseSlug={null}
          onNavigate={handlePublicNavigate}
          onOpenAuth={(mode) => openAuthPortal(mode)}
          isAuthenticated={Boolean(user)}
          learnerDisplayName={user?.displayName || user?.email || ""}
        />
      );
    } else if (currentPath.startsWith("/academy/")) {
      const courseSlug = currentPath.replace("/academy/", "").trim();
      content = (
        <ContentPaysUsLearn
          courseSlug={courseSlug}
          onNavigate={handlePublicNavigate}
          onOpenAuth={(mode) => openAuthPortal(mode)}
          isAuthenticated={Boolean(user)}
          learnerDisplayName={user?.displayName || user?.email || ""}
        />
      );
    } else if (currentPath === "/applications") {
      content = <ContentPaysUsApplications onNavigate={handlePublicNavigate} />;
    } else if (currentPath.startsWith("/applications/")) {
      const appId = currentPath.replace("/applications/", "").trim();
      content = <ContentPaysUsAppDetail appId={appId} onNavigate={handlePublicNavigate} />;
    } else if (currentPath === "/how-to-start" || currentPath === "/start") {
      content = (
        <ContentPaysUsHowToStart
          onNavigate={handlePublicNavigate}
          onOpenAuth={(mode, targetNext) => openAuthPortal(mode, targetNext)}
          isAuthenticated={Boolean(user)}
        />
      );
    } else if (currentPath === "/about") {
      content = (
        <ContentPaysUsAbout
          onNavigate={handlePublicNavigate}
          onOpenAuth={(mode, targetNext) => openAuthPortal(mode, targetNext)}
          isAuthenticated={Boolean(user)}
        />
      );
    }

    return (
      <ContentPaysUsLayout
        currentRoute={currentPath}
        onNavigate={handlePublicNavigate}
        isAuthenticated={Boolean(user)}
        onOpenAuth={(mode) => openAuthPortal(mode)}
      >
        {content}
      </ContentPaysUsLayout>
    );
  }

  // Educational Resource Center (/guides and /guides/*) renders publicly for both visitors and signed-in readers
  if (isGuideRoute && authPortalMode === null) {
    return (
      <PublicGuidePage
        article={publicGuideArticle}
        onNavigate={handlePublicNavigate}
        onOpenAuth={(mode) => openAuthPortal(mode)}
      />
    );
  }

  // Dynamic database-backed public blog (/blog and /blog/:slug) renders without authentication
  if ((currentPath === "/blog" || currentPath.startsWith("/blog/")) && authPortalMode === null) {
    const blogSlug = currentPath.startsWith("/blog/") ? currentPath.slice("/blog/".length) : undefined;
    return (
      <PublicBlogArticlePage
        mode={blogSlug ? "article" : "index"}
        slug={blogSlug}
        onArticleClick={(slug, kind) => trackEvent("article_click", {
          page_path: `/blog/${slug}`, mode: kind
        })}
        onNavigate={handlePublicNavigate}
        onOpenAuth={(mode) => openAuthPortal(mode)}
      />
    );
  }

  // Dynamic public Creator Toolkit (/toolkit/:handle and /@:handle/toolkit) renders without authentication
  const publicToolkitMatch =
    currentPath.match(/^\/toolkit\/([a-z0-9-]+)$/i) ||
    currentPath.match(/^\/@([a-z0-9-]+)\/toolkit$/i);
  if (publicToolkitMatch && authPortalMode === null) {
    return (
      <PublicToolkitPage
        handle={publicToolkitMatch[1]}
        onNavigate={handlePublicNavigate}
      />
    );
  }

  // Public marketing routes render immediately for unauthenticated visitors (matching static pre-rendered HTML)
  if (activeScreen === "marketing" && publicMarketingRoute) {
    return (
      <PublicMarketingPage
        route={publicMarketingRoute}
        onNavigate={handlePublicNavigate}
        onOpenAuth={(mode, targetNext) => openAuthPortal(mode, targetNext)}
      />
    );
  }

  // Loading Screen (for protected app routes like /workspace while resolving authStateReady)
  if (activeScreen === "loading") {
    return (
      <div className={`flex min-h-screen flex-col items-center justify-center bg-bg-app text-text-primary ${theme}`}>
        <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-border-primary bg-bg-card text-brand-text animate-spin mb-4">
          <Sparkles className="h-6 w-6" />
        </div>
        <p className="text-sm font-medium tracking-tight text-text-secondary">Loading ThreadsWorks session...</p>
      </div>
    );
  }

  // Not authenticated? Show the existing Sign In / Sign Up portal
  if (activeScreen === "auth" || !user) {
    const canReturnToPublic = Boolean(publicMarketingRoute) || isGuideRoute || isContentPaysUsPublicRoute;
    return (
      <Suspense fallback={
        <div className={`flex min-h-screen flex-col items-center justify-center bg-bg-app text-text-primary ${theme}`}>
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-border-primary bg-bg-card text-brand-text animate-spin mb-4">
            <Sparkles className="h-6 w-6" />
          </div>
          <p className="text-sm font-medium tracking-tight text-text-secondary">Loading authentication portal...</p>
        </div>
      }>
        <AuthScreen
          initialMode={authPortalMode || "signin"}
          externalError={authError}
          authStatus={authStatus}
          onAuthStart={beginAuthenticating}
          onAuthError={failAuthenticating}
          onBackToMarketing={
            canReturnToPublic
              ? () => {
                  setAuthPortalMode(null);
                  if (typeof window !== "undefined" && window.location.search) {
                    window.history.replaceState(null, "", currentPath || "/");
                  }
                }
              : () => handlePublicNavigate("/")
          }
          onSuccess={(authenticatedUser) => {
            notifyLoginSuccess(authenticatedUser);
            setGuestDrafts(loadGuestPreservedDrafts());
            setAuthPortalMode(null);
          }}
        />
      </Suspense>
    );
  }

  // Render main core layout of ThreadsWorks
  return (
    <div className={`flex min-h-screen flex-col bg-bg-app text-text-primary transition-colors duration-300 ${theme}`}>
      
      {/* Top Command Header Bar */}
      <TopNav 
        activeTab={activeTab} 
        setActiveTab={setActiveTab} 
        userEmail={user.email} 
        subscriptionStatus={subscriptionStatus}
        profile={profile}
        onOpenPrivacy={() => setPrivacyOpen(true)}
        onOpenTerms={() => setTermsOpen(true)}
      />

      {/* Preserved Guest Drafts Handoff Banner (shown when a visitor generated posts before signing up) */}
      {guestDrafts.length > 0 && (
        <div
          id="guest-preserved-drafts-banner"
          className="mx-auto mt-3 w-full max-w-7xl px-4 md:px-8 lg:px-10"
        >
          <div className="rounded-2xl border border-purple-500/35 bg-purple-500/10 p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <span className="font-bold text-text-primary">
                Welcome! Your {guestDrafts.length} draft{guestDrafts.length === 1 ? "" : "s"} from the Free Generator {guestDrafts.length === 1 ? "is" : "are"} preserved below:
              </span>
              <button
                type="button"
                onClick={() => {
                  clearGuestPreservedDrafts();
                  setGuestDrafts([]);
                }}
                className="rounded-lg border border-border-primary bg-bg-card px-2.5 py-1 text-[11px] font-semibold text-text-secondary hover:text-text-primary cursor-pointer"
              >
                Dismiss
              </button>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {guestDrafts.slice(0, 3).map((draft) => (
                <div key={draft.id} className="rounded-xl border border-border-primary bg-bg-card p-3 flex flex-col justify-between gap-2">
                  <p className="whitespace-pre-wrap text-xs text-text-primary line-clamp-4">{draft.content}</p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (typeof navigator !== "undefined" && navigator.clipboard) {
                          navigator.clipboard.writeText(draft.content).catch(() => {});
                        }
                        trackEvent("content_copied", { tool_id: "guest_handoff_banner" });
                      }}
                      className="rounded-lg border border-border-primary px-2.5 py-1 text-[11px] font-semibold text-text-primary hover:bg-bg-card-hover cursor-pointer"
                    >
                      Copy Draft
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("calendar")}
                      className="rounded-lg bg-purple-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-purple-500 cursor-pointer"
                    >
                      Open Scheduler
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Non-destructive authorization error banner (preserves Firebase session without redirecting to login) */}
      {backendAuthError && (
        <div
          id="backend-auth-error-banner"
          role="alert"
          className="mx-auto mt-3 w-full max-w-7xl px-4 md:px-8 lg:px-10"
        >
          <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
            <span>{backendAuthError}</span>
            <button
              type="button"
              onClick={clearBackendAuthError}
              className="shrink-0 font-semibold text-amber-300 hover:text-amber-100 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Primary Workspace Panel (keyed by user.uid so account switches cleanly reset all view state) */}
      <main className="flex-1 overflow-y-auto px-4 pt-6 pb-[calc(2rem+env(safe-area-inset-bottom))] md:px-8 lg:px-10">
        <div key={`auth-workspace-${user.uid}`} className="max-w-7xl mx-auto space-y-6">
          
          {unifiedCoreEntryByTab[activeTab] && <UnifiedToolNavigation entryId={unifiedCoreEntryByTab[activeTab]} onSelect={entry => {
            // Navigate through the current app router; the same tool components retain their own persistence.
            if (entry.action.type === "marketplace" || entry.action.type === "route") window.location.assign(entry.canonicalRoute);
            else handlePublicNavigate(entry.canonicalRoute);
          }} onBack={path => handlePublicNavigate(path)} />}

          {/* Active render view conditional matching */}
          <Suspense fallback={
            <div className="flex flex-col items-center justify-center p-12 min-h-[400px]">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-border-primary bg-bg-card text-brand-text animate-spin">
                <Sparkles className="h-5 w-5" />
              </div>
              <p className="text-xs text-text-muted mt-4 font-medium">Loading workspace...</p>
            </div>
          }>
            {(activeTab === "engine" || activeTab === "create" || activeTab === "responder" || activeTab === "messenger") && (
              <div className="animate-fade-in">
                <ContentEngineView 
                  profile={profile} 
                  onNavigateToTab={setActiveTab} 
                  onRefreshProfile={handleRefreshProfile}
                  subscriptionStatus={subscriptionStatus}
                  initialEngineMode={
                    activeTab === "responder"
                      ? "responder"
                      : activeTab === "messenger"
                      ? "messenger"
                      : "create"
                  }
                />
              </div>
            )}

            {(activeTab === "apps" || activeTab === "dashboard") && (
              <div className="animate-fade-in" key={`workspace-view-${user.uid}-${workspaceResetKey}`}>
                <DashboardView 
                  key={`workspace-dashboard-${user.uid}-${workspaceResetKey}`}
                  user={user}
                  profile={profile} 
                  onRefreshProfile={handleRefreshProfile}
                  onNavigateToTab={setActiveTab}
                  subscriptionStatus={subscriptionStatus}
                />
              </div>
            )}

            {(activeTab === "profile" || activeTab === "identity" || activeTab === "business" || activeTab === "settings" || activeTab === "partner" || activeTab === "share") && (
              <div className="animate-fade-in">
                <ProfileView 
                  profile={profile} 
                  onNavigateToTab={setActiveTab} 
                  onRefreshProfile={handleRefreshProfile}
                  subscriptionStatus={subscriptionStatus}
                  initialSubTab={
                    activeTab === "partner" 
                      ? "partner" 
                      : activeTab === "share"
                      ? "share"
                      : activeTab === "business" 
                      ? "business" 
                      : activeTab === "settings" 
                      ? "account" 
                      : "voice"
                  }
                  onOpenPrivacy={() => setPrivacyOpen(true)}
                  onOpenTerms={() => setTermsOpen(true)}
                  userEmail={user?.email || ""}
                  onSaveToLibrary={handleSavePromoToLibrary}
                />
              </div>
            )}

            {activeTab === "calendar" && (
              <div className="animate-fade-in">
                <CalendarView 
                  profile={profile} 
                  subscriptionStatus={subscriptionStatus}
                  onNavigateToTab={setActiveTab} 
                  initialSubView="calendar"
                />
              </div>
            )}

            {activeTab === "library" && (
              <div className="animate-fade-in">
                <CalendarView 
                  profile={profile} 
                  subscriptionStatus={subscriptionStatus}
                  onNavigateToTab={setActiveTab}
                  initialSubView="library"
                />
              </div>
            )}

            {activeTab === "growth" && (
              <div className="animate-fade-in">
                <GrowthOperatorView
                  profile={profile}
                  onNavigateToTab={setActiveTab}
                />
              </div>
            )}

            {activeTab === "article-generator" && (
              <div className="animate-fade-in">
                <ArticleGeneratorView
                  profile={profile}
                  onNavigateToTab={setActiveTab}
                />
              </div>
            )}

            {activeTab === "article-to-audio" && (
              <div className="animate-fade-in">
                <ArticleToAudioView
                  profile={profile}
                  onNavigateToTab={setActiveTab}
                />
              </div>
            )}

            {activeTab === "creator-toolkit" && (
              <div className="animate-fade-in">
                <CreatorToolkitView
                  profile={profile}
                  onNavigateToTab={setActiveTab}
                />
              </div>
            )}

            {activeTab === "thumbnail-studio" && (
              <div className="animate-fade-in">
                <ThumbnailStudioView
                  profile={profile}
                  onNavigateToTab={setActiveTab}
                />
              </div>
            )}

            {activeTab === "campaign-generator" && (
              <div className="animate-fade-in">
                <CampaignGeneratorView
                  profile={profile}
                  onNavigateToTab={setActiveTab}
                />
              </div>
            )}

            {activeTab === "content-request-generator" && (
              <div className="animate-fade-in">
                <ContentRequestGeneratorView
                  profile={profile}
                  onNavigateToTab={setActiveTab}
                />
              </div>
            )}

            {activeTab === "social-video-maker" && (
              <div className="animate-fade-in">
                <SocialVideoMakerView
                  profile={profile}
                  onNavigateToTab={setActiveTab}
                />
              </div>
            )}

            {activeTab === "creator-photo-studio" && (
              <div className="animate-fade-in">
                <CreatorPhotoStudioView
                  profile={profile}
                  onNavigateToTab={setActiveTab}
                />
              </div>
            )}

            {activeTab === "analytics" && (
              <div className="animate-fade-in">
                <AnalyticsView
                  profile={profile}
                  subscriptionStatus={subscriptionStatus}
                />
              </div>
            )}

            {activeTab === "pricing" && (
              <div className="animate-fade-in">
                <PricingView 
                  subscriptionStatus={subscriptionStatus} 
                />
              </div>
            )}

            {activeTab === "influencer" && (
              <div className="animate-fade-in">
                <InfluencerIntelligenceView 
                  userId={user.uid}
                  userContext={profile}
                />
              </div>
            )}

            {activeTab === "preview" && (
              <div className="animate-fade-in">
                <PreviewEditionView
                  profile={profile}
                  subscriptionStatus={subscriptionStatus}
                  onNavigateToTab={setActiveTab}
                />
              </div>
            )}
          </Suspense>

        </div>
      </main>
      <MobileBottomNav activeTab={activeTab} setActiveTab={setActiveTab} />
      <UpgradeModal
        onNavigateToPricing={(appId) => {
          if (appId && typeof window !== "undefined") {
            window.history.pushState(null, "", `/pricing?app=${encodeURIComponent(appId)}`);
          }
          setActiveTab("pricing");
        }}
      />
      <PrivacyPolicyModal isOpen={privacyOpen} onClose={() => setPrivacyOpen(false)} />
      <TermsOfServiceModal isOpen={termsOpen} onClose={() => setTermsOpen(false)} />
    </div>
  );
}

export default function App() {
  const bridgeHandoffId = getPreviewGoogleBridgeHandoffId();
  if (bridgeHandoffId) {
    return <PreviewGoogleBridgeView handoffId={bridgeHandoffId} />;
  }

  return (
    <ThemeProvider>
      <ThreadsConnectionProvider>
        <AppEntitlementProvider>
          <ContentPersistenceProvider>
            <AppContent />
          </ContentPersistenceProvider>
        </AppEntitlementProvider>
      </ThreadsConnectionProvider>
    </ThemeProvider>
  );
}

function AppContent() {
  const [legalPath, setLegalPath] = useState<string>(() =>
    normalizeMarketingPath(typeof window !== "undefined" ? window.location.pathname : "/")
  );

  useEffect(() => {
    const syncPath = () => setLegalPath(normalizeMarketingPath(window.location.pathname));
    window.addEventListener("popstate", syncPath);
    return () => window.removeEventListener("popstate", syncPath);
  }, []);

  if (legalPath === "/privacy" || legalPath === "/terms") {
    const legalRoute = getPublicMarketingRoute(legalPath);
    if (legalRoute) {
      applyDocumentSeo(legalPath, false, "engine");
      return (
        <PublicMarketingPage
          route={legalRoute}
          onNavigate={(targetPath) => {
            const normalized = normalizeMarketingPath(targetPath);
            if (window.location.pathname !== normalized) {
              window.history.pushState(null, "", normalized);
            }
            setLegalPath(normalized);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          onOpenAuth={(mode) => {
            const target = mode === "signup" ? "/create?auth=signup" : "/create";
            window.history.pushState(null, "", target);
            setLegalPath("/create");
          }}
        />
      );
    }
  }

  if (legalPath === "/connect") {
    return (
      <Suspense fallback={null}>
        <LazyConnectIntegrationsPage
          onNavigate={(targetPath) => {
            if (window.location.pathname !== targetPath) {
              window.history.pushState(null, "", targetPath);
            }
            setLegalPath(normalizeMarketingPath(targetPath));
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      </Suspense>
    );
  }

  const navigateRoot = (targetPath: string) => {
    if (window.location.pathname !== targetPath) {
      window.history.pushState(null, "", targetPath);
    }
    setLegalPath(normalizeMarketingPath(targetPath));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  if (legalPath.startsWith("/share/")) {
    const shareId = legalPath.slice("/share/".length);
    return (
      <Suspense fallback={null}>
        <LazyPublicSharePreviewPage shareId={shareId} onNavigate={navigateRoot} />
      </Suspense>
    );
  }

  if (legalPath === "/support" || legalPath === "/admin/support") {
    return (
      <Suspense fallback={null}>
        <div className="min-h-screen bg-bg-app text-text-primary">
          <LazySupportPortalView
            mode={legalPath === "/admin/support" ? "admin" : "customer"}
            onNavigate={navigateRoot}
          />
        </div>
      </Suspense>
    );
  }

  if (legalPath.startsWith("/links/")) {
    const username = legalPath.slice("/links/".length);
    return (
      <Suspense fallback={null}>
        <LazyPublicSmartLinksPage username={username} onNavigate={navigateRoot} />
      </Suspense>
    );
  }

  if (legalPath === "/smart-links") {
    return (
      <Suspense fallback={null}>
        <div className="min-h-screen bg-bg-app text-text-primary">
          <LazySmartLinksManagerView onNavigate={navigateRoot} />
        </div>
      </Suspense>
    );
  }

  if (legalPath === "/integrations") {
    return (
      <Suspense fallback={null}>
        <div className="min-h-screen bg-bg-app text-text-primary">
          <LazyIntegrationsHubView onNavigate={navigateRoot} />
        </div>
      </Suspense>
    );
  }

  if (legalPath === "/collaborate") {
    return (
      <Suspense fallback={null}>
        <div className="min-h-screen bg-bg-app text-text-primary">
          <LazyCollaborationSchedulerView onNavigate={navigateRoot} />
        </div>
      </Suspense>
    );
  }

  return (
    <>
      <MainApp />
      <Suspense fallback={null}>
        <LazyAskThreadsWorksWidget
          currentPath={legalPath}
          isAuthenticated={Boolean(auth.currentUser)}
          onNavigate={navigateRoot}
        />
      </Suspense>
    </>
  );
}

const LazyConnectIntegrationsPage = React.lazy(() => import("./components/connect/ConnectIntegrationsPage"));
const LazyPublicSharePreviewPage = React.lazy(() => import("./components/sharing/PublicSharePreviewPage"));
const LazySupportPortalView = React.lazy(() => import("./components/support/SupportPortalView"));
const LazyAskThreadsWorksWidget = React.lazy(() => import("./components/assistant/AskThreadsWorksWidget"));

const LazyPublicSmartLinksPage = React.lazy(() => import("./components/smartLinks/PublicSmartLinksPage"));
const LazySmartLinksManagerView = React.lazy(() => import("./components/smartLinks/SmartLinksManagerView"));
const LazyIntegrationsHubView = React.lazy(() => import("./components/automation/IntegrationsHubView"));
const LazyCollaborationSchedulerView = React.lazy(() => import("./components/collaboration/CollaborationSchedulerView"));
