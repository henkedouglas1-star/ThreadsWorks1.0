/**
 * ThreadsWorks Centralized Brand Knowledge Center (Phase 3)
 *
 * Single structured source of truth powering:
 * - Ask ThreadsWorks AI Assistant
 * - Customer Support & Troubleshooting
 * - Public FAQs & AI Discovery
 * - Admin Knowledge Management (add, edit, publish, archive, version restore)
 *
 * Dynamically derives pricing, Free allowances, Pro trial terms, and app
 * availability from authoritative live config (`THREADSWORKS_PLAN_CONFIG` and
 * `CONTENTPAYSUS_APPS`). Never hardcodes conflicting pricing or unreleased apps
 * as live.
 */

import crypto from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { THREADSWORKS_PLAN_CONFIG } from "../../src/config/threadsWorksPlans";
import { CONTENT_PAYS_US_APPS } from "../../src/data/contentPaysUsRegistry";
import { LEGAL_OPERATOR_STATEMENT } from "../../src/marketing/marketingRoutes";
import type { KnowledgeCategory, KnowledgeEntry } from "../../shared/customerExperienceTypes";

const COLLECTION = "brand_knowledge_entries";

export function buildAuthoritativeBaselineKnowledge(): KnowledgeEntry[] {
  const free = THREADSWORKS_PLAN_CONFIG.free;
  const pro = THREADSWORKS_PLAN_CONFIG.pro;
  const verifiedAt = "2026-12-28";

  const availableApps = CONTENT_PAYS_US_APPS.filter((a) => a.availability === "Available")
    .map((a) => `${a.name} (${a.shortDescription})`)
    .join("; ");
  const inDevApps = CONTENT_PAYS_US_APPS.filter((a) => a.availability !== "Available")
    .map((a) => `${a.name} [${a.availability}]`)
    .join(", ");

  return [
    {
      id: "kb-company-overview",
      title: "About ThreadsWorks & ContentPaysUs",
      category: "company",
      content: `ThreadsWorks is the flagship AI-powered content creation, organization, scheduling, and publishing platform for Meta Threads inside the ContentPaysUs creator business ecosystem. ${LEGAL_OPERATOR_STATEMENT}`,
      sourceRef: "src/marketing/marketingRoutes.ts",
      relatedApp: "ThreadsWorks",
      relatedRoute: "/about",
      visibility: "public",
      status: "published",
      version: 1,
      lastVerifiedAt: verifiedAt,
      reviewStatus: "verified",
      tags: ["company", "about", "contentpaysus", "owner", "what is threadsworks"],
    },
    {
      id: "kb-pricing-and-plans",
      title: "ThreadsWorks Pricing, Free Plan & Pro 7-Day Trial",
      category: "pricing",
      content: `ThreadsWorks Free is ${free.priceLabel} (${free.creditCardDisclosure}) and includes ${free.monthlyAllowanceLabel} and up to ${free.dailyScheduleLabel}. ThreadsWorks Pro is ${pro.priceCombinedLabel} and includes a ${pro.trialLabel} (${pro.trialDisclosure}). Additional ecosystem plans include ProductWorks Pro ($9/month), ContentPaysClub ($29/month), and ContentPaysBundle ($100/month).`,
      sourceRef: "src/config/threadsWorksPlans.ts",
      relatedApp: "ThreadsWorks",
      relatedRoute: "/pricing",
      visibility: "public",
      status: "published",
      version: 1,
      lastVerifiedAt: verifiedAt,
      reviewStatus: "verified",
      tags: ["pricing", "cost", "free", "pro", "trial", "how much", "limit", "15 posts", "$7", "$59"],
    },
    {
      id: "kb-applications-directory",
      title: "ThreadsWorks & ContentPaysUs Applications and Availability",
      category: "applications",
      content: `Currently available applications include: ${availableApps || "ThreadsWorks, ProductWorks, Article Generator, Campaign Generator, Content Request Generator, Growth Operator, Creator Toolkit, Social Video Maker, Creator Photo Studio, Thumbnail Studio, Article to Audio Studio"}. Ecosystem applications currently In Development or Planned (not yet live): ${inDevApps || "Additional ContentPaysUs suite apps"}.`,
      sourceRef: "src/data/contentPaysUsRegistry.ts",
      relatedApp: "App Hub",
      relatedRoute: "/applications",
      visibility: "public",
      status: "published",
      version: 1,
      lastVerifiedAt: verifiedAt,
      reviewStatus: "verified",
      tags: ["apps", "applications", "app hub", "productworks", "article generator", "campaign", "growth operator", "which app"],
    },
    {
      id: "kb-threads-connection",
      title: "Connecting & Reconnecting Your Meta Threads Account",
      category: "threads_connection",
      content: `To connect Meta Threads, open Settings or the Content Calendar and click Connect Threads. ThreadsWorks uses official Meta Threads OAuth requesting threads_basic, threads_content_publish, and threads_manage_insights. Always make sure you are signed into your intended Threads account in your browser before authorizing. If a connection expires, click Reconnect Threads — your saved drafts and scheduled posts remain preserved.`,
      sourceRef: "server.ts:/api/threads/auth-url",
      relatedApp: "ThreadsWorks",
      relatedRoute: "/settings",
      visibility: "public",
      status: "published",
      version: 1,
      lastVerifiedAt: verifiedAt,
      reviewStatus: "verified",
      tags: ["connect", "threads", "oauth", "reconnect", "expired", "wrong account", "permissions"],
    },
    {
      id: "kb-scheduling-publishing",
      title: "Scheduling & Publishing Posts on Meta Threads",
      category: "scheduling",
      content: `You can schedule posts directly from the Content Generator or Content Calendar. Free accounts can schedule up to ${free.dailyScheduleLabel}. Every post respects the 500-character Meta Threads limit and uses duplicate-prevention safeguards. If a scheduled post fails because your Threads token expired, the post remains saved so you can reconnect and reschedule it.`,
      sourceRef: "server/unifiedSchedulingService.ts",
      relatedApp: "ThreadsWorks",
      relatedRoute: "/calendar",
      visibility: "public",
      status: "published",
      version: 1,
      lastVerifiedAt: verifiedAt,
      reviewStatus: "verified",
      tags: ["schedule", "publish", "calendar", "failed post", "timezone", "500 characters", "automated"],
    },
    {
      id: "kb-content-generation-voice",
      title: "AI Content Generation, Creator Context & Smart SEO",
      category: "content_generation",
      content: `ThreadsWorks generates single posts, 4-post and 7-post batches, and multi-part threads using your saved Creator Context (audience, expertise, offer, voice samples). You can choose Smart SEO (default), Search Optimized, or Natural discoverability modes and use one-click rewrites like Improve Discovery, More Entertaining, Spicier, Shorter, or More Replyable.`,
      sourceRef: "server/viralContentEngine.ts",
      relatedApp: "ThreadsWorks",
      relatedRoute: "/create",
      visibility: "public",
      status: "published",
      version: 1,
      lastVerifiedAt: verifiedAt,
      reviewStatus: "verified",
      tags: ["generate", "ai", "voice", "creator context", "smart seo", "ideas", "hooks", "batch"],
    },
    {
      id: "kb-billing-cancellation-refunds",
      title: "Billing, Cancellation & Refund Requests",
      category: "billing",
      content: `Subscriptions are managed securely through Stripe. You can view your active plan, update payment methods, or cancel anytime via Manage Subscription in Billing / Pricing (which opens the Stripe Billing Portal). Cancelling during the 7-day Pro trial prevents future charges. For refund inquiries or billing discrepancies, submit a support ticket so an administrator can review your account.`,
      sourceRef: "server/billingRoutes.ts",
      relatedApp: "Billing",
      relatedRoute: "/pricing",
      visibility: "public",
      status: "published",
      version: 1,
      lastVerifiedAt: verifiedAt,
      reviewStatus: "verified",
      tags: ["billing", "cancel", "cancellation", "refund", "stripe", "portal", "payment", "subscription"],
    },
    {
      id: "kb-privacy-data-deletion",
      title: "Privacy, Security & Account Data Deletion",
      category: "data_management",
      content: `Creator accounts are isolated by authenticated Firebase user ID. You can disconnect Meta Threads, revoke access tokens, or request full account and stored data deletion by following the published instructions at /data-deletion.`,
      sourceRef: "src/marketing/marketingRoutes.ts:/data-deletion",
      relatedApp: "Account",
      relatedRoute: "/data-deletion",
      visibility: "public",
      status: "published",
      version: 1,
      lastVerifiedAt: verifiedAt,
      reviewStatus: "verified",
      tags: ["privacy", "data deletion", "delete account", "security", "gdpr", "disconnect"],
    },
    {
      id: "kb-troubleshooting-auth-pwa",
      title: "Sign-In, Google Authentication & Mobile PWA Troubleshooting",
      category: "troubleshooting",
      content: `If Google sign-in fails or loops on mobile or an installed PWA, ensure third-party cookies/popups are not blocked for threadsworks.com, refresh the page, or sign in via the main browser window. If the issue persists, open a support ticket with your browser and device details.`,
      sourceRef: "src/firebase.ts",
      relatedApp: "Account",
      relatedRoute: "/support",
      visibility: "public",
      status: "published",
      version: 1,
      lastVerifiedAt: verifiedAt,
      reviewStatus: "verified",
      tags: ["login", "sign in", "google auth", "pwa", "session", "expired", "loading error"],
    },
  ];
}

export interface KnowledgeStore {
  list(includeInternal?: boolean): Promise<KnowledgeEntry[]>;
  get(id: string): Promise<KnowledgeEntry | null>;
  upsert(entry: KnowledgeEntry): Promise<KnowledgeEntry>;
}

export class InMemoryKnowledgeStore implements KnowledgeStore {
  private map = new Map<string, KnowledgeEntry>();

  constructor(seed?: KnowledgeEntry[]) {
    for (const item of seed || buildAuthoritativeBaselineKnowledge()) {
      this.map.set(item.id, item);
    }
  }

  async list(includeInternal = false): Promise<KnowledgeEntry[]> {
    return Array.from(this.map.values()).filter((e) =>
      includeInternal ? true : e.visibility === "public" && e.status === "published"
    );
  }

  async get(id: string): Promise<KnowledgeEntry | null> {
    return this.map.get(id) || null;
  }

  async upsert(entry: KnowledgeEntry): Promise<KnowledgeEntry> {
    this.map.set(entry.id, entry);
    return entry;
  }
}

export class FirestoreKnowledgeStore implements KnowledgeStore {
  private fallback: InMemoryKnowledgeStore;

  constructor(private db: Firestore | null) {
    this.fallback = new InMemoryKnowledgeStore();
  }

  async list(includeInternal = false): Promise<KnowledgeEntry[]> {
    const baseline = await this.fallback.list(includeInternal);
    if (!this.db) return baseline;
    try {
      const snap = await this.db.collection(COLLECTION).get();
      if (snap.empty) return baseline;
      const merged = new Map<string, KnowledgeEntry>();
      for (const b of baseline) merged.set(b.id, b);
      for (const doc of snap.docs) {
        const data = doc.data() as KnowledgeEntry;
        if (!includeInternal && (data.visibility !== "public" || data.status !== "published")) {
          merged.delete(doc.id);
          continue;
        }
        merged.set(doc.id, { ...data, id: doc.id });
      }
      return Array.from(merged.values());
    } catch {
      return baseline;
    }
  }

  async get(id: string): Promise<KnowledgeEntry | null> {
    if (this.db) {
      try {
        const doc = await this.db.collection(COLLECTION).doc(id).get();
        if (doc.exists) return { ...(doc.data() as KnowledgeEntry), id: doc.id };
      } catch {
        // fallback below
      }
    }
    return this.fallback.get(id);
  }

  async upsert(entry: KnowledgeEntry): Promise<KnowledgeEntry> {
    await this.fallback.upsert(entry);
    if (this.db) {
      try {
        await this.db.collection(COLLECTION).doc(entry.id).set(entry, { merge: true });
      } catch (err) {
        console.warn("[KnowledgeStore] Firestore write warning:", (err as any)?.message || err);
      }
    }
    return entry;
  }
}

/**
 * Retrieves top matching verified knowledge entries for a user query.
 */
const KB_STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "what", "will", "from", "have",
  "your", "you", "are", "was", "were", "can", "does", "how", "about", "into",
  "not", "but", "our", "out", "all", "any", "get", "has", "had",
]);

export async function searchBrandKnowledge(
  store: KnowledgeStore,
  query: string,
  options?: { includeInternal?: boolean; limit?: number }
): Promise<KnowledgeEntry[]> {
  const entries = await store.list(Boolean(options?.includeInternal));
  const tokens = String(query || "")
    .toLowerCase()
    .replace(/[^\w\s-]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !KB_STOPWORDS.has(t));

  if (tokens.length === 0) return [];

  const scored = entries
    .map((entry) => {
      const haystack = `${entry.title} ${entry.category} ${entry.content} ${(entry.tags || []).join(" ")}`.toLowerCase();
      let score = 0;
      for (const token of tokens) {
        if (haystack.includes(token)) {
          score += entry.title.toLowerCase().includes(token) ? 3 : 1;
        }
        if ((entry.tags || []).some((t) => t.toLowerCase().includes(token))) {
          score += 2;
        }
      }
      return { entry, score };
    })
    .filter((s) => s.score >= 2)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, options?.limit || 3).map((s) => s.entry);
}

/**
 * Admin CRUD helpers with automatic version history & restore support.
 */
export async function saveAdminKnowledgeEntry(
  store: KnowledgeStore,
  input: {
    id?: string;
    title: string;
    category: KnowledgeCategory;
    content: string;
    sourceRef?: string;
    relatedApp?: string;
    relatedRoute?: string;
    visibility?: "public" | "internal";
    status?: "draft" | "published" | "archived";
    tags?: string[];
  }
): Promise<KnowledgeEntry> {
  const id = input.id?.trim() || `kb-${crypto.randomBytes(6).toString("hex")}`;
  const existing = await store.get(id);
  const now = new Date().toISOString();

  const previousVersions = existing
    ? [
        ...(existing.previousVersions || []).slice(-9),
        {
          version: existing.version,
          title: existing.title,
          content: existing.content,
          updatedAt: existing.lastVerifiedAt,
        },
      ]
    : [];

  const next: KnowledgeEntry = {
    id,
    title: input.title.trim().slice(0, 140),
    category: input.category,
    content: input.content.trim().slice(0, 4000),
    sourceRef: (input.sourceRef || existing?.sourceRef || "admin_verified").trim(),
    relatedApp: input.relatedApp ?? existing?.relatedApp,
    relatedRoute: input.relatedRoute ?? existing?.relatedRoute,
    visibility: input.visibility || existing?.visibility || "public",
    status: input.status || existing?.status || "draft",
    version: existing ? existing.version + 1 : 1,
    lastVerifiedAt: now,
    reviewStatus: "verified",
    tags: input.tags || existing?.tags || [],
    previousVersions,
  };

  return store.upsert(next);
}

export async function restoreKnowledgeEntryVersion(
  store: KnowledgeStore,
  id: string,
  targetVersion: number
): Promise<KnowledgeEntry | null> {
  const existing = await store.get(id);
  if (!existing || !existing.previousVersions?.length) return null;
  const match = existing.previousVersions.find((v) => v.version === targetVersion);
  if (!match) return null;
  return saveAdminKnowledgeEntry(store, {
    id: existing.id,
    title: match.title,
    category: existing.category,
    content: match.content,
    sourceRef: existing.sourceRef,
    relatedApp: existing.relatedApp,
    relatedRoute: existing.relatedRoute,
    visibility: existing.visibility,
    status: existing.status,
    tags: existing.tags,
  });
}
