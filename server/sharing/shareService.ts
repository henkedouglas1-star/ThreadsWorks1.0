/**
 * ThreadsWorks Intelligent Share Experience V2 — Backend Service
 * (Phases 11 & 12)
 *
 * Security & privacy invariants:
 * - Private content remains private by default; sharing requires explicit
 *   snapshot creation with cryptographically unpredictable 128-bit IDs.
 * - Strictly blocks sharing of support conversations, billing data, auth
 *   credentials, or account diagnostics.
 * - Supports explicit expiration & instant owner revocation.
 * - Unlisted snapshots carry `noindex, nofollow` and are never included in
 *   sitemaps; never mislabels unlisted links as "private".
 */

import crypto from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import type {
  ShareResourceType,
  ShareVisibility,
  ShareableSnapshot,
} from "../../shared/customerExperienceTypes";

const COLLECTION = "shareable_snapshots";

const FORBIDDEN_SENSITIVE_PATTERNS = [
  /\b(sk_live_|sk_test_|whsec_|AIza[0-9A-Za-z_-]{20,}|Bearer\s+[A-Za-z0-9._-]{20,})/,
  /\b(stripeCustomerId|stripeSubscriptionId|access_token|refresh_token|support_ticket|diagnosticReport)\b/i,
];

const CTA_BY_RESOURCE: Record<ShareResourceType, { label: string; route: string }> = {
  post: { label: "Create your own post free", route: "/create" },
  calendar: { label: "Generate your own content calendar", route: "/threads-content-planner" },
  campaign: { label: "Create your own campaign", route: "/campaign-generator" },
  article: { label: "Create SEO articles with ThreadsWorks", route: "/article-generator" },
  product_preview: { label: "Build your own digital product", route: "/productworks" },
  demo_result: { label: "Try ThreadsWorks free", route: "/?auth=signup" },
  page: { label: "Explore ThreadsWorks", route: "/" },
};

export interface ShareSnapshotStore {
  create(snapshot: ShareableSnapshot): Promise<ShareableSnapshot>;
  get(shareId: string): Promise<ShareableSnapshot | null>;
  /** Apply either a revocation or a single visit without ever resurrecting a revoked snapshot. */
  update(snapshot: ShareableSnapshot): Promise<ShareableSnapshot>;
  listByOwner(ownerUid: string): Promise<ShareableSnapshot[]>;
}

export class InMemoryShareSnapshotStore implements ShareSnapshotStore {
  private map = new Map<string, ShareableSnapshot>();

  async create(snapshot: ShareableSnapshot): Promise<ShareableSnapshot> {
    this.map.set(snapshot.shareId, snapshot);
    return snapshot;
  }

  async get(shareId: string): Promise<ShareableSnapshot | null> {
    return this.map.get(shareId) || null;
  }

  async update(snapshot: ShareableSnapshot): Promise<ShareableSnapshot> {
    const current = this.map.get(snapshot.shareId);
    if (!current) throw new Error("Shared snapshot no longer exists.");
    if (current.revoked) return current;
    const updated = snapshot.revoked
      ? { ...current, revoked: true }
      : { ...current, visitCount: current.visitCount + 1 };
    this.map.set(snapshot.shareId, updated);
    return updated;
  }

  async listByOwner(ownerUid: string): Promise<ShareableSnapshot[]> {
    return Array.from(this.map.values())
      .filter((s) => s.ownerUid === ownerUid)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
}

export class FirestoreShareSnapshotStore implements ShareSnapshotStore {
  private fallback = new InMemoryShareSnapshotStore();

  constructor(private db: Firestore | null) {}

  async create(snapshot: ShareableSnapshot): Promise<ShareableSnapshot> {
    if (!this.db) return this.fallback.create(snapshot);
    await this.db.collection(COLLECTION).doc(snapshot.shareId).create(snapshot);
    return snapshot;
  }

  async get(shareId: string): Promise<ShareableSnapshot | null> {
    if (!this.db) return this.fallback.get(shareId);
    const snap = await this.db.collection(COLLECTION).doc(shareId).get();
    return snap.exists ? (snap.data() as ShareableSnapshot) : null;
  }

  async update(snapshot: ShareableSnapshot): Promise<ShareableSnapshot> {
    if (!this.db) return this.fallback.update(snapshot);
    const ref = this.db.collection(COLLECTION).doc(snapshot.shareId);
    return this.db.runTransaction(async (tx) => {
      const saved = await tx.get(ref);
      if (!saved.exists) throw new Error("Shared snapshot no longer exists.");
      const current = saved.data() as ShareableSnapshot;
      if (current.revoked) return current;
      if (snapshot.revoked) {
        tx.update(ref, { revoked: true });
        return { ...current, revoked: true };
      }
      const visitCount = current.visitCount + 1;
      tx.update(ref, { visitCount });
      return { ...current, visitCount };
    });
  }

  async listByOwner(ownerUid: string): Promise<ShareableSnapshot[]> {
    if (!this.db) return this.fallback.listByOwner(ownerUid);
    const snap = await this.db.collection(COLLECTION)
      .where("ownerUid", "==", ownerUid)
      .limit(100)
      .get();
    return snap.docs
      .map((d) => d.data() as ShareableSnapshot)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
}

export async function createShareableSnapshot(
  store: ShareSnapshotStore,
  input: {
    ownerUid: string | null;
    resourceType: ShareResourceType;
    visibility?: ShareVisibility;
    title: string;
    summary?: string;
    contentBlocks: string[];
    creatorDisplayName?: string;
    showThreadsWorksAttribution?: boolean;
    expiresInDays?: number | null;
  }
): Promise<ShareableSnapshot> {
  const title = String(input.title || "").trim().slice(0, 140);
  const summary = String(input.summary || "").trim().slice(0, 300);
  const contentBlocks = (Array.isArray(input.contentBlocks) ? input.contentBlocks : [])
    .map((b) => String(b || "").trim().slice(0, 2000))
    .filter(Boolean)
    .slice(0, 20);

  if (!title || contentBlocks.length === 0) {
    throw new Error("A title and at least one approved content block are required to create a share link.");
  }

  const combined = `${title}\n${summary}\n${contentBlocks.join("\n")}`;
  if (FORBIDDEN_SENSITIVE_PATTERNS.some((re) => re.test(combined))) {
    throw new Error("Sensitive credentials, billing records, support conversations, or diagnostics cannot be shared publicly.");
  }

  const shareId = crypto.randomBytes(16).toString("base64url"); // 128-bit unpredictable token
  const referralCode = `shr_${crypto.randomBytes(6).toString("hex")}`;
  const now = new Date();
  const expiresAt =
    typeof input.expiresInDays === "number" && input.expiresInDays > 0
      ? new Date(now.getTime() + Math.min(365, input.expiresInDays) * 86400_000).toISOString()
      : null;

  const cta = CTA_BY_RESOURCE[input.resourceType] || CTA_BY_RESOURCE.page;

  const snapshot: ShareableSnapshot = {
    shareId,
    ownerUid: input.ownerUid,
    resourceType: input.resourceType,
    visibility: input.visibility === "public" ? "public" : "unlisted",
    title,
    summary: summary || contentBlocks[0].slice(0, 160),
    contentBlocks,
    ...(typeof input.creatorDisplayName === "string" && input.creatorDisplayName.trim()
      ? { creatorDisplayName: input.creatorDisplayName.trim().slice(0, 80) }
      : {}),
    showThreadsWorksAttribution: input.showThreadsWorksAttribution !== false,
    ctaLabel: cta.label,
    ctaRoute: `${cta.route}${cta.route.includes("?") ? "&" : "?"}ref=${referralCode}`,
    referralCode,
    revoked: false,
    expiresAt,
    visitCount: 0,
    createdAt: now.toISOString(),
  };

  return store.create(snapshot);
}

export async function resolveActiveShareSnapshot(
  store: ShareSnapshotStore,
  shareId: string,
  incrementVisit = false
): Promise<{ status: "ok"; snapshot: ShareableSnapshot } | { status: "not_found" | "revoked" | "expired" }> {
  const cleanId = String(shareId || "").trim();
  if (!cleanId || cleanId.length < 10) return { status: "not_found" };
  const snap = await store.get(cleanId);
  if (!snap) return { status: "not_found" };
  if (snap.revoked) return { status: "revoked" };
  if (snap.expiresAt && Date.parse(snap.expiresAt) < Date.now()) {
    return { status: "expired" };
  }
  if (incrementVisit) {
    const updated = await store.update({ ...snap, visitCount: snap.visitCount + 1 });
    if (updated.revoked) return { status: "revoked" };
    if (updated.expiresAt && Date.parse(updated.expiresAt) < Date.now()) return { status: "expired" };
    return { status: "ok", snapshot: updated };
  }
  return { status: "ok", snapshot: snap };
}

export async function revokeShareSnapshot(
  store: ShareSnapshotStore,
  shareId: string,
  callerUid: string
): Promise<{ ok: boolean; error?: string; statusCode?: number }> {
  const snap = await store.get(shareId);
  if (!snap) return { ok: false, error: "Share link not found.", statusCode: 404 };
  if (!snap.ownerUid || snap.ownerUid !== callerUid) {
    return { ok: false, error: "You do not have permission to revoke this share link.", statusCode: 403 };
  }
  await store.update({ ...snap, revoked: true });
  return { ok: true };
}
