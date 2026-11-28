import {
  DEFAULT_BUSINESS_ID,
  createEmptyBusinessProfile,
  isSafeHttpUrl,
  type BusinessOfferItem,
  type BusinessProfileRecord,
  type BusinessStage,
  type OfferAvailabilityStatus,
  type OfferBillingFrequency
} from "./businessProfile";

export const BUSINESS_DISCOVERY_SCHEMA_VERSION = 1;

export type ConfidenceClassification =
  | "verified_from_source"
  | "strongly_supported"
  | "ai_inferred"
  | "unknown";

export type DiscoverySourceType =
  | "website"
  | "website_css"
  | "website_metadata"
  | "social_threads_api"
  | "social_public"
  | "social_manual"
  | "hybrid";

export type FieldReviewStatus = "auto_applied" | "pending_review" | "approved" | "edited" | "rejected";

export type SocialPlatform =
  | "threads"
  | "instagram"
  | "facebook"
  | "linkedin"
  | "x"
  | "youtube"
  | "tiktok";

export const SUPPORTED_SOCIAL_PLATFORMS: ReadonlyArray<{
  id: SocialPlatform;
  label: string;
  placeholder: string;
  domains: string[];
}> = [
  {
    id: "threads",
    label: "Threads",
    placeholder: "https://www.threads.com/@yourhandle",
    domains: ["threads.net", "threads.com"]
  },
  {
    id: "instagram",
    label: "Instagram",
    placeholder: "https://www.instagram.com/yourhandle",
    domains: ["instagram.com", "instagr.am"]
  },
  {
    id: "facebook",
    label: "Facebook",
    placeholder: "https://www.facebook.com/yourpage",
    domains: ["facebook.com", "fb.com"]
  },
  {
    id: "linkedin",
    label: "LinkedIn",
    placeholder: "https://www.linkedin.com/in/yourprofile",
    domains: ["linkedin.com"]
  },
  {
    id: "x",
    label: "X (Twitter)",
    placeholder: "https://x.com/yourhandle",
    domains: ["x.com", "twitter.com"]
  },
  {
    id: "youtube",
    label: "YouTube",
    placeholder: "https://www.youtube.com/@yourchannel",
    domains: ["youtube.com", "youtu.be"]
  },
  {
    id: "tiktok",
    label: "TikTok",
    placeholder: "https://www.tiktok.com/@yourhandle",
    domains: ["tiktok.com"]
  }
];

export interface DiscoveryField<T = string> {
  value: T;
  sourceUrl: string;
  sourceType: DiscoverySourceType;
  confidence: ConfidenceClassification;
  extractedAt: string;
  verificationStatus: "verified" | "unverified" | "user_approved" | "user_rejected";
  explicitOrInferred: "explicit" | "inferred";
  reviewStatus: FieldReviewStatus;
  sourceAttribution: "website" | "social" | "both";
  notes?: string;
}

export interface DiscoveredProductItem {
  id: string;
  name: string;
  description: string;
  category:
    | "service"
    | "digital_product"
    | "course"
    | "membership"
    | "software"
    | "subscription"
    | "free_offer"
    | "lead_magnet"
    | "other";
  pricing: string;
  billingFrequency: OfferBillingFrequency;
  benefits: string;
  customerOutcomes: string;
  productUrl: string;
  purchaseUrl: string;
  freeTrialInfo: string;
  availabilityStatus: OfferAvailabilityStatus;
  sourceUrl: string;
  sourceType: DiscoverySourceType;
  confidence: ConfidenceClassification;
  explicitOrInferred: "explicit" | "inferred";
}

export interface DiscoveredBrandColor {
  hex: string;
  role: "primary" | "secondary" | "accent" | "background" | "text";
  verification: "verified_css" | "ai_inferred";
  sourceUrl: string;
}

export interface DiscoveredSocialLink {
  platform: SocialPlatform | "pinterest" | "other";
  url: string;
  handle?: string;
  sourceUrl: string;
  /** Always false for discovered links; OAuth connection is managed separately */
  isAuthenticatedConnection: false;
}

export interface WebsiteExtractedIntelligence {
  businessInformation: {
    businessName?: DiscoveryField<string>;
    brandName?: DiscoveryField<string>;
    websiteUrl?: DiscoveryField<string>;
    businessDescription?: DiscoveryField<string>;
    industry?: DiscoveryField<string>;
    businessCategory?: DiscoveryField<string>;
    businessModel?: DiscoveryField<string>;
    missionStatement?: DiscoveryField<string>;
    visionStatement?: DiscoveryField<string>;
    businessValues?: DiscoveryField<string[]>;
    geographicMarkets?: DiscoveryField<string>;
    contactInformation?: DiscoveryField<string>;
    businessStage?: DiscoveryField<BusinessStage>;
  };
  founderInformation: {
    founderName?: DiscoveryField<string>;
    founderBiography?: DiscoveryField<string>;
    professionalExperience?: DiscoveryField<string>;
    areasOfExpertise?: DiscoveryField<string[]>;
    founderStory?: DiscoveryField<string>;
    publicAchievements?: DiscoveryField<string[]>;
    qualifications?: DiscoveryField<string[]>;
    uniqueExperiences?: DiscoveryField<string>;
    personalBrandPositioning?: DiscoveryField<string>;
    statedMotivations?: DiscoveryField<string>;
  };
  audienceIntelligence: {
    targetAudience?: DiscoveryField<string>;
    customerSegments?: DiscoveryField<string[]>;
    idealCustomerCharacteristics?: DiscoveryField<string>;
    customerProblems?: DiscoveryField<string[]>;
    customerDesires?: DiscoveryField<string[]>;
    commonObjections?: DiscoveryField<string[]>;
    customerGoals?: DiscoveryField<string[]>;
    intendedTransformations?: DiscoveryField<string>;
    audienceKnowledgeLevel?: DiscoveryField<string>;
    audienceInterests?: DiscoveryField<string[]>;
    purchaseMotivations?: DiscoveryField<string[]>;
  };
  productsAndServices: DiscoveredProductItem[];
  marketingIntelligence: {
    uniqueSellingPropositions?: DiscoveryField<string[]>;
    competitivePositioning?: DiscoveryField<string>;
    keyDifferentiators?: DiscoveryField<string[]>;
    marketingMessages?: DiscoveryField<string[]>;
    valuePropositions?: DiscoveryField<string[]>;
    brandPromises?: DiscoveryField<string[]>;
    callsToAction?: DiscoveryField<string[]>;
    contentThemes?: DiscoveryField<string[]>;
    educationalTopics?: DiscoveryField<string[]>;
    publicTestimonials?: DiscoveryField<string[]>;
    caseStudies?: DiscoveryField<string[]>;
    documentedResults?: DiscoveryField<string[]>;
    salesMessaging?: DiscoveryField<string[]>;
  };
  brandVoice: {
    writingTone?: DiscoveryField<string>;
    communicationStyle?: DiscoveryField<string>;
    formality?: DiscoveryField<string>;
    personality?: DiscoveryField<string>;
    vocabulary?: DiscoveryField<string[]>;
    commonPhrases?: DiscoveryField<string[]>;
    sentenceStructure?: DiscoveryField<string>;
    emotionalPositioning?: DiscoveryField<string>;
    educationalStyle?: DiscoveryField<string>;
    persuasiveStyle?: DiscoveryField<string>;
    messagingPatterns?: DiscoveryField<string[]>;
    preferredTerminology?: DiscoveryField<string[]>;
  };
  brandIdentity: {
    colors: DiscoveredBrandColor[];
    primaryFonts: string[];
    secondaryFonts: string[];
    logoUrls: string[];
    faviconUrl: string;
    socialSharingImageUrl: string;
    brandImageryUrls: string[];
    visualDesignCharacteristics?: DiscoveryField<string>;
  };
  socialPresence: DiscoveredSocialLink[];
  contentIntelligence: {
    contentPillars?: DiscoveryField<string[]>;
    educationalThemes?: DiscoveryField<string[]>;
    frequentlyDiscussedTopics?: DiscoveryField<string[]>;
    brandRelevantAngles?: DiscoveryField<string[]>;
    audienceQuestions?: DiscoveryField<string[]>;
    productContentOpportunities?: DiscoveryField<string[]>;
    storytellingOpportunities?: DiscoveryField<string[]>;
    relevantCallsToAction?: DiscoveryField<string[]>;
    authorityTopics?: DiscoveryField<string[]>;
    conversationStarters?: DiscoveryField<string[]>;
  };
}

export interface SocialExtractedIntelligence {
  platform: SocialPlatform;
  profileUrl: string;
  handle: string;
  retrievalMode: "threads_oauth_api" | "public_metadata" | "manual_sample" | "limited";
  accessLimitation?: string;
  postsAnalyzedCount: number;
  hasAuthorizedMetrics: boolean;
  profileBiography?: DiscoveryField<string>;
  publicProfileName?: DiscoveryField<string>;
  writingVoice?: DiscoveryField<string>;
  communicationStyle?: DiscoveryField<string>;
  personality?: DiscoveryField<string>;
  personalExperiences?: DiscoveryField<string>;
  areasOfExpertise?: DiscoveryField<string[]>;
  audiencePositioning?: DiscoveryField<string>;
  contentTopics?: DiscoveryField<string[]>;
  contentFormats?: DiscoveryField<string[]>;
  storytellingPatterns?: DiscoveryField<string[]>;
  recurringMessages?: DiscoveryField<string[]>;
  educationalThemes?: DiscoveryField<string[]>;
  contentFrameworks?: DiscoveryField<string[]>;
  callsToAction?: DiscoveryField<string[]>;
  productsMentioned?: DiscoveryField<string[]>;
  audienceInteractionPatterns?: DiscoveryField<string>;
  authorizedPerformancePatterns?: DiscoveryField<string>;
}

export interface SynthesisOverlapNote {
  fieldPath: string;
  label: string;
  kind: "overlap" | "complementary" | "conflict";
  websiteValue?: string;
  socialValue?: string;
  summary: string;
}

export interface PendingSuggestedUpdate {
  id: string;
  fieldPath: string;
  section:
    | "about"
    | "audience"
    | "products"
    | "brand_identity"
    | "voice_tone"
    | "goals_mission"
    | "social_profiles"
    | "content_intelligence";
  label: string;
  existingValue: string;
  suggestedValue: string;
  reason: "conflict_with_existing" | "ai_inferred_suggestion" | "voice_recommendation" | "source_conflict";
  sourceUrl: string;
  sourceType: DiscoverySourceType;
  sourceAttribution: "website" | "social" | "both";
  confidence: ConfidenceClassification;
  explicitOrInferred: "explicit" | "inferred";
  status: "pending" | "approved" | "rejected";
  createdAt: string;
}

export interface UnifiedDiscoveryIntelligence {
  schemaVersion: number;
  synthesizedAt: string;
  website?: WebsiteExtractedIntelligence | null;
  social?: SocialExtractedIntelligence | null;
  synthesisNotes: SynthesisOverlapNote[];
  discoveredFieldCount: number;
}

export type DiscoveryJobStatus =
  | "pending"
  | "discovering_pages"
  | "extracting_information"
  | "analyzing_business"
  | "saving_intelligence"
  | "ready_for_review"
  | "completed"
  | "partially_completed"
  | "failed"
  | "cancelled";

export interface DiscoveryJobStageRecord {
  stage: DiscoveryJobStatus;
  label: string;
  completedAt: string;
  detail?: string;
}

export interface DiscoveryJobRecord {
  id: string;
  userId: string;
  businessId: string;
  status: DiscoveryJobStatus;
  sourcesRequested: Array<"website" | "social">;
  websiteUrl: string;
  socialProfileUrl: string;
  socialPlatform: SocialPlatform | "";
  hasManualSocialSample: boolean;
  idempotencyKey: string;
  stagesCompleted: DiscoveryJobStageRecord[];
  pagesDiscovered: number;
  pagesAnalyzed: number;
  fieldsDiscovered: number;
  warnings: string[];
  websiteStatus?: "skipped" | "completed" | "partial" | "failed";
  socialStatus?: "skipped" | "completed" | "partial" | "limited" | "failed";
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  cancelledAt?: string;
}

export interface BusinessDiscoveryState {
  id: string;
  userId: string;
  businessId: string;
  schemaVersion: number;
  onboardingStatus: "not_started" | "in_progress" | "ready_for_review" | "completed" | "skipped";
  onboardingDismissedAt?: string | null;
  websiteSource: {
    url: string;
    normalizedUrl: string;
    title: string;
    faviconUrl: string;
    logoUrl: string;
    status: "not_configured" | "analyzing" | "completed" | "partial" | "failed";
    lastAnalyzedAt: string | null;
    pagesAnalyzed: number;
    fieldsDiscovered: number;
    warnings: string[];
  };
  socialSource: {
    url: string;
    normalizedUrl: string;
    platform: SocialPlatform | "";
    handle: string;
    retrievalMode: "none" | "threads_oauth_api" | "public_metadata" | "manual_sample" | "limited";
    status: "not_configured" | "analyzing" | "completed" | "partial" | "limited" | "failed";
    lastAnalyzedAt: string | null;
    postsAnalyzedCount: number;
    fieldsDiscovered: number;
    accessLimitation: string;
    warnings: string[];
  };
  activeJobId: string | null;
  lastJobId: string | null;
  lastSuccessfulAnalysisAt: string | null;
  /** Fields explicitly written or edited by the user (highest priority; never silently overwritten) */
  manualOverrideFields: string[];
  /** Fields approved by the user from discovery */
  approvedDiscoveryFields: string[];
  /** Fields auto-populated purely from discovery so user can explicitly clear discovery-derived values */
  discoveryDerivedFields: string[];
  /** Compact approved long-term discovery intelligence shared across apps */
  approvedIntelligence: {
    brandIdentity: WebsiteExtractedIntelligence["brandIdentity"] | null;
    socialPresence: DiscoveredSocialLink[];
    voiceRecommendations: WebsiteExtractedIntelligence["brandVoice"] | null;
    contentIntelligence: WebsiteExtractedIntelligence["contentIntelligence"] | null;
    marketingHighlights: {
      uniqueSellingPropositions: string[];
      keyDifferentiators: string[];
      valuePropositions: string[];
      callsToAction: string[];
    };
    socialVoiceHighlights: {
      platform: SocialPlatform | "";
      handle: string;
      storytellingPatterns: string[];
      contentThemes: string[];
      recurringMessages: string[];
      contentFrameworks: string[];
      authorizedPerformancePatterns: string;
    } | null;
  };
  /** Latest extracted discovery snapshot awaiting or after review */
  latestExtraction: UnifiedDiscoveryIntelligence | null;
  pendingUpdates: PendingSuggestedUpdate[];
  usageStats: {
    initialOnboardingUsed: boolean;
    monthlyPeriod: string;
    monthlyRescanCount: number;
  };
  createdAt: string;
  updatedAt: string;
}

export type DiscoveryAnalyticsEventName =
  | "website_onboarding_displayed"
  | "website_onboarding_skipped"
  | "website_submitted"
  | "social_profile_submitted"
  | "analysis_started"
  | "analysis_completed"
  | "analysis_partially_completed"
  | "analysis_failed"
  | "intelligence_reviewed"
  | "intelligence_approved"
  | "first_content_generated_after_analysis";

export function createEmptyDiscoveryState(
  userId: string,
  businessId: string = DEFAULT_BUSINESS_ID
): BusinessDiscoveryState {
  const now = new Date().toISOString();
  return {
    id: `${userId}__${businessId}`,
    userId,
    businessId,
    schemaVersion: BUSINESS_DISCOVERY_SCHEMA_VERSION,
    onboardingStatus: "not_started",
    onboardingDismissedAt: null,
    websiteSource: {
      url: "",
      normalizedUrl: "",
      title: "",
      faviconUrl: "",
      logoUrl: "",
      status: "not_configured",
      lastAnalyzedAt: null,
      pagesAnalyzed: 0,
      fieldsDiscovered: 0,
      warnings: []
    },
    socialSource: {
      url: "",
      normalizedUrl: "",
      platform: "",
      handle: "",
      retrievalMode: "none",
      status: "not_configured",
      lastAnalyzedAt: null,
      postsAnalyzedCount: 0,
      fieldsDiscovered: 0,
      accessLimitation: "",
      warnings: []
    },
    activeJobId: null,
    lastJobId: null,
    lastSuccessfulAnalysisAt: null,
    manualOverrideFields: [],
    approvedDiscoveryFields: [],
    discoveryDerivedFields: [],
    approvedIntelligence: {
      brandIdentity: null,
      socialPresence: [],
      voiceRecommendations: null,
      contentIntelligence: null,
      marketingHighlights: {
        uniqueSellingPropositions: [],
        keyDifferentiators: [],
        valuePropositions: [],
        callsToAction: []
      },
      socialVoiceHighlights: null
    },
    latestExtraction: null,
    pendingUpdates: [],
    usageStats: {
      initialOnboardingUsed: false,
      monthlyPeriod: now.slice(0, 7),
      monthlyRescanCount: 0
    },
    createdAt: now,
    updatedAt: now
  };
}

/**
 * Normalizes a user-supplied website URL (accepting domains with or without https://).
 * Rejects non-HTTP(S) schemes, credentials, and malformed hostnames.
 */
export function normalizeWebsiteUrl(rawInput: string): {
  valid: boolean;
  normalizedUrl?: string;
  hostname?: string;
  error?: string;
} {
  const trimmed = String(rawInput || "").trim();
  if (!trimmed) {
    return { valid: false, error: "Enter a website URL." };
  }
  if (trimmed.length > 500) {
    return { valid: false, error: "Website URL is too long." };
  }

  // Block explicit dangerous protocols before prepending https://
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
    return { valid: false, error: "Only public http:// and https:// website URLs are supported." };
  }

  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { valid: false, error: "Only public http:// and https:// website URLs are supported." };
    }
    if (parsed.username || parsed.password) {
      return { valid: false, error: "Website URLs cannot contain embedded credentials." };
    }
    const hostname = parsed.hostname.toLowerCase().replace(/\.$/, "");
    if (!hostname || !hostname.includes(".") || hostname.startsWith(".") || hostname.includes("..")) {
      return { valid: false, error: "Enter a valid public domain name (for example, yoursite.com)." };
    }
    if (
      hostname === "localhost" ||
      hostname.endsWith(".localhost") ||
      hostname.endsWith(".local") ||
      hostname.endsWith(".internal")
    ) {
      return { valid: false, error: "Local or private network addresses cannot be analyzed." };
    }

    parsed.hash = "";
    // Remove trailing slash only when path is root for clean canonical representation
    const normalized =
      parsed.pathname === "/" && !parsed.search
        ? `${parsed.protocol}//${hostname}${parsed.port ? `:${parsed.port}` : ""}`
        : `${parsed.protocol}//${hostname}${parsed.port ? `:${parsed.port}` : ""}${parsed.pathname}${parsed.search}`;

    return { valid: true, normalizedUrl: normalized, hostname };
  } catch {
    return { valid: false, error: "Enter a valid website URL (for example, https://yourbusiness.com)." };
  }
}

/**
 * Automatically detects the social platform from a submitted profile URL.
 */
export function detectSocialPlatformFromUrl(rawUrl: string): SocialPlatform | null {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, "");
    for (const spec of SUPPORTED_SOCIAL_PLATFORMS) {
      if (spec.domains.some((d) => host === d || host.endsWith(`.${d}`))) {
        return spec.id;
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Extracts a clean handle/slug from a social profile URL when possible.
 */
export function extractSocialHandle(rawUrl: string, platform: SocialPlatform): string {
  try {
    const candidate = /^https?:\/\//i.test(rawUrl.trim()) ? rawUrl.trim() : `https://${rawUrl.trim()}`;
    const parsed = new URL(candidate);
    const segments = parsed.pathname
      .split("/")
      .map((s) => s.trim())
      .filter(Boolean);
    if (segments.length === 0) return "";
    if (platform === "linkedin" && (segments[0] === "in" || segments[0] === "company") && segments[1]) {
      return segments[1];
    }
    return segments[0].replace(/^@/, "");
  } catch {
    return "";
  }
}

/**
 * Normalizes and validates a social profile URL and resolves its platform.
 */
export function normalizeSocialProfileUrl(
  rawUrl: string,
  explicitPlatform?: SocialPlatform | ""
): {
  valid: boolean;
  normalizedUrl?: string;
  platform?: SocialPlatform;
  handle?: string;
  error?: string;
} {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) {
    return { valid: false, error: "Enter a social profile URL." };
  }

  // Allow bare @handle if platform is explicitly chosen
  if (trimmed.startsWith("@") && explicitPlatform) {
    const cleanHandle = trimmed.replace(/^@+/, "").replace(/[^a-zA-Z0-9._-]/g, "");
    if (!cleanHandle) {
      return { valid: false, error: "Enter a valid social profile handle or URL." };
    }
    const baseMap: Record<SocialPlatform, string> = {
      threads: `https://www.threads.com/@${cleanHandle}`,
      instagram: `https://www.instagram.com/${cleanHandle}`,
      facebook: `https://www.facebook.com/${cleanHandle}`,
      linkedin: `https://www.linkedin.com/in/${cleanHandle}`,
      x: `https://x.com/${cleanHandle}`,
      youtube: `https://www.youtube.com/@${cleanHandle}`,
      tiktok: `https://www.tiktok.com/@${cleanHandle}`
    };
    return {
      valid: true,
      normalizedUrl: baseMap[explicitPlatform],
      platform: explicitPlatform,
      handle: cleanHandle
    };
  }

  const webNorm = normalizeWebsiteUrl(trimmed);
  if (!webNorm.valid || !webNorm.normalizedUrl) {
    return { valid: false, error: webNorm.error || "Enter a valid social profile URL." };
  }

  const detected = detectSocialPlatformFromUrl(webNorm.normalizedUrl);
  const platform = detected || (explicitPlatform || null);
  if (!platform) {
    return {
      valid: false,
      error: "Select a supported social platform (Threads, Instagram, Facebook, LinkedIn, X, YouTube, or TikTok) or enter a recognized profile URL."
    };
  }

  return {
    valid: true,
    normalizedUrl: webNorm.normalizedUrl,
    platform,
    handle: extractSocialHandle(webNorm.normalizedUrl, platform)
  };
}

function getNestedFieldValue(profile: BusinessProfileRecord, fieldPath: string): string {
  const [group, key] = fieldPath.split(".");
  if (group === "creatorProfile" && key in profile.creatorProfile) {
    return String((profile.creatorProfile as any)[key] || "").trim();
  }
  if (group === "businessProfile" && key in profile.businessProfile) {
    return String((profile.businessProfile as any)[key] || "").trim();
  }
  if (group === "targetAudience" && key in profile.targetAudience) {
    return String((profile.targetAudience as any)[key] || "").trim();
  }
  if (fieldPath === "creatorContext") {
    return String(profile.creatorContext || "").trim();
  }
  return "";
}

function setNestedFieldValue(profile: BusinessProfileRecord, fieldPath: string, value: string): void {
  const [group, key] = fieldPath.split(".");
  const clean = value.trim();
  if (group === "creatorProfile" && key in profile.creatorProfile) {
    (profile.creatorProfile as any)[key] = clean;
  } else if (group === "businessProfile" && key in profile.businessProfile) {
    (profile.businessProfile as any)[key] = clean;
  } else if (group === "targetAudience" && key in profile.targetAudience) {
    (profile.targetAudience as any)[key] = clean;
  } else if (fieldPath === "creatorContext") {
    profile.creatorContext = clean;
  }
}

export interface ProfileMergeResult {
  mergedProfile: BusinessProfileRecord;
  autoPopulatedFields: string[];
  pendingUpdates: PendingSuggestedUpdate[];
  synthesisNotes: SynthesisOverlapNote[];
}

function fieldValueToString(field?: DiscoveryField<any>): string {
  if (!field) return "";
  if (Array.isArray(field.value)) {
    return field.value.map((v) => String(v || "").trim()).filter(Boolean).join("; ");
  }
  return typeof field.value === "string" ? field.value.trim() : "";
}

function isConflictingValue(a: string, b: string): boolean {
  const normA = a.toLowerCase().replace(/[^a-z0-9\s]/g, "").replace(/\s+/g, " ").trim();
  const normB = b.toLowerCase().replace(/[^a-z0-9\s]/g, "").replace(/\s+/g, " ").trim();
  if (!normA || !normB) return false;
  if (normA === normB) return false;
  if (normA.includes(normB) || normB.includes(normA)) return false;
  return true;
}

/**
 * Intelligent 5-Tier Profile Merging Engine
 *
 * Priority Hierarchy:
 * 1. Explicit user instructions (never touched here)
 * 2. Manually entered user information (NEVER silently overwritten)
 * 3. Previously approved intelligence (NEVER silently overwritten)
 * 4. Newly extracted verified / strongly-supported website or social facts (auto-populate empty fields)
 * 5. AI-inferred suggestions & voice recommendations (queued as pending suggestions for user review)
 */
export function mergeDiscoveryIntoBusinessProfile(params: {
  existingProfile: BusinessProfileRecord | null | undefined;
  userId: string;
  businessId?: string;
  extraction: UnifiedDiscoveryIntelligence;
  manualOverrideFields?: string[];
  approvedDiscoveryFields?: string[];
  existingDiscoveryDerivedFields?: string[];
}): ProfileMergeResult {
  const businessId = params.businessId || DEFAULT_BUSINESS_ID;
  const base = params.existingProfile
    ? {
        ...params.existingProfile,
        creatorProfile: { ...params.existingProfile.creatorProfile },
        businessProfile: { ...params.existingProfile.businessProfile },
        targetAudience: { ...params.existingProfile.targetAudience },
        productsAndOffers: params.existingProfile.productsAndOffers.map((o) => ({ ...o }))
      }
    : createEmptyBusinessProfile(params.userId, businessId);

  const manualSet = new Set(params.manualOverrideFields || []);
  const approvedSet = new Set(params.approvedDiscoveryFields || []);
  const derivedSet = new Set(params.existingDiscoveryDerivedFields || []);

  const autoPopulatedFields: string[] = [];
  const pendingUpdates: PendingSuggestedUpdate[] = [];
  const synthesisNotes: SynthesisOverlapNote[] = [...(params.extraction.synthesisNotes || [])];
  const now = new Date().toISOString();

  const w = params.extraction.website;
  const s = params.extraction.social;

  interface CandidateMapping {
    fieldPath: string;
    section: PendingSuggestedUpdate["section"];
    label: string;
    websiteField?: DiscoveryField<any>;
    socialField?: DiscoveryField<any>;
    /** Website owns business facts; Social owns voice/personality/themes */
    primarySource: "website" | "social";
    /** Voice characteristics are recommendations until user approves them */
    alwaysRequireApproval?: boolean;
  }

  const mappings: CandidateMapping[] = [
    // Business facts (Website primary)
    {
      fieldPath: "businessProfile.businessName",
      section: "about",
      label: "Business Name",
      websiteField: w?.businessInformation.businessName || w?.businessInformation.brandName,
      primarySource: "website"
    },
    {
      fieldPath: "businessProfile.website",
      section: "about",
      label: "Website URL",
      websiteField: w?.businessInformation.websiteUrl,
      primarySource: "website"
    },
    {
      fieldPath: "businessProfile.industry",
      section: "about",
      label: "Industry",
      websiteField: w?.businessInformation.industry || w?.businessInformation.businessCategory,
      primarySource: "website"
    },
    {
      fieldPath: "businessProfile.businessDescription",
      section: "about",
      label: "Business Description",
      websiteField: w?.businessInformation.businessDescription,
      socialField: s?.profileBiography,
      primarySource: "website"
    },
    {
      fieldPath: "businessProfile.businessModel",
      section: "about",
      label: "Business Model",
      websiteField: w?.businessInformation.businessModel,
      primarySource: "website"
    },
    {
      fieldPath: "businessProfile.positioning",
      section: "about",
      label: "Positioning",
      websiteField: w?.marketingIntelligence.competitivePositioning || w?.founderInformation.personalBrandPositioning,
      socialField: s?.audiencePositioning,
      primarySource: "website"
    },
    {
      fieldPath: "businessProfile.competitiveAdvantages",
      section: "about",
      label: "Differentiators & Advantages",
      websiteField: w?.marketingIntelligence.keyDifferentiators || w?.marketingIntelligence.uniqueSellingPropositions,
      primarySource: "website"
    },
    {
      fieldPath: "businessProfile.mission",
      section: "goals_mission",
      label: "Mission Statement",
      websiteField: w?.businessInformation.missionStatement,
      primarySource: "website"
    },
    {
      fieldPath: "businessProfile.vision",
      section: "goals_mission",
      label: "Vision Statement",
      websiteField: w?.businessInformation.visionStatement,
      primarySource: "website"
    },
    // Creator / Founder info (Website + Social blend)
    {
      fieldPath: "creatorProfile.creatorName",
      section: "about",
      label: "Creator / Founder Name",
      websiteField: w?.founderInformation.founderName,
      socialField: s?.publicProfileName,
      primarySource: "website"
    },
    {
      fieldPath: "creatorProfile.professionalBackground",
      section: "about",
      label: "Professional Background",
      websiteField: w?.founderInformation.founderBiography || w?.founderInformation.founderStory,
      socialField: s?.profileBiography,
      primarySource: "website"
    },
    {
      fieldPath: "creatorProfile.expertise",
      section: "about",
      label: "Areas of Expertise",
      websiteField: w?.founderInformation.areasOfExpertise,
      socialField: s?.areasOfExpertise,
      primarySource: "website"
    },
    {
      fieldPath: "creatorProfile.experience",
      section: "about",
      label: "Professional & Personal Experience",
      websiteField: w?.founderInformation.professionalExperience || w?.founderInformation.uniqueExperiences,
      socialField: s?.personalExperiences,
      primarySource: "social"
    },
    // Voice & Tone (Social primary; ALWAYS recommendations until user approves!)
    {
      fieldPath: "creatorProfile.personality",
      section: "voice_tone",
      label: "Creator Personality",
      websiteField: w?.brandVoice.personality,
      socialField: s?.personality,
      primarySource: "social",
      alwaysRequireApproval: true
    },
    {
      fieldPath: "creatorProfile.writingVoice",
      section: "voice_tone",
      label: "Writing Voice & Tone",
      websiteField: w?.brandVoice.writingTone,
      socialField: s?.writingVoice,
      primarySource: "social",
      alwaysRequireApproval: true
    },
    {
      fieldPath: "creatorProfile.communicationPreferences",
      section: "voice_tone",
      label: "Communication Style",
      websiteField: w?.brandVoice.communicationStyle,
      socialField: s?.communicationStyle,
      primarySource: "social",
      alwaysRequireApproval: true
    },
    {
      fieldPath: "creatorProfile.defaultCta",
      section: "content_intelligence",
      label: "Suggested Call to Action",
      websiteField: w?.marketingIntelligence.callsToAction,
      socialField: s?.callsToAction,
      primarySource: "website",
      alwaysRequireApproval: true
    },
    // Audience Intelligence
    {
      fieldPath: "targetAudience.idealCustomers",
      section: "audience",
      label: "Target Audience",
      websiteField: w?.audienceIntelligence.targetAudience || w?.audienceIntelligence.idealCustomerCharacteristics,
      socialField: s?.audiencePositioning,
      primarySource: "website"
    },
    {
      fieldPath: "targetAudience.customerProblems",
      section: "audience",
      label: "Customer Problems",
      websiteField: w?.audienceIntelligence.customerProblems,
      primarySource: "website"
    },
    {
      fieldPath: "targetAudience.desiredOutcomes",
      section: "audience",
      label: "Desired Outcomes & Transformations",
      websiteField: w?.audienceIntelligence.intendedTransformations || w?.audienceIntelligence.customerDesires,
      primarySource: "website"
    },
    {
      fieldPath: "targetAudience.buyingMotivations",
      section: "audience",
      label: "Purchase Motivations",
      websiteField: w?.audienceIntelligence.purchaseMotivations,
      primarySource: "website"
    },
    {
      fieldPath: "targetAudience.commonObjections",
      section: "audience",
      label: "Common Objections",
      websiteField: w?.audienceIntelligence.commonObjections,
      primarySource: "website"
    }
  ];

  for (const mapping of mappings) {
    const webVal = fieldValueToString(mapping.websiteField);
    const socVal = fieldValueToString(mapping.socialField);

    // Track cross-source synthesis notes (overlap, complementary, conflict)
    if (webVal && socVal) {
      if (isConflictingValue(webVal, socVal)) {
        synthesisNotes.push({
          fieldPath: mapping.fieldPath,
          label: mapping.label,
          kind: "conflict",
          websiteValue: webVal,
          socialValue: socVal,
          summary: `Website and social sources describe ${mapping.label.toLowerCase()} differently; prioritizing ${mapping.primarySource} and flagging for review.`
        });
      } else {
        synthesisNotes.push({
          fieldPath: mapping.fieldPath,
          label: mapping.label,
          kind: "overlap",
          websiteValue: webVal,
          socialValue: socVal,
          summary: `Both website and social sources confirm ${mapping.label.toLowerCase()}.`
        });
      }
    } else if (webVal && !socVal && s) {
      synthesisNotes.push({
        fieldPath: mapping.fieldPath,
        label: mapping.label,
        kind: "complementary",
        websiteValue: webVal,
        summary: `Website contributed ${mapping.label.toLowerCase()}.`
      });
    } else if (socVal && !webVal && w) {
      synthesisNotes.push({
        fieldPath: mapping.fieldPath,
        label: mapping.label,
        kind: "complementary",
        socialValue: socVal,
        summary: `Social profile contributed ${mapping.label.toLowerCase()}.`
      });
    }

    const chosenField =
      mapping.primarySource === "social"
        ? (socVal ? mapping.socialField : mapping.websiteField)
        : (webVal ? mapping.websiteField : mapping.socialField);
    const chosenVal = fieldValueToString(chosenField);
    if (!chosenField || !chosenVal || chosenField.confidence === "unknown") {
      continue;
    }

    const sourceAttribution: "website" | "social" | "both" =
      webVal && socVal ? "both" : webVal ? "website" : "social";

    const existingVal = getNestedFieldValue(base, mapping.fieldPath);
    const isProtected =
      manualSet.has(mapping.fieldPath) ||
      approvedSet.has(mapping.fieldPath) ||
      (Boolean(existingVal) && !derivedSet.has(mapping.fieldPath));

    const isVerifiedOrStrong =
      (chosenField.confidence === "verified_from_source" || chosenField.confidence === "strongly_supported") &&
      chosenField.explicitOrInferred === "explicit";

    if (isProtected) {
      // Never silently overwrite manually entered or previously approved info
      if (isConflictingValue(existingVal, chosenVal)) {
        pendingUpdates.push({
          id: `upd_${mapping.fieldPath.replace(/\./g, "_")}`,
          fieldPath: mapping.fieldPath,
          section: mapping.section,
          label: mapping.label,
          existingValue: existingVal,
          suggestedValue: chosenVal,
          reason: "conflict_with_existing",
          sourceUrl: chosenField.sourceUrl,
          sourceType: chosenField.sourceType,
          sourceAttribution,
          confidence: chosenField.confidence,
          explicitOrInferred: chosenField.explicitOrInferred,
          status: "pending",
          createdAt: now
        });
      }
      continue;
    }

    // Voice characteristics are always recommendations until the user approves them
    if (mapping.alwaysRequireApproval) {
      pendingUpdates.push({
        id: `upd_${mapping.fieldPath.replace(/\./g, "_")}`,
        fieldPath: mapping.fieldPath,
        section: mapping.section,
        label: mapping.label,
        existingValue: existingVal,
        suggestedValue: chosenVal,
        reason: "voice_recommendation",
        sourceUrl: chosenField.sourceUrl,
        sourceType: chosenField.sourceType,
        sourceAttribution,
        confidence: chosenField.confidence,
        explicitOrInferred: chosenField.explicitOrInferred,
        status: "pending",
        createdAt: now
      });
      continue;
    }

    // Empty or previously discovery-derived field:
    // Auto-populate ONLY verified/strongly-supported explicit facts; queue AI-inferred as suggestions.
    if (isVerifiedOrStrong) {
      // Validate website URL safety before setting
      if (mapping.fieldPath === "businessProfile.website" && !isSafeHttpUrl(chosenVal)) {
        continue;
      }
      setNestedFieldValue(base, mapping.fieldPath, chosenVal);
      autoPopulatedFields.push(mapping.fieldPath);
      chosenField.reviewStatus = "auto_applied";
    } else {
      pendingUpdates.push({
        id: `upd_${mapping.fieldPath.replace(/\./g, "_")}`,
        fieldPath: mapping.fieldPath,
        section: mapping.section,
        label: mapping.label,
        existingValue: existingVal,
        suggestedValue: chosenVal,
        reason: "ai_inferred_suggestion",
        sourceUrl: chosenField.sourceUrl,
        sourceType: chosenField.sourceType,
        sourceAttribution,
        confidence: chosenField.confidence,
        explicitOrInferred: "inferred",
        status: "pending",
        createdAt: now
      });
    }
  }

  // Merge verified/explicit available website products into productsAndOffers ONLY when not already present
  if (w && Array.isArray(w.productsAndServices) && w.productsAndServices.length > 0) {
    const existingOfferNames = new Set(
      base.productsAndOffers.map((o) => o.name.trim().toLowerCase())
    );
    for (const prod of w.productsAndServices) {
      const cleanName = String(prod.name || "").trim();
      if (!cleanName || existingOfferNames.has(cleanName.toLowerCase())) continue;
      if (base.productsAndOffers.length >= 25) break;

      const isExplicitSupported =
        (prod.confidence === "verified_from_source" || prod.confidence === "strongly_supported") &&
        prod.explicitOrInferred === "explicit";

      if (isExplicitSupported) {
        const safeUrl = isSafeHttpUrl(prod.purchaseUrl || prod.productUrl || "")
          ? (prod.purchaseUrl || prod.productUrl || "")
          : "";
        const offerItem: BusinessOfferItem = {
          id: prod.id || `disc_offer_${base.productsAndOffers.length + 1}`,
          name: cleanName.slice(0, 160),
          description: String(prod.description || "").slice(0, 1200),
          targetCustomer: base.targetAudience.idealCustomers.slice(0, 400),
          problemsSolved: base.targetAudience.customerProblems.slice(0, 800),
          benefits: String(prod.benefits || prod.customerOutcomes || "").slice(0, 800),
          pricing: String(prod.pricing || "").slice(0, 120),
          billingFrequency: prod.billingFrequency || "one_time",
          salesUrl: safeUrl.slice(0, 300),
          availabilityStatus: prod.availabilityStatus || "available",
          affiliateEligible: false,
          affiliateTerms: ""
        };
        base.productsAndOffers.push(offerItem);
        existingOfferNames.add(cleanName.toLowerCase());
        autoPopulatedFields.push(`productsAndOffers.${offerItem.id}`);
      } else {
        pendingUpdates.push({
          id: `upd_product_${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 32)}`,
          fieldPath: `productsAndOffers.${prod.id || "suggested"}`,
          section: "products",
          label: `Suggested Offer: ${cleanName}`,
          existingValue: "",
          suggestedValue: [cleanName, prod.pricing ? `(${prod.pricing})` : "", prod.description].filter(Boolean).join(" — "),
          reason: "ai_inferred_suggestion",
          sourceUrl: prod.sourceUrl,
          sourceType: prod.sourceType,
          sourceAttribution: "website",
          confidence: prod.confidence,
          explicitOrInferred: prod.explicitOrInferred,
          status: "pending",
          createdAt: now
        });
      }
    }
  }

  base.updatedAt = now;
  return {
    mergedProfile: base,
    autoPopulatedFields,
    pendingUpdates,
    synthesisNotes
  };
}
