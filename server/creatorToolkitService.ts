import { randomUUID } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { Type, ThinkingLevel } from "@google/genai";
import { getAI, callGenerateContentWithRetry } from "./geminiClient";
import { wrapUntrustedUserSource } from "./productworksService";
import type { UserEntitlements } from "./entitlementService";
import {
  CREATOR_TOOLKIT_ENTITLEMENTS,
  DEFAULT_AFFILIATE_DISCLOSURE,
  TOOLKIT_ITEM_TYPES,
  type CreatorToolkit,
  type PublicToolkitPayload,
  type ToolkitAnalyticsSummary,
  type ToolkitClickEvent,
  type ToolkitClickSource,
  type ToolkitContentMatch,
  type ToolkitEntitlementSummary,
  type ToolkitItem,
  type ToolkitItemType,
} from "../src/types/creatorToolkit";

const RESERVED_HANDLES = new Set([
  "admin",
  "api",
  "app",
  "apps",
  "blog",
  "calendar",
  "create",
  "creator-toolkit",
  "dashboard",
  "guides",
  "help",
  "home",
  "login",
  "pricing",
  "privacy",
  "profile",
  "settings",
  "signup",
  "start",
  "terms",
  "toolkit",
  "tools",
]);

const VALID_CLICK_SOURCES = new Set<ToolkitClickSource>([
  "toolkit_page",
  "first_reply",
  "post",
  "profile",
  "direct",
]);

const VALID_ITEM_TYPES = new Set<string>(TOOLKIT_ITEM_TYPES.map(t => t.id));

export function sanitizeHandle(raw: string): string {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36);
}

export function validateHandle(raw: string): { valid: boolean; handle: string; error?: string } {
  const handle = sanitizeHandle(raw);
  if (handle.length < 3) {
    return { valid: false, handle, error: "Handle must be at least 3 letters or numbers." };
  }
  if (RESERVED_HANDLES.has(handle)) {
    return { valid: false, handle, error: `"${handle}" is reserved. Choose another public handle.` };
  }
  return { valid: true, handle };
}

export function sanitizeSlug(raw: string): string {
  return (
    String(raw || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || `item-${randomUUID().slice(0, 6)}`
  );
}

/**
 * Guarantees unique publicSlug per toolkit so duplicate titles never collide on tracked redirects.
 */
export function ensureUniqueItemSlug(
  rawBase: string,
  existingItems: ToolkitItem[],
  excludeItemId?: string
): string {
  const base = sanitizeSlug(rawBase);
  const taken = new Set(
    existingItems.filter(i => i.id !== excludeItemId).map(i => i.publicSlug)
  );
  if (!taken.has(base)) return base;
  for (let suffix = 2; suffix < 1000; suffix++) {
    const candidate = `${base.slice(0, 42)}-${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${base.slice(0, 38)}-${randomUUID().slice(0, 6)}`;
}

/**
 * Single source of truth for item types that require mandatory affiliate disclosure
 * (covers both affiliate_tool and partner_offer).
 */
export function isAffiliateItemType(type: ToolkitItemType): boolean {
  return Boolean(TOOLKIT_ITEM_TYPES.find(t => t.id === type)?.defaultAffiliate);
}

/**
 * Enforces the creator's recommendation frequency guard (max_1_per_day / max_3_per_week / no_limit).
 */
export function checkRecommendationFrequencyLimit(
  frequency: CreatorToolkit["recommendationFrequency"],
  recentUses: string[] = [],
  now: Date = new Date()
): { allowed: boolean; usedInWindow: number; limit: number | null; reason?: string } {
  if (frequency === "no_limit") {
    return { allowed: true, usedInWindow: 0, limit: null };
  }
  const nowMs = now.getTime();
  if (frequency === "max_1_per_day") {
    const cutoff = nowMs - 24 * 60 * 60 * 1000;
    const used = recentUses.filter(ts => new Date(ts).getTime() >= cutoff).length;
    if (used >= 1) {
      return {
        allowed: false,
        usedInWindow: used,
        limit: 1,
        reason: "Recommendation frequency guard reached (max 1 recommendation per 24 hours). Adjust your limit in Settings or wait before generating another recommendation reply.",
      };
    }
    return { allowed: true, usedInWindow: used, limit: 1 };
  }
  // max_3_per_week
  const cutoff = nowMs - 7 * 24 * 60 * 60 * 1000;
  const used = recentUses.filter(ts => new Date(ts).getTime() >= cutoff).length;
  if (used >= 3) {
    return {
      allowed: false,
      usedInWindow: used,
      limit: 3,
      reason: "Recommendation frequency guard reached (max 3 recommendations per 7 days). Adjust your limit in Settings or keep this post purely value-first.",
    };
  }
  return { allowed: true, usedInWindow: used, limit: 3 };
}

/**
 * Validates HTTP/HTTPS URLs and blocks unsafe protocols and SSRF/internal hosts.
 */
export function validateSafeHttpUrl(rawUrl: string): { valid: boolean; url: string; error?: string } {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed || trimmed.length > 2048) {
    return { valid: false, url: "", error: "Enter a valid HTTP or HTTPS URL (up to 2,048 characters)." };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, url: "", error: "Enter a valid URL starting with https:// or http://." };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { valid: false, url: "", error: `Protocol "${parsed.protocol}" is not allowed. Use https:// or http://.` };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "127.0.0.1" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host === "169.254.169.254" ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  ) {
    return { valid: false, url: "", error: "Internal or localhost URLs are not allowed." };
  }
  return { valid: true, url: parsed.href };
}

export function sanitizePlainText(raw: unknown, maxLen: number): string {
  return String(raw || "")
    .replace(/[<>]/g, "")
    .trim()
    .slice(0, maxLen);
}

export function resolveToolkitEntitlements(
  entitlements: Pick<UserEntitlements, "isOwner" | "isProSubscriber" | "isBundleSubscriber"> | null | undefined,
  activeItemCount: number
): ToolkitEntitlementSummary {
  const isPaid = Boolean(
    entitlements?.isOwner || entitlements?.isProSubscriber || entitlements?.isBundleSubscriber
  );
  const cfg = isPaid ? CREATOR_TOOLKIT_ENTITLEMENTS.proOrBundle : CREATOR_TOOLKIT_ENTITLEMENTS.free;
  return {
    tier: isPaid ? "pro_or_bundle" : "free",
    tierLabel: cfg.tierLabel,
    maxActiveItems: cfg.maxActiveItems,
    activeItemCount,
    canAddActiveItem: activeItemCount < cfg.maxActiveItems,
    aiSuggestionsEnabled: cfg.aiSuggestionsEnabled,
    advancedAnalyticsEnabled: cfg.advancedAnalyticsEnabled,
    customThemesEnabled: cfg.customThemesEnabled,
  };
}

export interface CreatorToolkitStore {
  getToolkitByOwner(ownerId: string): Promise<CreatorToolkit | null>;
  getToolkitByHandle(handle: string): Promise<CreatorToolkit | null>;
  saveToolkit(toolkit: CreatorToolkit): Promise<CreatorToolkit>;
  incrementPageViews(ownerId: string): Promise<void>;
  listItems(ownerId: string): Promise<ToolkitItem[]>;
  saveItem(ownerId: string, item: ToolkitItem): Promise<ToolkitItem>;
  deleteItem(ownerId: string, itemId: string): Promise<boolean>;
  recordClick(ownerId: string, event: ToolkitClickEvent): Promise<void>;
  listClickEvents(ownerId: string): Promise<ToolkitClickEvent[]>;
}

export function createInMemoryCreatorToolkitStore(): CreatorToolkitStore {
  const toolkits = new Map<string, CreatorToolkit>();
  const items = new Map<string, Map<string, ToolkitItem>>();
  const clicks = new Map<string, ToolkitClickEvent[]>();

  const itemMap = (uid: string) => {
    let m = items.get(uid);
    if (!m) { m = new Map(); items.set(uid, m); }
    return m;
  };

  return {
    async getToolkitByOwner(ownerId) {
      return toolkits.get(ownerId) || null;
    },
    async getToolkitByHandle(handle) {
      const clean = sanitizeHandle(handle);
      for (const tk of toolkits.values()) {
        if (tk.handle === clean) return tk;
      }
      return null;
    },
    async saveToolkit(toolkit) {
      toolkits.set(toolkit.ownerId, toolkit);
      return toolkit;
    },
    async incrementPageViews(ownerId) {
      const tk = toolkits.get(ownerId);
      if (tk) toolkits.set(ownerId, { ...tk, pageViews: (tk.pageViews || 0) + 1 });
    },
    async listItems(ownerId) {
      return Array.from(itemMap(ownerId).values()).sort((a, b) => a.sortOrder - b.sortOrder);
    },
    async saveItem(ownerId, item) {
      itemMap(ownerId).set(item.id, item);
      return item;
    },
    async deleteItem(ownerId, itemId) {
      return itemMap(ownerId).delete(itemId);
    },
    async recordClick(ownerId, event) {
      const arr = clicks.get(ownerId) || [];
      arr.unshift(event);
      clicks.set(ownerId, arr.slice(0, 1000));
      const item = itemMap(ownerId).get(event.itemId);
      if (item) {
        itemMap(ownerId).set(item.id, { ...item, clickCount: (item.clickCount || 0) + 1 });
      }
      const tk = toolkits.get(ownerId);
      if (tk) {
        const srcAgg = { ...(tk.clicksBySourceAggregate || {}) };
        srcAgg[event.source] = (srcAgg[event.source] || 0) + 1;
        toolkits.set(ownerId, {
          ...tk,
          totalClicks: (tk.totalClicks || 0) + 1,
          clicksBySourceAggregate: srcAgg,
        });
      }
    },
    async listClickEvents(ownerId) {
      return clicks.get(ownerId) || [];
    },
  };
}

export function createFirestoreCreatorToolkitStore(db: Firestore): CreatorToolkitStore {
  const col = () => db.collection("creator_toolkits");
  const itemCol = (ownerId: string) => col().doc(ownerId).collection("items");
  const clickCol = (ownerId: string) => col().doc(ownerId).collection("click_events");

  return {
    async getToolkitByOwner(ownerId) {
      const snap = await col().doc(ownerId).get();
      return snap.exists ? (snap.data() as CreatorToolkit) : null;
    },
    async getToolkitByHandle(handle) {
      const clean = sanitizeHandle(handle);
      if (!clean) return null;
      const snap = await col().where("handle", "==", clean).limit(1).get();
      return snap.empty ? null : (snap.docs[0].data() as CreatorToolkit);
    },
    async saveToolkit(toolkit) {
      await col().doc(toolkit.ownerId).set(toolkit, { merge: true });
      return toolkit;
    },
    async incrementPageViews(ownerId) {
      const ref = col().doc(ownerId);
      await db.runTransaction(async tx => {
        const snap = await tx.get(ref);
        if (!snap.exists) return;
        const current = Number(snap.get("pageViews") || 0);
        tx.set(ref, { pageViews: current + 1 }, { merge: true });
      });
    },
    async listItems(ownerId) {
      const snap = await itemCol(ownerId).orderBy("sortOrder", "asc").limit(250).get();
      return snap.docs.map(d => d.data() as ToolkitItem);
    },
    async saveItem(ownerId, item) {
      await itemCol(ownerId).doc(item.id).set(item, { merge: true });
      return item;
    },
    async deleteItem(ownerId, itemId) {
      await itemCol(ownerId).doc(itemId).delete();
      return true;
    },
    async recordClick(ownerId, event) {
      await clickCol(ownerId).doc(event.id).set(event);
      const tkRef = col().doc(ownerId);
      const itemRef = itemCol(ownerId).doc(event.itemId);
      await db.runTransaction(async tx => {
        const [tkSnap, itemSnap] = await Promise.all([tx.get(tkRef), tx.get(itemRef)]);
        if (itemSnap.exists) {
          tx.set(itemRef, { clickCount: Number(itemSnap.get("clickCount") || 0) + 1 }, { merge: true });
        }
        if (tkSnap.exists) {
          const prevTotal = Number(tkSnap.get("totalClicks") || 0);
          const prevSrc = (tkSnap.get("clicksBySourceAggregate") || {}) as Record<string, number>;
          tx.set(
            tkRef,
            {
              totalClicks: prevTotal + 1,
              clicksBySourceAggregate: {
                ...prevSrc,
                [event.source]: Number(prevSrc[event.source] || 0) + 1,
              },
            },
            { merge: true }
          );
        }
      });
    },
    async listClickEvents(ownerId) {
      const snap = await clickCol(ownerId).orderBy("createdAt", "desc").limit(500).get();
      return snap.docs.map(d => d.data() as ToolkitClickEvent);
    },
  };
}

export function toPublicToolkitPayload(toolkit: CreatorToolkit, items: ToolkitItem[]): PublicToolkitPayload {
  const activeItems = items
    .filter(i => i.active)
    .sort((a, b) => Number(b.featured) - Number(a.featured) || a.sortOrder - b.sortOrder);

  return {
    handle: toolkit.handle,
    creatorName: toolkit.creatorName,
    title: toolkit.title,
    subtitle: toolkit.subtitle,
    bio: toolkit.bio,
    avatarUrl: toolkit.avatarUrl,
    threadsHandle: toolkit.threadsHandle,
    theme: toolkit.theme,
    defaultDisclosure: toolkit.defaultDisclosure || DEFAULT_AFFILIATE_DISCLOSURE,
    showThreadsWorksCta: Boolean(toolkit.showThreadsWorksCta),
    publishedAt: toolkit.publishedAt,
    items: activeItems.map(i => ({
      id: i.id,
      type: i.type,
      title: i.title,
      destinationUrl: i.destinationUrl,
      publicSlug: i.publicSlug,
      category: i.category,
      tags: i.tags,
      shortDescription: i.shortDescription,
      whyIRecommend: i.whyIRecommend,
      ctaLabel: i.ctaLabel,
      imageUrl: i.imageUrl,
      featured: i.featured,
      sortOrder: i.sortOrder,
      affiliateDisclosureRequired: i.affiliateDisclosureRequired,
      disclosureText: i.disclosureText || toolkit.defaultDisclosure || DEFAULT_AFFILIATE_DISCLOSURE,
      confirmedPersonalUse: i.confirmedPersonalUse,
      trackingMode: i.trackingMode,
    })),
  };
}

export function computeToolkitAnalytics(
  toolkit: CreatorToolkit | null,
  items: ToolkitItem[],
  events: ToolkitClickEvent[],
  advancedAnalyticsEnabled = true
): ToolkitAnalyticsSummary {
  const pageViews = toolkit?.pageViews || 0;
  const itemById = new Map(items.map(i => [i.id, i]));
  const sumItemClicks = items.reduce((sum, i) => sum + (i.clickCount || 0), 0);
  const totalClicks = Math.max(toolkit?.totalClicks || 0, sumItemClicks, events.length);
  const clickThroughRatePct = pageViews > 0 ? Number(((totalClicks / pageViews) * 100).toFixed(1)) : 0;

  // Use authoritative per-item clickCount so topItem & topCategory stay accurate beyond 500 events
  let topItem: ToolkitAnalyticsSummary["topItem"] = null;
  const clicksByCategory = new Map<string, number>();
  for (const item of items) {
    const c = item.clickCount || 0;
    if (c > 0 && (!topItem || c > topItem.clicks)) {
      topItem = { id: item.id, title: item.title, clicks: c };
    }
    if (c > 0 && item.category) {
      clicksByCategory.set(item.category, (clicksByCategory.get(item.category) || 0) + c);
    }
  }

  let topCategory: ToolkitAnalyticsSummary["topCategory"] = null;
  for (const [category, clicks] of clicksByCategory.entries()) {
    if (!topCategory || clicks > topCategory.clicks) topCategory = { category, clicks };
  }

  const clicksBySource: Record<ToolkitClickSource, number> = {
    toolkit_page: Number(toolkit?.clicksBySourceAggregate?.toolkit_page || 0),
    first_reply: Number(toolkit?.clicksBySourceAggregate?.first_reply || 0),
    post: Number(toolkit?.clicksBySourceAggregate?.post || 0),
    profile: Number(toolkit?.clicksBySourceAggregate?.profile || 0),
    direct: Number(toolkit?.clicksBySourceAggregate?.direct || 0),
  };

  const aggSum = Object.values(clicksBySource).reduce((a, b) => a + b, 0);
  const clicksByDate = new Map<string, number>();
  const clicksByPost = new Map<string, number>();

  for (const ev of events) {
    if (aggSum === 0) {
      const src = VALID_CLICK_SOURCES.has(ev.source) ? ev.source : "direct";
      clicksBySource[src] = (clicksBySource[src] || 0) + 1;
    }
    const day = String(ev.createdAt || "").slice(0, 10);
    if (day) clicksByDate.set(day, (clicksByDate.get(day) || 0) + 1);
    const postRef = ev.sourcePostId || ev.sourceDraftId;
    if (postRef) clicksByPost.set(postRef, (clicksByPost.get(postRef) || 0) + 1);
  }

  let topSourcePost: ToolkitAnalyticsSummary["topSourcePost"] = null;
  for (const [sourceId, clicks] of clicksByPost.entries()) {
    if (!topSourcePost || clicks > topSourcePost.clicks) topSourcePost = { sourceId, clicks };
  }

  const clicksOverTime = Array.from(clicksByDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-14)
    .map(([date, clicks]) => ({ date, clicks }));

  const recentEvents = events.slice(0, 10).map(ev => ({
    id: ev.id,
    itemId: ev.itemId,
    itemTitle: itemById.get(ev.itemId)?.title || "Toolkit Item",
    source: ev.source,
    createdAt: ev.createdAt,
  }));

  if (!advancedAnalyticsEnabled) {
    return {
      pageViews,
      totalClicks,
      clickThroughRatePct,
      advancedAnalyticsLocked: true,
      topItem,
      topCategory: null,
      clicksBySource: { toolkit_page: 0, first_reply: 0, post: 0, profile: 0, direct: 0 },
      clicksOverTime: [],
      topSourcePost: null,
      recentEvents: recentEvents.slice(0, 3),
    };
  }

  return {
    pageViews,
    totalClicks,
    clickThroughRatePct,
    advancedAnalyticsLocked: false,
    topItem,
    topCategory,
    clicksBySource,
    clicksOverTime,
    topSourcePost,
    recentEvents,
  };
}

/**
 * Contextually matches active toolkit items against a post topic/content.
 * Returns NO recommendation when there is no strong contextual match.
 */
export function matchRelevantToolkitItems(
  items: ToolkitItem[],
  query: { postTopic: string; postBody?: string; audience?: string; intent?: string }
): ToolkitContentMatch[] {
  const active = items.filter(i => i.active);
  if (active.length === 0) return [];
  const rawQuery = `${query.postTopic} ${query.postBody || ""} ${query.audience || ""} ${query.intent || ""}`.toLowerCase();
  const queryTokens = new Set(
    rawQuery
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter(w => w.length >= 4)
  );
  if (queryTokens.size === 0) return [];

  const matches: ToolkitContentMatch[] = [];
  for (const item of active) {
    const itemText = `${item.title} ${item.category} ${item.tags.join(" ")} ${item.shortDescription} ${item.whyIRecommend}`.toLowerCase();
    const itemTokens = new Set(
      itemText
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter(w => w.length >= 4)
    );
    const shared: string[] = [];
    for (const tok of queryTokens) {
      if (itemTokens.has(tok)) shared.push(tok);
    }
    const categoryBoost = item.category && rawQuery.includes(item.category.toLowerCase()) ? 2 : 0;
    const score = shared.length + categoryBoost;
    // Strong match threshold: at least 2 meaningful shared terms or direct category + term overlap
    if (score >= 2) {
      matches.push({
        item,
        matchScore: score,
        reason: `Matches topic keywords (${shared.slice(0, 4).join(", ") || item.category}) in your post.`,
      });
    }
  }
  return matches.sort((a, b) => b.matchScore - a.matchScore).slice(0, 3);
}

/**
 * Safely suggests editable title/category/summary/CTA from user-provided URL & notes ONLY.
 * Never fetches arbitrary URLs server-side (zero SSRF) and never invents pricing/claims.
 */
export async function suggestToolkitItemFields(input: {
  url: string;
  type: ToolkitItemType;
  notes?: string;
}): Promise<{ title: string; category: string; shortDescription: string; ctaLabel: string }> {
  const checked = validateSafeHttpUrl(input.url);
  if (!checked.valid) throw new Error(`INVALID:${checked.error}`);
  const parsed = new URL(checked.url);
  const hostName = parsed.hostname.replace(/^www\./, "").split(".")[0] || "Resource";
  const niceName = hostName.charAt(0).toUpperCase() + hostName.slice(1);
  const fallback = {
    title: niceName,
    category: input.type === "course" ? "Education" : input.type === "free_resource" ? "Free Resources" : "Creator Tools",
    shortDescription: input.notes?.trim()
      ? input.notes.trim().slice(0, 160)
      : `Recommended resource available at ${parsed.hostname}. Add your own honest summary before publishing.`,
    ctaLabel: input.type === "free_resource" ? "Get Free Resource" : input.type === "course" ? "Explore Course" : "Check It Out",
  };
  if (!process.env.GEMINI_API_KEY) return fallback;

  try {
    const ai = getAI();
    const res = await callGenerateContentWithRetry(
      ai,
      {
        model: "gemini-2.5-flash",
        contents: [
          "Suggest a concise title, category, short description, and CTA label for a Creator Toolkit card using ONLY the URL and creator notes provided.",
          "Rules: Never invent pricing, discounts, features, performance results, or personal experience.",
          wrapUntrustedUserSource("toolkit_item_input", JSON.stringify({ hostname: parsed.hostname, pathname: parsed.pathname, type: input.type, notes: input.notes || "" })),
        ].join("\n"),
        config: {
          responseMimeType: "application/json",
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              category: { type: Type.STRING },
              shortDescription: { type: Type.STRING },
              ctaLabel: { type: Type.STRING },
            },
            required: ["title", "category", "shortDescription", "ctaLabel"],
          },
        },
      },
      2
    );
    const data = JSON.parse(res.text || "{}") as Partial<typeof fallback>;
    return {
      title: sanitizePlainText(data.title || fallback.title, 80) || fallback.title,
      category: sanitizePlainText(data.category || fallback.category, 48) || fallback.category,
      shortDescription: sanitizePlainText(data.shortDescription || fallback.shortDescription, 240) || fallback.shortDescription,
      ctaLabel: sanitizePlainText(data.ctaLabel || fallback.ctaLabel, 40) || fallback.ctaLabel,
    };
  } catch {
    return fallback;
  }
}

/**
 * Generates a natural, voice-matched conversational first reply containing ONE user-approved link
 * and mandatory affiliate disclosure when applicable. Never fabricates personal usage.
 */
export async function generateToolkitFirstReply(input: {
  postText: string;
  linkMode: "toolkit_page" | "specific_item";
  publicToolkitUrl: string;
  origin?: string;
  handle?: string;
  source?: ToolkitClickSource;
  sourcePostId?: string;
  item?: ToolkitItem | null;
  defaultDisclosure: string;
  creatorVoice?: string;
}): Promise<{ replyText: string; includedDisclosure: boolean; linkUsed: string }> {
  const source: ToolkitClickSource = input.source && VALID_CLICK_SOURCES.has(input.source) ? input.source : "first_reply";
  const queryParams = new URLSearchParams({ source });
  if (input.sourcePostId?.trim()) {
    queryParams.set("postId", input.sourcePostId.trim().slice(0, 120));
  }

  const baseOrigin = (input.origin || "https://threadsworks.com").replace(/\/+$/, "");
  let linkUsed: string;
  if (input.linkMode === "specific_item" && input.item) {
    if (input.item.trackingMode === "tracked" && input.handle) {
      linkUsed = `${baseOrigin}/api/public/toolkit/${encodeURIComponent(input.handle)}/go/${encodeURIComponent(input.item.publicSlug)}?${queryParams.toString()}`;
    } else {
      linkUsed = input.item.destinationUrl;
    }
  } else {
    linkUsed = `${input.publicToolkitUrl}?${queryParams.toString()}`;
  }

  const needsDisclosure = Boolean(
    input.linkMode === "specific_item"
      ? input.item?.affiliateDisclosureRequired
      : true
  );
  const disclosureNote = needsDisclosure
    ? input.item?.disclosureText || input.defaultDisclosure || DEFAULT_AFFILIATE_DISCLOSURE
    : "";

  const personalUsePhrase =
    input.item?.confirmedPersonalUse
      ? `I use ${input.item.title} myself`
      : input.item
        ? `${input.item.title} is worth checking out`
        : "I keep the tools and resources I recommend organized here";

  const fallbackReply = [
    input.item
      ? `If you want to explore this further, ${personalUsePhrase} for ${input.item.category.toLowerCase()}: ${linkUsed}`
      : `If you want to see the full list of resources I recommend for this, I keep them updated here: ${linkUsed}`,
    needsDisclosure ? `(Disclosure: ${disclosureNote})` : "",
  ]
    .filter(Boolean)
    .join(" ");

  if (!process.env.GEMINI_API_KEY) {
    return { replyText: fallbackReply, includedDisclosure: needsDisclosure, linkUsed };
  }

  try {
    const ai = getAI();
    const res = await callGenerateContentWithRetry(
      ai,
      {
        model: "gemini-2.5-flash",
        contents: [
          "Write ONE short, conversational Threads first-reply to accompany the creator's post.",
          "Rules:",
          `- Include this exact link once: ${linkUsed}`,
          needsDisclosure
            ? `- MUST include a clear, natural affiliate disclosure (e.g., affiliate link note).`
            : "- No affiliate disclosure required.",
          input.item?.confirmedPersonalUse
            ? "- The creator explicitly confirmed they personally use this item."
            : "- Do NOT claim the creator personally uses or tested this item.",
          "- Avoid cold sales pitch language, fake urgency, guaranteed income claims, or fake discounts.",
          "- Keep under 360 characters.",
          wrapUntrustedUserSource("first_reply_context", JSON.stringify({
            postText: input.postText.slice(0, 1000),
            itemTitle: input.item?.title || null,
            whyIRecommend: input.item?.whyIRecommend || null,
            creatorVoice: input.creatorVoice || null,
          })),
        ].join("\n"),
        config: {
          responseMimeType: "application/json",
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              replyText: { type: Type.STRING },
            },
            required: ["replyText"],
          },
        },
      },
      2
    );
    const parsed = JSON.parse(res.text || "{}") as { replyText?: string };
    let replyText = (parsed.replyText || fallbackReply).trim();
    if (!replyText.includes(linkUsed)) replyText = `${replyText} ${linkUsed}`;
    if (needsDisclosure && !/affiliate|commission|partner|disclosure/i.test(replyText)) {
      replyText = `${replyText} (Affiliate link disclosure: may earn a commission at no extra cost to you.)`;
    }
    return { replyText, includedDisclosure: needsDisclosure, linkUsed };
  } catch {
    return { replyText: fallbackReply, includedDisclosure: needsDisclosure, linkUsed };
  }
}

function escapeHtml(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Renders SEO + Open Graph metadata into the SPA shell for public /toolkit/:handle & /@:handle/toolkit pages.
 */
export function renderPublicToolkitHtml(
  baseTemplate: string,
  payload: PublicToolkitPayload,
  canonicalOrigin = "https://threadsworks.com"
): string {
  const title = `${payload.title || `${payload.creatorName}'s Toolkit`} | ThreadsWorks`;
  const desc = (payload.subtitle || payload.bio || `Trusted tools, products, and resources recommended by ${payload.creatorName}.`).slice(0, 160);
  const canonicalUrl = `${canonicalOrigin}/toolkit/${encodeURIComponent(payload.handle)}`;
  const ogImage = payload.avatarUrl || `${canonicalOrigin}/og-image.png`;

  const headTags = [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(desc)}" />`,
    `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(desc)}" />`,
    `<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`,
    `<meta property="og:image" content="${escapeHtml(ogImage)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
  ].join("\n");

  const stripped = baseTemplate
    .replace(/<title>[\s\S]*?<\/title>/i, "")
    .replace(/<meta[^>]+name="description"[^>]*>/i, "");
  return stripped.replace("</head>", `${headTags}\n</head>`);
}

export function renderPublicToolkitNotFoundHtml(baseTemplate: string): string {
  const headTags = [
    `<title>Toolkit Not Found | ThreadsWorks</title>`,
    `<meta name="robots" content="noindex, nofollow" />`,
  ].join("\n");
  return baseTemplate
    .replace(/<title>[\s\S]*?<\/title>/i, "")
    .replace("</head>", `${headTags}\n</head>`);
}

export function validateItemType(raw: unknown): ToolkitItemType {
  if (typeof raw === "string" && VALID_ITEM_TYPES.has(raw)) {
    return raw as ToolkitItemType;
  }
  return "affiliate_tool";
}
