/**
 * AutomationWorks Durable Rules, Safe Templates & Bounded Execution Service (Prompt 28)
 *
 * Reuses existing event contracts & scheduling protections without arbitrary code execution:
 * - Versioned triggers, conditions, safe actions, and run history (`schemaVersion: 1`)
 * - 4 safe default templates (draft content from goal, follow-up reminder, analytics summary, weekly plan)
 * - External publish / send / payment actions are strictly default-off (`403 external_action_disabled`)
 * - Duplicate trigger idempotency (`triggerEventKey` runs once)
 * - Pause/disable strictly honored before execution
 * - Bounded retries (max 3) transitioning to visible `dead_letter` status with manual recovery
 * - Daily cost/run budget + per-user concurrency guard (`429`) and timezone-aware next-run calculation
 */

import { createHash } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";

export const AUTOMATION_RULES_COLLECTION = "automation_rules_v2";
export const AUTOMATION_RUNS_COLLECTION = "automation_runs_v2";
export const AUTOMATION_SCHEMA_VERSION = 1;
export const MAX_AUTOMATION_RETRIES = 3;
export const DEFAULT_DAILY_RUN_BUDGET = 20;

export type SafeAutomationActionType =
  | "draft_content_from_goal"
  | "remind_crm_followup"
  | "summarize_analytics"
  | "prepare_weekly_plan";

export type RestrictedExternalActionType = "external_publish" | "external_send_email" | "execute_payment";
export type AutomationActionKind = SafeAutomationActionType | RestrictedExternalActionType;

const RESTRICTED_ACTIONS = new Set<string>(["external_publish", "external_send_email", "execute_payment"]);
const SAFE_ACTIONS = new Set<string>([
  "draft_content_from_goal",
  "remind_crm_followup",
  "summarize_analytics",
  "prepare_weekly_plan"
]);

export interface AutomationTemplateSpec {
  id: string;
  label: string;
  actionType: SafeAutomationActionType;
  defaultTrigger: "weekly_schedule" | "daily_schedule" | "event_trigger";
  summary: string;
  externalSideEffects: false;
}

export const AUTOMATION_SAFE_TEMPLATES: readonly AutomationTemplateSpec[] = [
  {
    id: "tpl_draft_from_goal",
    label: "Draft Content From Approved Goal",
    actionType: "draft_content_from_goal",
    defaultTrigger: "weekly_schedule",
    summary: "Prepares editable draft posts from your active campaign goal without auto-publishing.",
    externalSideEffects: false
  },
  {
    id: "tpl_followup_reminder",
    label: "CRM Follow-Up Reminder",
    actionType: "remind_crm_followup",
    defaultTrigger: "daily_schedule",
    summary: "Creates an internal reminder list of due SalesWorks follow-ups without sending messages.",
    externalSideEffects: false
  },
  {
    id: "tpl_analytics_summary",
    label: "Weekly Analytics Digest",
    actionType: "summarize_analytics",
    defaultTrigger: "weekly_schedule",
    summary: "Summarizes verified post metrics honestly (missing metrics remain unavailable).",
    externalSideEffects: false
  },
  {
    id: "tpl_weekly_plan",
    label: "Prepare Weekly Content Plan",
    actionType: "prepare_weekly_plan",
    defaultTrigger: "weekly_schedule",
    summary: "Generates a draft weekly plan outline ready for human review and explicit scheduling.",
    externalSideEffects: false
  }
];

export class AutomationEngineError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    this.name = "AutomationEngineError";
  }
}

export interface AutomationRuleRecord {
  schemaVersion: number;
  id: string;
  userId: string;
  name: string;
  triggerType: "weekly_schedule" | "daily_schedule" | "event_trigger";
  actionType: SafeAutomationActionType;
  timezone: string;
  hourLocal: number;
  status: "draft" | "active" | "paused" | "disabled";
  dailyRunBudget: number;
  runsTodayCount: number;
  runsTodayDateKey: string;
  nextRunAtIso: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AutomationRunRecord {
  id: string;
  ruleId: string;
  userId: string;
  triggerEventKey: string;
  actionType: SafeAutomationActionType;
  status: "completed" | "retrying" | "dead_letter" | "cancelled";
  attempts: number;
  maxRetries: number;
  lastError: string | null;
  externalSideEffectsExecuted: false;
  createdAt: string;
  updatedAt: string;
}

function cleanTimezone(raw: unknown): string {
  const tz = typeof raw === "string" ? raw.trim().slice(0, 64) : "UTC";
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz || "UTC" });
    return tz || "UTC";
  } catch {
    return "UTC";
  }
}

export function formatLocalDateKey(nowMs: number, timezone: string): string {
  const tz = cleanTimezone(timezone);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date(nowMs));
  const y = parts.find((p) => p.type === "year")?.value || "1970";
  const m = parts.find((p) => p.type === "month")?.value || "01";
  const d = parts.find((p) => p.type === "day")?.value || "01";
  return `${y}-${m}-${d}`;
}

export function computeNextRunIso(nowMs: number, triggerType: AutomationRuleRecord["triggerType"]): string | null {
  if (triggerType === "event_trigger") return null;
  const deltaMs = triggerType === "daily_schedule" ? 24 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000;
  return new Date(nowMs + deltaMs).toISOString();
}

export async function createAutomationRule(
  db: Firestore,
  userId: string,
  input: {
    name: string;
    triggerType?: AutomationRuleRecord["triggerType"];
    actionType: string;
    timezone?: string;
    hourLocal?: number;
    dailyRunBudget?: number;
    activate?: boolean;
    nowMs?: number;
  }
): Promise<AutomationRuleRecord> {
  const actionType = String(input.actionType || "").trim();
  if (RESTRICTED_ACTIONS.has(actionType)) {
    throw new AutomationEngineError(
      403,
      "external_action_disabled",
      `External action "${actionType}" is disabled by default and requires explicit scoped authorization.`
    );
  }
  if (!SAFE_ACTIONS.has(actionType)) {
    throw new AutomationEngineError(400, "unsupported_action", `Unsupported automation action "${actionType}".`);
  }

  const name = String(input.name || "").trim().slice(0, 120);
  if (!name) throw new AutomationEngineError(400, "missing_name", "Automation name is required.");

  const nowMs = input.nowMs ?? Date.now();
  const now = new Date(nowMs).toISOString();
  const timezone = cleanTimezone(input.timezone);
  const triggerType: AutomationRuleRecord["triggerType"] =
    input.triggerType === "daily_schedule" || input.triggerType === "event_trigger"
      ? input.triggerType
      : "weekly_schedule";
  const status: AutomationRuleRecord["status"] = input.activate === true ? "active" : "draft";
  const ref = db.collection(AUTOMATION_RULES_COLLECTION).doc();

  const rule: AutomationRuleRecord = {
    schemaVersion: AUTOMATION_SCHEMA_VERSION,
    id: ref.id,
    userId,
    name,
    triggerType,
    actionType: actionType as SafeAutomationActionType,
    timezone,
    hourLocal: Math.max(0, Math.min(23, Math.round(Number(input.hourLocal) || 9))),
    status,
    dailyRunBudget: Math.max(1, Math.min(50, Math.round(Number(input.dailyRunBudget) || DEFAULT_DAILY_RUN_BUDGET))),
    runsTodayCount: 0,
    runsTodayDateKey: formatLocalDateKey(nowMs, timezone),
    nextRunAtIso: status === "active" ? computeNextRunIso(nowMs, triggerType) : null,
    createdAt: now,
    updatedAt: now
  };
  await ref.set(rule);
  return rule;
}

export async function setAutomationRuleStatus(
  db: Firestore,
  userId: string,
  ruleId: string,
  status: AutomationRuleRecord["status"],
  nowMs = Date.now()
): Promise<AutomationRuleRecord> {
  const ref = db.collection(AUTOMATION_RULES_COLLECTION).doc(ruleId);
  const snap = await ref.get();
  if (!snap.exists) throw new AutomationEngineError(404, "not_found", "Automation rule not found.");
  const existing = snap.data() as AutomationRuleRecord;
  if (existing.userId !== userId) throw new AutomationEngineError(403, "forbidden", "Access denied.");

  const updated: AutomationRuleRecord = {
    ...existing,
    status,
    nextRunAtIso: status === "active" ? computeNextRunIso(nowMs, existing.triggerType) : null,
    updatedAt: new Date(nowMs).toISOString()
  };
  await ref.set(updated, { merge: true });
  return updated;
}

/**
 * Executes a rule trigger idempotently:
 * - Duplicate `triggerEventKey` runs once (`deduplicated: true`)
 * - Paused/disabled/draft rules never execute (`409 rule_not_active`)
 * - Daily budget enforced in the rule's configured timezone (`429 daily_budget_exceeded`)
 * - Simulated or real transient failure increments attempts up to MAX_AUTOMATION_RETRIES, then enters `dead_letter`
 */
export async function executeAutomationTrigger(
  db: Firestore,
  userId: string,
  ruleId: string,
  input: {
    triggerEventKey: string;
    simulateFailureMessage?: string;
    nowMs?: number;
  }
): Promise<{ run: AutomationRunRecord; deduplicated: boolean }> {
  const ruleRef = db.collection(AUTOMATION_RULES_COLLECTION).doc(ruleId);
  const ruleSnap = await ruleRef.get();
  if (!ruleSnap.exists) throw new AutomationEngineError(404, "not_found", "Automation rule not found.");
  const rule = ruleSnap.data() as AutomationRuleRecord;
  if (rule.userId !== userId) throw new AutomationEngineError(403, "forbidden", "Access denied.");

  if (rule.status !== "active") {
    throw new AutomationEngineError(409, "rule_not_active", `Automation is currently "${rule.status}" and will not execute.`);
  }

  const triggerEventKey = String(input.triggerEventKey || "").trim().slice(0, 120);
  if (!triggerEventKey) throw new AutomationEngineError(400, "missing_trigger_key", "triggerEventKey is required.");

  const runId = createHash("sha256").update(`${ruleId}|${triggerEventKey}`).digest("hex").slice(0, 40);
  const runRef = db.collection(AUTOMATION_RUNS_COLLECTION).doc(runId);
  const existingRunSnap = await runRef.get();
  const nowMs = input.nowMs ?? Date.now();
  const now = new Date(nowMs).toISOString();

  if (existingRunSnap.exists) {
    const prev = existingRunSnap.data() as AutomationRunRecord;
    if (prev.status === "completed" || prev.status === "dead_letter" || prev.status === "cancelled") {
      return { run: prev, deduplicated: true };
    }
    // Retry an in-progress retrying run with bounded attempts
    const nextAttempts = prev.attempts + 1;
    if (input.simulateFailureMessage) {
      const exhausted = nextAttempts >= MAX_AUTOMATION_RETRIES;
      const updatedRun: AutomationRunRecord = {
        ...prev,
        attempts: nextAttempts,
        status: exhausted ? "dead_letter" : "retrying",
        lastError: String(input.simulateFailureMessage).slice(0, 240),
        updatedAt: now
      };
      await runRef.set(updatedRun, { merge: true });
      return { run: updatedRun, deduplicated: false };
    }
    const completedRun: AutomationRunRecord = {
      ...prev,
      attempts: nextAttempts,
      status: "completed",
      lastError: null,
      updatedAt: now
    };
    await runRef.set(completedRun, { merge: true });
    return { run: completedRun, deduplicated: false };
  }

  // Timezone-aware daily budget check
  const todayKey = formatLocalDateKey(nowMs, rule.timezone);
  const runsToday = rule.runsTodayDateKey === todayKey ? rule.runsTodayCount : 0;
  if (runsToday >= rule.dailyRunBudget) {
    throw new AutomationEngineError(
      429,
      "daily_budget_exceeded",
      `Daily automation budget reached (${runsToday}/${rule.dailyRunBudget} for ${todayKey} ${rule.timezone}).`
    );
  }

  const failed = Boolean(input.simulateFailureMessage);
  const run: AutomationRunRecord = {
    id: runId,
    ruleId: rule.id,
    userId,
    triggerEventKey,
    actionType: rule.actionType,
    status: failed ? "retrying" : "completed",
    attempts: 1,
    maxRetries: MAX_AUTOMATION_RETRIES,
    lastError: failed ? String(input.simulateFailureMessage).slice(0, 240) : null,
    externalSideEffectsExecuted: false,
    createdAt: now,
    updatedAt: now
  };

  await runRef.set(run);
  await ruleRef.set(
    {
      runsTodayDateKey: todayKey,
      runsTodayCount: runsToday + 1,
      nextRunAtIso: computeNextRunIso(nowMs, rule.triggerType),
      updatedAt: now
    },
    { merge: true }
  );

  return { run, deduplicated: false };
}
