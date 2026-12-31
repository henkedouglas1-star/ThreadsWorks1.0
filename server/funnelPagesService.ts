/**
 * FunnelWorks Pages & Consent-Based Lead Capture (Prompt 19)
 *
 * Reuses existing systems instead of creating parallel ones:
 * - Offers/projects (OfferWorks `offerworks_offers`) for grounded template prefill
 * - Canonical CRM (`crm_contacts`) via createOrDeduplicateCrmContact for every captured lead
 * - Shared domain events (`lead.captured`, `lead.suppressed`) with idempotency keys
 * - Free marketplace listings (DeliveryWorks free download path) referenced by id for lead magnets
 * - Marketplace rich-text sanitizer for XSS-safe storage and rendering
 *
 * Safety contract:
 * - Pages are draft until explicitly published; slugs are unique and stable after creation.
 * - Leads are never exposed publicly; only the owning creator can list them.
 * - Consent text, purpose and page version are logged with every capture; unsubscribe is honored
 *   permanently (resubmission never re-subscribes a suppressed/unsubscribed address).
 * - No live email sends: the provider adapter reports a clear disabled/test state until an
 *   approved adapter, consent rules and provider access exist. Follow-up emails stay drafts.
 * - Conversion counts come only from stored consent records; page views are not tracked, so
 *   conversion rate is reported as unavailable (null) rather than estimated.
 */

import { createHash, randomBytes } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { sanitizeMarketplaceRichText } from "../src/lib/marketplaceText";
import { emitDomainEvent } from "./domainEventService";
import { CRM_CONTACTS_COLLECTION, createOrDeduplicateCrmContact, getOfferById } from "./offerSalesService";

export const FUNNEL_PAGES_COLLECTION = "funnel_pages";
export const FUNNEL_SLUGS_COLLECTION = "funnel_slugs";
export const FUNNEL_LEADS_COLLECTION = "funnel_leads";

export const FUNNEL_PAGE_KINDS = ["landing", "lead_magnet", "thank_you", "follow_up_sequence"] as const;
export type FunnelPageKind = (typeof FUNNEL_PAGE_KINDS)[number];
const LEAD_CAPTURE_KINDS: FunnelPageKind[] = ["landing", "lead_magnet"];

export type FunnelLeadStatus = "pending_confirmation" | "confirmed" | "unsubscribed" | "suppressed";

export class FunnelError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    this.name = "FunnelError";
  }
}

export interface FunnelFollowUpEmail {
  id: string;
  subject: string;
  body: string;
  delayDays: number;
}

export interface FunnelPageContent {
  headline: string;
  subheadline: string;
  bullets: string[];
  ctaLabel: string;
  consentText: string;
  purpose: string;
  thankYouMessage: string;
  followUpEmails: FunnelFollowUpEmail[];
}

export interface FunnelPageRecord {
  id: string;
  userId: string;
  kind: FunnelPageKind;
  title: string;
  slug: string;
  status: "draft" | "published";
  version: number;
  content: FunnelPageContent;
  offerId: string | null;
  productId: string | null;
  projectId: string | null;
  deliveryListingId: string | null;
  thankYouPageId: string | null;
  doubleOptIn: boolean;
  revisions: Array<{ version: number; savedAt: string; content: FunnelPageContent; title: string }>;
  publishedAt: string | null;
  unpublishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

// =========================================================================
// SANITIZATION
// =========================================================================

/** Strips all HTML/script content and unsafe URI schemes, returning plain safe text. */
export function sanitizeFunnelText(value: unknown, maxLen: number): string {
  const { text } = sanitizeMarketplaceRichText(typeof value === "string" ? value : "");
  return text
    .replace(/<[^>]*>/g, "")
    .replace(/\b(?:javascript|vbscript|data)\s*:/gi, "")
    .replace(/\bon[a-z]+\s*=/gi, "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim()
    .slice(0, maxLen);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function cleanId(value: unknown): string | null {
  const v = typeof value === "string" ? value.trim() : "";
  return v && /^[A-Za-z0-9_-]{1,128}$/.test(v) ? v : null;
}

export function normalizeFunnelContent(raw: any, fallback?: FunnelPageContent): FunnelPageContent {
  const base = fallback || buildFunnelTemplate("landing").content;
  const src = raw && typeof raw === "object" ? raw : {};
  const pick = (key: keyof FunnelPageContent, max: number) =>
    typeof src[key] === "string" ? sanitizeFunnelText(src[key], max) : (base[key] as string);
  const bullets = Array.isArray(src.bullets)
    ? src.bullets.map((b: unknown) => sanitizeFunnelText(b, 160)).filter(Boolean).slice(0, 8)
    : base.bullets;
  const followUpEmails = Array.isArray(src.followUpEmails)
    ? src.followUpEmails.slice(0, 7).map((e: any, i: number) => ({
        id: cleanId(e?.id) || `email_${i + 1}`,
        subject: sanitizeFunnelText(e?.subject, 140),
        body: sanitizeFunnelText(e?.body, 4000),
        delayDays: Math.max(0, Math.min(60, Math.round(Number(e?.delayDays) || 0)))
      }))
    : base.followUpEmails;
  return {
    headline: pick("headline", 140),
    subheadline: pick("subheadline", 280),
    bullets,
    ctaLabel: pick("ctaLabel", 40),
    consentText: pick("consentText", 400),
    purpose: pick("purpose", 240),
    thankYouMessage: pick("thankYouMessage", 600),
    followUpEmails
  };
}

// =========================================================================
// TEMPLATES (grounded in real offer/product context; no fabricated proof)
// =========================================================================

export function buildFunnelTemplate(
  kind: FunnelPageKind,
  ctx: { offerTitle?: string; audience?: string; outcome?: string; creatorName?: string } = {}
): { title: string; content: FunnelPageContent } {
  const offer = ctx.offerTitle || "your free resource";
  const audience = ctx.audience || "creators";
  const outcome = ctx.outcome || "a clear next step";
  const who = ctx.creatorName || "the creator";
  const consentText = `I agree to receive emails from ${who} about ${offer}. I can unsubscribe at any time.`;
  const purpose = `Deliver ${offer} and send related follow-up emails.`;
  const followUpEmails: FunnelFollowUpEmail[] = [
    { id: "email_1", subject: `Your copy of ${offer}`, body: `Here is ${offer}. Start with the first section; it is designed for ${audience}.`, delayDays: 0 },
    { id: "email_2", subject: "One practical way to apply it", body: `A quick walkthrough of applying ${offer} toward ${outcome}.`, delayDays: 2 },
    { id: "email_3", subject: "Questions welcome", body: "Reply with what you are working on. Every reply is read.", delayDays: 5 }
  ];
  const titles: Record<FunnelPageKind, string> = {
    landing: `${offer} — Landing Page`,
    lead_magnet: `Get ${offer}`,
    thank_you: `Thanks — ${offer} is on its way`,
    follow_up_sequence: `${offer} — Follow-Up Sequence`
  };
  return {
    title: titles[kind].slice(0, 140),
    content: {
      headline: kind === "thank_you" ? "You're in." : `Get ${offer}`.slice(0, 140),
      subheadline: `A practical resource for ${audience} focused on ${outcome}.`.slice(0, 280),
      bullets: [
        `Built for ${audience}`.slice(0, 160),
        `Focused on ${outcome}`.slice(0, 160),
        "Short, actionable, and free"
      ],
      ctaLabel: kind === "thank_you" ? "Open resource" : "Send it to me",
      consentText: consentText.slice(0, 400),
      purpose: purpose.slice(0, 240),
      thankYouMessage: `Thanks for signing up. ${offer} is ready below.`.slice(0, 600),
      followUpEmails
    }
  };
}

// =========================================================================
// SLUGS (unique + stable)
// =========================================================================

export function slugifyFunnelTitle(title: string): string {
  const base = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
  return base || "page";
}

async function reserveUniqueSlug(db: Firestore, title: string, pageId: string, userId: string): Promise<string> {
  const base = slugifyFunnelTitle(title);
  for (let attempt = 0; attempt < 6; attempt++) {
    const candidate = attempt === 0 ? base : `${base}-${randomBytes(3).toString("hex")}`;
    try {
      // create() fails atomically if the slug already exists → guarantees uniqueness under concurrency
      await db.collection(FUNNEL_SLUGS_COLLECTION).doc(candidate).create({
        slug: candidate,
        pageId,
        userId,
        createdAt: new Date().toISOString()
      });
      return candidate;
    } catch (err: any) {
      const already = err?.code === 6 || err?.code === "already-exists" || /already exists/i.test(String(err?.message));
      if (!already) throw err;
    }
  }
  throw new FunnelError(409, "slug_unavailable", "Could not reserve a unique page address. Try a different title.");
}

// =========================================================================
// EMAIL PROVIDER ADAPTER STATUS (honest disabled/test state)
// =========================================================================

export interface FunnelEmailProviderStatus {
  configured: boolean;
  mode: "disabled" | "test";
  liveSendsEnabled: false;
  provider: string | null;
  message: string;
}

export function getFunnelEmailProviderStatus(env: NodeJS.ProcessEnv = process.env): FunnelEmailProviderStatus {
  const provider = String(env.FUNNEL_EMAIL_PROVIDER || "").trim() || null;
  const hasKey = Boolean(String(env.FUNNEL_EMAIL_API_KEY || "").trim());
  if (!provider || !hasKey) {
    return {
      configured: false,
      mode: "disabled",
      liveSendsEnabled: false,
      provider,
      message:
        "Email sending is disabled: no approved email provider is configured. Follow-up emails are saved as drafts and can be previewed or copied."
    };
  }
  return {
    configured: true,
    mode: "test",
    liveSendsEnabled: false,
    provider,
    message:
      "Email provider credentials are present, but live sends stay off until an approved adapter, consent rules and founder authorization are verified. Preview/test mode only."
  };
}

// =========================================================================
// PAGE CRUD
// =========================================================================

function hydratePage(id: string, data: any): FunnelPageRecord {
  return {
    id,
    userId: data.userId,
    kind: FUNNEL_PAGE_KINDS.includes(data.kind) ? data.kind : "landing",
    title: data.title || "",
    slug: data.slug || "",
    status: data.status === "published" ? "published" : "draft",
    version: Number(data.version) || 1,
    content: normalizeFunnelContent(data.content || {}),
    offerId: data.offerId || null,
    productId: data.productId || null,
    projectId: data.projectId || null,
    deliveryListingId: data.deliveryListingId || null,
    thankYouPageId: data.thankYouPageId || null,
    doubleOptIn: data.doubleOptIn === true,
    revisions: Array.isArray(data.revisions) ? data.revisions : [],
    publishedAt: data.publishedAt || null,
    unpublishedAt: data.unpublishedAt || null,
    createdAt: data.createdAt || "",
    updatedAt: data.updatedAt || ""
  };
}

export async function getFunnelPage(db: Firestore, userId: string, pageId: string): Promise<FunnelPageRecord> {
  const snap = await db.collection(FUNNEL_PAGES_COLLECTION).doc(pageId).get();
  if (!snap.exists) throw new FunnelError(404, "not_found", "Funnel page not found.");
  const page = hydratePage(snap.id, snap.data());
  if (page.userId !== userId) throw new FunnelError(403, "forbidden", "Access denied.");
  return page;
}

export async function listFunnelPages(db: Firestore, userId: string): Promise<FunnelPageRecord[]> {
  const snap = await db.collection(FUNNEL_PAGES_COLLECTION).where("userId", "==", userId).limit(100).get();
  return snap.docs
    .map((d: any) => hydratePage(d.id, d.data()))
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

export async function createFunnelPage(db: Firestore, userId: string, body: Record<string, any>): Promise<FunnelPageRecord> {
  const kind: FunnelPageKind = FUNNEL_PAGE_KINDS.includes(body?.kind) ? body.kind : "landing";
  const offerId = cleanId(body?.offerId);
  let ctx: Parameters<typeof buildFunnelTemplate>[1] = {};
  if (offerId) {
    const offer = await getOfferById(db, userId, offerId); // enforces owner isolation (403)
    const f: any = (offer as any).fields || {};
    ctx = { offerTitle: f.title || (offer as any).title, audience: f.audience, outcome: f.outcome || f.promise };
  }
  ctx.creatorName = sanitizeFunnelText(body?.creatorName, 80) || undefined;
  const template = buildFunnelTemplate(kind, ctx);
  const title = sanitizeFunnelText(body?.title, 140) || template.title;
  const content = normalizeFunnelContent(body?.content || {}, template.content);

  const ref = db.collection(FUNNEL_PAGES_COLLECTION).doc();
  const slug = await reserveUniqueSlug(db, title, ref.id, userId);
  const now = new Date().toISOString();
  const page: FunnelPageRecord = {
    id: ref.id,
    userId,
    kind,
    title,
    slug,
    status: "draft",
    version: 1,
    content,
    offerId,
    productId: cleanId(body?.productId),
    projectId: cleanId(body?.projectId),
    deliveryListingId: cleanId(body?.deliveryListingId),
    thankYouPageId: cleanId(body?.thankYouPageId),
    doubleOptIn: body?.doubleOptIn === true,
    revisions: [],
    publishedAt: null,
    unpublishedAt: null,
    createdAt: now,
    updatedAt: now
  };
  await ref.set(page);
  return page;
}

export async function updateFunnelPage(
  db: Firestore,
  userId: string,
  pageId: string,
  body: Record<string, any>
): Promise<FunnelPageRecord> {
  const page = await getFunnelPage(db, userId, pageId);
  const now = new Date().toISOString();
  const revisions = [...page.revisions, { version: page.version, savedAt: now, content: page.content, title: page.title }].slice(-20);
  const next: Partial<FunnelPageRecord> = {
    title: typeof body?.title === "string" ? sanitizeFunnelText(body.title, 140) || page.title : page.title,
    content: body?.content ? normalizeFunnelContent(body.content, page.content) : page.content,
    deliveryListingId: body?.deliveryListingId !== undefined ? cleanId(body.deliveryListingId) : page.deliveryListingId,
    thankYouPageId: body?.thankYouPageId !== undefined ? cleanId(body.thankYouPageId) : page.thankYouPageId,
    doubleOptIn: typeof body?.doubleOptIn === "boolean" ? body.doubleOptIn : page.doubleOptIn,
    version: page.version + 1,
    revisions,
    updatedAt: now
    // slug intentionally immutable → stable public URLs
  };
  await db.collection(FUNNEL_PAGES_COLLECTION).doc(pageId).set(next, { merge: true });
  return { ...page, ...next } as FunnelPageRecord;
}

export function validateFunnelPageForPublish(page: FunnelPageRecord, env: NodeJS.ProcessEnv = process.env): string[] {
  const problems: string[] = [];
  if (!page.content.headline) problems.push("Add a headline.");
  if (LEAD_CAPTURE_KINDS.includes(page.kind)) {
    if (!page.content.consentText) problems.push("Add clear consent text before collecting emails.");
    if (!page.content.purpose) problems.push("State the purpose for collecting emails.");
    if (!page.content.ctaLabel) problems.push("Add a button label.");
  }
  if (page.kind === "follow_up_sequence") problems.push("Follow-up sequences are email drafts and are not published as public pages.");
  if (page.doubleOptIn && !getFunnelEmailProviderStatus(env).liveSendsEnabled) {
    problems.push("Double opt-in needs an approved email provider to send confirmation emails. Turn off double opt-in or configure a provider.");
  }
  return problems;
}

export async function setFunnelPagePublished(
  db: Firestore,
  userId: string,
  pageId: string,
  publish: boolean,
  env: NodeJS.ProcessEnv = process.env
): Promise<FunnelPageRecord> {
  const page = await getFunnelPage(db, userId, pageId);
  const now = new Date().toISOString();
  if (publish) {
    const problems = validateFunnelPageForPublish(page, env);
    if (problems.length) throw new FunnelError(422, "publish_blocked", problems.join(" "));
  }
  const patch = publish
    ? { status: "published" as const, publishedAt: now, updatedAt: now }
    : { status: "draft" as const, unpublishedAt: now, updatedAt: now };
  await db.collection(FUNNEL_PAGES_COLLECTION).doc(pageId).set(patch, { merge: true });
  return { ...page, ...patch };
}

// =========================================================================
// PUBLIC RENDERING (published pages only; no owner or lead data)
// =========================================================================

export interface PublicFunnelPage {
  slug: string;
  kind: FunnelPageKind;
  title: string;
  headline: string;
  subheadline: string;
  bullets: string[];
  ctaLabel: string;
  consentText: string;
  purpose: string;
  leadCaptureEnabled: boolean;
}

async function loadPageBySlug(db: Firestore, slug: string): Promise<FunnelPageRecord | null> {
  const clean = String(slug || "").toLowerCase();
  if (!/^[a-z0-9-]{1,64}$/.test(clean)) return null;
  const slugSnap = await db.collection(FUNNEL_SLUGS_COLLECTION).doc(clean).get();
  if (!slugSnap.exists) return null;
  const pageId = (slugSnap.data() as any)?.pageId;
  if (!pageId) return null;
  const pageSnap = await db.collection(FUNNEL_PAGES_COLLECTION).doc(pageId).get();
  if (!pageSnap.exists) return null;
  return hydratePage(pageSnap.id, pageSnap.data());
}

export async function getPublicFunnelPage(db: Firestore, slug: string): Promise<PublicFunnelPage> {
  const page = await loadPageBySlug(db, slug);
  if (!page || page.status !== "published") throw new FunnelError(404, "not_found", "This page is not available.");
  return {
    slug: page.slug,
    kind: page.kind,
    title: page.title,
    headline: page.content.headline,
    subheadline: page.content.subheadline,
    bullets: page.content.bullets,
    ctaLabel: page.content.ctaLabel,
    consentText: page.content.consentText,
    purpose: page.content.purpose,
    leadCaptureEnabled: LEAD_CAPTURE_KINDS.includes(page.kind)
  };
}

/** Escaped, self-contained responsive HTML preview (used for preview/export; no scripts). */
export function renderFunnelPageHtml(page: Pick<FunnelPageRecord, "title" | "content" | "kind">): string {
  const c = page.content;
  const bullets = c.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join("");
  const form = LEAD_CAPTURE_KINDS.includes(page.kind)
    ? `<form onsubmit="return false"><label>Email<input type="email" required></label><label><input type="checkbox" required> ${escapeHtml(c.consentText)}</label><button type="submit">${escapeHtml(c.ctaLabel)}</button><p><small>${escapeHtml(c.purpose)}</small></p></form>`
    : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(page.title)}</title><style>body{font-family:system-ui,sans-serif;max-width:640px;margin:0 auto;padding:24px 16px;line-height:1.5}h1{font-size:clamp(1.5rem,5vw,2.25rem)}label{display:block;margin:12px 0}input[type=email]{width:100%;padding:12px;font-size:16px;box-sizing:border-box}button{min-height:44px;width:100%;font-size:16px}</style></head><body><h1>${escapeHtml(c.headline)}</h1><p>${escapeHtml(c.subheadline)}</p><ul>${bullets}</ul>${form}</body></html>`;
}

// =========================================================================
// LEAD CAPTURE (consent-logged, deduplicated, rate-limited, suppression-aware)
// =========================================================================

const leadRateBuckets = new Map<string, number[]>();
export const LEAD_RATE_PER_VISITOR = 5; // per 10 minutes per page
export const LEAD_RATE_PER_PAGE = 300; // per hour

export function resetFunnelRateLimitsForTesting(): void {
  leadRateBuckets.clear();
}

function allowRate(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const recent = (leadRateBuckets.get(key) || []).filter((t) => now - t < windowMs);
  if (recent.length >= max) {
    leadRateBuckets.set(key, recent);
    return false;
  }
  recent.push(now);
  leadRateBuckets.set(key, recent);
  if (leadRateBuckets.size > 10_000) leadRateBuckets.clear();
  return true;
}

const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$/;
const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");

export interface LeadCaptureResult {
  status: "received";
  deduplicated: boolean;
  leadStatus: FunnelLeadStatus | "ignored";
  thankYouMessage: string;
  deliveryListingId: string | null;
  manageToken: string | null;
}

export async function captureFunnelLead(
  db: Firestore,
  slug: string,
  body: Record<string, any>,
  visitorFingerprint: string,
  env: NodeJS.ProcessEnv = process.env
): Promise<LeadCaptureResult> {
  const page = await loadPageBySlug(db, slug);
  if (!page || page.status !== "published" || !LEAD_CAPTURE_KINDS.includes(page.kind)) {
    throw new FunnelError(404, "not_found", "This page is not accepting sign-ups.");
  }
  const generic = {
    status: "received" as const,
    thankYouMessage: page.content.thankYouMessage,
    deliveryListingId: page.deliveryListingId
  };

  // Honeypot: silently ignore bot submissions without storing or counting a conversion.
  if (typeof body?.website === "string" && body.website.trim()) {
    return { ...generic, deduplicated: false, leadStatus: "ignored", manageToken: null };
  }
  if (!allowRate(`v:${page.id}:${visitorFingerprint}`, LEAD_RATE_PER_VISITOR, 10 * 60_000) ||
      !allowRate(`p:${page.id}`, LEAD_RATE_PER_PAGE, 60 * 60_000)) {
    throw new FunnelError(429, "rate_limited", "Too many sign-up attempts. Please wait a few minutes and try again.");
  }
  const email = String(body?.email || "").trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 254) {
    throw new FunnelError(400, "invalid_email", "Enter a valid email address.");
  }
  if (body?.consent !== true) {
    throw new FunnelError(400, "consent_required", "Please confirm you agree to receive emails.");
  }
  const name = sanitizeFunnelText(body?.name, 80);

  const leadId = sha256(`${page.id}|${email}`).slice(0, 40);
  const leadRef = db.collection(FUNNEL_LEADS_COLLECTION).doc(leadId);
  const existing = await leadRef.get();
  if (existing.exists) {
    const prev = existing.data() as any;
    // Unsubscribed/suppressed addresses are never re-subscribed by resubmitting the form.
    return { ...generic, deduplicated: true, leadStatus: prev.status, manageToken: null };
  }

  const crm = await createOrDeduplicateCrmContact(db, page.userId, {
    name: name || email.split("@")[0],
    email,
    consentSource: `funnelworks:${page.slug}`,
    stage: "discovered",
    offerId: page.offerId || undefined,
    projectId: page.projectId || undefined,
    notes: `Signed up via FunnelWorks page "${page.title}".`
  });
  const suppressed = crm.contact.suppressed === true;
  const leadStatus: FunnelLeadStatus = suppressed
    ? "suppressed"
    : page.doubleOptIn
    ? "pending_confirmation"
    : "confirmed";
  const manageToken = randomBytes(24).toString("hex");
  const now = new Date().toISOString();

  await leadRef.set({
    ...(typeof body?.utm_campaign === "string" && /^camp-[A-Za-z0-9_-]{1,55}$/.test(body.utm_campaign) ? {campaignId:body.utm_campaign} : {}),
    id: leadId,
    ownerId: page.userId,
    pageId: page.id,
    slug: page.slug,
    pageVersion: page.version,
    email,
    name,
    status: leadStatus,
    crmContactId: crm.contact.id,
    consent: {
      granted: true,
      text: page.content.consentText,
      purpose: page.content.purpose,
      doubleOptIn: page.doubleOptIn,
      consentedAt: now,
      visitorHash: sha256(`fp:${visitorFingerprint}`).slice(0, 32)
    },
    manageTokenHash: sha256(manageToken),
    emailProviderMode: getFunnelEmailProviderStatus(env).mode,
    confirmedAt: leadStatus === "confirmed" ? now : null,
    unsubscribedAt: null,
    createdAt: now,
    updatedAt: now
  });

  if (!suppressed) {
    await emitDomainEvent(
      {
        userId: page.userId,
        projectId: page.projectId,
        sourceAppId: "funnelworks",
        targetAppId: "salesworks",
        eventType: "lead.captured",
        provenance: "user_provided_fact",
        entityType: "funnel_lead",
        entityId: leadId,
        summary: `Lead signed up via FunnelWorks page "${page.title}".`,
        payload: { pageId: page.id, slug: page.slug, leadStatus, crmContactId: crm.contact.id },
        idempotencyKey: `funnelworks:lead:${leadId}`
      },
      db
    ).catch(() => {});
  }

  return { ...generic, deduplicated: false, leadStatus, manageToken };
}

async function findLeadByToken(db: Firestore, token: string) {
  const clean = String(token || "").trim();
  if (!/^[a-f0-9]{48}$/.test(clean)) throw new FunnelError(400, "invalid_token", "This link is invalid or expired.");
  const snap = await db.collection(FUNNEL_LEADS_COLLECTION).where("manageTokenHash", "==", sha256(clean)).limit(1).get();
  if (snap.empty) throw new FunnelError(404, "invalid_token", "This link is invalid or expired.");
  return snap.docs[0];
}

export async function unsubscribeFunnelLead(db: Firestore, token: string): Promise<{ status: "unsubscribed" }> {
  const doc = await findLeadByToken(db, token);
  const lead = doc.data() as any;
  if (lead.status !== "unsubscribed") {
    const now = new Date().toISOString();
    await db.collection(FUNNEL_LEADS_COLLECTION).doc(doc.id).set({ status: "unsubscribed", unsubscribedAt: now, updatedAt: now }, { merge: true });
    if (lead.crmContactId) {
      await db.collection(CRM_CONTACTS_COLLECTION).doc(lead.crmContactId).set(
        { suppressed: true, suppressedAt: now, suppressionReason: "Unsubscribed via FunnelWorks", updatedAt: now },
        { merge: true }
      );
    }
    await emitDomainEvent(
      {
        userId: lead.ownerId,
        sourceAppId: "funnelworks",
        eventType: "lead.suppressed",
        provenance: "user_provided_fact",
        entityType: "funnel_lead",
        entityId: doc.id,
        summary: "Lead unsubscribed from FunnelWorks emails.",
        payload: { pageId: lead.pageId },
        idempotencyKey: `funnelworks:unsubscribe:${doc.id}`
      },
      db
    ).catch(() => {});
  }
  return { status: "unsubscribed" };
}

export async function confirmFunnelLead(db: Firestore, token: string): Promise<{ status: FunnelLeadStatus }> {
  const doc = await findLeadByToken(db, token);
  const lead = doc.data() as any;
  if (lead.status !== "pending_confirmation") return { status: lead.status };
  const now = new Date().toISOString();
  await db.collection(FUNNEL_LEADS_COLLECTION).doc(doc.id).set({ status: "confirmed", confirmedAt: now, updatedAt: now }, { merge: true });
  return { status: "confirmed" };
}

// =========================================================================
// OWNER-ONLY LEADS, TRUTHFUL STATS & DRAFT SEQUENCE PREVIEW
// =========================================================================

export async function listFunnelLeads(db: Firestore, userId: string, pageId: string) {
  await getFunnelPage(db, userId, pageId); // owner check
  const snap = await db.collection(FUNNEL_LEADS_COLLECTION).where("pageId", "==", pageId).limit(500).get();
  return snap.docs
    .map((d: any) => d.data())
    .filter((l: any) => l.ownerId === userId)
    .map((l: any) => ({
      id: l.id,
      email: l.email,
      name: l.name,
      status: l.status,
      consentText: l.consent?.text,
      consentedAt: l.consent?.consentedAt,
      crmContactId: l.crmContactId,
      unsubscribedAt: l.unsubscribedAt
    }));
}

export async function getFunnelStats(db: Firestore, userId: string, pageId: string) {
  const leads = await listFunnelLeads(db, userId, pageId);
  const count = (s: FunnelLeadStatus) => leads.filter((l: any) => l.status === s).length;
  return {
    leadsCaptured: leads.filter((l: any) => l.status !== "suppressed").length,
    confirmed: count("confirmed"),
    pendingConfirmation: count("pending_confirmation"),
    unsubscribed: count("unsubscribed"),
    suppressed: count("suppressed"),
    pageViews: null,
    conversionRate: null,
    note: "Counts come from stored consent records. Page views are not tracked, so conversion rate is unavailable."
  };
}

export function previewFollowUpSequence(page: Pick<FunnelPageRecord, "content">, env: NodeJS.ProcessEnv = process.env) {
  const provider = getFunnelEmailProviderStatus(env);
  return {
    provider,
    emails: page.content.followUpEmails.map((e) => ({
      ...e,
      sent: false,
      deliveryStatus: "draft_not_sent" as const,
      footer: "You are receiving this because you signed up. Unsubscribe anytime using the link in this email."
    }))
  };
}
