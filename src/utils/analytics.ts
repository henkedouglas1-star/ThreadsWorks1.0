/**
 * Centralized Acquisition Analytics — GA4 (G-BJBBTCN5G8) + GTM (GTM-M4X2XPBS)
 *
 * Safeguards:
 * - Single-initialization guard prevents duplicate GTM or GA4 gtag.js loading.
 * - GA4 config sets send_page_view: false so SPA route changes never double-fire.
 * - Strict parameter allowlist ensures zero PII, private drafts, prompts, or OAuth tokens are ever transmitted.
 * - Event deduplication prevents duplicate interactive events within a short window and
 *   permanently deduplicates verified purchase events by authoritative transaction_id.
 * - Respects browser Do Not Track (DNT) and opt-out flags.
 */

export const PRODUCTION_MEASUREMENT_ID = "G-BJBBTCN5G8";
export const GTM_CONTAINER_ID = "GTM-M4X2XPBS";

const ATTRIBUTION_STORAGE_KEY = "tw_acquisition_attribution_v1";
const PURCHASE_DEDUPE_STORAGE_KEY = "tw_verified_purchases_v1";
const RECENT_EVENT_WINDOW_MS = 4000;

let isInitialized = false;
const recentEvents = new Map<string, number>();

export type AnalyticsEventName =
  | "campaign_link_click"
  | "article_click"
  | "page_view"
  | "tool_opened"
  | "generation_started"
  | "generate_content"
  | "generation_failed"
  | "content_copied"
  | "sign_up_started"
  | "sign_up"
  | "login"
  | "first_draft_saved"
  | "threads_connected"
  | "schedule_post"
  | "publish_post"
  | "pricing_viewed"
  | "view_item_list"
  | "begin_checkout"
  | "add_payment_info"
  | "purchase"
  | "trial_started"
  | "trial_converted"
  | "trial_cancelled"
  | "generate_product"
  | "download_product"
  | "upgrade_viewed"
  | "upgrade_modal_opened"
  | "upgrade_modal_dismissed"
  | "upgrade_cta_clicked"
  | "plan_selected"
  | "usage_limit_reached"
  | "checkout_started"
  | "checkout_cancelled"
  | "checkout_completed"
  | "subscription_activated"
  | "subscription_cancelled"
  | "bundle_upgrade_selected"
  | "premium_feature_attempted";

export interface AnalyticsEventParams {
  page_path?: string;
  page_title?: string;
  tool_id?: string;
  mode?: string;
  method?: string;
  plan_id?: string;
  transaction_id?: string;
  value?: number;
  currency?: string;
  item_count?: number;
  error_category?: string;
  ai_source?: string;
  application_id?: string;
  feature_id?: string;
  entry_point?: string;
  current_plan?: string;
  selected_plan?: string;
  usage_percentage?: number;
  device_category?: "mobile" | "tablet" | "desktop";
  landing_page?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  utm_term?: string;
  verified_by_server?: boolean;
  [key: string]: any;
}

export interface AcquisitionAttribution {
  ai_source?: string;
  landing_page?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  utm_term?: string;
}

export function getMeasurementId(): string {
  const envId = (import.meta as any).env?.VITE_GA_TRACKING_ID;
  if (
    typeof envId === "string" &&
    /^G-[A-Z0-9]{8,12}$/.test(envId.trim()) &&
    envId.trim() !== "G-XXXXXXXXXX"
  ) {
    return envId.trim();
  }
  return PRODUCTION_MEASUREMENT_ID;
}

export function getGtmContainerId(): string {
  const envId = (import.meta as any).env?.VITE_GTM_CONTAINER_ID;
  if (typeof envId === "string" && /^GTM-[A-Z0-9]{6,12}$/.test(envId.trim())) {
    return envId.trim();
  }
  return GTM_CONTAINER_ID;
}

export function hasAnalyticsConsent(): boolean {
  if (typeof window === "undefined") return false;
  if ((window as any).__TW_ANALYTICS_OPT_OUT__ === true) return false;
  const dnt =
    (navigator as any)?.doNotTrack ||
    (window as any)?.doNotTrack ||
    (navigator as any)?.msDoNotTrack;
  if (dnt === "1" || dnt === "yes") return false;
  return true;
}

export function shouldInitializeAnalytics(): boolean {
  if (typeof window === "undefined") return false;
  if (!hasAnalyticsConsent()) return false;
  const hostname = window.location.hostname;
  return Boolean(
    ((import.meta as any).env?.PROD || (window as any).__TW_ANALYTICS_TEST_ALLOW__ === true) &&
      (hostname === "threadsworks.com" || hostname === "www.threadsworks.com")
  );
}

function sanitizeToken(value: unknown, maxLen = 64): string | undefined {
  if (typeof value !== "string") return undefined;
  const cleaned = value.trim().replace(/[^a-zA-Z0-9._:/ -]/g, "").slice(0, maxLen);
  return cleaned || undefined;
}

// Only fixed labels enter analytics. Do not store referrer URLs or conversation IDs.
const aiHosts = new Map([
  ["chatgpt.com", "chatgpt"], ["chat.openai.com", "chatgpt"],
  ["gemini.google.com", "gemini"], ["perplexity.ai", "perplexity"],
  ["claude.ai", "claude"], ["copilot.microsoft.com", "copilot"]
]);

function aiLabel(source: unknown): string | undefined {
  if (typeof source !== "string") return;
  const key = source.toLowerCase().replace(/^www[.]/, "");
  return aiHosts.get(key) || [...aiHosts.values()].find(label => key === label);
}

export function identifyAiSource(source: string | null, referrer: string): string | undefined {
  if (source) return aiLabel(source);
  try {
    const url = new URL(referrer);
    if (url.protocol === "https:") return aiHosts.get(url.hostname.replace(/^www[.]/, ""));
  } catch {
    // A missing referrer is normal for privacy-preserving clients.
  }
  return undefined;
}

export function captureAttributionFromUrl(): AcquisitionAttribution {
  if (!hasAnalyticsConsent()) return {};
  try {
    const existingRaw = sessionStorage.getItem(ATTRIBUTION_STORAGE_KEY);
    const existing: AcquisitionAttribution = existingRaw ? JSON.parse(existingRaw) : {};
    const search = new URLSearchParams(window.location.search);
    const next: AcquisitionAttribution = {
      // Keep the first landing source across internal navigation and checkout returns.
      ai_source: existing.landing_page ? aiLabel(existing.ai_source)
        : identifyAiSource(search.get("utm_source"), typeof document === "undefined" ? "" : document.referrer),
      landing_page:
        existing.landing_page ||
        (window.location.pathname && /^\/[a-z0-9/_-]*$/i.test(window.location.pathname)
          ? window.location.pathname
          : "/"),
      utm_source: sanitizeToken(search.get("utm_source")) || existing.utm_source,
      utm_medium: sanitizeToken(search.get("utm_medium")) || existing.utm_medium,
      utm_campaign: sanitizeToken(search.get("utm_campaign")) || existing.utm_campaign,
      utm_content: sanitizeToken(search.get("utm_content")) || existing.utm_content,
      utm_term: sanitizeToken(search.get("utm_term")) || existing.utm_term
    };
    sessionStorage.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify(next));
    return next;
  } catch {
    return {};
  }
}

/**
 * Strictly allowlists safe, non-PII, non-content parameters.
 * Never transmits user emails, names, generated text, prompts, or OAuth tokens.
 */
export function sanitizeAnalyticsParams(params: Record<string, any> = {}): Record<string, any> {
  const safe: Record<string, any> = {};
  const aiSource = aiLabel(params.ai_source);
  if (aiSource) safe.ai_source = aiSource;

  if (typeof params.page_path === "string" && /^\/[a-z0-9/_-]*$/i.test(params.page_path)) {
    safe.page_path = params.page_path.slice(0, 120);
  }
  if (typeof params.page_title === "string") {
    const title = sanitizeToken(params.page_title, 100);
    if (title) safe.page_title = title;
  }
  if (typeof params.tool_id === "string" && /^[a-z0-9_-]{2,64}$/i.test(params.tool_id)) {
    safe.tool_id = params.tool_id;
  }
  if (typeof params.mode === "string" && /^[a-z0-9_-]{2,40}$/i.test(params.mode)) {
    safe.mode = params.mode;
  }
  if (typeof params.plan_id === "string" && /^[a-z0-9_-]{2,48}$/i.test(params.plan_id)) {
    safe.plan_id = params.plan_id;
  }
  if (["google", "password", "email", "guest_handoff"].includes(params.method)) {
    safe.method = params.method;
  }
  if (typeof params.error_category === "string" && /^[a-z0-9_-]{2,48}$/i.test(params.error_category)) {
    safe.error_category = params.error_category;
  }
  if (typeof params.item_count === "number" && Number.isFinite(params.item_count) && params.item_count >= 0 && params.item_count <= 100) {
    safe.item_count = Math.round(params.item_count);
  }
  if (typeof params.value === "number" && Number.isFinite(params.value) && params.value > 0 && params.value <= 100000) {
    safe.value = Number(params.value.toFixed(2));
  }
  if (typeof params.currency === "string" && /^[A-Z]{3}$/.test(params.currency)) {
    safe.currency = params.currency;
  }
  if (typeof params.transaction_id === "string" && /^(cs_|pi_|in_|sub_)[a-zA-Z0-9_]{8,}$/.test(params.transaction_id)) {
    safe.transaction_id = params.transaction_id;
  }
  for (const idKey of ["application_id", "feature_id", "entry_point", "current_plan", "selected_plan"] as const) {
    if (typeof params[idKey] === "string" && /^[a-z0-9_-]{2,64}$/i.test(params[idKey].trim())) {
      safe[idKey] = params[idKey].trim();
    }
  }
  if (
    typeof params.usage_percentage === "number" &&
    Number.isFinite(params.usage_percentage) &&
    params.usage_percentage >= 0 &&
    params.usage_percentage <= 100
  ) {
    safe.usage_percentage = Math.round(params.usage_percentage);
  }
  if (["mobile", "tablet", "desktop"].includes(params.device_category)) {
    safe.device_category = params.device_category;
  }

  for (const attrKey of ["landing_page", "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const) {
    const val = sanitizeToken(params[attrKey], 80);
    if (val) safe[attrKey] = val;
  }

  return safe;
}

export function detectDeviceCategory(): "mobile" | "tablet" | "desktop" {
  if (typeof window === "undefined") return "desktop";
  const w = window.innerWidth || 1280;
  if (w < 640) return "mobile";
  if (w < 1024) return "tablet";
  return "desktop";
}

export function isDuplicateEvent(
  eventName: AnalyticsEventName,
  cleanParams: Record<string, any>,
  nowMs: number = Date.now()
): boolean {
  const key = [
    eventName,
    cleanParams.page_path || "",
    cleanParams.tool_id || "",
    cleanParams.mode || "",
    cleanParams.plan_id || "",
    cleanParams.application_id || "",
    cleanParams.feature_id || "",
    cleanParams.selected_plan || "",
    cleanParams.entry_point || "",
    cleanParams.transaction_id || ""
  ].join("|");
  const prev = recentEvents.get(key);
  if (prev !== undefined && nowMs - prev < RECENT_EVENT_WINDOW_MS) {
    return true;
  }
  recentEvents.set(key, nowMs);
  if (recentEvents.size > 200) {
    for (const [k, ts] of recentEvents.entries()) {
      if (nowMs - ts > RECENT_EVENT_WINDOW_MS * 3) recentEvents.delete(k);
    }
  }
  return false;
}

export function resetAnalyticsDedupeForTests(): void {
  recentEvents.clear();
  isInitialized = false;
}

export function initGoogleAnalytics(): void {
  if (isInitialized || typeof window === "undefined") return;
  captureAttributionFromUrl();
  if (!shouldInitializeAnalytics()) return;

  const measurementId = getMeasurementId();
  const gtmId = getGtmContainerId();
  if (!measurementId) return;

  try {
    (window as any).dataLayer = (window as any).dataLayer || [];

    // 1. Load GTM once if not already present (GTM-M4X2XPBS)
    if (gtmId && !document.querySelector(`script[src*="gtm.js?id=${gtmId}"]`)) {
      (window as any).dataLayer.push({
        "gtm.start": Date.now(),
        event: "gtm.js"
      });
      const gtmScript = document.createElement("script");
      gtmScript.async = true;
      gtmScript.src = `https://www.googletagmanager.com/gtm.js?id=${gtmId}`;
      gtmScript.onerror = () => {
        console.warn("GTM script failed to load (blocked by privacy settings or ad blocker).");
      };
      document.head.appendChild(gtmScript);
    }

    // 2. Load GA4 gtag.js once if not already present (G-BJBBTCN5G8) with send_page_view: false to prevent duplicates
    if (!document.querySelector(`script[src*="gtag/js?id=${measurementId}"]`)) {
      const gaScript = document.createElement("script");
      gaScript.async = true;
      gaScript.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`;
      gaScript.onerror = () => {
        console.warn("GA4 script failed to load (blocked by privacy settings or ad blocker).");
      };
      document.head.appendChild(gaScript);
    }

    if (typeof (window as any).gtag !== "function") {
      (window as any).gtag = function gtag(...args: any[]) {
        (window as any).dataLayer.push(args);
      };
    }

    const gtag = (window as any).gtag;
    gtag("js", new Date());
    gtag("config", measurementId, {
      page_path: window.location.pathname,
      send_page_view: false,
      page_location: window.location.origin + window.location.pathname
    });

    isInitialized = true;
  } catch (err) {
    console.warn("Failed to initialize Google Analytics / GTM:", err);
  }
}

export function trackEvent(eventName: AnalyticsEventName, params: AnalyticsEventParams = {}): boolean {
  try {
    // Purchase events MUST go through trackVerifiedPurchase with authoritative server verification.
    if (eventName === "purchase" && params.verified_by_server !== true) {
      return false;
    }

    const attribution = captureAttributionFromUrl();
    const cleanParams = sanitizeAnalyticsParams({ ...attribution, ...params });

    if (eventName === "purchase" && !cleanParams.transaction_id) {
      return false;
    }

    if (isDuplicateEvent(eventName, cleanParams)) {
      return false;
    }

    if (!shouldInitializeAnalytics()) return false;

    let gtag = (window as any).gtag;
    if (typeof gtag !== "function") {
      initGoogleAnalytics();
      gtag = (window as any).gtag;
      if (typeof gtag !== "function") return false;
    }

    if (eventName === "page_view") {
      cleanParams.page_location = window.location.origin + (cleanParams.page_path || window.location.pathname);
    }

    gtag("event", eventName, cleanParams);
    return true;
  } catch (err) {
    console.warn(`Analytics event tracking failed (${eventName}):`, err);
    return false;
  }
}

/**
 * Emits a verified GA4 `purchase` event ONLY after authoritative server-side confirmation
 * (e.g. verified Stripe checkout session / active subscription status), permanently deduplicated
 * by transaction_id so page refreshes can never double-count revenue.
 */
export function trackVerifiedPurchase(input: {
  transactionId: string;
  value: number;
  currency?: string;
  planId?: string;
}): boolean {
  if (typeof window === "undefined") return false;
  const txId = String(input.transactionId || "").trim();
  if (!/^(cs_|pi_|in_|sub_)[a-zA-Z0-9_]{8,}$/.test(txId)) return false;

  try {
    const raw = localStorage.getItem(PURCHASE_DEDUPE_STORAGE_KEY);
    const seen: string[] = raw ? JSON.parse(raw) : [];
    if (seen.includes(txId)) return false;

    const sent = trackEvent("purchase", {
      transaction_id: txId,
      value: input.value,
      currency: input.currency || "USD",
      plan_id: input.planId || "threadsworks-pro",
      verified_by_server: true
    });

    if (sent) {
      seen.push(txId);
      localStorage.setItem(PURCHASE_DEDUPE_STORAGE_KEY, JSON.stringify(seen.slice(-50)));
    }
    return sent;
  } catch {
    return false;
  }
}

export function trackSignUp(
  method: "google" | "password" | "email" | "guest_handoff",
  extra: Omit<AnalyticsEventParams, "method"> = {}
): boolean {
  return trackEvent("sign_up", {
    ...extra,
    method,
    device_category: extra.device_category || detectDeviceCategory()
  });
}

export function trackBeginCheckout(input: {
  planId: string;
  value?: number;
  currency?: string;
  applicationId?: string;
  entryPoint?: string;
}): boolean {
  return trackEvent("begin_checkout", {
    plan_id: input.planId,
    selected_plan: input.planId,
    value: input.value,
    currency: input.currency || "USD",
    application_id: input.applicationId,
    entry_point: input.entryPoint,
    device_category: detectDeviceCategory()
  });
}

export function trackAddPaymentInfo(input: {
  planId: string;
  value?: number;
  currency?: string;
  applicationId?: string;
  entryPoint?: string;
}): boolean {
  return trackEvent("add_payment_info", {
    plan_id: input.planId,
    selected_plan: input.planId,
    value: input.value,
    currency: input.currency || "USD",
    application_id: input.applicationId,
    entry_point: input.entryPoint,
    device_category: detectDeviceCategory()
  });
}

export function trackTrialEvent(
  eventName: "trial_started" | "trial_converted" | "trial_cancelled",
  input: {
    planId?: string;
    transactionId?: string;
    applicationId?: string;
    entryPoint?: string;
  } = {}
): boolean {
  return trackEvent(eventName, {
    plan_id: input.planId || "threadsworks-pro",
    selected_plan: input.planId || "threadsworks-pro",
    transaction_id: input.transactionId,
    application_id: input.applicationId,
    entry_point: input.entryPoint,
    device_category: detectDeviceCategory()
  });
}
