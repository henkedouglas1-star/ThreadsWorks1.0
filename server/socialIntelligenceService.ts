import {
  normalizeSocialProfileUrl,
  type SocialPlatform
} from "../src/types/businessDiscovery";
import {
  safePublicFetch,
  UnsafeUrlError,
  WebsiteAccessError
} from "./websiteRetrievalService";

export interface SocialPostSample {
  id: string;
  text: string;
  timestamp?: string;
  mediaType?: string;
  permalink?: string;
  /** Populated ONLY from authorized platform APIs (never fabricated) */
  authorizedMetrics?: {
    views?: number;
    likes?: number;
    replies?: number;
    reposts?: number;
    quotes?: number;
  };
}

export interface RetrievedSocialSnapshot {
  platform: SocialPlatform;
  profileUrl: string;
  handle: string;
  displayName: string;
  biography: string;
  profilePictureUrl: string;
  posts: SocialPostSample[];
  retrievalMode: "threads_oauth_api" | "public_metadata" | "manual_sample" | "limited";
  hasAuthorizedMetrics: boolean;
  authorizedMetricsSummary?: string;
  accessLimitation: string;
  warnings: string[];
  retrievedAt: string;
}

export interface SocialRetrievalContext {
  db?: any;
  userId: string;
  profileUrl?: string;
  platform?: SocialPlatform | "";
  useConnectedThreads?: boolean;
  manualSocialBio?: string;
  manualSocialPosts?: string[];
  signal?: AbortSignal;
  /** Injectable test hooks */
  fetchFn?: typeof fetch;
  dnsLookupFn?: (hostname: string) => Promise<Array<{ address: string; family: number }>>;
}

export interface SocialRetrievalProvider {
  readonly providerName: string;
  supports(platform: SocialPlatform): boolean;
  retrieve(ctx: SocialRetrievalContext): Promise<RetrievedSocialSnapshot | null>;
}

export interface ConnectedThreadsSummary {
  connected: boolean;
  threadsUserId: string;
  threadsUsername: string;
  profileUrl: string;
  hasInsightsPermission: boolean;
}

function cleanText(val: unknown, maxLen = 2000): string {
  return typeof val === "string"
    ? val.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, maxLen)
    : "";
}

function decodeBasicEntities(s: string): string {
  return s
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">");
}

function extractMeta(html: string, attr: "name" | "property", val: string): string {
  const tagRe = /<meta\b[^>]*>/gi;
  const targetRe = new RegExp(`\\b${attr}\\s*=\\s*["']${val.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["']`, "i");
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(html)) !== null) {
    if (targetRe.test(m[0])) {
      const contentM = m[0].match(/\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
      if (contentM) return cleanText(decodeBasicEntities(contentM[1] || contentM[2] || ""), 1000);
    }
  }
  return "";
}

/**
 * Reads the authenticated user's Threads connection status without exposing tokens.
 */
export async function getUserThreadsConnectionSummary(
  db: any,
  userId: string
): Promise<ConnectedThreadsSummary> {
  if (!db || !userId || userId === "anonymous") {
    return {
      connected: false,
      threadsUserId: "",
      threadsUsername: "",
      profileUrl: "",
      hasInsightsPermission: false
    };
  }

  try {
    const [connSnap, secureSnap] = await Promise.all([
      db.collection("connections").doc(userId).get().catch(() => ({ exists: false })),
      db.collection("connections_secure").doc(userId).get().catch(() => ({ exists: false }))
    ]);
    const connData = connSnap?.exists ? connSnap.data() || {} : null;
    const secureData = secureSnap?.exists ? secureSnap.data() || {} : null;
    const token = secureData?.threadsAccessToken || connData?.threadsAccessToken;
    const connected = Boolean(connData && (connData.connectionStatus === "connected" || connData.threadsUserId) && token);
    const username = cleanText(connData?.threadsUsername || "", 80).replace(/^@/, "");
    const rawScopes: string[] = Array.isArray(connData?.tokenMetadata?.grantedScopes)
      ? connData.tokenMetadata.grantedScopes
      : Array.isArray(connData?.grantedScopes)
        ? connData.grantedScopes
        : [];
    const hasInsights =
      rawScopes.includes("threads_manage_insights") || Boolean(connData?.tokenMetadata?.hasInsightsPermission);

    return {
      connected,
      threadsUserId: cleanText(connData?.threadsUserId || "", 80),
      threadsUsername: username,
      profileUrl: username ? `https://www.threads.com/@${username}` : "",
      hasInsightsPermission: hasInsights
    };
  } catch {
    return {
      connected: false,
      threadsUserId: "",
      threadsUsername: "",
      profileUrl: "",
      hasInsightsPermission: false
    };
  }
}

async function fetchJsonWithTimeout(
  url: string,
  timeoutMs: number,
  signal?: AbortSignal,
  fetchFn?: typeof fetch
): Promise<{ ok: boolean; status: number; data: any }> {
  const impl = fetchFn || fetch;
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) throw new Error("Cancelled");
    signal.addEventListener("abort", onAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await impl(url, { method: "GET", signal: controller.signal });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener("abort", onAbort);
  }
}

/**
 * Provider 1: Authorized Threads Graph API integration.
 * Uses the existing user-authorized Threads token stored in `connections_secure/{userId}`
 * and never accesses private data without authorization.
 */
export class ThreadsAuthorizedRetrievalProvider implements SocialRetrievalProvider {
  readonly providerName = "threads_authorized_oauth_api";

  supports(platform: SocialPlatform): boolean {
    return platform === "threads";
  }

  async retrieve(ctx: SocialRetrievalContext): Promise<RetrievedSocialSnapshot | null> {
    if (!ctx.db || !ctx.userId || ctx.userId === "anonymous") return null;

    const [connSnap, secureSnap] = await Promise.all([
      ctx.db.collection("connections").doc(ctx.userId).get().catch(() => ({ exists: false })),
      ctx.db.collection("connections_secure").doc(ctx.userId).get().catch(() => ({ exists: false }))
    ]);

    const connData = connSnap?.exists ? connSnap.data() || {} : null;
    const secureData = secureSnap?.exists ? secureSnap.data() || {} : null;
    const token = cleanText(secureData?.threadsAccessToken || connData?.threadsAccessToken || "", 1200);
    if (!token) return null;

    const connectedUsername = cleanText(connData?.threadsUsername || "", 80).replace(/^@/, "").toLowerCase();
    // If user typed a different Threads handle explicitly, don't mix their connected account's data into a different handle
    if (ctx.profileUrl && !ctx.useConnectedThreads) {
      const parsed = normalizeSocialProfileUrl(ctx.profileUrl, "threads");
      const requestedHandle = (parsed.handle || "").toLowerCase();
      if (requestedHandle && connectedUsername && requestedHandle !== connectedUsername) {
        return null;
      }
    }

    const warnings: string[] = [];
    let username = connectedUsername;
    let displayName = cleanText(connData?.threadsName || connData?.threadsUsername || "", 120);
    let biography = cleanText(connData?.threadsBiography || "", 1000);
    let profilePictureUrl = cleanText(connData?.threadsProfilePictureUrl || "", 400);

    // 1. Fetch authorized Threads profile
    try {
      const meUrl = `https://graph.threads.net/v1.0/me?fields=id,username,name,threads_profile_picture_url,threads_biography&access_token=${encodeURIComponent(token)}`;
      const meRes = await fetchJsonWithTimeout(meUrl, 7000, ctx.signal, ctx.fetchFn);
      if (meRes.ok && meRes.data && !meRes.data.error) {
        if (meRes.data.username) username = cleanText(meRes.data.username, 80).replace(/^@/, "");
        if (meRes.data.name) displayName = cleanText(meRes.data.name, 120);
        if (meRes.data.threads_biography) biography = cleanText(meRes.data.threads_biography, 1000);
        if (meRes.data.threads_profile_picture_url) {
          profilePictureUrl = cleanText(meRes.data.threads_profile_picture_url, 400);
        }
      } else {
        warnings.push("Threads profile endpoint returned limited details; using stored authorized connection metadata.");
      }
    } catch {
      warnings.push("Could not refresh Threads profile fields in time; continuing with available authorized data.");
    }

    // 2. Fetch authorized recent Threads posts (bounded to 18 most recent text posts)
    const posts: SocialPostSample[] = [];
    try {
      const threadsUrl = `https://graph.threads.net/v1.0/me/threads?fields=id,text,timestamp,media_type,permalink&limit=18&access_token=${encodeURIComponent(token)}`;
      const threadsRes = await fetchJsonWithTimeout(threadsUrl, 8000, ctx.signal, ctx.fetchFn);
      const rawItems = Array.isArray(threadsRes.data?.data) ? threadsRes.data.data : [];
      for (const item of rawItems) {
        const text = cleanText(item?.text || "", 1200);
        if (!text || text.length < 8) continue;
        posts.push({
          id: cleanText(item?.id || `th_${posts.length + 1}`, 80),
          text,
          timestamp: cleanText(item?.timestamp || "", 60) || undefined,
          mediaType: cleanText(item?.media_type || "", 40) || undefined,
          permalink: cleanText(item?.permalink || "", 300) || undefined
        });
      }
    } catch {
      warnings.push("Recent Threads posts could not be retrieved from the Threads API.");
    }

    // 3. Optionally read existing authorized analytics_posts already synced for this user (zero extra API calls, 100% verified metrics)
    let hasAuthorizedMetrics = false;
    let authorizedMetricsSummary = "";
    try {
      const analyticsSnap = await ctx.db
        .collection("analytics_posts")
        .where("userId", "==", ctx.userId)
        .limit(12)
        .get();
      if (analyticsSnap && !analyticsSnap.empty) {
        const metricsList: Array<{ views: number; interactions: number; text: string }> = [];
        analyticsSnap.docs.forEach((doc: any) => {
          const d = doc.data() || {};
          const m = d.metrics || {};
          const views = typeof m.views === "number" ? m.views : 0;
          const interactions =
            (typeof m.likes === "number" ? m.likes : 0) +
            (typeof m.replies === "number" ? m.replies : 0) +
            (typeof m.reposts === "number" ? m.reposts : 0) +
            (typeof m.quotes === "number" ? m.quotes : 0);
          if (views > 0 || interactions > 0) {
            metricsList.push({ views, interactions, text: cleanText(d.text || "", 140) });
          }
        });
        if (metricsList.length > 0) {
          hasAuthorizedMetrics = true;
          metricsList.sort((a, b) => b.interactions + b.views * 0.01 - (a.interactions + a.views * 0.01));
          const avgViews = Math.round(
            metricsList.reduce((acc, item) => acc + item.views, 0) / metricsList.length
          );
          const avgInteractions = Math.round(
            metricsList.reduce((acc, item) => acc + item.interactions, 0) / metricsList.length
          );
          authorizedMetricsSummary = `Authorized Threads analytics across ${metricsList.length} synced posts (avg ${avgViews} views, ${avgInteractions} interactions). Top topics: ${metricsList
            .slice(0, 3)
            .map((m) => m.text)
            .filter(Boolean)
            .join(" | ")}`;
        }
      }
    } catch {
      // Non-critical; never fabricate metrics
    }

    const finalHandle = username || cleanText(connData?.threadsUserId || "", 80);
    const finalUrl = username
      ? `https://www.threads.com/@${username}`
      : ctx.profileUrl || "https://www.threads.com";

    return {
      platform: "threads",
      profileUrl: finalUrl,
      handle: finalHandle,
      displayName: displayName || (finalHandle ? `@${finalHandle}` : ""),
      biography,
      profilePictureUrl,
      posts,
      retrievalMode: "threads_oauth_api",
      hasAuthorizedMetrics,
      authorizedMetricsSummary: authorizedMetricsSummary || undefined,
      accessLimitation:
        posts.length === 0
          ? "Connected Threads profile was read, but no recent text posts were returned by the Threads API."
          : "",
      warnings,
      retrievedAt: new Date().toISOString()
    };
  }
}

/**
 * Provider 2: Public social profile metadata retrieval via SSRF-hardened bounded fetch.
 * Strictly respects platform access controls and never bypasses authentication or invents data.
 */
export class PublicSocialMetadataProvider implements SocialRetrievalProvider {
  readonly providerName = "public_social_metadata";

  supports(_platform: SocialPlatform): boolean {
    return true;
  }

  async retrieve(ctx: SocialRetrievalContext): Promise<RetrievedSocialSnapshot | null> {
    if (!ctx.profileUrl) return null;
    const norm = normalizeSocialProfileUrl(ctx.profileUrl, ctx.platform);
    if (!norm.valid || !norm.normalizedUrl || !norm.platform) {
      throw new UnsafeUrlError(norm.error || "Invalid social profile URL.", "INVALID_SOCIAL_URL");
    }

    const platform = norm.platform;
    const handle = norm.handle || "";
    const profileUrl = norm.normalizedUrl;

    try {
      const fetched = await safePublicFetch(profileUrl, {
        timeoutMs: 6500,
        maxBytes: 256 * 1024,
        maxRedirects: 3,
        allowedContentTypes: ["text/html", "application/xhtml+xml"],
        signal: ctx.signal,
        fetchFn: ctx.fetchFn,
        dnsLookupFn: ctx.dnsLookupFn
      });

      const html = fetched.body || "";
      const ogTitle = extractMeta(html, "property", "og:title") || extractMeta(html, "name", "twitter:title");
      const ogDescription =
        extractMeta(html, "property", "og:description") ||
        extractMeta(html, "name", "description") ||
        extractMeta(html, "name", "twitter:description");
      const ogImage = extractMeta(html, "property", "og:image");
      const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
      const pageTitle = cleanText(decodeBasicEntities(titleMatch?.[1] || ""), 200);

      // Detect login walls or generic platform boilerplate
      const combined = `${pageTitle} ${ogTitle} ${ogDescription}`.toLowerCase();
      const isGenericLoginWall =
        !ogDescription ||
        /\b(log in|sign in|create an account|join instagram|join facebook|join linkedin|join x|access denied)\b/.test(
          combined
        ) && ogDescription.length < 90;

      if (isGenericLoginWall) {
        return {
          platform,
          profileUrl,
          handle,
          displayName: handle ? `@${handle}` : "",
          biography: "",
          profilePictureUrl: "",
          posts: [],
          retrievalMode: "limited",
          hasAuthorizedMetrics: false,
          accessLimitation: `${platform.charAt(0).toUpperCase() + platform.slice(1)} restricts automated reading of public profile posts without an authorized API connection. Your profile link was saved, and you can paste your bio or 2-5 sample posts for full voice analysis.`,
          warnings: [
            `Automated public access to ${platform} is restricted by platform access controls.`
          ],
          retrievedAt: new Date().toISOString()
        };
      }

      // Extract any structured JSON-LD description if available
      let ldDescription = "";
      const ldMatch = html.match(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/i);
      if (ldMatch) {
        try {
          const parsed = JSON.parse(ldMatch[1]);
          if (typeof parsed?.description === "string") {
            ldDescription = cleanText(parsed.description, 1000);
          }
        } catch {
          // ignore malformed third-party JSON-LD
        }
      }

      const displayName = cleanText(
        ogTitle.replace(/\s*\(@[^)]+\).*$/i, "").replace(/\s*[•|-]\s*(Threads|Instagram|LinkedIn|YouTube|TikTok|Facebook|X).*$/i, ""),
        120
      ) || (handle ? `@${handle}` : "");

      const biography = cleanText(ldDescription || ogDescription, 1000);

      return {
        platform,
        profileUrl,
        handle,
        displayName,
        biography,
        profilePictureUrl: ogImage,
        posts: [],
        retrievalMode: "public_metadata",
        hasAuthorizedMetrics: false,
        accessLimitation:
          platform === "threads"
            ? "Public profile metadata was read. Connect your Threads account via OAuth or paste sample posts to analyze recent post history and writing voice."
            : `Public profile metadata was read from ${platform}. Because ${platform} does not expose full post feeds without platform authorization, paste 2-5 sample posts if you want deeper writing-voice analysis.`,
        warnings: [],
        retrievedAt: new Date().toISOString()
      };
    } catch (err: any) {
      if (err instanceof UnsafeUrlError) throw err;
      const reason =
        err instanceof WebsiteAccessError && err.code === "ACCESS_DENIED"
          ? `${platform.charAt(0).toUpperCase() + platform.slice(1)} restricted automated profile access (HTTP ${err.statusCode || 403}).`
          : `Could not read public profile metadata from ${platform} right now.`;
      return {
        platform,
        profileUrl,
        handle,
        displayName: handle ? `@${handle}` : "",
        biography: "",
        profilePictureUrl: "",
        posts: [],
        retrievalMode: "limited",
        hasAuthorizedMetrics: false,
        accessLimitation: `${reason} Your profile link was saved; you can paste your bio or sample posts manually for voice analysis, or connect Threads directly.`,
        warnings: [reason],
        retrievedAt: new Date().toISOString()
      };
    }
  }
}

const threadsProvider = new ThreadsAuthorizedRetrievalProvider();
const publicSocialProvider = new PublicSocialMetadataProvider();

/**
 * Coordinates modular social intelligence retrieval:
 * 1. Prioritizes existing authorized Threads API integration when applicable.
 * 2. Falls back cleanly to public metadata retrieval with strict SSRF & access control compliance.
 * 3. Integrates optional user-supplied bio and sample posts cleanly when platform access is restricted.
 */
export async function retrieveSocialIntelligence(
  ctx: SocialRetrievalContext
): Promise<RetrievedSocialSnapshot> {
  const manualBio = cleanText(ctx.manualSocialBio || "", 1200);
  const manualPosts: SocialPostSample[] = Array.isArray(ctx.manualSocialPosts)
    ? ctx.manualSocialPosts
        .map((p, idx) => ({
          id: `manual_post_${idx + 1}`,
          text: cleanText(p, 1200)
        }))
        .filter((p) => p.text.length >= 10)
        .slice(0, 12)
    : [];

  // Resolve target platform & normalized URL
  let platform: SocialPlatform | "" = ctx.platform || "";
  let normalizedUrl = "";
  let handle = "";

  if (ctx.profileUrl && ctx.profileUrl.trim()) {
    const norm = normalizeSocialProfileUrl(ctx.profileUrl, ctx.platform);
    if (!norm.valid || !norm.normalizedUrl || !norm.platform) {
      throw new UnsafeUrlError(norm.error || "Invalid social profile URL.", "INVALID_SOCIAL_URL");
    }
    platform = norm.platform;
    normalizedUrl = norm.normalizedUrl;
    handle = norm.handle || "";
  } else if (ctx.useConnectedThreads) {
    platform = "threads";
  }

  if (!platform) {
    throw new UnsafeUrlError("Select a social platform or provide a recognized social profile URL.", "MISSING_SOCIAL_PLATFORM");
  }

  // 1. Prioritize authorized Threads OAuth API whenever platform is Threads
  if (threadsProvider.supports(platform)) {
    const authorized = await threadsProvider.retrieve({
      ...ctx,
      platform,
      profileUrl: normalizedUrl || undefined
    });
    if (authorized) {
      // Append any user-supplied sample posts/bio without overriding verified API bio if present
      if (manualBio && !authorized.biography) {
        authorized.biography = manualBio;
      }
      if (manualPosts.length > 0 && authorized.posts.length < 5) {
        authorized.posts = [...authorized.posts, ...manualPosts].slice(0, 18);
      }
      return authorized;
    }
  }

  // 2. Try public profile metadata if a profile URL was submitted
  let snapshot: RetrievedSocialSnapshot | null = null;
  if (normalizedUrl) {
    snapshot = await publicSocialProvider.retrieve({
      ...ctx,
      platform,
      profileUrl: normalizedUrl
    });
  }

  if (!snapshot) {
    snapshot = {
      platform,
      profileUrl: normalizedUrl,
      handle,
      displayName: handle ? `@${handle}` : "",
      biography: "",
      profilePictureUrl: "",
      posts: [],
      retrievalMode: manualBio || manualPosts.length > 0 ? "manual_sample" : "limited",
      hasAuthorizedMetrics: false,
      accessLimitation:
        manualBio || manualPosts.length > 0
          ? ""
          : "No authorized connection was found for this social profile. Paste a bio or sample posts to analyze writing voice.",
      warnings: [],
      retrievedAt: new Date().toISOString()
    };
  }

  // 3. Enrich with user-supplied manual sample bio/posts when provided
  if (manualBio || manualPosts.length > 0) {
    if (manualBio) {
      snapshot.biography = snapshot.biography
        ? `${snapshot.biography}\n${manualBio}`.slice(0, 1800)
        : manualBio;
    }
    if (manualPosts.length > 0) {
      snapshot.posts = [...snapshot.posts, ...manualPosts].slice(0, 15);
    }
    if (snapshot.retrievalMode === "limited" || snapshot.posts.length > 0) {
      snapshot.retrievalMode = "manual_sample";
      snapshot.accessLimitation = "";
    }
  }

  return snapshot;
}
