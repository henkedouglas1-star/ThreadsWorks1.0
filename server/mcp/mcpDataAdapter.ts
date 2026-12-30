/**
 * ThreadsWorks MCP Production Data & Domain Adapter (Phase 2)
 *
 * Production `FirestoreMcpDataAdapter` implements `McpDataAdapter` directly with:
 * - ZERO inheritance from InMemoryMcpDataAdapter
 * - ZERO fallback to mock or simulated data
 * - Direct integration with real Firestore collections (`users`, `posts`,
 *   `connections`, `analytics_account`, `analytics_posts`, `analytics_sync_state`,
 *   `mcp_idempotency`) and existing production services:
 *   - `server/generationLimitService.ts` (atomic reservation/commit/release)
 *   - `server/entitlementService.ts` & `server/ownerEntitlement.ts`
 *   - `server/unifiedSchedulingService.ts` (`getCalendarAvailability`, `executeUnifiedSchedule`)
 *   - `server/scheduledDispatchGuard.ts` (`cancelScheduledPostTransaction`)
 *   - `server/geminiClient.ts` + `server/writePromptComposer.ts` + `server/writeContextGate.ts` + `server/viralContentEngine.ts`
 */

import crypto from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { Type } from "@google/genai";
import { THREADSWORKS_PLAN_CONFIG } from "../../src/config/threadsWorksPlans";
import { hasOwnerEntitlement } from "../ownerEntitlement";
import { getUserEntitlements } from "../entitlementService";
import {
  checkAndReserveGeneration,
  commitGeneration,
  getGenerationUsage,
  releaseReservation,
} from "../generationLimitService";
import {
  canonicalizeTimeZone,
  executeUnifiedSchedule,
  getCalendarAvailability,
  resolveSchedulingAllowance,
} from "../unifiedSchedulingService";
import {
  cancelScheduledPostTransaction,
  createFirestoreScheduledPostStore,
} from "../scheduledDispatchGuard";
import { callGenerateContentWithRetry, getAI } from "../geminiClient";
import { THREADSWORKS_MODELS } from "../aiCostOptimizationEngine";
import { buildGatedWriteContext } from "../writeContextGate";
import { composeBatchWriterSystemInstruction } from "../writePromptComposer";
import { buildBatchDiversityPlan, scoreReplyMagnet } from "../viralContentEngine";

export interface McpDraftRecord {
  id: string;
  userId: string;
  title: string;
  text: string;
  threadParts: string[];
  status: "draft" | "scheduled" | "published" | "canceled" | "failed";
  scheduledFor: string | null;
  topic?: string;
  idempotencyKey?: string;
  createdAt: string;
  updatedAt: string;
}

export interface McpProfileSummary {
  displayName: string;
  niche: string;
  audience: string;
  offer: string;
  desiredResult?: string;
  writingStyle: string;
  voiceNotes?: string;
  threadsConnected: boolean;
  threadsUsername: string | null;
}

export interface McpSubscriptionSummary {
  planName: string;
  tier: "free" | "pro" | "bundle";
  isPro: boolean;
  monthlyGenerationLimit: number | null;
  generatedThisMonth: number;
  remainingGenerations: number | null;
  dailyScheduleLimit: number | null;
  autonomousPaymentsSupported: false;
  upgradeUrl: string;
}

export interface McpGeneratedPostItem {
  index: number;
  title: string;
  hook: string;
  text: string;
  threadParts: string[];
  charCount: number;
  replyMagnetScore?: number;
}

export interface McpAnalyticsSummary {
  dateRange: { from: string | null; to: string | null };
  dataFreshness: string | null;
  verifiedMetaSyncAvailable: boolean;
  accountMetrics: {
    followersCount: number | null;
    totalViews: number | null;
    totalLikes: number | null;
    totalReplies: number | null;
    totalReposts: number | null;
  };
  workspaceCounts: {
    totalPosts: number;
    draftCount: number;
    scheduledCount: number;
    publishedCount: number;
  };
  topPosts: Array<{
    id: string;
    textPreview: string;
    views: number;
    likes: number;
    replies: number;
    reposts: number;
    publishedAt: string | null;
  }>;
  note: string;
}

export interface McpDataAdapter {
  getProfile(uid: string): Promise<McpProfileSummary>;
  getSubscription(uid: string, email?: string): Promise<McpSubscriptionSummary>;
  listDrafts(uid: string, limit: number): Promise<McpDraftRecord[]>;
  getPostById(uid: string, postId: string): Promise<McpDraftRecord | null>;
  saveDraft(
    uid: string,
    input: { title: string; text: string; threadParts?: string[]; topic?: string; idempotencyKey?: string }
  ): Promise<{ draft: McpDraftRecord; deduplicated: boolean }>;
  updateDraft(
    uid: string,
    postId: string,
    patch: { title?: string; text?: string; threadParts?: string[]; topic?: string }
  ): Promise<McpDraftRecord | null>;
  getCalendar(uid: string, startIso?: string, endIso?: string): Promise<McpDraftRecord[]>;
  findAvailableSlots(
    uid: string,
    dateKey: string,
    timeZone: string,
    count: number
  ): Promise<{ slots: string[]; dailyScheduledCount: number; dailyLimit: number | null; timeZone: string }>;
  generatePosts(
    uid: string,
    input: { topic: string; count: number; tone?: string; email?: string }
  ): Promise<{ posts: McpGeneratedPostItem[]; remainingGenerations: number | null; creatorContextApplied: boolean }>;
  scheduleApprovedPosts(
    uid: string,
    items: Array<{ postId?: string; text: string; scheduledFor: string }>,
    options?: { timeZone?: string; idempotencyKey?: string; email?: string }
  ): Promise<{ scheduled: McpDraftRecord[]; conflicts: string[]; deduplicated: boolean }>;
  cancelApprovedSchedule(uid: string, postId: string): Promise<McpDraftRecord | null>;
  getAnalytics(uid: string): Promise<McpAnalyticsSummary>;
}

function normalizeParts(text: string, threadParts?: string[]): string[] {
  const parts = Array.isArray(threadParts) && threadParts.length > 0 ? threadParts : [text];
  return parts.map((p) => String(p || "").trim()).filter(Boolean);
}

function editableDraft(data: Record<string, any>, uid: string): boolean {
  return data.userId === uid && data.status === "Draft" && !data.isPublished &&
    !data.scheduledFor && !data.scheduledAt && !data.publishedAt;
}

function normalizeStatusFromDoc(data: Record<string, any>): McpDraftRecord["status"] {
  const raw = String(data.status || data.stage || "draft").trim().toLowerCase();
  if (raw === "scheduled" || raw === "publishing") return "scheduled";
  if (raw === "published" || data.isPublished === true) return "published";
  if (raw === "canceled" || raw === "cancelled") return "canceled";
  if (raw === "failed" || raw === "publish_failed") return "failed";
  return "draft";
}

function toIsoFromField(val: any): string | null {
  if (!val) return null;
  if (typeof val === "string") {
    const ms = Date.parse(val);
    return Number.isNaN(ms) ? null : new Date(ms).toISOString();
  }
  if (typeof val?.toDate === "function") return val.toDate().toISOString();
  if (typeof val?._seconds === "number") return new Date(val._seconds * 1000).toISOString();
  return null;
}

function mapFirestorePostDoc(id: string, data: Record<string, any>): McpDraftRecord {
  const parts = Array.isArray(data.threadParts) && data.threadParts.length > 0
    ? data.threadParts.map((p: any) => String(p || ""))
    : [String(data.singlePost || data.content || data.text || "")];
  return {
    id,
    userId: String(data.userId || ""),
    title: String(data.title || data.hook || parts[0]?.slice(0, 60) || "Untitled Post"),
    text: String(data.singlePost || parts[0] || ""),
    threadParts: parts,
    status: normalizeStatusFromDoc(data),
    scheduledFor: toIsoFromField(data.scheduledFor),
    topic: Array.isArray(data.topics) && data.topics[0] ? String(data.topics[0]) : data.topic ? String(data.topic) : undefined,
    createdAt: toIsoFromField(data.createdAt) || new Date().toISOString(),
    updatedAt: toIsoFromField(data.updatedAt) || new Date().toISOString(),
  };
}

function hashIdempotencyKey(uid: string, scope: string, key: string): string {
  return crypto.createHash("sha256").update(`${uid}|${scope}|${key}`).digest("hex");
}

/**
 * Production Firestore-backed MCP Data Adapter.
 * Directly implements `McpDataAdapter` with ZERO inheritance from InMemoryMcpDataAdapter
 * and ZERO mock/simulated fallback in production.
 */
export class FirestoreMcpDataAdapter implements McpDataAdapter {
  constructor(private db: Firestore, private namespace = "mcp") {
    if (!db) {
      throw new Error("FirestoreMcpDataAdapter requires an initialized Firestore instance.");
    }
  }

  async getProfile(uid: string): Promise<McpProfileSummary> {
    const [userSnap, connSnap] = await Promise.all([
      this.db.collection("users").doc(uid).get(),
      this.db.collection("connections").doc(uid).get(),
    ]);
    const u = userSnap.exists ? userSnap.data() || {} : {};
    const c = connSnap.exists ? connSnap.data() || {} : {};
    const identity = u.creatorIdentity || {};
    return {
      displayName: String(u.displayName || u.name || identity.name || "Creator").slice(0, 80),
      niche: String(u.niche || identity.whatYouTalkAbout || "").slice(0, 140),
      audience: String(u.audience || identity.whoYouHelp || "").slice(0, 220),
      offer: String(u.offer || u.businessConcept || "").slice(0, 220),
      desiredResult: String(u.desiredResult || identity.whatYouHelpThemDo || "").slice(0, 200) || undefined,
      writingStyle: String(u.writingStyle || identity.writingStyle || "Conversational").slice(0, 140),
      voiceNotes: String(u.rawVoice || identity.rawVoice || "").slice(0, 300) || undefined,
      threadsConnected: c.connectionStatus === "connected",
      threadsUsername: typeof c.threadsUsername === "string" && c.threadsUsername.trim() ? c.threadsUsername.trim() : null,
    };
  }

  async getSubscription(uid: string, email?: string): Promise<McpSubscriptionSummary> {
    const [usage, entitlements, owner, schedAllowance] = await Promise.all([
      getGenerationUsage(this.db, uid, email, true),
      getUserEntitlements(this.db, uid).catch(() => null),
      hasOwnerEntitlement(uid).catch(() => false),
      resolveSchedulingAllowance(this.db, uid, email ? { email } : null).catch(() => null),
    ]);

    const isBundle = Boolean(owner || entitlements?.isBundleSubscriber);
    const isPro = Boolean(isBundle || usage.isPro || entitlements?.isProSubscriber);
    const freeMonthlyLimit = THREADSWORKS_PLAN_CONFIG.free.generatedPostsPerMonth;
    const dailyLimit = isPro
      ? null
      : (schedAllowance?.dailyLimit ?? THREADSWORKS_PLAN_CONFIG.free.scheduledPostsPerDay);

    return {
      planName: isBundle ? "ContentPaysBundle" : isPro ? "ThreadsWorks Pro" : "Free",
      tier: isBundle ? "bundle" : isPro ? "pro" : "free",
      isPro,
      monthlyGenerationLimit: isPro ? null : freeMonthlyLimit,
      generatedThisMonth: usage.used,
      remainingGenerations: isPro ? null : Math.max(0, usage.remaining),
      dailyScheduleLimit: dailyLimit,
      autonomousPaymentsSupported: false,
      upgradeUrl: "https://threadsworks.com/pricing",
    };
  }

  async listDrafts(uid: string, limit: number): Promise<McpDraftRecord[]> {
    const snap = await this.db
      .collection("posts")
      .where("userId", "==", uid)
      .where("status", "==", "Draft")
      .orderBy("updatedAt", "desc")
      .limit(Math.min(50, Math.max(1, limit)))
      .get();
    return snap.docs
      .filter(d => editableDraft(d.data(), uid))
      .map((d) => mapFirestorePostDoc(d.id, d.data() || {}))
      .filter((p) => p.status === "draft")
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, Math.min(50, Math.max(1, limit)));
  }

  async getPostById(uid: string, postId: string): Promise<McpDraftRecord | null> {
    const snap = await this.db.collection("posts").doc(postId).get();
    if (!snap.exists) return null;
    const data = snap.data() || {};
    if (String(data.userId || "") !== uid) return null;
    return mapFirestorePostDoc(snap.id, data);
  }

  async saveDraft(
    uid: string,
    input: { title: string; text: string; threadParts?: string[]; topic?: string; idempotencyKey?: string }
  ): Promise<{ draft: McpDraftRecord; deduplicated: boolean }> {
    const parts = normalizeParts(input.text, input.threadParts);
    if (parts.length === 0 || parts.some((p) => p.length > 500)) {
      throw new Error("Each Threads post part must be between 1 and 500 characters.");
    }

    const now = new Date().toISOString();
    const postRef = this.db.collection("posts").doc();
    const cleanTitle = String(input.title || parts[0].slice(0, 60)).trim().slice(0, 140);
    const cleanTopic = input.topic?.trim().slice(0, 60);

    // Matches the exact canonical Content Library document schema used by ThreadsWorks web
    const docPayload = {
      userId: uid,
      title: cleanTitle,
      hook: parts[0].split("\n")[0].slice(0, 160),
      singlePost: parts[0],
      content: parts[0],
      threadParts: parts,
      status: "Draft",
      stage: "draft",
      scheduledFor: null,
      isPublished: false,
      topics: cleanTopic ? [cleanTopic] : [],
      source: "chatgpt_mcp",
      createdAt: now,
      updatedAt: now,
    };

    if (!input.idempotencyKey) {
      await postRef.set(docPayload);
      return { draft: mapFirestorePostDoc(postRef.id, docPayload), deduplicated: false };
    }
    const idemRef = this.db.collection(`${this.namespace}_idempotency`).doc(hashIdempotencyKey(uid, "save_draft", input.idempotencyKey));
    const payloadHash = crypto.createHash("sha256").update(JSON.stringify([cleanTitle, parts, cleanTopic || ""])).digest("hex");
    // A retried transaction must return the winning document, never its unused local ID.
    return this.db.runTransaction(async tx => {
      const snap = await tx.get(idemRef);
      if (snap.exists) {
        const prior = snap.data();
        if (!prior || prior.uid !== uid || !prior.postId || prior.payloadHash !== payloadHash) {
          throw new Error("Draft retry key conflict.");
        }
        const doc = await tx.get(this.db.collection("posts").doc(prior.postId));
        const row = doc.data();
        if (!row || !editableDraft(row, uid)) throw new Error("Original draft unavailable.");
        return { draft: mapFirestorePostDoc(doc.id, row), deduplicated: true };
      }
      tx.set(postRef, docPayload);
      tx.set(idemRef, { uid, scope: "save_draft", postId: postRef.id, payloadHash, createdAt: now });
      return { draft: mapFirestorePostDoc(postRef.id, docPayload), deduplicated: false };
    });
  }

  async updateDraft(
    uid: string,
    postId: string,
    patch: { title?: string; text?: string; threadParts?: string[]; topic?: string }
  ): Promise<McpDraftRecord | null> {
    const ref = this.db.collection("posts").doc(postId);
    const updatedRecord = await this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return null;
      const data = snap.data() || {};
      if (!editableDraft(data, uid)) return null;

      const existingParts = Array.isArray(data.threadParts) && data.threadParts.length > 0
        ? data.threadParts.map((p: any) => String(p || ""))
        : [String(data.singlePost || data.content || "")];
      const nextParts =
        patch.text !== undefined || patch.threadParts !== undefined
          ? normalizeParts(patch.text ?? existingParts[0] ?? "", patch.threadParts ?? [patch.text ?? existingParts[0], ...existingParts.slice(1)])
          : existingParts;
      if (nextParts.length === 0 || nextParts.some((p) => p.length > 500)) {
        throw new Error("Each Threads post part must stay within 500 characters.");
      }

      const now = new Date().toISOString();
      const updatePatch: Record<string, any> = {
        singlePost: nextParts[0],
        content: nextParts[0],
        threadParts: nextParts,
        hook: nextParts[0].split("\n")[0].slice(0, 160),
        updatedAt: now,
      };
      if (patch.title !== undefined) {
        updatePatch.title = String(patch.title).trim().slice(0, 140);
      }
      if (patch.topic !== undefined) {
        const cleanTopic = String(patch.topic).trim().slice(0, 60);
        updatePatch.topics = cleanTopic ? [cleanTopic] : [];
      }
      tx.update(ref, updatePatch);
      return mapFirestorePostDoc(snap.id, { ...data, ...updatePatch });
    });

    return updatedRecord;
  }

  async getCalendar(uid: string, startIso?: string, endIso?: string): Promise<McpDraftRecord[]> {
    const snap = await this.db
      .collection("posts")
      .where("userId", "==", uid)
      .limit(200)
      .get();
    const startMs = startIso ? Date.parse(startIso) : null;
    const endMs = endIso ? Date.parse(endIso) : null;

    return snap.docs
      .map((d) => mapFirestorePostDoc(d.id, d.data() || {}))
      .filter((p) => {
        if (p.status !== "scheduled" && p.status !== "published") return false;
        if (!p.scheduledFor) return true;
        const ts = Date.parse(p.scheduledFor);
        if (startMs && !Number.isNaN(startMs) && ts < startMs) return false;
        if (endMs && !Number.isNaN(endMs) && ts > endMs) return false;
        return true;
      })
      .sort((a, b) => (a.scheduledFor || "").localeCompare(b.scheduledFor || ""));
  }

  async findAvailableSlots(uid: string, dateKey: string, timeZone: string, count: number) {
    const cleanTz = canonicalizeTimeZone(timeZone);
    const availability = await getCalendarAvailability({
      db: this.db,
      uid,
      timeZone: cleanTz,
      startDateKey: dateKey,
      days: 1,
    });
    const day = availability.days[0];
    const openSlots = (day?.slots || [])
      .filter((s) => s.status === "available")
      .map((s) => s.scheduledFor)
      .slice(0, Math.min(6, Math.max(1, count)));

    return {
      slots: openSlots,
      dailyScheduledCount: day?.scheduledCount ?? 0,
      dailyLimit: availability.isPro ? null : availability.dailyLimit,
      timeZone: cleanTz,
    };
  }

  /**
   * Real ThreadsWorks AI Content Engine generation with atomic generation
   * allowance reservation/commit/release via `generationLimitService.ts`.
   * Never returns simulated success.
   */
  async generatePosts(
    uid: string,
    input: { topic: string; count: number; tone?: string; email?: string }
  ): Promise<{ posts: McpGeneratedPostItem[]; remainingGenerations: number | null; creatorContextApplied: boolean }> {
    const requestedCount = Math.max(1, Math.min(7, Math.floor(input.count || 3)));

    // 1. Atomically reserve allowance (prevents concurrent website + ChatGPT over-usage)
    const reservation = await checkAndReserveGeneration(
      this.db,
      uid,
      input.email,
      true,
      requestedCount
    );
    if (!reservation.allowed) {
      throw new Error(
        `Monthly generation allowance reached (${reservation.remaining} remaining). Upgrade at https://threadsworks.com/pricing.`
      );
    }

    const reservationId = reservation.reservationId || "";

    try {
      const profile = await this.getProfile(uid);
      const gated = buildGatedWriteContext(
        {
          offer: profile.offer,
          audience: profile.audience,
          desiredResult: profile.desiredResult || "",
          writingStyle: input.tone || profile.writingStyle,
          rawVoice: profile.voiceNotes,
          characterLimit: 500,
          ctaMode: "off",
        },
        {
          offer: profile.offer,
          audience: profile.audience,
          desiredResult: profile.desiredResult || "",
          writingStyle: input.tone || profile.writingStyle,
        },
        input.topic
      );

      const diversityPlan = buildBatchDiversityPlan(requestedCount, {
        contentRequest: input.topic,
        audience: profile.audience,
        offer: profile.offer,
        desiredResult: profile.desiredResult,
        businessRelevance: gated.businessRelevance,
        viralMode: "spark_replies",
      });

      const systemInstruction = composeBatchWriterSystemInstruction(gated, "spark_replies");
      const ai = getAI();
      const response = await callGenerateContentWithRetry(ai, {
        model: THREADSWORKS_MODELS.FLASH_36,
        optimizationTaskId: "MCP_GENERATE_POSTS",
        optimizationComplexity: "LEVEL_2_STANDARD",
        strictContentGeneration: true,
        contents: JSON.stringify({
          contentRequest: input.topic,
          postCount: requestedCount,
          facts: gated.factsPayload,
          hiddenContentPlans: diversityPlan,
          settings: {
            characterLimit: 500,
            toneOverride: input.tone || undefined,
          },
        }),
        config: {
          systemInstruction,
          temperature: 0.8,
          responseMimeType: "application/json",
          maxOutputTokens: 3200,
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              posts: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    hook: { type: Type.STRING },
                    singlePost: { type: Type.STRING },
                    threadParts: { type: Type.ARRAY, items: { type: Type.STRING } },
                  },
                  required: ["title", "hook", "singlePost", "threadParts"],
                },
              },
            },
            required: ["posts"],
          },
        },
      });

      if (response.isSimulated || !response.text) {
        throw new Error("ThreadsWorks AI provider is temporarily unavailable. Your generation allowance was not charged.");
      }

      const parsed = JSON.parse(response.text);
      const rawPosts = Array.isArray(parsed?.posts) ? parsed.posts.slice(0, requestedCount) : [];
      if (rawPosts.length === 0) {
        throw new Error("AI engine returned no valid posts. Your generation allowance was not charged.");
      }

      const posts: McpGeneratedPostItem[] = rawPosts.map((p: any, idx: number) => {
        const parts = normalizeParts(String(p?.singlePost || ""), p?.threadParts).map((part) =>
          part.slice(0, 500)
        );
        const text = parts[0] || String(p?.singlePost || "").slice(0, 500);
        const replyScore = scoreReplyMagnet({ singlePost: text, threadParts: parts, hook: p?.hook || "" });
        return {
          index: idx + 1,
          title: String(p?.title || text.slice(0, 60)).slice(0, 140),
          hook: String(p?.hook || text.split("\n")[0]).slice(0, 160),
          text,
          threadParts: parts,
          charCount: text.length,
          replyMagnetScore: replyScore.score,
        };
      });

      if (reservationId) {
        await commitGeneration(this.db, uid, reservationId, posts.length);
      }
      const updatedUsage = await getGenerationUsage(this.db, uid, input.email, true);
      return {
        posts,
        remainingGenerations: updatedUsage.isPro ? null : Math.max(0, updatedUsage.remaining),
        creatorContextApplied: Boolean(profile.niche || profile.audience || profile.writingStyle),
      };
    } catch (err) {
      if (reservationId) {
        await releaseReservation(this.db, uid, reservationId).catch(() => {});
      }
      throw err;
    }
  }

  /**
   * Schedules approved posts directly into the real ThreadsWorks publishing
   * pipeline via `executeUnifiedSchedule`.
   */
  async scheduleApprovedPosts(
    uid: string,
    items: Array<{ postId?: string; text: string; scheduledFor: string }>,
    options?: { timeZone?: string; idempotencyKey?: string; email?: string }
  ): Promise<{ scheduled: McpDraftRecord[]; conflicts: string[]; deduplicated: boolean }> {
    const cleanTz = canonicalizeTimeZone(options?.timeZone || "UTC");
    const firstDateKey = items[0]?.scheduledFor?.slice(0, 10);

    const unifiedResult = await executeUnifiedSchedule({
      db: this.db,
      uid,
      caller: options?.email ? { email: options.email } : null,
      mode: "bulk",
      timeZone: cleanTz,
      dateKey: firstDateKey,
      startAtIso: items[0]?.scheduledFor,
      allowPartial: false,
      idempotencyKey: options?.idempotencyKey || null,
      items: items.map((it) => ({
        id: it.postId || undefined,
        title: it.text.slice(0, 60),
        hook: it.text.split("\n")[0].slice(0, 140),
        singlePost: it.text,
        threadParts: [it.text],
        scheduledFor: it.scheduledFor,
      })),
    });

    const conflicts = (unifiedResult.overflowDrafts || []).map((f) => f.reason || "Scheduling conflict.");
    const scheduledRecords: McpDraftRecord[] = [];
    for (const s of unifiedResult.scheduled || []) {
      const persisted = await this.getPostById(uid, s.id);
      if (persisted) scheduledRecords.push(persisted);
    }

    return {
      scheduled: scheduledRecords,
      conflicts,
      deduplicated: Boolean(unifiedResult.deduplicated),
    };
  }

  /**
   * Cancels a scheduled post atomically via `cancelScheduledPostTransaction`
   * (protects against canceling Publishing or Published posts).
   */
  async cancelApprovedSchedule(uid: string, postId: string): Promise<McpDraftRecord | null> {
    const store = createFirestoreScheduledPostStore(this.db);
    const res = await cancelScheduledPostTransaction(store, {
      postId,
      userId: uid,
      mode: "unschedule",
      nextStatus: "Draft",
    });
    if (!res.ok) {
      throw new Error(res.message || "Could not cancel scheduled post.");
    }
    if (res.outcome === "not_found") return null;
    return this.getPostById(uid, postId);
  }

  /**
   * Reads real verified ThreadsWorks & Meta analytics from `analytics_account`,
   * `analytics_posts`, `analytics_sync_state`, and `posts`. Never fabricates metrics.
   */
  async getAnalytics(uid: string): Promise<McpAnalyticsSummary> {
    const [acctSnap, syncSnap, analyticsPostsSnap, workspacePostsSnap] = await Promise.all([
      this.db.collection("analytics_account").doc(uid).get(),
      this.db.collection("analytics_sync_state").doc(uid).get(),
      this.db.collection("analytics_posts").where("userId", "==", uid).limit(50).get(),
      this.db.collection("posts").where("userId", "==", uid).limit(200).get(),
    ]);

    const acct = acctSnap.exists ? acctSnap.data() || {} : null;
    const sync = syncSnap.exists ? syncSnap.data() || {} : null;
    const syncedPosts = analyticsPostsSnap.docs.map((d) => ({ id: d.id, ...(d.data() || {}) })) as any[];
    const workspacePosts = workspacePostsSnap.docs.map((d) => mapFirestorePostDoc(d.id, d.data() || {}));

    const publishedDates = syncedPosts
      .map((p) => toIsoFromField(p.publishedAt || p.timestamp))
      .filter((d): d is string => Boolean(d))
      .sort();

    const sumMetric = (field: string): number | null => {
      if (acct && typeof acct[field] === "number") return acct[field];
      if (syncedPosts.length === 0) return null;
      return syncedPosts.reduce((sum, p) => sum + (Number(p[field] || 0) || 0), 0);
    };

    const topPosts = syncedPosts
      .map((p) => ({
        id: String(p.id || p.threadsPostId || ""),
        textPreview: String(p.text || p.singlePost || "").slice(0, 140),
        views: Number(p.views || 0),
        likes: Number(p.likes || 0),
        replies: Number(p.replies || 0),
        reposts: Number(p.reposts || 0),
        publishedAt: toIsoFromField(p.publishedAt || p.timestamp),
      }))
      .sort((a, b) => b.views - a.views)
      .slice(0, 5);

    const lastSyncedAt = toIsoFromField(sync?.lastSyncedAt || acct?.updatedAt);
    const verifiedMetaSyncAvailable = Boolean(acct || syncedPosts.length > 0);

    return {
      dateRange: {
        from: publishedDates[0] || null,
        to: publishedDates[publishedDates.length - 1] || null,
      },
      dataFreshness: lastSyncedAt,
      verifiedMetaSyncAvailable,
      accountMetrics: {
        followersCount: typeof acct?.followersCount === "number" ? acct.followersCount : null,
        totalViews: sumMetric("views"),
        totalLikes: sumMetric("likes"),
        totalReplies: sumMetric("replies"),
        totalReposts: sumMetric("reposts"),
      },
      workspaceCounts: {
        totalPosts: workspacePosts.length,
        draftCount: workspacePosts.filter((p) => p.status === "draft").length,
        scheduledCount: workspacePosts.filter((p) => p.status === "scheduled").length,
        publishedCount: workspacePosts.filter((p) => p.status === "published").length,
      },
      topPosts,
      note: verifiedMetaSyncAvailable
        ? "Metrics are sourced from your verified Meta Threads analytics sync in ThreadsWorks."
        : "No Meta Threads analytics sync data is stored yet. Connect Threads and run an analytics sync in ThreadsWorks to populate live engagement metrics.",
    };
  }
}

/**
 * Isolated In-Memory MCP Data Adapter strictly for unit tests (never inherited by production).
 */
export class InMemoryMcpDataAdapter implements McpDataAdapter {
  private profiles = new Map<string, McpProfileSummary>();
  private subs = new Map<string, { isPro: boolean; isBundle: boolean; generatedThisMonth: number }>();
  private posts = new Map<string, McpDraftRecord>();
  private idempotency = new Map<string, any>();

  seedUser(
    uid: string,
    opts: {
      profile?: Partial<McpProfileSummary>;
      isPro?: boolean;
      isBundle?: boolean;
      generatedThisMonth?: number;
    }
  ) {
    this.profiles.set(uid, {
      displayName: opts.profile?.displayName || "Creator",
      niche: opts.profile?.niche || "Meta Threads growth",
      audience: opts.profile?.audience || "Creators and solo builders",
      offer: opts.profile?.offer || "Digital products",
      writingStyle: opts.profile?.writingStyle || "Clear, conversational, practical",
      threadsConnected: Boolean(opts.profile?.threadsConnected),
      threadsUsername: opts.profile?.threadsUsername || null,
    });
    this.subs.set(uid, {
      isPro: Boolean(opts.isPro || opts.isBundle),
      isBundle: Boolean(opts.isBundle),
      generatedThisMonth: opts.generatedThisMonth ?? 0,
    });
  }

  async getProfile(uid: string): Promise<McpProfileSummary> {
    return (
      this.profiles.get(uid) || {
        displayName: "Creator",
        niche: "",
        audience: "",
        offer: "",
        writingStyle: "Conversational",
        threadsConnected: false,
        threadsUsername: null,
      }
    );
  }

  async getSubscription(uid: string): Promise<McpSubscriptionSummary> {
    const s = this.subs.get(uid) || { isPro: false, isBundle: false, generatedThisMonth: 0 };
    const freeLimit = THREADSWORKS_PLAN_CONFIG.free.generatedPostsPerMonth;
    const dailyLimit = s.isPro ? null : THREADSWORKS_PLAN_CONFIG.free.scheduledPostsPerDay;
    return {
      planName: s.isBundle ? "ContentPaysBundle" : s.isPro ? "ThreadsWorks Pro" : "Free",
      tier: s.isBundle ? "bundle" : s.isPro ? "pro" : "free",
      isPro: s.isPro,
      monthlyGenerationLimit: s.isPro ? null : freeLimit,
      generatedThisMonth: s.generatedThisMonth,
      remainingGenerations: s.isPro ? null : Math.max(0, freeLimit - s.generatedThisMonth),
      dailyScheduleLimit: dailyLimit,
      autonomousPaymentsSupported: false,
      upgradeUrl: "https://threadsworks.com/pricing",
    };
  }

  async listDrafts(uid: string, limit: number): Promise<McpDraftRecord[]> {
    return Array.from(this.posts.values())
      .filter((p) => p.userId === uid && p.status === "draft")
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, Math.min(50, Math.max(1, limit)));
  }

  async getPostById(uid: string, postId: string): Promise<McpDraftRecord | null> {
    const p = this.posts.get(postId);
    if (!p || p.userId !== uid) return null;
    return p;
  }

  async saveDraft(
    uid: string,
    input: { title: string; text: string; threadParts?: string[]; topic?: string; idempotencyKey?: string }
  ): Promise<{ draft: McpDraftRecord; deduplicated: boolean }> {
    if (input.idempotencyKey) {
      const existing = this.idempotency.get(`${uid}:draft:${input.idempotencyKey}`);
      if (existing) return { draft: existing, deduplicated: true };
    }
    const parts = normalizeParts(input.text, input.threadParts);
    if (parts.length === 0 || parts.some((p) => p.length > 500)) {
      throw new Error("Each Threads post part must be between 1 and 500 characters.");
    }
    const now = new Date().toISOString();
    const draft: McpDraftRecord = {
      id: `post_mcp_${crypto.randomBytes(6).toString("hex")}`,
      userId: uid,
      title: String(input.title || parts[0].slice(0, 60)).trim().slice(0, 140),
      text: parts[0],
      threadParts: parts,
      status: "draft",
      scheduledFor: null,
      topic: input.topic?.trim().slice(0, 60),
      idempotencyKey: input.idempotencyKey,
      createdAt: now,
      updatedAt: now,
    };
    this.posts.set(draft.id, draft);
    if (input.idempotencyKey) this.idempotency.set(`${uid}:draft:${input.idempotencyKey}`, draft);
    return { draft, deduplicated: false };
  }

  async updateDraft(
    uid: string,
    postId: string,
    patch: { title?: string; text?: string; threadParts?: string[]; topic?: string }
  ): Promise<McpDraftRecord | null> {
    const existing = this.posts.get(postId);
    if (!existing || existing.userId !== uid || existing.status !== "draft") return null;
    const nextParts =
      patch.text !== undefined || patch.threadParts !== undefined
        ? normalizeParts(patch.text ?? existing.text, patch.threadParts)
        : existing.threadParts;
    if (nextParts.some((p) => p.length > 500)) {
      throw new Error("Each Threads post part must stay within 500 characters.");
    }
    const updated: McpDraftRecord = {
      ...existing,
      title: patch.title !== undefined ? String(patch.title).trim().slice(0, 140) : existing.title,
      text: nextParts[0] || existing.text,
      threadParts: nextParts,
      topic: patch.topic !== undefined ? String(patch.topic).trim().slice(0, 60) : existing.topic,
      updatedAt: new Date().toISOString(),
    };
    this.posts.set(postId, updated);
    return updated;
  }

  async getCalendar(uid: string, startIso?: string, endIso?: string): Promise<McpDraftRecord[]> {
    const startMs = startIso ? Date.parse(startIso) : null;
    const endMs = endIso ? Date.parse(endIso) : null;
    return Array.from(this.posts.values())
      .filter((p) => {
        if (p.userId !== uid) return false;
        if (p.status !== "scheduled" && p.status !== "published") return false;
        if (!p.scheduledFor) return true;
        const ts = Date.parse(p.scheduledFor);
        if (startMs && !Number.isNaN(startMs) && ts < startMs) return false;
        if (endMs && !Number.isNaN(endMs) && ts > endMs) return false;
        return true;
      })
      .sort((a, b) => (a.scheduledFor || "").localeCompare(b.scheduledFor || ""));
  }

  async findAvailableSlots(uid: string, dateKey: string, timeZone: string, count: number) {
    const sub = await this.getSubscription(uid);
    const scheduledOnDay = Array.from(this.posts.values()).filter(
      (p) => p.userId === uid && p.status === "scheduled" && (p.scheduledFor || "").startsWith(dateKey)
    );
    const occupied = new Set(scheduledOnDay.map((p) => (p.scheduledFor || "").slice(0, 16)));
    const candidateHours = ["09:00", "11:30", "14:00", "16:30", "19:00", "20:30"];
    const slots: string[] = [];
    for (const hm of candidateHours) {
      const iso = `${dateKey}T${hm}:00.000Z`;
      if (!occupied.has(iso.slice(0, 16))) {
        slots.push(iso);
        if (slots.length >= Math.min(6, Math.max(1, count))) break;
      }
    }
    return {
      slots,
      dailyScheduledCount: scheduledOnDay.length,
      dailyLimit: sub.dailyScheduleLimit,
      timeZone: canonicalizeTimeZone(timeZone),
    };
  }

  async generatePosts(uid: string, input: { topic: string; count: number; tone?: string }) {
    const sub = await this.getSubscription(uid);
    const requested = Math.max(1, Math.min(7, Math.floor(input.count || 3)));
    if (!sub.isPro) {
      const current = this.subs.get(uid) || { isPro: false, isBundle: false, generatedThisMonth: 0 };
      const limit = THREADSWORKS_PLAN_CONFIG.free.generatedPostsPerMonth;
      if (current.generatedThisMonth + requested > limit) {
        throw new Error(
          `Free plan allows ${limit} generated posts per month (${Math.max(0, limit - current.generatedThisMonth)} remaining). Upgrade at https://threadsworks.com/pricing.`
        );
      }
      current.generatedThisMonth += requested;
      this.subs.set(uid, current);
    }
    const profile = await this.getProfile(uid);
    const posts: McpGeneratedPostItem[] = Array.from({ length: requested }, (_, idx) => {
      const text = `${input.topic.trim()} — practical insight #${idx + 1} for ${profile.audience || "creators"}. What step are you trying first?`.slice(0, 480);
      return {
        index: idx + 1,
        title: `${input.topic.trim().slice(0, 50)} #${idx + 1}`,
        hook: text.split("\n")[0],
        text,
        threadParts: [text],
        charCount: text.length,
      };
    });
    const nextSub = await this.getSubscription(uid);
    return {
      posts,
      remainingGenerations: nextSub.remainingGenerations,
      creatorContextApplied: Boolean(profile.niche || profile.audience),
    };
  }

  async scheduleApprovedPosts(
    uid: string,
    items: Array<{ postId?: string; text: string; scheduledFor: string }>,
    options?: { idempotencyKey?: string }
  ) {
    if (options?.idempotencyKey) {
      const cached = this.idempotency.get(`${uid}:sched:${options.idempotencyKey}`);
      if (cached) return { scheduled: cached, conflicts: [], deduplicated: true };
    }
    const sub = await this.getSubscription(uid);
    const conflicts: string[] = [];
    const existingScheduled = Array.from(this.posts.values()).filter(
      (p) => p.userId === uid && p.status === "scheduled" && p.scheduledFor
    );
    for (const item of items) {
      const slotKey = item.scheduledFor.slice(0, 16);
      if (existingScheduled.some((p) => (p.scheduledFor || "").slice(0, 16) === slotKey)) {
        conflicts.push(`Scheduling conflict: another post is already scheduled at ${item.scheduledFor}.`);
      }
      if (sub.dailyScheduleLimit !== null) {
        const dayKey = item.scheduledFor.slice(0, 10);
        const dayCount = existingScheduled.filter((p) => (p.scheduledFor || "").startsWith(dayKey)).length;
        if (dayCount >= sub.dailyScheduleLimit) {
          conflicts.push(`Daily Free schedule limit (${sub.dailyScheduleLimit}/day) reached for ${dayKey}.`);
        }
      }
    }
    if (conflicts.length > 0) return { scheduled: [], conflicts, deduplicated: false };

    const scheduled: McpDraftRecord[] = [];
    const now = new Date().toISOString();
    for (const item of items) {
      const existing = item.postId ? this.posts.get(item.postId) : null;
      if (existing && existing.userId !== uid) throw new Error("Cross-account scheduling denied.");
      const id = existing?.id || `post_mcp_${crypto.randomBytes(6).toString("hex")}`;
      const record: McpDraftRecord = {
        id,
        userId: uid,
        title: existing?.title || item.text.slice(0, 60),
        text: item.text,
        threadParts: [item.text],
        status: "scheduled",
        scheduledFor: item.scheduledFor,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };
      this.posts.set(id, record);
      scheduled.push(record);
    }
    if (options?.idempotencyKey) this.idempotency.set(`${uid}:sched:${options.idempotencyKey}`, scheduled);
    return { scheduled, conflicts: [], deduplicated: false };
  }

  async cancelApprovedSchedule(uid: string, postId: string): Promise<McpDraftRecord | null> {
    const existing = this.posts.get(postId);
    if (!existing || existing.userId !== uid) return null;
    if (existing.status === "published") throw new Error("Published posts cannot be canceled.");
    const updated: McpDraftRecord = {
      ...existing,
      status: "draft",
      scheduledFor: null,
      updatedAt: new Date().toISOString(),
    };
    this.posts.set(postId, updated);
    return updated;
  }

  async getAnalytics(uid: string): Promise<McpAnalyticsSummary> {
    const mine = Array.from(this.posts.values()).filter((p) => p.userId === uid);
    return {
      dateRange: { from: null, to: null },
      dataFreshness: null,
      verifiedMetaSyncAvailable: false,
      accountMetrics: {
        followersCount: null,
        totalViews: null,
        totalLikes: null,
        totalReplies: null,
        totalReposts: null,
      },
      workspaceCounts: {
        totalPosts: mine.length,
        draftCount: mine.filter((p) => p.status === "draft").length,
        scheduledCount: mine.filter((p) => p.status === "scheduled").length,
        publishedCount: mine.filter((p) => p.status === "published").length,
      },
      topPosts: [],
      note: "No Meta Threads analytics sync data is stored yet.",
    };
  }
}
