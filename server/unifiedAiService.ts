/**
 * Unified AI Infrastructure Service (Phase 2 — ThreadsWorks Consolidation V1).
 *
 * Centralizes AI generation across all 7 consolidated applications so every
 * workflow reuses:
 * - Shared Intelligence context resolution (identity, business, audience, goals, voice)
 * - Model routing & token optimization (`aiCostOptimizationEngine.ts`)
 * - Resilient Gemini invocation (`geminiClient.ts` semaphore, retries, circuit breaker, failover)
 * - Server-authoritative entitlement validation (`entitlementService.ts` + `unifiedEntitlementMapper.ts`)
 * - Usage tracking & per-user sliding-window rate limiting
 * - Modular prompt templates with structured inputs & predictable JSON outputs
 * - Sanitized generation history persistence (`users/{uid}/unified_ai_history`)
 */

import crypto from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { getAI, callGenerateContentWithRetry } from "./geminiClient";
import {
  THREADSWORKS_MODELS,
  classifyGeminiError,
  routeModel,
  type TaskComplexity
} from "./aiCostOptimizationEngine";
import { getUserEntitlements, type UserEntitlements } from "./entitlementService";
import { resolveSharedContext } from "./sharedIntelligenceResolver";
import type { IntelligenceDomain } from "../src/types/sharedIntelligence";
import {
  getUnifiedAppById,
  resolveLegacyIdToUnifiedApp,
  type UnifiedAppId
} from "../shared/unifiedAppsRegistry";
import { hasConsolidatedAppAccess } from "../shared/unifiedEntitlementMapper";
import { resolveConsolidationFlags } from "../shared/featureFlags";

export type UnifiedAiModeId =
  | "threads_post"
  | "threads_hook"
  | "threads_rewrite"
  | "idea_angles"
  | "campaign_brief"
  | "conversation_reply"
  | "product_blueprint"
  | "sales_copy"
  | "growth_experiment"
  | "automation_workflow"
  | "finance_summary";

export interface UnifiedAiTemplate {
  id: UnifiedAiModeId;
  appId: UnifiedAppId;
  label: string;
  optimizationTaskId: string;
  complexity: TaskComplexity;
  defaultDomains: IntelligenceDomain[];
  requiresPaidEntitlement: boolean;
  experimentalFlag?: "experimentalAutomationAgents";
  systemObjective: string;
  outputSchemaSummary: string;
}

export const UNIFIED_AI_TEMPLATES: Readonly<Record<UnifiedAiModeId, UnifiedAiTemplate>> = {
  threads_post: {
    id: "threads_post",
    appId: "threadsworks",
    label: "Threads Post & Thread Draft",
    optimizationTaskId: "GENERATE_THREADS",
    complexity: "LEVEL_2_STANDARD",
    defaultDomains: ["identity", "business", "audience", "content", "performance"],
    requiresPaidEntitlement: false,
    systemObjective:
      "Draft an authentic, voice-preserved Meta Threads post or multi-part thread grounded strictly in verified creator context.",
    outputSchemaSummary: '{ "headline": string, "body": string, "parts": string[], "cta": string, "notes": string[] }'
  },
  threads_hook: {
    id: "threads_hook",
    appId: "threadsworks",
    label: "Opening Hook Generator",
    optimizationTaskId: "GENERATE_HOOKS",
    complexity: "LEVEL_2_STANDARD",
    defaultDomains: ["identity", "audience", "content"],
    requiresPaidEntitlement: false,
    systemObjective:
      "Generate crisp opening hooks under 140 characters tailored to the creator's voice without clickbait or fabricated claims.",
    outputSchemaSummary: '{ "headline": string, "body": string, "hooks": string[], "notes": string[] }'
  },
  threads_rewrite: {
    id: "threads_rewrite",
    appId: "threadsworks",
    label: "Post Rewrite & Polish",
    optimizationTaskId: "OPTIMIZE_POST",
    complexity: "LEVEL_2_STANDARD",
    defaultDomains: ["identity", "audience"],
    requiresPaidEntitlement: false,
    systemObjective:
      "Improve clarity, punch, and conversational flow while preserving the creator's exact meaning and authentic voice.",
    outputSchemaSummary: '{ "headline": string, "body": string, "changes": string[], "notes": string[] }'
  },
  idea_angles: {
    id: "idea_angles",
    appId: "threadsworks",
    label: "Idea & Content Angles",
    optimizationTaskId: "GENERATE_ANGLES",
    complexity: "LEVEL_2_STANDARD",
    defaultDomains: ["identity", "business", "audience", "products"],
    requiresPaidEntitlement: false,
    systemObjective:
      "Transform a seed topic into concrete, audience-relevant content angles grounded in real creator offers and experience.",
    outputSchemaSummary: '{ "headline": string, "body": string, "angles": string[], "notes": string[] }'
  },
  campaign_brief: {
    id: "campaign_brief",
    appId: "threadsworks",
    label: "Coordinated Campaign Plan",
    optimizationTaskId: "GENERATE_ANGLES",
    complexity: "LEVEL_2_STANDARD",
    defaultDomains: ["identity", "business", "audience", "projects", "products"],
    requiresPaidEntitlement: false,
    systemObjective:
      "Plan a cohesive multi-post promotional or educational campaign linked to the creator's active project or offer.",
    outputSchemaSummary: '{ "headline": string, "body": string, "steps": string[], "notes": string[] }'
  },
  conversation_reply: {
    id: "conversation_reply",
    appId: "threadsworks",
    label: "Natural Reply / DM Draft",
    optimizationTaskId: "OPTIMIZE_POST",
    complexity: "LEVEL_1_LIGHT",
    defaultDomains: ["identity", "business", "audience"],
    requiresPaidEntitlement: false,
    systemObjective:
      "Draft a warm, helpful, non-pushy reply or direct message response that moves the conversation forward naturally.",
    outputSchemaSummary: '{ "headline": string, "body": string, "alternatives": string[], "notes": string[] }'
  },
  product_blueprint: {
    id: "product_blueprint",
    appId: "productworks",
    label: "ProductWorks Research & Offer Blueprint",
    optimizationTaskId: "GENERATE_ANGLES",
    complexity: "LEVEL_2_STANDARD",
    defaultDomains: ["identity", "business", "audience", "projects", "products"],
    requiresPaidEntitlement: true,
    systemObjective:
      "Structure a grounded buyer opportunity, clear offer promise, deliverables, and digital product outline. Label unverified market assumptions as hypotheses.",
    outputSchemaSummary: '{ "headline": string, "body": string, "deliverables": string[], "hypotheses": string[], "notes": string[] }'
  },
  sales_copy: {
    id: "sales_copy",
    appId: "salesworks",
    label: "SalesWorks Funnel & Conversion Copy",
    optimizationTaskId: "OPTIMIZE_POST",
    complexity: "LEVEL_2_STANDARD",
    defaultDomains: ["identity", "business", "audience", "projects", "products"],
    requiresPaidEntitlement: true,
    systemObjective:
      "Write honest, transparent landing page, storefront, or follow-up copy without manipulative scarcity or unverified income claims.",
    outputSchemaSummary: '{ "headline": string, "body": string, "sections": string[], "cta": string, "notes": string[] }'
  },
  growth_experiment: {
    id: "growth_experiment",
    appId: "growthworks",
    label: "GrowthWorks Discovery & Experiment Plan",
    optimizationTaskId: "GENERATE_ANGLES",
    complexity: "LEVEL_2_STANDARD",
    defaultDomains: ["identity", "business", "audience", "content", "performance"],
    requiresPaidEntitlement: true,
    systemObjective:
      "Propose a measurable growth experiment grounded in verified performance patterns and clear hypothesis criteria.",
    outputSchemaSummary: '{ "headline": string, "body": string, "hypothesis": string, "steps": string[], "notes": string[] }'
  },
  automation_workflow: {
    id: "automation_workflow",
    appId: "automationworks",
    label: "AutomationWorks Safe Workflow Blueprint",
    optimizationTaskId: "GENERATE_CTAS",
    complexity: "LEVEL_1_LIGHT",
    defaultDomains: ["business", "projects", "products"],
    requiresPaidEntitlement: true,
    systemObjective:
      "Design a safe internal cross-application workflow with explicit user approval gates before any external publish or financial action.",
    outputSchemaSummary: '{ "headline": string, "body": string, "trigger": string, "steps": string[], "approvalRequired": boolean, "notes": string[] }'
  },
  finance_summary: {
    id: "finance_summary",
    appId: "financeworks",
    label: "FinanceWorks Performance Summary",
    optimizationTaskId: "GENERATE_CTAS",
    complexity: "LEVEL_1_LIGHT",
    defaultDomains: ["business", "projects", "products"],
    requiresPaidEntitlement: true,
    systemObjective:
      "Organize user-supplied revenue and expense inputs into a clear profitability overview without fabricating financial figures.",
    outputSchemaSummary: '{ "headline": string, "body": string, "highlights": string[], "notes": string[] }'
  }
};

export interface UnifiedAiGenerateRequest {
  userId: string;
  mode: UnifiedAiModeId;
  prompt: string;
  appId?: string;
  projectId?: string;
  tone?: string;
  goal?: string;
  extraContext?: string;
  maxOutputTokens?: number;
}

export interface UnifiedAiGenerateResponse {
  requestId: string;
  mode: UnifiedAiModeId;
  appId: UnifiedAppId;
  modelUsed: string;
  contextFreshness: string;
  sharedIntelligenceDomainsUsed: IntelligenceDomain[];
  output: {
    headline: string;
    body: string;
    structured: Record<string, unknown>;
  };
  generatedAt: string;
}

export class UnifiedAiError extends Error {
  readonly code:
    | "INVALID_INPUT"
    | "ENTITLEMENT_REQUIRED"
    | "FEATURE_DISABLED"
    | "RATE_LIMITED"
    | "PROVIDER_ERROR";
  readonly statusCode: number;

  constructor(
    code: UnifiedAiError["code"],
    message: string,
    statusCode: number
  ) {
    super(message);
    this.name = "UnifiedAiError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

// Per-user sliding-window rate limiter (protects Gemini quota across all 7 unified apps)
const RATE_WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 20;
const userRateBuckets = new Map<string, number[]>();

export function checkUnifiedAiRateLimit(
  userId: string,
  nowMs = Date.now(),
  maxPerMinute = MAX_REQUESTS_PER_WINDOW
): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const cutoff = nowMs - RATE_WINDOW_MS;
  const recent = (userRateBuckets.get(userId) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= maxPerMinute) {
    const oldest = recent[0] ?? nowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + RATE_WINDOW_MS - nowMs) / 1000));
    userRateBuckets.set(userId, recent);
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }
  recent.push(nowMs);
  userRateBuckets.set(userId, recent);
  return {
    allowed: true,
    remaining: Math.max(0, maxPerMinute - recent.length),
    retryAfterSeconds: 0
  };
}

export function resetUnifiedAiRateLimitForTests(): void {
  userRateBuckets.clear();
}

export function buildUnifiedPrompt(params: {
  template: UnifiedAiTemplate;
  prompt: string;
  tone?: string;
  goal?: string;
  extraContext?: string;
  sharedContextPromptBlock: string;
}): string {
  const parts = [
    `ROLE: ThreadsWorks Unified AI Engine — ${params.template.label}`,
    `OBJECTIVE: ${params.template.systemObjective}`,
    "TRUTH & SAFETY RULES:",
    "- Never invent customer counts, revenue numbers, testimonials, or verified analytics.",
    "- Preserve the creator's authentic voice and explicit user instructions.",
    "- Clearly mark any unverified market assumptions as hypotheses.",
    params.sharedContextPromptBlock
      ? `SHARED INTELLIGENCE CONTEXT:\n${params.sharedContextPromptBlock}`
      : "SHARED INTELLIGENCE CONTEXT: None provided (rely strictly on user prompt).",
    params.goal ? `USER GOAL: ${params.goal.trim().slice(0, 400)}` : "",
    params.tone ? `PREFERRED TONE / VOICE: ${params.tone.trim().slice(0, 200)}` : "",
    params.extraContext ? `ADDITIONAL CONTEXT: ${params.extraContext.trim().slice(0, 1200)}` : "",
    `USER REQUEST:\n${params.prompt.trim().slice(0, 4000)}`,
    `RESPONSE CONTRACT: Return strictly valid JSON matching ${params.template.outputSchemaSummary}.`
  ].filter(Boolean);

  return parts.join("\n\n");
}

function parseUnifiedJsonOutput(rawText: string, fallbackHeadline: string): {
  headline: string;
  body: string;
  structured: Record<string, unknown>;
} {
  const cleaned = (rawText || "")
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    const parsed = JSON.parse(cleaned) as Record<string, unknown>;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const headline =
        typeof parsed.headline === "string" && parsed.headline.trim()
          ? parsed.headline.trim()
          : fallbackHeadline;
      const body =
        typeof parsed.body === "string" && parsed.body.trim()
          ? parsed.body.trim()
          : cleaned;
      return { headline, body, structured: parsed };
    }
  } catch {
    // Fall back gracefully to plain-text body if model returned non-JSON text
  }

  return {
    headline: fallbackHeadline,
    body: cleaned,
    structured: { headline: fallbackHeadline, body: cleaned }
  };
}

export interface UnifiedAiDependencies {
  db?: Firestore | null;
  env?: NodeJS.ProcessEnv;
  getEntitlements?: (uid: string) => Promise<UserEntitlements>;
  resolveContext?: typeof resolveSharedContext;
  invokeModel?: (args: {
    model: string;
    prompt: string;
    optimizationTaskId: string;
    complexity: TaskComplexity;
    maxOutputTokens?: number;
  }) => Promise<string>;
}

/**
 * Executes a centralized, entitlement-verified, Shared-Intelligence-enriched
 * AI generation request across any of the 7 unified applications.
 */
export async function executeUnifiedAiGeneration(
  req: UnifiedAiGenerateRequest,
  deps: UnifiedAiDependencies = {}
): Promise<UnifiedAiGenerateResponse> {
  const env = deps.env ?? process.env;
  const userId = (req.userId || "").trim();
  if (!userId || userId === "anonymous") {
    throw new UnifiedAiError("INVALID_INPUT", "Authentication is required for AI generation.", 401);
  }

  const template = Object.prototype.hasOwnProperty.call(UNIFIED_AI_TEMPLATES, req.mode) ? UNIFIED_AI_TEMPLATES[req.mode] : undefined;
  if (!template) {
    throw new UnifiedAiError("INVALID_INPUT", `Unsupported unified AI mode: ${String(req.mode)}`, 400);
  }

  const promptText = typeof req.prompt === "string" ? req.prompt.trim() : "";
  if (promptText.length < 3) {
    throw new UnifiedAiError("INVALID_INPUT", "Please provide a prompt with at least 3 characters.", 400);
  }

  const flags = resolveConsolidationFlags(env);
  if (template.experimentalFlag && !flags[template.experimentalFlag]) {
    throw new UnifiedAiError(
      "FEATURE_DISABLED",
      "This experimental AI capability is currently disabled by feature flag.",
      403
    );
  }

  // Resolve target UnifiedAppId (honors legacy app IDs seamlessly)
  const resolvedApp =
    getUnifiedAppById(req.appId) ??
    resolveLegacyIdToUnifiedApp(req.appId)?.unifiedApp ??
    getUnifiedAppById(template.appId)!;

  if (resolvedApp.id !== template.appId) {
    throw new UnifiedAiError("INVALID_INPUT", "The selected AI mode does not belong to this application.", 400);
  }
  // 1. Per-user rate limit guard
  const rate = checkUnifiedAiRateLimit(userId);
  if (!rate.allowed) {
    throw new UnifiedAiError(
      "RATE_LIMITED",
      `Too many AI requests. Please retry in ${rate.retryAfterSeconds}s.`,
      429
    );
  }

  // 2. Server-authoritative entitlement validation (preserving legacy + Pro + Bundle + Owner access)
  if (template.requiresPaidEntitlement) {
    let entitlements: UserEntitlements | null = null;
    if (deps.getEntitlements) {
      entitlements = await deps.getEntitlements(userId);
    } else if (deps.db) {
      entitlements = await getUserEntitlements(deps.db, userId, { env });
    }

    if (!entitlements || !hasConsolidatedAppAccess(resolvedApp.id, entitlements)) {
      throw new UnifiedAiError(
        "ENTITLEMENT_REQUIRED",
        `An active ${resolvedApp.name} or ContentPaysBundle subscription is required for ${template.label}.`,
        403
      );
    }
  }

  // 3. Shared Intelligence context resolution (non-blocking fallback if offline/test)
  let sharedContextBlock = "";
  let contextFreshness = "unknown";
  const domainsUsed = [...template.defaultDomains];

  try {
    if (deps.resolveContext || deps.db) {
      const resolver = deps.resolveContext ?? resolveSharedContext;
      const resolved = await resolver(
        {
          userId,
          appId: resolvedApp.id,
          projectId: req.projectId,
          taskType: req.mode,
          domains: domainsUsed,
          maxContextChars: 3600
        },
        deps.db ?? undefined
      );
      sharedContextBlock = resolved.promptBlock || "";
      contextFreshness =
        (resolved as unknown as { freshnessStatus?: string; freshness?: string }).freshnessStatus ||
        (resolved as unknown as { freshness?: string }).freshness ||
        "fresh";
    }
  } catch {
    // Context enrichment failure must never crash generation
    sharedContextBlock = "";
  }

  // 4. Modular prompt composition & centralized model routing
  const fullPrompt = buildUnifiedPrompt({
    template,
    prompt: promptText,
    tone: req.tone,
    goal: req.goal,
    extraContext: req.extraContext,
    sharedContextPromptBlock: sharedContextBlock
  });

  const routeDecision = routeModel(template.complexity);
  const modelUsed = routeDecision.primaryModel || THREADSWORKS_MODELS.FLASH_36;

  // 5. Resilient model invocation through canonical geminiClient.ts
  let rawText = "";
  try {
    if (deps.invokeModel) {
      rawText = await deps.invokeModel({
        model: modelUsed,
        prompt: fullPrompt,
        optimizationTaskId: template.optimizationTaskId,
        complexity: template.complexity,
        maxOutputTokens: req.maxOutputTokens
      });
    } else if (env.THREADSWORKS_TEST_OFFLINE === "1") {
      rawText = JSON.stringify({
        headline: `${template.label} Draft`,
        body: `Offline preview draft for: ${promptText.slice(0, 140)}`,
        notes: ["Generated in offline test mode"]
      });
    } else {
      const response = await callGenerateContentWithRetry(getAI(), {
        model: modelUsed,
        optimizationTaskId: template.optimizationTaskId,
        optimizationComplexity: template.complexity,
        contents: fullPrompt,
        config: {
          temperature: 0.4,
          responseMimeType: "application/json",
          ...(req.maxOutputTokens ? { maxOutputTokens: req.maxOutputTokens } : {})
        }
      });
      rawText = typeof response?.text === "string" ? response.text : "";
    }
  } catch (err) {
    const classified = classifyGeminiError(err);
    const statusCode =
      classified.type === "INVALID_REQUEST"
        ? 400
        : classified.type === "RATE_LIMIT" ||
            classified.type === "DAILY_QUOTA" ||
            classified.type === "TOKEN_RATE_LIMIT"
        ? 429
        : 503;
    throw new UnifiedAiError(
      "PROVIDER_ERROR",
      classified.message || "AI generation temporarily unavailable. Please retry.",
      statusCode
    );
  }

  const parsed = parseUnifiedJsonOutput(rawText, template.label);
  const requestId = `uai_${crypto.randomBytes(6).toString("hex")}`;
  const generatedAt = new Date().toISOString();

  // 6. Best-effort sanitized generation history logging (never blocks response)
  if (deps.db && env.THREADSWORKS_TEST_OFFLINE !== "1") {
    try {
      await deps.db
        .collection("users")
        .doc(userId)
        .collection("unified_ai_history")
        .doc(requestId)
        .set({
          requestId,
          userId,
          appId: resolvedApp.id,
          mode: req.mode,
          projectId: req.projectId || null,
          modelUsed,
          contextFreshness,
          promptChars: promptText.length,
          outputHeadline: parsed.headline.slice(0, 160),
          generatedAt
        });
    } catch {
      // Non-fatal history write failure
    }
  }

  return {
    requestId,
    mode: req.mode,
    appId: resolvedApp.id,
    modelUsed,
    contextFreshness,
    sharedIntelligenceDomainsUsed: domainsUsed,
    output: parsed,
    generatedAt
  };
}
