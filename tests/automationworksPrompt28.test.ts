import test from "node:test";
import assert from "node:assert/strict";
import {
  AUTOMATION_SAFE_TEMPLATES,
  AutomationEngineError,
  MAX_AUTOMATION_RETRIES,
  createAutomationRule,
  executeAutomationTrigger,
  formatLocalDateKey,
  setAutomationRuleStatus
} from "../server/automationEngineService";

function createMockDb() {
  const store = new Map<string, Record<string, any>>();
  let seq = 0;
  return {
    store,
    collection(col: string) {
      return {
        doc(id?: string) {
          const docId = id || `auto_${++seq}`;
          const key = `${col}/${docId}`;
          return {
            id: docId,
            async get() {
              const d = store.get(key);
              return { exists: Boolean(d), id: docId, data: () => (d ? structuredClone(d) : undefined) };
            },
            async set(data: Record<string, any>, opts?: { merge?: boolean }) {
              store.set(key, opts?.merge ? { ...(store.get(key) || {}), ...structuredClone(data) } : structuredClone(data));
            }
          };
        }
      };
    }
  } as any;
}

test("Prompt 28: external publish/send/payment actions are default-off and safe templates have zero external side effects", async () => {
  assert.ok(AUTOMATION_SAFE_TEMPLATES.length >= 4);
  assert.ok(AUTOMATION_SAFE_TEMPLATES.every((t) => t.externalSideEffects === false));

  const db = createMockDb();
  for (const restricted of ["external_publish", "external_send_email", "execute_payment"]) {
    await assert.rejects(
      () => createAutomationRule(db, "u1", { name: "Blocked", actionType: restricted }),
      (e: any) => e instanceof AutomationEngineError && e.status === 403 && e.code === "external_action_disabled"
    );
  }
});

test("Prompt 28: duplicate trigger runs once, pause/cancel honored, exhausted retries enter dead_letter, and daily budget/timezone enforced", async () => {
  const db = createMockDb();
  const nowMs = Date.parse("2026-12-12T06:00:00.000Z");

  // Timezone check: 06:00 UTC is still Dec 11 in America/Los_Angeles (UTC-8)
  assert.equal(formatLocalDateKey(nowMs, "UTC"), "2026-12-12");
  assert.equal(formatLocalDateKey(nowMs, "America/Los_Angeles"), "2026-12-11");

  const rule = await createAutomationRule(db, "u1", {
    name: "Weekly Plan Prep",
    actionType: "prepare_weekly_plan",
    timezone: "America/Los_Angeles",
    dailyRunBudget: 2,
    activate: true,
    nowMs
  });

  // First trigger runs once; duplicate trigger deduplicates
  const first = await executeAutomationTrigger(db, "u1", rule.id, { triggerEventKey: "evt_1", nowMs });
  assert.equal(first.deduplicated, false);
  assert.equal(first.run.status, "completed");
  assert.equal(first.run.externalSideEffectsExecuted, false);

  const dup = await executeAutomationTrigger(db, "u1", rule.id, { triggerEventKey: "evt_1", nowMs });
  assert.equal(dup.deduplicated, true);
  assert.equal(dup.run.id, first.run.id);

  // Exhausted retries transition visibly to dead_letter
  let failedRun = (await executeAutomationTrigger(db, "u1", rule.id, {
    triggerEventKey: "evt_fail",
    simulateFailureMessage: "Upstream timeout",
    nowMs
  })).run;
  assert.equal(failedRun.status, "retrying");
  for (let i = 1; i < MAX_AUTOMATION_RETRIES; i++) {
    failedRun = (await executeAutomationTrigger(db, "u1", rule.id, {
      triggerEventKey: "evt_fail",
      simulateFailureMessage: "Upstream timeout",
      nowMs
    })).run;
  }
  assert.equal(failedRun.status, "dead_letter");
  assert.equal(failedRun.attempts, MAX_AUTOMATION_RETRIES);

  // Daily budget (2) reached for Dec 11 LA -> 3rd distinct trigger rejected (429)
  await assert.rejects(
    () => executeAutomationTrigger(db, "u1", rule.id, { triggerEventKey: "evt_over_budget", nowMs }),
    (e: any) => e instanceof AutomationEngineError && e.status === 429 && e.code === "daily_budget_exceeded"
  );

  // Pause is honored (409 rule_not_active) and cross-account access denied (403)
  await assert.rejects(
    () => setAutomationRuleStatus(db, "intruder", rule.id, "paused"),
    (e: any) => e instanceof AutomationEngineError && e.status === 403
  );
  await setAutomationRuleStatus(db, "u1", rule.id, "paused", nowMs);
  await assert.rejects(
    () => executeAutomationTrigger(db, "u1", rule.id, { triggerEventKey: "evt_after_pause", nowMs: nowMs + 86_400_000 }),
    (e: any) => e instanceof AutomationEngineError && e.status === 409 && e.code === "rule_not_active"
  );
});
