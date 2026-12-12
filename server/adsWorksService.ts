/**
 * AdsWorks Draft Campaign Studio & Read-Only Metrics Service (Prompt 31)
 *
 * - Editable campaign briefs, ad copy, and creative variants reusing offers & context
 * - Strict policy guard blocking sensitive protected-class targeting (`422`)
 * - Live ad provider integration is strictly DEFAULT-OFF: zero automatic campaign launch,
 *   budget changes, or ad spend (`403 live_ad_spend_disabled`)
 * - Optional read-only authorized metrics normalization with attribution windows, freshness,
 *   estimate vs actual distinction, missing-permission clarity, and token-revocation handling
 */

import type { Firestore } from "firebase-admin/firestore";

export const ADSWORKS_DRAFTS_COLLECTION = "adsworks_campaign_drafts_v2";

export class AdsWorksError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    this.name = "AdsWorksError";
  }
}

const SENSITIVE_TARGETING_RE =
  /\b(medical\s+condition|health\s+status|mental\s+illness|race|ethnicity|religion|sexual\s+orientation|political\s+affiliation|financial\s+hardship|bankruptcy)\b/i;

export function getAdsProviderStatus() {
  return {
    liveIntegrationEnabled: false,
    autoLaunchEnabled: false,
    budgetMutationEnabled: false,
    spendExecutionEnabled: false,
    supportedModes: ["draft_brief_and_creative", "read_only_authorized_metrics_fixture"] as const,
    note:
      "Live ad-account publishing, budget edits, and spend execution are disabled by default and require separate provider OAuth approval and founder authorization."
  };
}

export interface AdCreativeVariant {
  id: string;
  headline: string;
  primaryText: string;
  ctaLabel: string;
  aspectRatio: "1:1" | "4:5" | "16:10";
}

export interface AdCampaignDraftRecord {
  id: string;
  userId: string;
  projectId: string | null;
  offerId: string | null;
  name: string;
  objective: "traffic" | "leads" | "awareness";
  audienceDescription: string;
  plannedDailyBudgetCents: number;
  currency: string;
  variants: AdCreativeVariant[];
  status: "draft";
  deliveryMode: "draft_only";
  liveLaunched: false;
  spendExecutedCents: 0;
  createdAt: string;
  updatedAt: string;
}

function cleanText(raw: unknown, maxLen: number): string {
  return typeof raw === "string" ? raw.replace(/<[^>]*>/g, "").trim().slice(0, maxLen) : "";
}

export async function createAdCampaignDraft(
  db: Firestore,
  userId: string,
  input: {
    name: string;
    objective?: "traffic" | "leads" | "awareness";
    audienceDescription: string;
    plannedDailyBudgetCents?: number;
    currency?: string;
    offerId?: string | null;
    projectId?: string | null;
    variants?: Array<{ headline: string; primaryText: string; ctaLabel?: string; aspectRatio?: "1:1" | "4:5" | "16:10" }>;
    launchImmediately?: boolean;
  }
): Promise<AdCampaignDraftRecord> {
  if (input.launchImmediately === true) {
    throw new AdsWorksError(
      403,
      "live_ad_spend_disabled",
      "Automatic campaign launch and live ad spend are disabled by default. Save as a draft for manual review."
    );
  }
  const name = cleanText(input.name, 120);
  const audienceDescription = cleanText(input.audienceDescription, 300);
  if (!name || !audienceDescription) {
    throw new AdsWorksError(400, "invalid_brief", "Campaign name and audience description are required.");
  }
  if (SENSITIVE_TARGETING_RE.test(audienceDescription)) {
    throw new AdsWorksError(
      422,
      "sensitive_targeting_blocked",
      "Audience targeting cannot reference sensitive personal or protected-class attributes."
    );
  }

  const variants: AdCreativeVariant[] = (Array.isArray(input.variants) && input.variants.length > 0
    ? input.variants
    : [{ headline: name, primaryText: `Practical resource for ${audienceDescription}.`, ctaLabel: "Learn More" }]
  )
    .slice(0, 6)
    .map((v, i) => ({
      id: `var_${i + 1}`,
      headline: cleanText(v.headline, 80) || name.slice(0, 80),
      primaryText: cleanText(v.primaryText, 500),
      ctaLabel: cleanText(v.ctaLabel || "Learn More", 40) || "Learn More",
      aspectRatio: v.aspectRatio === "4:5" || v.aspectRatio === "16:10" ? v.aspectRatio : "1:1"
    }));

  const ref = db.collection(ADSWORKS_DRAFTS_COLLECTION).doc();
  const now = new Date().toISOString();
  const draft: AdCampaignDraftRecord = {
    id: ref.id,
    userId,
    projectId: input.projectId ? cleanText(input.projectId, 128) : null,
    offerId: input.offerId ? cleanText(input.offerId, 128) : null,
    name,
    objective: input.objective === "leads" || input.objective === "awareness" ? input.objective : "traffic",
    audienceDescription,
    plannedDailyBudgetCents: Math.max(0, Math.min(100_000_000, Math.round(Number(input.plannedDailyBudgetCents) || 0))),
    currency: String(input.currency || "usd").trim().toLowerCase().slice(0, 3) || "usd",
    variants,
    status: "draft",
    deliveryMode: "draft_only",
    liveLaunched: false,
    spendExecutedCents: 0,
    createdAt: now,
    updatedAt: now
  };
  await ref.set(draft);
  return draft;
}

export async function getAdCampaignDraft(
  db: Firestore,
  userId: string,
  draftId: string
): Promise<AdCampaignDraftRecord> {
  const snap = await db.collection(ADSWORKS_DRAFTS_COLLECTION).doc(draftId).get();
  if (!snap.exists) throw new AdsWorksError(404, "not_found", "Ad campaign draft not found.");
  const draft = snap.data() as AdCampaignDraftRecord;
  if (draft.userId !== userId) throw new AdsWorksError(403, "forbidden", "Access denied.");
  return draft;
}

/**
 * Guarded live-launch stub: strictly blocked until separate provider OAuth & founder approval.
 */
export function attemptLiveCampaignLaunch(): never {
  throw new AdsWorksError(
    403,
    "live_ad_spend_disabled",
    "Live ad campaign launch, budget changes, and spend are disabled by default and require explicit founder authorization."
  );
}

export interface ReadOnlyAdMetricsReport {
  status: "ok" | "reauthorization_required" | "missing_permission";
  provider: string;
  attributionWindow: string;
  freshnessIso: string | null;
  dataBasis: "actual" | "estimate" | "unavailable";
  metrics: {
    impressions: number | null;
    clicks: number | null;
    spendCents: number | null;
    conversions: number | null;
  };
  missingPermissionNote: string | null;
}

function asNullableInt(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

export function normalizeReadOnlyAdMetrics(input: {
  provider: string;
  tokenState?: "valid" | "revoked";
  grantedScopes?: string[];
  requiredReadScope?: string;
  attributionWindow?: string;
  freshnessIso?: string | null;
  dataBasis?: "actual" | "estimate";
  rawMetrics?: Record<string, any>;
}): ReadOnlyAdMetricsReport {
  const provider = cleanText(input.provider || "meta_ads", 40) || "meta_ads";
  const attributionWindow = cleanText(input.attributionWindow || "7d_click_1d_view", 48);
  const emptyMetrics = { impressions: null, clicks: null, spendCents: null, conversions: null };

  if (input.tokenState === "revoked") {
    return {
      status: "reauthorization_required",
      provider,
      attributionWindow,
      freshnessIso: null,
      dataBasis: "unavailable",
      metrics: emptyMetrics,
      missingPermissionNote: "Ad provider token was revoked or expired. Re-authorize read-only access to resume reporting."
    };
  }

  const requiredScope = input.requiredReadScope || "ads_read";
  const scopes = Array.isArray(input.grantedScopes) ? input.grantedScopes : [];
  if (!scopes.includes(requiredScope)) {
    return {
      status: "missing_permission",
      provider,
      attributionWindow,
      freshnessIso: null,
      dataBasis: "unavailable",
      metrics: emptyMetrics,
      missingPermissionNote: `Missing required read-only permission "${requiredScope}". No live ad metrics available.`
    };
  }

  const raw = input.rawMetrics || {};
  return {
    status: "ok",
    provider,
    attributionWindow,
    freshnessIso: input.freshnessIso || new Date().toISOString(),
    dataBasis: input.dataBasis === "estimate" ? "estimate" : "actual",
    metrics: {
      impressions: asNullableInt(raw.impressions),
      clicks: asNullableInt(raw.clicks),
      spendCents: asNullableInt(raw.spendCents),
      conversions: asNullableInt(raw.conversions)
    },
    missingPermissionNote: null
  };
}
