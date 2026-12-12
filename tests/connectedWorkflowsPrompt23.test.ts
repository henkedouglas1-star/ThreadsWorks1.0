import test from "node:test";
import assert from "node:assert/strict";
import {
  CONNECTED_HANDOFF_SCHEMA_VERSION,
  ConnectedWorkflowError,
  dispatchTypedHandoff,
  listProjectWorkflowHistory,
  resolveCanonicalAppDeepLink,
  transitionHandoffStatus
} from "../server/connectedWorkflowsService";

function createMockDb() {
  const store = new Map<string, Record<string, any>>();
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
        doc(id: string) {
          const key = `${col}/${id}`;
          return {
            id,
            async get() {
              const d = store.get(key);
              return { exists: Boolean(d), id, data: () => (d ? structuredClone(d) : undefined) };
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

test("Prompt 23: end-to-end draft handoffs preserve origin/version refs, deduplicate, and block unauthorized external side effects", async () => {
  const db = createMockDb();

  // Attempting auto-publish bypass is blocked (403)
  await assert.rejects(
    () =>
      dispatchTypedHandoff(db, "creator_1", {
        sourceAppId: "offerworks",
        destinationAppId: "threadsworks",
        entityType: "offer",
        entityId: "offer_1",
        autoPublishExternal: true
      }),
    (e: any) => e instanceof ConnectedWorkflowError && e.status === 403
  );

  // Valid offer -> product -> marketplace -> promotion chain
  const step1 = await dispatchTypedHandoff(db, "creator_1", {
    sourceAppId: "offerworks",
    destinationAppId: "productworks",
    projectId: "proj_alpha",
    entityType: "offer",
    entityId: "offer_1",
    entityVersion: 2,
    contextSourceIds: ["biz_profile_1"],
    idempotencyKey: "offer1-to-prod"
  });
  assert.equal(step1.deduplicated, false);
  assert.equal(step1.handoff.schemaVersion, CONNECTED_HANDOFF_SCHEMA_VERSION);
  assert.equal(step1.handoff.deliveryMode, "draft_only");
  assert.equal(step1.handoff.entityVersion, 2);
  assert.ok(step1.handoff.deepLinkPath.startsWith("/apps/productworks?"));

  // Idempotent replay produces zero duplicate records
  const replay = await dispatchTypedHandoff(db, "creator_1", {
    sourceAppId: "offerworks",
    destinationAppId: "productworks",
    projectId: "proj_alpha",
    entityType: "offer",
    entityId: "offer_1",
    entityVersion: 2,
    idempotencyKey: "offer1-to-prod"
  });
  assert.equal(replay.deduplicated, true);
  assert.equal(replay.handoff.id, step1.handoff.id);

  // Demand -> Responder -> CRM and Academy -> Action flows
  const demandStep = await dispatchTypedHandoff(db, "creator_1", {
    sourceAppId: "topicsniper",
    destinationAppId: "responder",
    projectId: "proj_alpha",
    entityType: "demand_opportunity",
    entityId: "opp_1"
  });
  assert.equal(demandStep.handoff.sourceAppId, "demandworks");
  assert.equal(demandStep.handoff.destinationAppId, "post-responder");

  const academyStep = await dispatchTypedHandoff(db, "creator_1", {
    sourceAppId: "academy",
    destinationAppId: "offerworks",
    projectId: "proj_alpha",
    entityType: "lesson",
    entityId: "lesson_first_offer"
  });
  assert.equal(academyStep.handoff.status, "draft_ready");

  const history = await listProjectWorkflowHistory(db, "creator_1", "proj_alpha");
  assert.equal(history.length, 3);
});

test("Prompt 23: cross-account isolation, retry/cancel recovery, and canonical alias deep links", async () => {
  const db = createMockDb();
  const { handoff } = await dispatchTypedHandoff(db, "creator_1", {
    sourceAppId: "growthworks",
    destinationAppId: "threadsworks",
    projectId: "proj_beta",
    entityType: "growth_experiment",
    entityId: "exp_1"
  });

  // Cross-account transition denied
  await assert.rejects(
    () => transitionHandoffStatus(db, "intruder", handoff.id, "cancel"),
    (e: any) => e instanceof ConnectedWorkflowError && e.status === 403
  );

  // Failure -> retry -> complete recovery
  const failed = await transitionHandoffStatus(db, "creator_1", handoff.id, "fail", "Transient draft error");
  assert.equal(failed.status, "failed");
  const retried = await transitionHandoffStatus(db, "creator_1", handoff.id, "retry");
  assert.equal(retried.status, "draft_ready");
  assert.equal(retried.attemptCount, 2);
  const completed = await transitionHandoffStatus(db, "creator_1", handoff.id, "complete");
  assert.equal(completed.status, "completed");

  // Completed handoff cannot be cancelled
  await assert.rejects(
    () => transitionHandoffStatus(db, "creator_1", handoff.id, "cancel"),
    (e: any) => e instanceof ConnectedWorkflowError && e.status === 409
  );

  // Legacy aliases map to canonical deep links
  assert.equal(resolveCanonicalAppDeepLink("marketplace", { entityId: "l1" }), "/apps/storeworks?recordId=l1");
  assert.equal(resolveCanonicalAppDeepLink("crm", { projectId: "p1" }), "/apps/salesworks?projectId=p1");
});
