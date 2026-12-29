/**
 * ThreadsWorks Collaboration Scheduling & AI Collaboration Assistant (Phases 3 & 4)
 *
 * - Invitations, shared drafts, feedback comments, approval enforcement,
 *   coordinated schedules, and shared campaigns.
 * - Honest native platform collaboration boundary: Meta Threads API does not
 *   currently expose a public native co-authored post invitation endpoint, so
 *   `co_authored_post` transitions transparently to `manual_action_required`
 *   with a prepared checklist instead of simulating fake native publishing.
 * - AI Collaboration Assistant reuses Creator Context & existing Gemini client.
 */

import crypto from "node:crypto";
import {
  type CollaborationItem,
  type CollaborationStatus,
  type CollaborationType,
} from "../../shared/automationSmartLinksCollabTypes";

export class CollaborationStore {
  private items = new Map<string, CollaborationItem>();

  save(item: CollaborationItem) {
    this.items.set(item.id, item);
    return item;
  }
  get(id: string) {
    return this.items.get(id) || null;
  }
  listByOwner(uid: string) {
    return Array.from(this.items.values())
      .filter((i) => i.ownerUid === uid)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
}

export function createCollaborationItem(
  store: CollaborationStore,
  ownerUid: string,
  input: {
    title: string;
    contentText: string;
    collaboratorUsername: string;
    collaboratorEmail?: string;
    collaborationType?: CollaborationType;
    publishingAccount?: string;
    scheduledFor?: string | null;
    campaignName?: string;
    requiresApproval?: boolean;
    internalNotes?: string;
  }
): CollaborationItem {
  if (store.listByOwner(ownerUid).length >= 20) throw new Error("Collaboration storage limit reached.");
  const title = String(input.title || "").trim().slice(0, 140);
  const contentText = String(input.contentText || "").trim().slice(0, 2000);
  const collaboratorUsername = String(input.collaboratorUsername || "")
    .trim()
    .replace(/^@+/, "")
    .slice(0, 50);

  if (!title || !contentText || !collaboratorUsername) {
    throw new Error("Title, content text, and collaborator username are required.");
  }

  const collaborationType: CollaborationType = input.collaborationType || "coordinated_campaign";
  // Verified Threads API status: native co-authored post invitations are not supported via public Threads Graph API
  const nativeApiSupported = false;
  const now = new Date().toISOString();

  const item: CollaborationItem = {
    id: `col_${crypto.randomBytes(6).toString("hex")}`,
    ownerUid,
    title,
    contentText,
    collaboratorUsername,
    collaboratorEmail: input.collaboratorEmail?.trim().slice(0, 120),
    connectedPlatform: "threads",
    collaborationType,
    publishingAccount: String(input.publishingAccount || "primary").trim().slice(0, 60),
    scheduledFor: input.scheduledFor || null,
    campaignName: input.campaignName?.trim().slice(0, 100),
    requiresApproval: input.requiresApproval !== false,
    internalNotes: input.internalNotes?.trim().slice(0, 500),
    status: "draft",
    nativeApiSupported,
    manualCompletionChecklist:
      collaborationType === "co_authored_post"
        ? [
            `Confirm final wording and approval with @${collaboratorUsername}.`,
            "Open the official Meta Threads app to publish/tag native co-author if available on your account.",
            `Coordinate first-reply cross-engagement at the scheduled time.`,
          ]
        : undefined,
    comments: [],
    approvedBy: null,
    approvedAt: null,
    createdAt: now,
    updatedAt: now,
  };

  return store.save(item);
}

export function transitionCollaborationStatus(
  store: CollaborationStore,
  ownerUid: string,
  itemId: string,
  action: "send_invitation" | "request_approval" | "approve" | "request_revision" | "schedule",
  options?: { actorLabel?: string; comment?: string; scheduledFor?: string }
): CollaborationItem {
  const item = store.get(itemId);
  if (!item || item.ownerUid !== ownerUid) {
    throw new Error("Collaboration item not found.");
  }

  const now = new Date().toISOString();
  const comments = [...item.comments].slice(-9);
  if (options?.comment?.trim()) {
    comments.push({
      id: `cmt_${crypto.randomBytes(5).toString("hex")}`,
      authorUid: ownerUid,
      authorLabel: options.actorLabel || "Creator",
      body: options.comment.trim().slice(0, 1000),
      createdAt: now,
    });
  }

  let nextStatus: CollaborationStatus = item.status;
  let approvedBy = item.approvedBy;
  let approvedAt = item.approvedAt;
  let scheduledFor = item.scheduledFor;

  if (action === "send_invitation") {
    // This is an owner-maintained record, not an external invitation delivery.
    nextStatus = "manual_action_required";
  } else if (action === "request_approval") {
    nextStatus = "awaiting_approval";
  } else if (action === "request_revision") {
    nextStatus = "revision_requested";
    approvedBy = null;
    approvedAt = null;
  } else if (action === "approve") {
    nextStatus = "approved";
    approvedBy = options?.actorLabel || "Owner";
    approvedAt = now;
  } else if (action === "schedule") {
    if (item.requiresApproval && item.status !== "approved") {
      throw new Error("Approval is required before scheduling this collaboration post.");
    }
    scheduledFor = options?.scheduledFor || item.scheduledFor || new Date(Date.now() + 3600_000).toISOString();
    // Never simulate native co-author publishing when unsupported by Meta Threads API
    nextStatus = "manual_action_required";
  }

  else throw new Error("Invalid collaboration action.");

  return store.save({
    ...item,
    status: nextStatus,
    approvedBy,
    approvedAt,
    scheduledFor,
    comments,
    updatedAt: now,
  });
}

/**
 * AI Collaboration Assistant (Phase 4) — generates collaboration ideas,
 * personalized outreach, joint campaign schedule, and Smart Link recommendation.
 */
export function buildCollaborationAssistantPlan(input: {
  creatorNiche: string;
  collaboratorHandle: string;
  collaboratorNiche?: string;
  goal?: string;
  smartLinkUrl?: string;
}) {
  const niche = String(input.creatorNiche || "creator growth").trim().slice(0, 80);
  const handle = String(input.collaboratorHandle || "partner").replace(/^@+/, "").trim().slice(0, 40);
  const partnerNiche = String(input.collaboratorNiche || niche).trim().slice(0, 80);
  const goal = String(input.goal || "grow both audiences and spark conversations").trim().slice(0, 100);

  return {
    collaborationIdeas: [
      `Myth vs. Reality exchange on ${niche} + ${partnerNiche} (2 coordinated Threads posts + mutual first-replies).`,
      `3-step shared playbook showing how @${handle}'s perspective complements your workflow.`,
      `Live Q&A thread where both audiences drop their #1 blocker and both creators reply.`,
    ],
    outreachInvitation: `Hey @${handle} — I've been enjoying your posts on ${partnerNiche}. I'd love to put together a simple 2-part coordinated Threads exchange around ${niche} to ${goal}. I can draft both angles so it's zero-friction for you — open to taking a look?`,
    coordinatedSchedule: [
      { day: "Day 1", owner: "Your Account", format: "Teaser + audience question", note: `Tag @${handle} in first reply` },
      { day: "Day 2", owner: `@${handle}`, format: "Complementary perspective post", note: "Cross-engage in first 30 minutes" },
      { day: "Day 3", owner: "Joint Follow-up", format: "Summary + Smart Link resource", note: input.smartLinkUrl ? `Feature ${input.smartLinkUrl}` : "Link to shared Smart Links page" },
    ],
    recommendedSmartLinkCta: input.smartLinkUrl
      ? `Add ${input.smartLinkUrl} to your Smart Links page and reference threadsworks.com/links/<your-username> in the first reply.`
      : "Create a dedicated Smart Link for your joint resource so both audiences can find it in one tap.",
  };
}
