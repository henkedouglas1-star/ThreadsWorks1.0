/**
 * ContentPaysUs Client Shared Intelligence Service Helper
 * Connects frontend application components to consent-aware Shared Intelligence
 * retrieval, deterministic resolution, consent settings, memory review/edit/delete,
 * legacy backfill, and domain events.
 */

import { auth } from "../firebase";
import type {
  IntelligenceBackfillReport,
  IntelligenceConsentRecord,
  IntelligenceDomain,
  MemoryApprovalStatus,
  ResolvedSharedContext
} from "../types/sharedIntelligence";

async function authedJson<T>(url: string, options: RequestInit = {}): Promise<T> {
  const currentUser = auth.currentUser;
  if (!currentUser) throw new Error("Sign in required.");
  const token = await currentUser.getIdToken();
  const res = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(options.headers || {})
    }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function fetchSharedIntelligenceContext(
  appId: string = "threadsworks",
  projectId?: string,
  taskType: string = "content_generation",
  domains: string[] = ["creator", "commercial", "content", "performance"],
  businessId?: string
): Promise<any | null> {
  try {
    const data = await authedJson<{ context?: any }>("/api/intelligence/context", {
      method: "POST",
      body: JSON.stringify({ appId, businessId, projectId, taskType, domains })
    });
    return data.context || null;
  } catch (err) {
    console.warn("[SHARED_INTELLIGENCE_CLIENT] Failed to fetch shared context:", err);
    return null;
  }
}

export async function resolveSharedIntelligenceContext(params: {
  appId?: string;
  businessId?: string;
  projectId?: string;
  taskType?: string;
  domains?: IntelligenceDomain[];
  explicitInstruction?: Record<string, string>;
  maxContextChars?: number;
}): Promise<ResolvedSharedContext | null> {
  try {
    const data = await authedJson<{ resolved?: ResolvedSharedContext }>("/api/intelligence/resolve", {
      method: "POST",
      body: JSON.stringify(params)
    });
    return data.resolved || null;
  } catch (err) {
    console.warn("[SHARED_INTELLIGENCE_CLIENT] Failed to resolve shared context:", err);
    return null;
  }
}

export async function fetchIntelligenceConsent(businessId?: string): Promise<IntelligenceConsentRecord> {
  const qs = businessId ? `?businessId=${encodeURIComponent(businessId)}` : "";
  const data = await authedJson<{ consent: IntelligenceConsentRecord }>(`/api/intelligence/consent${qs}`);
  return data.consent;
}

export async function updateIntelligenceConsent(
  patch: Partial<
    Pick<
      IntelligenceConsentRecord,
      | "optedOutAll"
      | "optedOutDomains"
      | "optedOutApps"
      | "requireApprovalForInferences"
      | "allowSensitiveMemory"
      | "retentionDays"
    >
  > & { businessId?: string }
): Promise<IntelligenceConsentRecord> {
  const data = await authedJson<{ consent: IntelligenceConsentRecord }>("/api/intelligence/consent", {
    method: "PUT",
    body: JSON.stringify(patch)
  });
  return data.consent;
}

export async function updateSharedMemoryContribution(
  id: string,
  patch: { data?: any; evidence?: string; approvalStatus?: MemoryApprovalStatus }
): Promise<any> {
  const data = await authedJson<{ contribution: any }>(`/api/intelligence/contributions/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(patch)
  });
  return data.contribution;
}

export async function triggerSharedIntelligenceBackfill(options: {
  businessId?: string;
  dryRun?: boolean;
  rollback?: boolean;
}): Promise<IntelligenceBackfillReport> {
  const data = await authedJson<{ report: IntelligenceBackfillReport }>("/api/intelligence/backfill", {
    method: "POST",
    body: JSON.stringify(options)
  });
  return data.report;
}
