import { ecosystemFetch } from "./ecosystemClient";
import { withDiscoveryRequestDeadline } from "./discoveryRequestRecovery";
import type {
  BusinessDiscoveryState,
  DiscoveredProductItem,
  DiscoveryAnalyticsEventName,
  DiscoveryJobRecord,
  SocialPlatform
} from "../types/businessDiscovery";
import type { BusinessProfileRecord } from "../types/businessProfile";

export interface DiscoveryThreadsConnectionInfo {
  connected: boolean;
  threadsUserId: string;
  threadsUsername: string;
  profileUrl: string;
  hasInsightsPermission: boolean;
}

export interface DiscoveryAllowanceInfo {
  allowed: boolean;
  reason?: string;
  isInitialOnboarding: boolean;
  monthlyRescansUsed: number;
  monthlyRescanLimit: number;
}

export interface BusinessDiscoveryStateResponse {
  state: BusinessDiscoveryState;
  activeJob: DiscoveryJobRecord | null;
  latestJob: DiscoveryJobRecord | null;
  threadsConnection: DiscoveryThreadsConnectionInfo;
  allowance: DiscoveryAllowanceInfo;
  hasExistingProfileData: boolean;
  shouldPromptOnboarding: boolean;
}

export async function fetchBusinessDiscoveryState(
  businessId?: string,
  signal?: AbortSignal
): Promise<BusinessDiscoveryStateResponse> {
  const q = businessId ? `?businessId=${encodeURIComponent(businessId)}` : "";
  return withDiscoveryRequestDeadline(s => ecosystemFetch<BusinessDiscoveryStateResponse>(`/api/business-discovery/state${q}`, { signal: s }), 10_000, signal);
}

export interface StartDiscoveryJobPayload {
  businessId?: string;
  websiteUrl?: string;
  socialProfileUrl?: string;
  socialPlatform?: SocialPlatform | "";
  useConnectedThreads?: boolean;
  manualSocialBio?: string;
  manualSocialPosts?: string[];
  forceRescan?: boolean;
}

export async function startDiscoveryJobApi(
  payload: StartDiscoveryJobPayload,
  signal?: AbortSignal
): Promise<{
  job: DiscoveryJobRecord;
  deduplicated: boolean;
  state: BusinessDiscoveryState;
}> {
  return withDiscoveryRequestDeadline(s => ecosystemFetch("/api/business-discovery/jobs", {
    method: "POST",
    body: payload,
    signal: s
  }), 90_000, signal);
}

export async function pollDiscoveryJobApi(
  jobId: string,
  signal?: AbortSignal
): Promise<{
  job: DiscoveryJobRecord;
  state: BusinessDiscoveryState | null;
}> {
  return withDiscoveryRequestDeadline(s => ecosystemFetch(`/api/business-discovery/jobs/${encodeURIComponent(jobId)}`, { signal: s }), 10_000, signal);
}

export async function cancelDiscoveryJobApi(
  jobId: string
): Promise<{ job: DiscoveryJobRecord }> {
  return ecosystemFetch(`/api/business-discovery/jobs/${encodeURIComponent(jobId)}/cancel`, {
    method: "POST"
  });
}

export async function skipDiscoveryOnboardingApi(
  businessId?: string
): Promise<{ state: BusinessDiscoveryState }> {
  return ecosystemFetch("/api/business-discovery/onboarding/skip", {
    method: "POST",
    body: businessId ? { businessId } : {}
  });
}

export interface SubmitDiscoveryReviewPayload {
  businessId?: string;
  fieldUpdates?: Record<string, string>;
  pendingDecisions?: Record<string, "approved" | "rejected">;
  editedFieldPaths?: string[];
  approvedProducts?: DiscoveredProductItem[];
  approveVoiceAndContent?: boolean;
}

export async function submitDiscoveryReviewApi(
  payload: SubmitDiscoveryReviewPayload
): Promise<{
  state: BusinessDiscoveryState;
  profile: BusinessProfileRecord;
}> {
  return ecosystemFetch("/api/business-discovery/review", {
    method: "POST",
    body: payload
  });
}

export async function clearDiscoveryDerivedApi(
  businessId?: string
): Promise<{
  state: BusinessDiscoveryState;
  profile: BusinessProfileRecord;
  clearedFields: string[];
}> {
  return ecosystemFetch("/api/business-discovery/clear-derived", {
    method: "POST",
    body: businessId ? { businessId } : {}
  });
}

export async function logDiscoveryEventApi(
  eventName: DiscoveryAnalyticsEventName,
  metadata?: Record<string, string | number | boolean | null>
): Promise<void> {
  try {
    await ecosystemFetch("/api/business-discovery/events", {
      method: "POST",
      body: { eventName, metadata: metadata || {} }
    });
  } catch {
    // Analytics should never disrupt user flows
  }
}
