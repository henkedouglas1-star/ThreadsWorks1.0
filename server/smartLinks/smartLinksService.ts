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

/** The transaction-scoped adapter defers all writes until the callback has completed,
 * so Firestore can retry concurrent profile edits and analytics without resurrecting links. */
export class FirestoreSmartLinksStore implements SmartLinksStore {
  constructor(private db: Firestore | null) {}

  private database(): Firestore {
    if (!this.db) throw new Error("Smart Links storage is unavailable.");
    return this.db;
  }

  async getByOwner(uid: string): Promise<SmartLinksProfile | null> {
    const snap = await this.database().collection(COLLECTION).doc(uid).get();
    return snap.exists ? snap.data() as SmartLinksProfile : null;
  }

  async getByUsername(username: string): Promise<SmartLinksProfile | null> {
    return this.transact(store => store.getByUsername(username));
  }

  async save(profile: SmartLinksProfile): Promise<SmartLinksProfile> {
    return this.transact(store => store.save(profile));
  }

  async transact<T>(work: (store: SmartLinksStore) => Promise<T>): Promise<T> {
    const db = this.database();
    return db.runTransaction(async tx => {
      const pending = new Map<string, SmartLinksProfile>();
      const original = new Map<string, SmartLinksProfile | null>();
      const profiles = db.collection(COLLECTION);
      const usernames = db.collection("smart_links_usernames");
      const getByOwner = async (uid: string) => {
        if (pending.has(uid)) return pending.get(uid)!;
        if (!original.has(uid)) {
          const snap = await tx.get(profiles.doc(uid));
          original.set(uid, snap.exists ? snap.data() as SmartLinksProfile : null);
        }
        return original.get(uid) || null;
      };
      const getByUsername = async (username: string) => {
        const clean = normalizeSmartLinksUsername(username);
        if (!clean) return null;
        for (const p of pending.values()) if (p.username === clean) return p;
        const lock = await tx.get(usernames.doc(clean));
        if (lock.exists) {
          const p = await getByOwner(lock.data()!.ownerUid);
          return p?.username === clean ? p : null;
        }
        // Migrate previously saved profiles without a reservation, without guessing.
        const query = await tx.get(profiles.where("username", "==", clean).limit(2));
        if (query.size > 1) throw new Error("Smart Links username ownership is ambiguous.");
        return query.empty ? null : getByOwner(query.docs[0].id);
      };
      const store: SmartLinksStore = {
        getByOwner, getByUsername,
        save: async p => {
          await getByOwner(p.ownerUid);
          pending.set(p.ownerUid, p);
          return p;
        },
      };
      const result = await work(store);
      const reservations: Array<{ uid: string; next: string; previous?: string }> = [];
      for (const [uid, p] of pending) {
        const previous = original.get(uid)?.username;
        const lock = await tx.get(usernames.doc(p.username));
        if (lock.exists && lock.data()!.ownerUid !== uid) throw new Error("That Smart Links username is already taken.");
        if (!lock.exists) {
          const legacy = await tx.get(profiles.where("username", "==", p.username).limit(2));
          if (legacy.docs.some(doc => doc.id !== uid)) throw new Error("That Smart Links username is already taken.");
        }
        if (previous && previous !== p.username) {
          const oldLock = await tx.get(usernames.doc(previous));
          if (oldLock.data()?.ownerUid === uid) reservations.push({ uid, next: p.username, previous });
          else reservations.push({ uid, next: p.username });
        } else reservations.push({ uid, next: p.username });
      }
      for (const {uid, next, previous} of reservations) {
        if (previous) tx.delete(usernames.doc(previous));
        tx.set(usernames.doc(next), { ownerUid: uid });
        // JSON round trip removes optional undefined fields (Firestore rejects them).
        tx.set(profiles.doc(uid), JSON.parse(JSON.stringify(pending.get(uid))));
      }
      return result;
    });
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
  if (store instanceof FirestoreSmartLinksStore) return store.transact(inner => upsertSmartLinksProfile(inner, ownerUid, input, isProOrBundle));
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
  if (store instanceof FirestoreSmartLinksStore) return store.transact(inner => addSmartLink(inner, ownerUid, input, isProOrBundle));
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
  if (profile.links.length >= 250) throw new Error("Smart Links storage limit reached. Delete unused links first.");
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
  if (store instanceof FirestoreSmartLinksStore) return store.transact(inner => activateSmartLinkForPublishedPost(inner, ownerUid, sourcePostId));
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
  patch: Partial<Pick<SmartLinkItem, "title" | "url" | "description" | "pinned" | "order" | "status" | "ctaLabel">>,
  isProOrBundle = false
): Promise<SmartLinksProfile> {
  if (store instanceof FirestoreSmartLinksStore) return store.transact(inner => updateSmartLink(inner, ownerUid, linkId, patch, isProOrBundle));
  if (patch.status !== undefined && !["active", "pending_publish", "hidden", "archived"].includes(patch.status)) throw new Error("Invalid link status.");
  if (patch.order !== undefined && !Number.isFinite(Number(patch.order))) throw new Error("Invalid link order.");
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
  if (nextLinks.filter(l => l.status === "active").length > resolveAutomationCollabCapabilities(isProOrBundle).maxActiveSmartLinks && patch.status === "active") throw new Error("Active Smart Links limit reached.");
  return store.save({ ...profile, links: nextLinks, updatedAt: now });
}

export async function deleteSmartLink(
  store: SmartLinksStore,
  ownerUid: string,
  linkId: string
): Promise<SmartLinksProfile> {
  if (store instanceof FirestoreSmartLinksStore) return store.transact(inner => deleteSmartLink(inner, ownerUid, linkId));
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
): Promise<any> {
  if (store instanceof FirestoreSmartLinksStore) return store.transact(inner => recordPublicSmartLinksVisit(inner, username, meta));
  const profile = await store.getByUsername(username);
  if (!profile) return null;

  const visitorHash = meta.visitorFingerprint
    ? crypto.createHash("sha256").update(meta.visitorFingerprint).digest("hex").slice(0, 16)
    : null;
  const uniqueHashes = Array.from(
    new Set([...(profile.analytics.uniqueVisitorHashes || []), ...(visitorHash ? [visitorHash] : [])])
  ).slice(-500);

  const referrers: Record<string, number> = Object.assign(Object.create(null), profile.analytics.referrers || {});
  if (meta.referrerHost) {
    const key = meta.referrerHost.slice(0, 60);
    if (Object.prototype.hasOwnProperty.call(referrers, key) || Object.keys(referrers).length < 100) referrers[key] = (referrers[key] || 0) + 1;
  }

  const utmCampaigns: Record<string, number> = Object.assign(Object.create(null), profile.analytics.utmCampaigns || {});
  if (meta.utmCampaign) {
    const key = meta.utmCampaign.slice(0, 60);
    if (Object.prototype.hasOwnProperty.call(utmCampaigns, key) || Object.keys(utmCampaigns).length < 100) utmCampaigns[key] = (utmCampaigns[key] || 0) + 1;
  }

  const updated: SmartLinksProfile = {
    ...profile,
    analytics: {
      ...profile.analytics,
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
  linkId: string,
  campaign?: string
): Promise<{ redirectUrl: string } | null> {
  if (store instanceof FirestoreSmartLinksStore) return store.transact(inner => recordSmartLinkClick(inner, username, linkId, campaign));
  const profile = await store.getByUsername(username);
  if (!profile) return null;
  const target = profile.links.find((l) => l.id === linkId && l.status === "active");
  if (!target) return null;

  const nextLinks = profile.links.map((l) =>
    l.id === linkId ? { ...l, clicks: (l.clicks || 0) + 1 } : l
  );
  const campaignClicks = {...profile.analytics.campaignClicks};
  if (campaign && /^camp-[A-Za-z0-9_-]{1,55}$/.test(campaign) &&
      Object.hasOwn(profile.analytics.utmCampaigns||{},campaign)) {
    campaignClicks[campaign]=(campaignClicks[campaign]||0)+1;
  }
  await store.save({ ...profile, links: nextLinks,analytics:{...profile.analytics,campaignClicks} });
  return { redirectUrl: target.url };
}
