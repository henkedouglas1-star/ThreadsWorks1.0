import test from "node:test";
import assert from "node:assert/strict";
import {
  DEMAND_RATE_LIMIT_PER_MIN,
  DemandTopicError,
  generateContextualOutreachDraft,
  getDemandSourceStatus,
  listDemandOpportunities,
  recordDemandOpportunity,
  resetDemandRateLimitsForTesting,
  updateDemandOpportunityStatus
} from "../server/demandTopicService";
import { CRM_CONTACTS_COLLECTION } from "../server/offerSalesService";

function createMockDb() {
  const store = new Map<string, Record<string, any>>();
  let seq = 0;
  const makeQuery = (col: string, filters: Array<{ f: string; v: any }> = [], max = 200) => ({
    where(f: string, _op: string, v: any) {
      return makeQuery(col, [...filters, { f, v }], max);
    },
    limit(n: number) {
      return makeQuery(col, filters, n);
    },
    async get() {
      const docs = [...store.entries()]
        .filter(([k]) => k.startsWith(`${col}/`))
        .map(([k, d]) => ({ id: k.slice(col.length + 1), data: () => structuredClone(d) }))
        .filter((d) => filters.every(({ f, v }) => d.data()[f] === v))
        .slice(0, max);
      return { empty: docs.length === 0, docs };
    }
  });
  return {
    store,
    collection(col: string) {
      return {
        ...makeQuery(col),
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

test("Prompt 21: no external source gives honest empty state and scraping stays disabled", async () => {
  const db = createMockDb();
  const status = getDemandSourceStatus({} as any);
  assert.equal(status.externalSourceConfigured, false);
  assert.equal(status.mode, "manual_input_only");
  assert.equal(status.scrapingDisabled, true);

  const list = await listDemandOpportunities(db, "creator_1");
  assert.equal(list.opportunities.length, 0);
  assert.equal(list.sourceStatus.externalSourceConfigured, false);
});

test("Prompt 21: duplicates collapse, stale evidence labeled, explainable ranking, exclusions enforced", async () => {
  resetDemandRateLimitsForTesting();
  const db = createMockDb();
  const nowMs = Date.parse("2026-12-12T12:00:00.000Z");

  const fresh = await recordDemandOpportunity(db, "creator_1", {
    observedText: "Can anyone recommend a practical tool to turn daily posts into a checklist?",
    sourceUrl: "https://threads.net/@alice/post/123/",
    observedAt: "2026-12-11T12:00:00.000Z",
    topic: "digital products",
    targetKeywords: ["checklist", "posts"],
    nowMs
  });
  assert.equal(fresh.deduplicated, false);
  assert.equal(fresh.opportunity.inference.isStale, false);
  assert.equal(fresh.opportunity.inference.freshnessLabel, "fresh");
  assert.match(fresh.opportunity.inference.rankingExplanation, /not a purchase probability/i);

  // Duplicate URL collapses to same record
  const dup = await recordDemandOpportunity(db, "creator_1", {
    observedText: "Slightly edited text for same URL",
    sourceUrl: "https://threads.net/@alice/post/123",
    observedAt: "2026-12-11T12:00:00.000Z",
    topic: "digital products",
    nowMs
  });
  assert.equal(dup.deduplicated, true);
  assert.equal(dup.opportunity.id, fresh.opportunity.id);

  // Stale evidence (> 14 days) is labeled stale
  const stale = await recordDemandOpportunity(db, "creator_1", {
    observedText: "Looking for advice on creator checklists from last month.",
    observedAt: "2026-11-01T12:00:00.000Z",
    topic: "digital products",
    nowMs
  });
  assert.equal(stale.opportunity.inference.isStale, true);
  assert.equal(stale.opportunity.inference.freshnessLabel, "stale");

  // Exclusions enforced
  await assert.rejects(
    () =>
      recordDemandOpportunity(db, "creator_1", {
        observedText: "Looking for crypto pump signals today?",
        excludedKeywords: ["crypto"],
        nowMs
      }),
    (e: any) => e instanceof DemandTopicError && e.code === "excluded_keyword"
  );

  // Fresh opportunity ranks higher than stale opportunity
  const listed = await listDemandOpportunities(db, "creator_1");
  assert.equal(listed.opportunities.length, 2);
  assert.equal(listed.opportunities[0].id, fresh.opportunity.id);

  const nonStaleOnly = await listDemandOpportunities(db, "creator_1", { includeStale: false });
  assert.equal(nonStaleOnly.opportunities.length, 1);
});

test("Prompt 21: outreach stays draft-only, CRM promotion is opt-in, owner isolation and rate limits enforced", async () => {
  resetDemandRateLimitsForTesting();
  const db = createMockDb();
  const { opportunity } = await recordDemandOpportunity(db, "creator_1", {
    observedText: "What do you use to organize recurring audience questions?",
    authorLabel: "@sam",
    topic: "content workflow"
  });

  // Cross-account access denied
  await assert.rejects(
    () => updateDemandOpportunityStatus(db, "intruder", opportunity.id, { status: "dismissed" }),
    (e: any) => e instanceof DemandTopicError && e.status === 403
  );

  // Draft-only reply with optional CRM promotion
  const res = await generateContextualOutreachDraft(db, "creator_1", opportunity.id, {
    offerTitle: "Creator Workflow Kit",
    promoteToCrm: true,
    contactName: "Sam",
    contactHandle: "@sam"
  });
  assert.equal(res.draft.deliveryMode, "draft_only");
  assert.equal(res.draft.sent, false);
  assert.ok(res.crmContactId);
  assert.ok(db.store.has(`${CRM_CONTACTS_COLLECTION}/${res.crmContactId}`));

  // Rate limits enforced
  for (let i = 0; i < DEMAND_RATE_LIMIT_PER_MIN - 1; i++) {
    await recordDemandOpportunity(db, "creator_1", {
      observedText: `Unique observed question number ${i} about creator workflows?`
    });
  }
  await assert.rejects(
    () => recordDemandOpportunity(db, "creator_1", { observedText: "One more question over the rate limit?" }),
    (e: any) => e instanceof DemandTopicError && e.status === 429
  );
});
