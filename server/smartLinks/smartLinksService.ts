/**
 * ThreadsWorks Smart Links Service (Phase 1)
 *
 * Public link-in-bio system at `/links/:username` connecting published social
 * posts with destination URLs, duplicate prevention on retries, auto-activation
 * upon post publish, safe URL validation, and visit/click/UTM analytics.
 */

import crypto from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import {
  type SmartLinkItem,
  type SmartLinksProfile,
  normalizeSmartLinksUsername,
  resolveAutomationCollabCapabilities,
  validateSafeExternalUrl,
} from "../../shared/automationSmartLinksCollabTypes";

const COLLECTION = "smart_links_profiles";

export interface SmartLinksStore {
  getByOwner(uid: string): Promise<SmartLinksProfile | null>;
  getByUsername(username: string): Promise<SmartLinksProfile | null>;
  save(profile: SmartLinksProfile): Promise<SmartLinksProfile>;
}

export class InMemorySmartLinksStore implements SmartLinksStore {
  private byOwner = new Map<string, SmartLinksProfile>();

  async getByOwner(uid: string): Promise<SmartLinksProfile | null> {
    return this.byOwner.get(uid) || null;
  }

  async getByUsername(username: string): Promise<SmartLinksProfile | null> {
    const clean = normalizeSmartLinksUsername(username);
    for (const p of this.byOwner.values()) {
      if (p.username === clean) return p;
    }
    return null;
  }

  async save(profile: SmartLinksProfile): Promise<SmartLinksProfile> {
    this.byOwner.set(profile.ownerUid, profile);
    return profile;
  }
}

export class FirestoreSmartLinksStore implements SmartLinksStore {
  private fallback = new InMemorySmartLinksStore();

  constructor(private db: Firestore | null) {}

  async getByOwner(uid: string): Promise<SmartLinksProfile | null> {
    if (this.db) {
      try {
        const snap = await this.db.collection(COLLECTION).doc(uid).get();
        if (snap.exists) return snap.data() as SmartLinksProfile;
      } catch {
        // fallback below
      }
    }
    return this.fallback.getByOwner(uid);
  }

  async getByUsername(username: string): Promise<SmartLinksProfile | null> {
    const clean = normalizeSmartLinksUsername(username);
    if (this.db) {
      try {
        const snap = await this.db
          .collection(COLLECTION)
          .where("username", "==", clean)
          .limit(1)
          .get();
        if (!snap.empty) return snap.docs[0].data() as SmartLinksProfile;
      } catch {
        // fallback below
      }
    }
    return this.fallback.getByUsername(clean);
  }

  async save(profile: SmartLinksProfile): Promise<SmartLinksProfile> {
    await this.fallback.save(profile);
    if (this.db) {
      try {
        await this.db.collection(COLLECTION).doc(profile.ownerUid).set(profile, { merge: true });
      } catch (err) {
        console.warn("[SmartLinksStore] Firestore save warning:", (err as any)?.message || err);
      }
    }
    return profile;
  }
}

export async function upsertSmartLinksProfile(
  store: SmartLinksStore,
  ownerUid: string,
  input: {
    username?: string;
    displayName?: string;
    bio?: string;
    avatarUrl?: string;
    theme?: SmartLinksProfile["theme"];
    socialLinks?: Array<{ platform: string; url: string }>;
    showThreadsWorksBranding?: boolean;
  },
  isProOrBundle: boolean
): Promise<SmartLinksProfile> {
  const existing = await store.getByOwner(ownerUid);
  const caps = resolveAutomationCollabCapabilities(isProOrBundle);

  const requestedUsername = normalizeSmartLinksUsername(
    input.username || existing?.username || `creator_${ownerUid.slice(0, 6)}`
  );
  if (!requestedUsername || requestedUsername.length < 2) {
    throw new Error("Username must be at least 2 alphanumeric characters.");
  }

  const takenBy = await store.getByUsername(requestedUsername);
  if (takenBy && takenBy.ownerUid !== ownerUid) {
    throw new Error("That Smart Links username is already taken.");
  }

  const safeSocialLinks = (input.socialLinks || existing?.socialLinks || [])
    .map((s) => {
      const check = validateSafeExternalUrl(s.url);
      return check.ok ? { platform: String(s.platform || "Link").slice(0, 30), url: check.url } : null;
    })
    .filter((x): x is { platform: string; url: string } => Boolean(x))
    .slice(0, 8);

  const theme = caps.customSmartLinksTheme && input.theme
    ? input.theme
    : existing?.theme || { preset: "indigo", accentColor: "#635BFF" };

  const profile: SmartLinksProfile = {
    ownerUid,
    username: requestedUsername,
    displayName: String(input.displayName ?? existing?.displayName ?? requestedUsername).trim().slice(0, 80),
    bio: String(input.bio ?? existing?.bio ?? "").trim().slice(0, 300),
    avatarUrl: input.avatarUrl ?? existing?.avatarUrl,
    theme,
    socialLinks: safeSocialLinks,
    showThreadsWorksBranding:
      caps.customSmartLinksTheme && input.showThreadsWorksBranding === false ? false : true,
    links: existing?.links || [],
    analytics: existing?.analytics || {
      pageVisits: 0,
      uniqueVisitorHashes: [],
      referrers: {},
      utmCampaigns: {},
    },
    updatedAt: new Date().toISOString(),
  };

  return store.save(profile);
}

/**
 * Adds a link with safe URL validation, plan-limit enforcement, and automatic
 * duplicate prevention for scheduled post retries (`sourcePostId`).
 */
export async function addSmartLink(
  store: SmartLinksStore,
  ownerUid: string,
  input: {
    title: string;
    url: string;
    description?: string;
    thumbnailUrl?: string;
    ctaLabel?: string;
    category?: SmartLinkItem["category"];
    sourcePostId?: string | null;
    activateImmediately?: boolean;
    pinned?: boolean;
  },
  isProOrBundle: boolean
): Promise<{ profile: SmartLinksProfile; link: SmartLinkItem; deduplicated: boolean }> {
  const urlCheck = validateSafeExternalUrl(input.url);
  if (!urlCheck.ok) throw new Error(urlCheck.error);

  const profile =
    (await store.getByOwner(ownerUid)) ||
    (await upsertSmartLinksProfile(store, ownerUid, {}, isProOrBundle));

  // Duplicate prevention when scheduled posts are retried
  if (input.sourcePostId) {
    const existingForPost = profile.links.find(
      (l) => l.sourcePostId === input.sourcePostId && l.url === urlCheck.url
    );
    if (existingForPost) {
      return { profile, link: existingForPost, deduplicated: true };
    }
  }

  const caps = resolveAutomationCollabCapabilities(isProOrBundle);
  const activeCount = profile.links.filter((l) => l.status === "active").length;
  const desiredStatus = input.activateImmediately === false ? "pending_publish" : "active";
  if (desiredStatus === "active" && activeCount >= caps.maxActiveSmartLinks) {
    throw new Error(
      `Your current plan supports up to ${caps.maxActiveSmartLinks} active Smart Links. Upgrade to ThreadsWorks Pro ($7/month) for expanded link management.`
    );
  }

  const now = new Date().toISOString();
  const link: SmartLinkItem = {
    id: `lnk_${crypto.randomBytes(6).toString("hex")}`,
    title: String(input.title || "").trim().slice(0, 120) || urlCheck.url,
    url: urlCheck.url,
    description: input.description?.trim().slice(0, 220),
    thumbnailUrl: input.thumbnailUrl?.trim().slice(0, 500),
    ctaLabel: input.ctaLabel?.trim().slice(0, 40) || "Open Link",
    category: input.category || (input.sourcePostId ? "post" : "featured"),
    sourcePostId: input.sourcePostId || null,
    pinned: Boolean(input.pinned),
    order: profile.links.length,
    status: desiredStatus,
    clicks: 0,
    createdAt: now,
    updatedAt: now,
  };

  const updated: SmartLinksProfile = {
    ...profile,
    links: [...profile.links, link],
    updatedAt: now,
  };
  await store.save(updated);
  return { profile: updated, link, deduplicated: false };
}

/**
 * Auto-activates a pending Smart Link once its associated post is published.
 */
export async function activateSmartLinkForPublishedPost(
  store: SmartLinksStore,
  ownerUid: string,
  sourcePostId: string
): Promise<SmartLinkItem | null> {
  const profile = await store.getByOwner(ownerUid);
  if (!profile) return null;
  let activated: SmartLinkItem | null = null;
  const now = new Date().toISOString();
  const nextLinks = profile.links.map((l) => {
    if (l.sourcePostId === sourcePostId && l.status === "pending_publish") {
      activated = { ...l, status: "active", updatedAt: now };
      return activated;
    }
    return l;
  });
  if (!activated) return null;
  await store.save({ ...profile, links: nextLinks, updatedAt: now });
  return activated;
}

export async function updateSmartLink(
  store: SmartLinksStore,
  ownerUid: string,
  linkId: string,
  patch: Partial<Pick<SmartLinkItem, "title" | "url" | "description" | "pinned" | "order" | "status" | "ctaLabel">>
): Promise<SmartLinksProfile> {
  const profile = await store.getByOwner(ownerUid);
  if (!profile) throw new Error("Smart Links profile not found.");

  let found = false;
  const now = new Date().toISOString();
  const nextLinks = profile.links.map((l) => {
    if (l.id !== linkId) return l;
    found = true;
    let nextUrl = l.url;
    if (patch.url !== undefined) {
      const check = validateSafeExternalUrl(patch.url);
      if (!check.ok) throw new Error(check.error);
      nextUrl = check.url;
    }
    return {
      ...l,
      ...(patch.title !== undefined ? { title: String(patch.title).trim().slice(0, 120) } : {}),
      url: nextUrl,
      ...(patch.description !== undefined ? { description: String(patch.description).trim().slice(0, 220) } : {}),
      ...(patch.pinned !== undefined ? { pinned: Boolean(patch.pinned) } : {}),
      ...(patch.order !== undefined ? { order: Number(patch.order) } : {}),
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.ctaLabel !== undefined ? { ctaLabel: String(patch.ctaLabel).trim().slice(0, 40) } : {}),
      updatedAt: now,
    };
  });
  if (!found) throw new Error("Smart Link not found.");
  return store.save({ ...profile, links: nextLinks, updatedAt: now });
}

export async function deleteSmartLink(
  store: SmartLinksStore,
  ownerUid: string,
  linkId: string
): Promise<SmartLinksProfile> {
  const profile = await store.getByOwner(ownerUid);
  if (!profile) throw new Error("Smart Links profile not found.");
  const nextLinks = profile.links.filter((l) => l.id !== linkId);
  return store.save({ ...profile, links: nextLinks, updatedAt: new Date().toISOString() });
}

/**
 * Records a public page visit (with privacy-preserving visitor hash, referrer, UTM)
 * and returns ONLY public-safe active links (never private drafts or pending_publish links).
 */
export async function recordPublicSmartLinksVisit(
  store: SmartLinksStore,
  username: string,
  meta: { visitorFingerprint?: string; referrerHost?: string; utmCampaign?: string }
) {
  const profile = await store.getByUsername(username);
  if (!profile) return null;

  const visitorHash = meta.visitorFingerprint
    ? crypto.createHash("sha256").update(meta.visitorFingerprint).digest("hex").slice(0, 16)
    : null;
  const uniqueHashes = Array.from(
    new Set([...(profile.analytics.uniqueVisitorHashes || []), ...(visitorHash ? [visitorHash] : [])])
  ).slice(-500);

  const referrers = { ...(profile.analytics.referrers || {}) };
  if (meta.referrerHost) {
    const key = meta.referrerHost.slice(0, 60);
    referrers[key] = (referrers[key] || 0) + 1;
  }

  const utmCampaigns = { ...(profile.analytics.utmCampaigns || {}) };
  if (meta.utmCampaign) {
    const key = meta.utmCampaign.slice(0, 60);
    utmCampaigns[key] = (utmCampaigns[key] || 0) + 1;
  }

  const updated: SmartLinksProfile = {
    ...profile,
    analytics: {
      pageVisits: (profile.analytics.pageVisits || 0) + 1,
      uniqueVisitorHashes: uniqueHashes,
      referrers,
      utmCampaigns,
    },
  };
  await store.save(updated);

  const publicLinks = updated.links
    .filter((l) => l.status === "active")
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.order - b.order);

  return {
    username: updated.username,
    displayName: updated.displayName,
    bio: updated.bio,
    avatarUrl: updated.avatarUrl,
    theme: updated.theme,
    socialLinks: updated.socialLinks,
    showThreadsWorksBranding: updated.showThreadsWorksBranding,
    links: publicLinks,
  };
}

export async function recordSmartLinkClick(
  store: SmartLinksStore,
  username: string,
  linkId: string
): Promise<{ redirectUrl: string } | null> {
  const profile = await store.getByUsername(username);
  if (!profile) return null;
  const target = profile.links.find((l) => l.id === linkId && l.status === "active");
  if (!target) return null;

  const nextLinks = profile.links.map((l) =>
    l.id === linkId ? { ...l, clicks: (l.clicks || 0) + 1 } : l
  );
  await store.save({ ...profile, links: nextLinks });
  return { redirectUrl: target.url };
}
