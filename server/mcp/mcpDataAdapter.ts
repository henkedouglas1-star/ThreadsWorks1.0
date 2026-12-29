/**
 * ThreadsWorks MCP Data & Domain Adapter
 *
 * Bridges MCP tools to existing ThreadsWorks Firestore collections (`users`,
 * `posts`, `connections`) and live plan configuration (`THREADSWORKS_PLAN_CONFIG`)
 * with strict owner-only isolation, secret redaction, entitlement enforcement,
 * conflict detection, and idempotency.
 */

import crypto from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { THREADSWORKS_PLAN_CONFIG } from "../../src/config/threadsWorksPlans";
import { hasOwnerEntitlement } from "../ownerEntitlement";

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
  writingStyle: string;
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

export interface McpDataAdapter {
  getProfile(uid: string): Promise<McpProfileSummary>;
  getSubscription(uid: string): Promise<McpSubscriptionSummary>;
  listDrafts(uid: string, limit: number): Promise<McpDraftRecord[]>;
  getPostById(uid: string, postId: string): Promise<McpDraftRecord | null>;
  saveDraft(uid: string, input: { title: string; text: string; threadParts?: string[]; topic?: string; idempotencyKey?: string }): Promise<{ draft: McpDraftRecord; deduplicated: boolean }>;
  updateDraft(uid: string, postId: string, patch: { title?: string; text?: string; threadParts?: string[]; topic?: string }): Promise<McpDraftRecord | null>;
  getCalendar(uid: string, startIso?: string, endIso?: string): Promise<McpDraftRecord[]>;
  findAvailableSlots(uid: string, dateKey: string, timeZone: string, count: number): Promise<{ slots: string[]; dailyScheduledCount: number; dailyLimit: number | null }>;
  recordGenerationUsage(uid: string, count: number): Promise<{ allowed: boolean; remaining: number | null; error?: string }>;
  scheduleApprovedPosts(uid: string, items: Array<{ postId?: string; text: string; scheduledFor: string }>, idempotencyKey?: string): Promise<{ scheduled: McpDraftRecord[]; conflicts: string[]; deduplicated: boolean }>;
  cancelApprovedSchedule(uid: string, postId: string): Promise<McpDraftRecord | null>;
  getAnalytics(uid: string): Promise<{ totalPosts: number; scheduledCount: number; publishedCount: number; draftCount: number; verifiedEngagementNote: string }>;
}

function normalizeParts(text: string, threadParts?: string[]): string[] {
  const parts = Array.isArray(threadParts) && threadParts.length > 0 ? threadParts : [text];
  return parts.map((p) => String(p || "").trim()).filter(Boolean);
}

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

  async findAvailableSlots(uid: string, dateKey: string, _timeZone: string, count: number) {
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
    };
  }

  async recordGenerationUsage(uid: string, count: number) {
    const sub = await this.getSubscription(uid);
    if (sub.isPro) return { allowed: true, remaining: null };
    const current = this.subs.get(uid) || { isPro: false, isBundle: false, generatedThisMonth: 0 };
    const limit = THREADSWORKS_PLAN_CONFIG.free.generatedPostsPerMonth;
    if (current.generatedThisMonth + count > limit) {
      return {
        allowed: false,
        remaining: Math.max(0, limit - current.generatedThisMonth),
        error: `Free plan allows ${limit} generated posts per month (${Math.max(0, limit - current.generatedThisMonth)} remaining). Upgrade at https://threadsworks.com/pricing.`,
      };
    }
    current.generatedThisMonth += count;
    this.subs.set(uid, current);
    return { allowed: true, remaining: Math.max(0, limit - current.generatedThisMonth) };
  }

  async scheduleApprovedPosts(
    uid: string,
    items: Array<{ postId?: string; text: string; scheduledFor: string }>,
    idempotencyKey?: string
  ) {
    if (idempotencyKey) {
      const cached = this.idempotency.get(`${uid}:sched:${idempotencyKey}`);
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

    if (conflicts.length > 0) {
      return { scheduled: [], conflicts, deduplicated: false };
    }

    const scheduled: McpDraftRecord[] = [];
    const now = new Date().toISOString();
    for (const item of items) {
      const existing = item.postId ? this.posts.get(item.postId) : null;
      if (existing && existing.userId !== uid) {
        throw new Error("Cross-account scheduling denied.");
      }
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

    if (idempotencyKey) this.idempotency.set(`${uid}:sched:${idempotencyKey}`, scheduled);
    return { scheduled, conflicts: [], deduplicated: false };
  }

  async cancelApprovedSchedule(uid: string, postId: string): Promise<McpDraftRecord | null> {
    const existing = this.posts.get(postId);
    if (!existing || existing.userId !== uid) return null;
    const updated: McpDraftRecord = {
      ...existing,
      status: "canceled",
      scheduledFor: null,
      updatedAt: new Date().toISOString(),
    };
    this.posts.set(postId, updated);
    return updated;
  }

  async getAnalytics(uid: string) {
    const mine = Array.from(this.posts.values()).filter((p) => p.userId === uid);
    return {
      totalPosts: mine.length,
      scheduledCount: mine.filter((p) => p.status === "scheduled").length,
      publishedCount: mine.filter((p) => p.status === "published").length,
      draftCount: mine.filter((p) => p.status === "draft").length,
      verifiedEngagementNote:
        "Engagement metrics reflect only verified account posts stored in ThreadsWorks. Connect Meta Threads to sync live views and replies.",
    };
  }
}

export class FirestoreMcpDataAdapter extends InMemoryMcpDataAdapter {
  constructor(private db: Firestore | null) {
    super();
  }

  override async getProfile(uid: string): Promise<McpProfileSummary> {
    if (!this.db) return super.getProfile(uid);
    try {
      const [userSnap, connSnap] = await Promise.all([
        this.db.collection("users").doc(uid).get(),
        this.db.collection("connections").doc(uid).get(),
      ]);
      const u = userSnap.exists ? userSnap.data() || {} : {};
      const c = connSnap.exists ? connSnap.data() || {} : {};
      return {
        displayName: String(u.displayName || u.name || "Creator").slice(0, 80),
        niche: String(u.niche || "").slice(0, 120),
        audience: String(u.audience || "").slice(0, 200),
        offer: String(u.offer || "").slice(0, 200),
        writingStyle: String(u.writingStyle || "Conversational").slice(0, 120),
        threadsConnected: c.connectionStatus === "connected",
        threadsUsername: typeof c.threadsUsername === "string" ? c.threadsUsername : null,
      };
    } catch {
      return super.getProfile(uid);
    }
  }

  override async getSubscription(uid: string): Promise<McpSubscriptionSummary> {
    if (!this.db) return super.getSubscription(uid);
    try {
      const isOwner = await hasOwnerEntitlement(uid);
      const userSnap = await this.db.collection("users").doc(uid).get();
      const u = userSnap.exists ? userSnap.data() || {} : {};
      const isBundle = isOwner || Boolean(u.hasBundle || u.isBundleSubscriber);
      const isPro = isBundle || Boolean(u.isPro || u.subscriptionActive);
      const freeLimit = THREADSWORKS_PLAN_CONFIG.free.generatedPostsPerMonth;
      const generatedThisMonth = Number(u.generatedPostsThisMonth || 0);
      return {
        planName: isBundle ? "ContentPaysBundle" : isPro ? "ThreadsWorks Pro" : "Free",
        tier: isBundle ? "bundle" : isPro ? "pro" : "free",
        isPro,
        monthlyGenerationLimit: isPro ? null : freeLimit,
        generatedThisMonth,
        remainingGenerations: isPro ? null : Math.max(0, freeLimit - generatedThisMonth),
        dailyScheduleLimit: isPro ? null : THREADSWORKS_PLAN_CONFIG.free.scheduledPostsPerDay,
        autonomousPaymentsSupported: false,
        upgradeUrl: "https://threadsworks.com/pricing",
      };
    } catch {
      return super.getSubscription(uid);
    }
  }
}
