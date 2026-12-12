/**
 * Academy Staged Learning & Cross-Device Progress Service (Prompt 24)
 *
 * Preserves all existing courses in `src/data/academy.ts` while adding:
 * - First-sale-staged learning paths with canonical `/apps/*` assignment deep links
 * - Cross-device progress persistence & resume (`academy_user_progress/{userId}`)
 * - Assignment evidence saved with shared project references
 * - Server-side entitlement checks (`free` vs `pro`/`club`/`owner`)
 * - Strict separation between lesson completion and verified business sales
 */

import type { Firestore } from "firebase-admin/firestore";
import { emitDomainEvent } from "./domainEventService";
import { resolveCanonicalAppDeepLink } from "./connectedWorkflowsService";

export const ACADEMY_PROGRESS_COLLECTION = "academy_user_progress";

export type AcademyStageId = "foundation" | "build" | "attract" | "convert" | "operate";

export interface AcademyLessonSpec {
  id: string;
  stage: AcademyStageId;
  title: string;
  requiredTier: "free" | "pro";
  assignmentAppId: "offerworks" | "productworks" | "threadsworks" | "funnelworks" | "salesworks" | "storeworks";
  assignmentPrompt: string;
  deepLinkPath: string;
}

export const ACADEMY_FIRST_SALE_LESSONS: readonly AcademyLessonSpec[] = [
  {
    id: "fs_01_define_offer",
    stage: "foundation",
    title: "Clarify One Problem & Practical First Offer",
    requiredTier: "free",
    assignmentAppId: "offerworks",
    assignmentPrompt: "Draft a grounded problem/audience/outcome statement in OfferWorks.",
    deepLinkPath: resolveCanonicalAppDeepLink("offerworks")
  },
  {
    id: "fs_02_build_asset",
    stage: "build",
    title: "Package Your Knowledge Into a Focused Digital Asset",
    requiredTier: "free",
    assignmentAppId: "productworks",
    assignmentPrompt: "Create a structured checklist or short playbook draft in ProductWorks.",
    deepLinkPath: resolveCanonicalAppDeepLink("productworks")
  },
  {
    id: "fs_03_publish_threads",
    stage: "attract",
    title: "Publish Practical Posts That Invite Conversations",
    requiredTier: "free",
    assignmentAppId: "threadsworks",
    assignmentPrompt: "Draft 3 helpful posts in ThreadsWorks aligned to your offer.",
    deepLinkPath: resolveCanonicalAppDeepLink("threadsworks")
  },
  {
    id: "fs_04_lead_capture",
    stage: "convert",
    title: "Connect a Consent-Based Lead Capture & Follow-Up Path",
    requiredTier: "pro",
    assignmentAppId: "funnelworks",
    assignmentPrompt: "Set up a lead magnet page and review CRM capture in SalesWorks.",
    deepLinkPath: resolveCanonicalAppDeepLink("funnelworks")
  },
  {
    id: "fs_05_repeatable_loop",
    stage: "operate",
    title: "Review Real Analytics & Build a Weekly Operating Rhythm",
    requiredTier: "pro",
    assignmentAppId: "salesworks",
    assignmentPrompt: "Review active CRM follow-ups and record one weekly improvement.",
    deepLinkPath: resolveCanonicalAppDeepLink("salesworks")
  }
];

export class AcademyError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    this.name = "AcademyError";
  }
}

export function checkLessonEntitlement(
  lessonId: string,
  userTier: "free" | "pro" | "club" | "bundle" | "owner"
): { allowed: boolean; lesson: AcademyLessonSpec; reason?: string } {
  const lesson = ACADEMY_FIRST_SALE_LESSONS.find((l) => l.id === lessonId);
  if (!lesson) throw new AcademyError(404, "lesson_not_found", "Lesson not found.");
  if (lesson.requiredTier === "free") return { allowed: true, lesson };
  const paidTiers = new Set(["pro", "club", "bundle", "owner"]);
  if (paidTiers.has(userTier)) return { allowed: true, lesson };
  return {
    allowed: false,
    lesson,
    reason: "This lesson requires a Pro, Club, or Bundle membership."
  };
}

export interface LessonCompletionEvidence {
  lessonId: string;
  completedAt: string;
  projectId: string | null;
  evidenceNote: string;
  countsAsVerifiedSale: false;
}

export interface UserAcademyProgressRecord {
  userId: string;
  completedLessons: Record<string, LessonCompletionEvidence>;
  lastLessonId: string | null;
  nextRecommendedLessonId: string | null;
  completedCount: number;
  totalLessons: number;
  verifiedSaleCount: 0;
  updatedAt: string;
}

export async function getUserAcademyProgress(db: Firestore, userId: string): Promise<UserAcademyProgressRecord> {
  const snap = await db.collection(ACADEMY_PROGRESS_COLLECTION).doc(userId).get();
  const data = snap.exists ? (snap.data() || {}) : {};
  const completedLessons: Record<string, LessonCompletionEvidence> =
    data.completedLessons && typeof data.completedLessons === "object" ? data.completedLessons : {};
  const next = ACADEMY_FIRST_SALE_LESSONS.find((l) => !completedLessons[l.id])?.id || null;
  return {
    userId,
    completedLessons,
    lastLessonId: typeof data.lastLessonId === "string" ? data.lastLessonId : null,
    nextRecommendedLessonId: next,
    completedCount: Object.keys(completedLessons).length,
    totalLessons: ACADEMY_FIRST_SALE_LESSONS.length,
    verifiedSaleCount: 0,
    updatedAt: typeof data.updatedAt === "string" ? data.updatedAt : ""
  };
}

export async function completeAcademyLesson(
  db: Firestore,
  userId: string,
  lessonId: string,
  userTier: "free" | "pro" | "club" | "bundle" | "owner",
  input?: { projectId?: string | null; evidenceNote?: string }
): Promise<UserAcademyProgressRecord> {
  const access = checkLessonEntitlement(lessonId, userTier);
  if (!access.allowed) {
    throw new AcademyError(403, "entitlement_required", access.reason || "Membership required for this lesson.");
  }

  const current = await getUserAcademyProgress(db, userId);
  const now = new Date().toISOString();
  const evidence: LessonCompletionEvidence = {
    lessonId,
    completedAt: current.completedLessons[lessonId]?.completedAt || now,
    projectId: typeof input?.projectId === "string" && input.projectId.trim() ? input.projectId.trim().slice(0, 128) : null,
    evidenceNote: String(input?.evidenceNote || "").trim().slice(0, 500),
    countsAsVerifiedSale: false
  };

  const completedLessons = { ...current.completedLessons, [lessonId]: evidence };
  const nextRecommendedLessonId = ACADEMY_FIRST_SALE_LESSONS.find((l) => !completedLessons[l.id])?.id || null;
  const updated: UserAcademyProgressRecord = {
    userId,
    completedLessons,
    lastLessonId: lessonId,
    nextRecommendedLessonId,
    completedCount: Object.keys(completedLessons).length,
    totalLessons: ACADEMY_FIRST_SALE_LESSONS.length,
    verifiedSaleCount: 0,
    updatedAt: now
  };

  await db.collection(ACADEMY_PROGRESS_COLLECTION).doc(userId).set(updated, { merge: true });
  await emitDomainEvent(
    {
      userId,
      projectId: evidence.projectId,
      sourceAppId: "academy",
      eventType: "milestone.completed",
      provenance: "user_provided_fact",
      entityType: "academy_lesson",
      entityId: lessonId,
      summary: `Completed Academy lesson "${access.lesson.title}" (learning milestone, not a verified sale).`,
      payload: { lessonId, stage: access.lesson.stage, countsAsVerifiedSale: false },
      idempotencyKey: `academy:lesson:${userId}:${lessonId}`
    },
    db
  ).catch(() => {});

  return updated;
}
