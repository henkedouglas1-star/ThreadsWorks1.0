/**
    * Shared Intelligence Layer Typed Interfaces
    * Prepares future applications to contribute and retrieve shared context
    * without duplicating creator information.
    */
import { EcosystemCreatorIdentity } from "./creatorIdentity";
import { EcosystemProject } from "./sharedProjects";

export type IntelligenceDomain =
  | "identity"
  | "business"
  | "audience"
  | "projects"
  | "content"
  | "performance"
  | "products";

export type IntelligenceProvenance =
  | "verified_platform_data"
  | "user_provided_fact"
  | "ai_hypothesis"
  | "recommendation";

export interface IntelligenceInformationSource {
  id: string;
  label: string;
  sourceType: "business_profile" | "legacy_creator_context" | "projects" | "products" | "analytics" | "contributions";
  provenance: IntelligenceProvenance;
  status: "connected" | "empty";
  summary: string;
  updatedAt?: string | null;
}

export interface SharedIntelligenceHubSummary {
  businessId: string;
  businessObjectives: {
    mission: string;
    shortTermObjectives: string;
    longTermObjectives: string;
    provenance: "user_provided_fact";
  };
  historicalActivity: {
    savedPostsCount: number;
    savedProjectsCount: number;
    savedProductsCount: number;
    savedEcosystemAssetsCount: number;
    savedContributionsCount: number;
    provenance: "verified_platform_data";
  };
  verifiedPerformanceMetrics: {
    hasRealMetrics: boolean;
    syncedPostsCount: number;
    medianViews: number | null;
    avgEngagementRate: number | null;
    totalViews: number | null;
    totalInteractions: number | null;
    provenance: "verified_platform_data";
    note: string;
  };
  aiInsights: Array<{
    id: string;
    sourceAppId: string;
    category: string;
    factType: string;
    provenance: "recommendation" | "ai_hypothesis";
    summary: string;
    createdAt: string;
  }>;
  savedBusinessKnowledge: Array<{
    id: string;
    sourceAppId: string;
    category: string;
    factType: string;
    provenance: IntelligenceProvenance;
    summary: string;
    createdAt: string;
    isolated?: boolean;
  }>;
  informationSources: IntelligenceInformationSource[];
  missingInformation: string[];
  generatedAt: string;
}

export interface SharedIntelligenceContext {
  creator: EcosystemCreatorIdentity;
  activeProjects: EcosystemProject[];
  recentMemoryContext?: {
    partCount: number;
    lastGeneratedAt?: string;
  };
}

export type MemoryApprovalStatus = "approved" | "pending_review" | "rejected";

export type ContextPrecedenceLayer =
  | "explicit_instruction"
  | "approved_project"
  | "approved_profile"
  | "default";

export type ContextFreshness = "fresh" | "aging" | "stale" | "unknown";

export interface IntelligenceConsentRecord {
  schemaVersion: number;
  userId: string;
  businessId: string;
  optedOutAll: boolean;
  optedOutDomains: IntelligenceDomain[];
  optedOutApps: string[];
  requireApprovalForInferences: boolean;
  allowSensitiveMemory: boolean;
  retentionDays: number | null;
  version: number;
  updatedAt: string;
}

export interface ResolvedContextField {
  key: string;
  value: string;
  sourceLayer: ContextPrecedenceLayer;
  sourceId: string;
  provenance: IntelligenceProvenance | "default_fallback";
  updatedAt: string | null;
  freshness: ContextFreshness;
}

export interface ResolvedSharedContext {
  schemaVersion: number;
  userId: string;
  businessId: string;
  appId: string;
  projectId: string | null;
  taskType: string;
  resolvedFields: Record<string, ResolvedContextField>;
  traceableSourceIds: string[];
  promptBlock: string;
  budget: {
    maxChars: number;
    actualChars: number;
    truncated: boolean;
  };
  consentApplied: {
    optedOutAll: boolean;
    optedOutApp: boolean;
    optedOutDomains: IntelligenceDomain[];
    excludedPendingReviewCount: number;
    excludedRejectedCount: number;
  };
  freshnessSummary: {
    freshCount: number;
    agingCount: number;
    staleCount: number;
    unknownCount: number;
  };
  retrievedAt: string;
}

export interface IntelligenceBackfillReport {
  userId: string;
  businessId: string;
  dryRun: boolean;
  status: "planned" | "applied" | "already_current" | "no_legacy_data" | "rolled_back";
  fieldsMigrated: string[];
  fieldsPreservedExisting: string[];
  consentInitialized: boolean;
  snapshotId: string | null;
  executedAt: string;
}

