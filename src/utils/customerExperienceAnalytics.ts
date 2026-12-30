/**
 * Customer Experience Engine V1 — Privacy-Safe Analytics Tracker
 *
 * Strictly allowlists non-PII event properties. Never sends raw chat messages,
 * support ticket descriptions, tokens, or personal identifiers.
 */

import { trackEvent } from "./analytics";

export type CxEventName =
  | "assistant_opened"
  | "assistant_message_submitted"
  | "assistant_demo_generated"
  | "assistant_signup_started"
  | "assistant_signup_completed"
  | "assistant_tool_opened"
  | "assistant_upgrade_viewed"
  | "assistant_support_started"
  | "assistant_issue_resolved"
  | "assistant_escalation_requested"
  | "support_ticket_created"
  | "support_ticket_resolved"
  | "support_ticket_reopened"
  | "support_feedback_submitted"
  | "share_modal_opened"
  | "share_link_created"
  | "share_link_visited"
  | "share_link_revoked"
  | "share_referral_signup"
  | "share_referral_activation"
  | "share_referral_conversion"
  | "ai_referral_visit"
  | "ai_referral_conversion";

const ALLOWED_CX_KEYS = new Set([
  "intent",
  "category",
  "resource_type",
  "visibility",
  "platform",
  "verification",
  "route",
  "format",
  "authenticated",
  "rating",
]);

export function trackCxEvent(
  eventName: CxEventName,
  payload: Record<string, string | number | boolean | undefined> = {}
): Record<string, string | number | boolean> {
  const clean: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(payload)) {
    if (!ALLOWED_CX_KEYS.has(k) || v === undefined || v === null) continue;
    if (typeof v === "boolean") clean[k] = v;
    else if (typeof v === "number" && Number.isFinite(v)) clean[k] = Math.round(v);
    else if (typeof v === "string") clean[k] = v.trim().slice(0, 60);
  }
  try {
    trackEvent(eventName as any, clean);
  } catch {
    // Non-blocking
  }
  return clean;
}
