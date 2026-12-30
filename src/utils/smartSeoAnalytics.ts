/**
 * Smart SEO V1 — Privacy-Safe Analytics Helper
 *
 * Emits strictly allowlisted, non-PII Smart SEO events through the existing
 * ThreadsWorks analytics pipeline (`trackEvent`). Never transmits post text,
 * creator context, private keywords, or personal identifiers.
 */

import { trackEvent } from "./analytics";
import type { DiscoverabilityMode, SearchIntentCategory, SeoIntensity } from "../../shared/smartSeoTypes";

export type SmartSeoEventName =
  | "smart_seo_generation"
  | "seo_mode_selected"
  | "seo_insights_opened"
  | "seo_improvement_requested"
  | "seo_improvement_applied"
  | "seo_improvement_rejected"
  | "seo_topic_accepted"
  | "seo_topic_dismissed"
  | "seo_content_saved"
  | "seo_content_scheduled"
  | "seo_fallback_used";

export interface SmartSeoEventPayload {
  mode?: DiscoverabilityMode;
  intensity?: SeoIntensity;
  search_intent?: SearchIntentCategory;
  workflow?: string;
  batch_size?: number;
  latency_ms?: number;
  data_source?: "ai_inferred" | "historical_account" | "verified_analytics";
}

const ALLOWED_KEYS = new Set([
  "mode",
  "intensity",
  "search_intent",
  "workflow",
  "batch_size",
  "latency_ms",
  "data_source",
]);

export function trackSmartSeoEvent(
  eventName: SmartSeoEventName,
  payload: SmartSeoEventPayload = {}
): Record<string, string | number> {
  const sanitized: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(payload)) {
    if (!ALLOWED_KEYS.has(key) || value === undefined || value === null) continue;
    if (typeof value === "number" && Number.isFinite(value)) {
      sanitized[key] = Math.max(0, Math.round(value));
    } else if (typeof value === "string") {
      sanitized[key] = value.trim().slice(0, 48);
    }
  }

  try {
    trackEvent(eventName as any, sanitized);
  } catch {
    // Non-blocking analytics
  }
  return sanitized;
}
