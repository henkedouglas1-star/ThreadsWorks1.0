/**
 * Community Topics, Visibility, Safety & Audited Moderation Service (Prompt 25)
 *
 * Enhances existing CommunityWorks with:
 * - Explicit visibility (`public`, `members`, `private_group`) & consented public display names
 *   (never exposes private emails or private drafts)
 * - Per-user block & mute controls (filters feeds and blocks replies from blocked users)
 * - Report & audited moderation queue — NEVER auto-sanctions solely on reports (`autoSanctioned: false`)
 * - Spam rate limits (`429`), soft-delete/private inaccessibility (`404`/`403`)
 * - Opt-in, deduplicated community notifications (zero unsolicited external messaging)
 */

import { createHash } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";

export const COMMUNITY_POSTS_V2_COLLECTION = "community_posts_v2";
export const COMMUNITY_SAFETY_COLLECTION = "community_safety_controls";
export const COMMUNITY_REPORTS_COLLECTION = "community_moderation_reports";
export const COMMUNITY_AUDIT_COLLECTION = "community_moderation_audit";
export const COMMUNITY_NOTIFS_COLLECTION = "community_notifications";

export const COMMUNITY_POST_RATE_LIMIT_PER_MIN = 10;
const postBuckets = new Map<string, number[]>();

export function resetCommunityRateLimitsForTesting(): void {
  postBuckets.clear();
}

function allowPostRate(userId: string): boolean {
  const now = Date.now();
  const recent = (postBuckets.get(userId) || []).filter((ts) => now - ts < 60_000);
  if (recent.length >= COMMUNITY_POST_RATE_LIMIT_PER_MIN) {
    postBuckets.set(userId, recent);
    return false;
  }
  recent.push(now);
  postBuckets.set(userId, recent);
  return true;
}

export class CommunitySafetyError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    this.name = "CommunitySafetyError";
  }
}

export type CommunityVisibility = "public" | "members" | "private_group";

export interface CommunityPostV2 {
  id: string;
  authorId: string;
  authorPublicName: string; // Consented public display name only (never email)
  topic: string;
  groupId: string | null;
  visibility: CommunityVisibility;
  allowedMemberIds: string[];
  title: string;
  body: string;
  sharedResourceUrl: string | null;
  deleted: boolean;
  moderationStatus: "active" | "removed_by_moderator";
  createdAt: string;
  updatedAt: string;
}

export interface UserSafetyControls {
  userId: string;
  blockedUserIds: string[];
  mutedUserIds: string[];
  notificationsOptIn: boolean; // default false
  updatedAt: string;
}

function cleanText(raw: unknown, maxLen: number): string {
  return typeof raw === "string" ? raw.replace(/<[^>]*>/g, "").trim().slice(0, maxLen) : "";
}

export async function getUserSafetyControls(db: Firestore, userId: string): Promise<UserSafetyControls> {
  const snap = await db.collection(COMMUNITY_SAFETY_COLLECTION).doc(userId).get();
  if (!snap.exists) {
    return { userId, blockedUserIds: [], mutedUserIds: [], notificationsOptIn: false, updatedAt: "" };
  }
  const d = snap.data() || {};
  return {
    userId,
    blockedUserIds: Array.isArray(d.blockedUserIds) ? d.blockedUserIds : [],
    mutedUserIds: Array.isArray(d.mutedUserIds) ? d.mutedUserIds : [],
    notificationsOptIn: d.notificationsOptIn === true,
    updatedAt: String(d.updatedAt || "")
  };
}

export async function updateUserSafetyControls(
  db: Firestore,
  userId: string,
  patch: { blockUserId?: string; unblockUserId?: string; muteUserId?: string; unmuteUserId?: string; notificationsOptIn?: boolean }
): Promise<UserSafetyControls> {
  const cur = await getUserSafetyControls(db, userId);
  const blocked = new Set(cur.blockedUserIds);
  const muted = new Set(cur.mutedUserIds);
  if (patch.blockUserId && patch.blockUserId !== userId) blocked.add(patch.blockUserId);
  if (patch.unblockUserId) blocked.delete(patch.unblockUserId);
  if (patch.muteUserId && patch.muteUserId !== userId) muted.add(patch.muteUserId);
  if (patch.unmuteUserId) muted.delete(patch.unmuteUserId);

  const next: UserSafetyControls = {
    userId,
    blockedUserIds: Array.from(blocked),
    mutedUserIds: Array.from(muted),
    notificationsOptIn:
      typeof patch.notificationsOptIn === "boolean" ? patch.notificationsOptIn : cur.notificationsOptIn,
    updatedAt: new Date().toISOString()
  };
  await db.collection(COMMUNITY_SAFETY_COLLECTION).doc(userId).set(next, { merge: true });
  return next;
}

export async function createCommunityPostV2(
  db: Firestore,
  authorId: string,
  input: {
    authorPublicName: string;
    topic: string;
    title: string;
    body: string;
    visibility?: CommunityVisibility;
    groupId?: string | null;
    allowedMemberIds?: string[];
    sharedResourceUrl?: string | null;
    isPrivateDraft?: boolean;
  }
): Promise<CommunityPostV2> {
  if (!allowPostRate(authorId)) {
    throw new CommunitySafetyError(429, "rate_limited", "Posting rate limit reached. Please wait a minute.");
  }
  if (input.isPrivateDraft === true) {
    throw new CommunitySafetyError(400, "private_draft_blocked", "Private drafts cannot be published directly to community feeds.");
  }
  const title = cleanText(input.title, 160);
  const body = cleanText(input.body, 4000);
  if (!title || body.length < 5) {
    throw new CommunitySafetyError(400, "invalid_post", "Post title and body are required.");
  }
  const visibility: CommunityVisibility =
    input.visibility && ["public", "members", "private_group"].includes(input.visibility)
      ? input.visibility
      : "members";
  const authorPublicName = cleanText(input.authorPublicName || "Creator", 80).replace(/\S+@\S+\.\S+/g, "Creator") || "Creator";
  const ref = db.collection(COMMUNITY_POSTS_V2_COLLECTION).doc();
  const now = new Date().toISOString();
  const allowedMemberIds = Array.from(new Set([authorId, ...(Array.isArray(input.allowedMemberIds) ? input.allowedMemberIds : [])]));

  const post: CommunityPostV2 = {
    id: ref.id,
    authorId,
    authorPublicName,
    topic: cleanText(input.topic || "general", 60) || "general",
    groupId: input.groupId ? cleanText(input.groupId, 80) : null,
    visibility,
    allowedMemberIds,
    title,
    body,
    sharedResourceUrl: typeof input.sharedResourceUrl === "string" && /^https:\/\//i.test(input.sharedResourceUrl.trim())
      ? input.sharedResourceUrl.trim().slice(0, 400)
      : null,
    deleted: false,
    moderationStatus: "active",
    createdAt: now,
    updatedAt: now
  };

  await ref.set(post);
  return post;
}

export async function getCommunityPostForViewer(
  db: Firestore,
  viewerId: string | null,
  postId: string
): Promise<CommunityPostV2> {
  const snap = await db.collection(COMMUNITY_POSTS_V2_COLLECTION).doc(postId).get();
  if (!snap.exists) throw new CommunitySafetyError(404, "not_found", "Post not found.");
  const post = snap.data() as CommunityPostV2;
  if (post.deleted || post.moderationStatus === "removed_by_moderator") {
    throw new CommunitySafetyError(404, "not_found", "Post is no longer available.");
  }
  if (post.visibility === "members" && !viewerId) {
    throw new CommunitySafetyError(403, "members_only", "Sign in to view member community posts.");
  }
  if (post.visibility === "private_group") {
    if (!viewerId || !post.allowedMemberIds.includes(viewerId)) {
      throw new CommunitySafetyError(403, "private_group_forbidden", "Access restricted to group members.");
    }
  }
  if (viewerId) {
    const safety = await getUserSafetyControls(db, viewerId);
    if (safety.blockedUserIds.includes(post.authorId) || safety.mutedUserIds.includes(post.authorId)) {
      throw new CommunitySafetyError(404, "hidden_by_user_safety", "Post is hidden by your block/mute settings.");
    }
  }
  return post;
}

export async function deleteCommunityPost(db: Firestore, actorId: string, postId: string): Promise<{ deleted: true }> {
  const ref = db.collection(COMMUNITY_POSTS_V2_COLLECTION).doc(postId);
  const snap = await ref.get();
  if (!snap.exists) throw new CommunitySafetyError(404, "not_found", "Post not found.");
  const post = snap.data() as CommunityPostV2;
  if (post.authorId !== actorId) throw new CommunitySafetyError(403, "forbidden", "Only the author can delete this post.");
  await ref.set({ deleted: true, updatedAt: new Date().toISOString() }, { merge: true });
  return { deleted: true };
}

/**
 * Files a moderation report. NEVER applies automatic sanctions solely on reports.
 */
export async function reportCommunityPost(
  db: Firestore,
  reporterId: string,
  postId: string,
  reason: string
): Promise<{ reportId: string; status: "queued_for_review"; autoSanctioned: false }> {
  const cleanReason = cleanText(reason, 400);
  if (!cleanReason) throw new CommunitySafetyError(400, "missing_reason", "Report reason is required.");
  const postSnap = await db.collection(COMMUNITY_POSTS_V2_COLLECTION).doc(postId).get();
  if (!postSnap.exists) throw new CommunitySafetyError(404, "not_found", "Post not found.");

  const reportId = createHash("sha256").update(`${reporterId}|${postId}`).digest("hex").slice(0, 40);
  const now = new Date().toISOString();
  await db.collection(COMMUNITY_REPORTS_COLLECTION).doc(reportId).set({
    id: reportId,
    postId,
    reporterId,
    reason: cleanReason,
    status: "queued_for_review",
    autoSanctioned: false,
    createdAt: now
  });

  return { reportId, status: "queued_for_review", autoSanctioned: false };
}

export async function reviewModerationReport(
  db: Firestore,
  moderatorId: string,
  isModerator: boolean,
  reportId: string,
  decision: "dismiss" | "remove_post",
  note: string
): Promise<{ reportId: string; decision: string; audited: true }> {
  if (!isModerator) {
    throw new CommunitySafetyError(403, "moderator_required", "Moderator role required to review reports.");
  }
  const repRef = db.collection(COMMUNITY_REPORTS_COLLECTION).doc(reportId);
  const repSnap = await repRef.get();
  if (!repSnap.exists) throw new CommunitySafetyError(404, "report_not_found", "Moderation report not found.");
  const report = repSnap.data() as any;
  const now = new Date().toISOString();

  await repRef.set({ status: decision === "remove_post" ? "action_taken" : "dismissed", reviewedBy: moderatorId, reviewedAt: now }, { merge: true });
  if (decision === "remove_post") {
    await db.collection(COMMUNITY_POSTS_V2_COLLECTION).doc(report.postId).set(
      { moderationStatus: "removed_by_moderator", updatedAt: now },
      { merge: true }
    );
  }

  const auditRef = db.collection(COMMUNITY_AUDIT_COLLECTION).doc();
  await auditRef.set({
    id: auditRef.id,
    reportId,
    postId: report.postId,
    moderatorId,
    decision,
    note: cleanText(note, 300),
    createdAt: now
  });

  return { reportId, decision, audited: true };
}

export async function queueOptInCommunityNotification(
  db: Firestore,
  recipientId: string,
  eventKey: string,
  message: string
): Promise<{ queued: boolean; deduplicated: boolean }> {
  const safety = await getUserSafetyControls(db, recipientId);
  if (!safety.notificationsOptIn) return { queued: false, deduplicated: false };

  const notifId = createHash("sha256").update(`${recipientId}|${eventKey}`).digest("hex").slice(0, 40);
  const ref = db.collection(COMMUNITY_NOTIFS_COLLECTION).doc(notifId);
  const existing = await ref.get();
  if (existing.exists) return { queued: false, deduplicated: true };

  await ref.set({
    id: notifId,
    recipientId,
    eventKey,
    message: cleanText(message, 240),
    externalEmailSent: false,
    createdAt: new Date().toISOString()
  });
  return { queued: true, deduplicated: false };
}
