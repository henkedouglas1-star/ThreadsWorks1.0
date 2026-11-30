import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { DEFAULT_BUSINESS_ID } from "../src/types/businessProfile";
import {
  CONTENT_PAYS_US_ACADEMY,
  CONTENT_PAYS_US_APPS,
  ECOSYSTEM_CATEGORY_TABS,
  FIRST_SALE_ENGINE_WORKFLOW,
  getAppsByCategory
} from "../src/data/contentPaysUsRegistry";
import {
  ECOSYSTEM_TOOL_REGISTRY,
  getToolDefinition,
  getToolsForApp
} from "../src/data/ecosystemToolRegistry";
import {
  buildProductPromotionPrompt,
  computeFirstSaleEngineState,
  evaluateAutomationPolicy,
  isEligibleVerifiedCreatorSale,
  validateAffiliateReferral
} from "../server/ecosystemDomainLogic";
import {
  ProjectOwnershipError,
  contributeSharedIntelligence,
  deleteSharedIntelligenceContribution,
  listSharedIntelligenceContributions,
  retrieveSharedIntelligenceContext,
  resolveProductBusinessId
} from "../server/sharedIntelligenceService";

/**
 * Lightweight in-memory Firestore test double implementing only the subset
 * used by sharedIntelligenceService (collection -> doc/where/limit/get/set/delete).
 */
function createMockFirestore(initialCollections: Record<string, Record<string, any>> = {}) {
  const store = new Map<string, Map<string, any>>();
  for (const [col, docs] of Object.entries(initialCollections)) {
    const map = new Map<string, any>();
    for (const [id, data] of Object.entries(docs)) {
      map.set(id, { ...data });
    }
    store.set(col, map);
  }

  let autoIdCounter = 1;
  const getColMap = (name: string) => {
    if (!store.has(name)) store.set(name, new Map());
    return store.get(name)!;
  };

  function makeQuery(colName: string, filters: Array<{ field: string; value: any }> = [], maxLimit?: number, cursor?: string | null) {
    return {
      where(field: string, _op: string, value: any) {
        return makeQuery(colName, [...filters, { field, value }], maxLimit, cursor);
      },
      orderBy() {
        return makeQuery(colName, filters, maxLimit, cursor);
      },
      startAfter(id: string) {
        return makeQuery(colName, filters, maxLimit, id);
      },
      limit(n: number) {
        return makeQuery(colName, filters, n, cursor);
      },
      async get() {
        const col = getColMap(colName);
        let entries = Array.from(col.entries()).filter(([, data]) =>
          filters.every((f) => data[f.field] === f.value)
        ).sort(([a], [b]) => a.localeCompare(b)).filter(([id]) => !cursor || id > cursor);
        if (typeof maxLimit === "number") entries = entries.slice(0, maxLimit);
        const docs = entries.map(([id, data]) => ({
          id,
          exists: true,
          ref: db.collection(colName).doc(id),
          data: () => ({ ...data })
        }));
        return {
          empty: docs.length === 0,
          size: docs.length,
          docs,
          forEach(cb: (d: any) => void) {
            docs.forEach(cb);
          }
        };
      }
    };
  }

  const db: any = {
    collection(colName: string) {
      return {
        ...makeQuery(colName),
        doc(id?: string) {
          const docId = id || `auto_${autoIdCounter++}`;
          return {
            id: docId,
            async get() {
              const col = getColMap(colName);
              const val = col.get(docId);
              return {
                id: docId,
                exists: val !== undefined,
                data: () => (val ? { ...val } : undefined)
              };
            },
            async set(data: any, opts?: { merge?: boolean }) {
              const col = getColMap(colName);
              if (opts?.merge && col.has(docId)) {
                col.set(docId, { ...col.get(docId), ...data });
              } else {
                col.set(docId, { ...data });
              }
            },
            async delete() {
              getColMap(colName).delete(docId);
            },
            collection(subName: string) {
              return db.collection(`${colName}/${docId}/${subName}`);
            }
          };
        },
        async add(data: any) {
          const docId = `auto_${autoIdCounter++}`;
          getColMap(colName).set(docId, { ...data });
          return { id: docId };
        }
      };
    }
  };

  return db;
}

test("Registry enforces exact 21 apps across 3 permanent categories and zero EmailWorks", () => {
  assert.equal(CONTENT_PAYS_US_APPS.length, 21);
  assert.deepEqual(
    ECOSYSTEM_CATEGORY_TABS.map((t) => t.id),
    ["Create & Sell", "Connect & Grow", "Automate & Scale"]
  );

  const createSell = getAppsByCategory("Create & Sell").map((a) => a.id);
  const connectGrow = getAppsByCategory("Connect & Grow").map((a) => a.id);
  const automateScale = getAppsByCategory("Automate & Scale").map((a) => a.id);

  assert.deepEqual(createSell, [
    "creatorworks",
    "demandworks",
    "offerworks",
    "productworks",
    "threadsworks",
    "contentworks",
    "funnelworks",
    "salesworks",
    "storeworks",
    "deliveryworks"
  ]);
  assert.deepEqual(connectGrow, [
    "communityworks",
    "meetingworks",
    "proofworks",
    "teamworks",
    "affiliateworks",
    "topic-sniper",
    "growthworks"
  ]);
  assert.deepEqual(automateScale, [
    "automationworks",
    "financeworks",
    "adsworks",
    "projectz"
  ]);

  assert.equal(CONTENT_PAYS_US_APPS.some((a) => a.id === "emailworks"), false);
  assert.equal(CONTENT_PAYS_US_ACADEMY.id, "academy");
  assert.equal(FIRST_SALE_ENGINE_WORKFLOW.id, "first-sale-engine");
});

test("Ecosystem Tool Registry covers all 21 apps and honestly gates external-provider tools", () => {
  for (const app of CONTENT_PAYS_US_APPS) {
    const tools = getToolsForApp(app.id);
    assert.ok(tools.length >= 1, `Expected at least 1 registered tool for ${app.id}`);
  }

  // External-provider tools must remain honestly gated as In Development
  for (const [appId, toolId] of [
    ["demandworks", "live_market_scrape"],
    ["funnelworks", "outbound_email_broadcast"],
    ["storeworks", "live_marketplace_checkout"],
    ["meetingworks", "live_audio_video_room"],
    ["adsworks", "live_ad_account_launch"]
  ]) {
    const tool = getToolDefinition(appId, toolId);
    assert.ok(tool, `Missing gated tool ${appId}/${toolId}`);
    assert.equal(tool!.availability, "In Development");
    assert.ok(tool!.availabilityNote && tool!.availabilityNote.length > 20);
  }

  assert.ok(ECOSYSTEM_TOOL_REGISTRY.length >= 30);
});

test("Shared Intelligence eliminates fabricated defaults, enforces ownership, deduplicates, and isolates Project Z", async () => {
  const db = createMockFirestore({
    users: {
      user_a: {
        email: "creatorA@example.com",
        offer: "First Sale Playbook",
        audience: "Solo creators",
        writingStyle: "Clear and practical"
      }
    },
    projects: {
      proj_a: { userId: "user_a", name: "Launch 1", objective: "First 10 sales", status: "active" },
      proj_b: { userId: "user_b", name: "Foreign Project", objective: "Secret", status: "active" }
    }
  });

  // 1. Zero fabricated metrics when analytics_posts is empty (previously fabricated 50 / 3.5)
  const ctx = await retrieveSharedIntelligenceContext(
    {
      userId: "user_a",
      appId: "growthworks",
      taskType: "growth_review",
      projectId: "proj_a",
      domains: ["identity", "business", "audience", "performance", "projects"]
    },
    db
  );
  assert.equal(ctx.performanceSignals?.hasRealMetrics, false);
  assert.equal(ctx.performanceSignals?.medianViews, null);
  assert.equal(ctx.performanceSignals?.avgEngagementRate, null);
  assert.equal(ctx.activeProject?.name, "Launch 1");

  // 2. Cross-user projectId MUST throw ProjectOwnershipError (HTTP 403)
  await assert.rejects(
    () =>
      retrieveSharedIntelligenceContext(
        {
          userId: "user_a",
          appId: "offerworks",
          taskType: "offer_blueprint",
          projectId: "proj_b",
          domains: ["projects"]
        },
        db
      ),
    (err: unknown) => err instanceof ProjectOwnershipError
  );

  // 3. Deduplication via SHA-256 fingerprint
  const first = await contributeSharedIntelligence(
    {
      userId: "user_a",
      sourceAppId: "offerworks",
      category: "offer",
      factType: "offer_blueprint",
      provenance: "user_provided_fact",
      data: { title: "Starter Playbook", price: "$29" }
    },
    db
  );
  const dup = await contributeSharedIntelligence(
    {
      userId: "user_a",
      sourceAppId: "offerworks",
      category: "offer",
      factType: "offer_blueprint",
      provenance: "user_provided_fact",
      data: { title: "Starter Playbook", price: "$29" }
    },
    db
  );
  assert.equal(first.deduplicated, false);
  assert.equal(dup.deduplicated, true);
  assert.equal(dup.id, first.id);

  // 4. Project Z isolation: Project Z contributions must NEVER appear in production app context
  const pz = await contributeSharedIntelligence(
    {
      userId: "user_a",
      sourceAppId: "projectz",
      category: "research",
      factType: "wild_experiment",
      provenance: "ai_hypothesis",
      data: { title: "Hypothetical $9999 experiment" }
    },
    db
  );
  assert.equal(pz.success, true);

  const prodCtx = await retrieveSharedIntelligenceContext(
    { userId: "user_a", appId: "productworks", taskType: "product_build", domains: ["identity"] },
    db
  );
  assert.equal(
    prodCtx.savedContributions.some((c) => c.sourceAppId === "projectz"),
    false,
    "Project Z contribution leaked into ProductWorks context!"
  );

  // 5. Creator memory inspect & delete (cross-user delete must throw ProjectOwnershipError)
  const list = await listSharedIntelligenceContributions("user_a", db);
  assert.equal(list.length, 2);
  await assert.rejects(
    () => deleteSharedIntelligenceContribution("user_b", first.id!, db),
    (err: unknown) => err instanceof ProjectOwnershipError
  );
  const delOwn = await deleteSharedIntelligenceContribution("user_a", first.id!, db);
  assert.equal(delOwn.deleted, true);
});

test("Shared Intelligence retrieves canonical ProductWorks assets and only approved knowledge for the requested business", async () => {
  const db = createMockFirestore({
    productworks_projects: {
      project_primary: { ownerId: "user_a", businessId: "primary", status: "ready" },
      project_other_business: { ownerId: "user_a", businessId: "second-business", status: "ready" },
      project_foreign: { ownerId: "user_b", businessId: "primary", status: "ready" }
    },
    productworks_products: {
      product_primary: {
        ownerId: "user_a", projectId: "project_primary", currentVersion: 3,
        blueprint: { title: "First Sale Guide", subtitle: "A practical guide" },
        targetAudience: "New creators", promisedOutcome: "Build a first offer", updatedAt: "2026-11-20T00:00:00.000Z"
      },
      product_other_business: {
        ownerId: "user_a", projectId: "project_other_business", currentVersion: 1,
        blueprint: { title: "Private second business product" }
      },
      product_foreign: {
        ownerId: "user_a", projectId: "project_foreign", currentVersion: 1,
        blueprint: { title: "Foreign project product" }
      }
    },
    productworks_knowledge: {
      approved_primary: {
        ownerId: "user_a", businessId: "primary", sourceProjectId: "project_primary", sourceUnitId: "unit_1",
        approvalStatus: "approved", type: "framework", content: "Use one practical promise.", updatedAt: "2026-11-21T00:00:00.000Z"
      },
      pending_primary: {
        ownerId: "user_a", businessId: "primary", sourceProjectId: "project_primary", sourceUnitId: "unit_2",
        approvalStatus: "pending", type: "fact", content: "Not yet approved."
      },
      approved_other_business: {
        ownerId: "user_a", businessId: "second-business", sourceProjectId: "project_other_business", sourceUnitId: "unit_3",
        approvalStatus: "approved", type: "fact", content: "Second business only."
      }
    },
    "funnelworks_projects/user_a/projects": {
      legacy_product: { title: "Legacy product", audience: "Creators", outcome: "Start selling", price: "$29", version: 2 }
    }
  });

  const primary = await retrieveSharedIntelligenceContext(
    { userId: "user_a", appId: "threadsworks", taskType: "content_plan", businessId: "primary", domains: ["products"] },
    db
  );
  assert.deepEqual(primary.savedProducts?.items.map((product) => product.id).sort(), ["legacy_product", "product_primary"]);
  assert.equal(primary.savedProducts?.items.find((product) => product.id === "product_primary")?.version, 3);
  assert.deepEqual(primary.approvedProductKnowledge?.items.map((item) => item.id), ["approved_primary"]);
  assert.equal(await resolveProductBusinessId(db as any, "user_a", "product_primary"), "primary");
  await assert.rejects(() => resolveProductBusinessId(db as any, "user_b", "product_primary"), ProjectOwnershipError);
  await assert.rejects(() => resolveProductBusinessId(db as any, "user_a", "product_foreign"), ProjectOwnershipError);

  const second = await retrieveSharedIntelligenceContext(
    { userId: "user_a", appId: "threadsworks", taskType: "content_plan", businessId: "second-business", domains: ["products"] },
    db
  );
  assert.deepEqual(second.savedProducts?.items.map((product) => product.id), ["product_other_business"]);
  assert.deepEqual(second.approvedProductKnowledge?.items.map((item) => item.id), ["approved_other_business"]);
  assert.equal(second.savedProducts?.items.some((product) => product.id === "legacy_product"), false);
});

test("First Sale Engine enforces strict verified-sale exclusions and dynamically computes milestones", () => {
  // Strictly excluded transactions
  assert.equal(
    isEligibleVerifiedCreatorSale({
      id: "t1",
      sellerUid: "u1",
      buyerUid: "u2",
      amountCents: 2900,
      status: "verified",
      isTestTransaction: true,
      source: "manual"
    }).eligible,
    false
  );
  assert.equal(
    isEligibleVerifiedCreatorSale({
      id: "t2",
      sellerUid: "u1",
      buyerUid: "u1",
      amountCents: 2900,
      status: "verified",
      isTestTransaction: false,
      source: "manual"
    }).eligible,
    false
  );
  assert.equal(
    isEligibleVerifiedCreatorSale({
      id: "t3",
      sellerUid: "u1",
      buyerUid: "u2",
      amountCents: 2900,
      status: "refunded",
      isTestTransaction: false,
      source: "manual"
    }).eligible,
    false
  );
  assert.equal(
    isEligibleVerifiedCreatorSale({
      id: "t4",
      sellerUid: "u1",
      buyerUid: "u2",
      amountCents: 1900,
      status: "paid",
      isTestTransaction: false,
      source: "threadsworks_saas_subscription"
    }).eligible,
    false
  );

  // Legitimate verified creator sale
  assert.equal(
    isEligibleVerifiedCreatorSale({
      id: "t5",
      sellerUid: "u1",
      buyerUid: "buyer_real_99",
      amountCents: 2900,
      status: "verified",
      isTestTransaction: false,
      source: "creator_store"
    }).eligible,
    true
  );

  // Dynamic milestone progression skips already-completed steps
  const state = computeFirstSaleEngineState({
    hasCreatorProfile: true,
    hasDemandResearch: true,
    hasOfferBlueprint: true,
    hasDigitalProduct: false,
    hasProductPromotionDrafts: false,
    hasThreadsContent: true,
    hasFunnelOrLeadAsset: false,
    hasCrmLeads: false,
    hasDiscoveryMeetings: false,
    hasStoreListing: false,
    hasDeliverySetup: false,
    hasProofItem: false,
    verifiedCreatorSalesCount: 0,
    excludedSalesCount: 1
  });
  assert.equal(state.totalMilestones, 12);
  assert.equal(state.completedCount, 4);
  assert.equal(state.nextRecommendedMilestone?.id, "product_creation");
  assert.equal(state.excludedSalesCount, 1);
});

test("ProductWorks automatic promotion prompt strictly grounds price & URL without inventing facts", () => {
  const withoutPriceOrUrl = buildProductPromotionPrompt({
    title: "Threads Growth Checklist",
    audience: "Solo creators",
    outcome: "Publish 5 clear posts a week",
    playbookSummary: "Step 1: Lock your hook\nStep 2: Keep one idea per post"
  });
  assert.match(withoutPriceOrUrl, /DO NOT invent or mention any dollar amount or price/i);
  assert.match(withoutPriceOrUrl, /DO NOT invent or include any website URL or link/i);
  assert.match(withoutPriceOrUrl, /DO NOT invent customer testimonials/i);

  const withPriceAndUrl = buildProductPromotionPrompt({
    title: "Threads Growth Checklist",
    price: "$29",
    url: "https://threadsworks.com/productworks"
  });
  assert.match(withPriceAndUrl, /exact provided price: \$29/);
  assert.match(withPriceAndUrl, /ONLY this exact URL: https:\/\/threadsworks\.com\/productworks/);
});

test("AutomationWorks policy blocks unsafe external actions, enforces approval gates, and bounds retries", () => {
  const blockedPublish = evaluateAutomationPolicy({
    actionType: "publish_to_threads_external",
    requiresApproval: false,
    approvedByUser: true,
    maxRetries: 99
  });
  assert.equal(blockedPublish.allowed, false);
  assert.equal(blockedPublish.status, "BLOCKED_EXTERNAL_APPROVAL_REQUIRED");
  assert.equal(blockedPublish.boundedMaxRetries, 3);

  const pendingGate = evaluateAutomationPolicy({
    actionType: "prepare_promo_brief",
    requiresApproval: true,
    approvedByUser: false,
    maxRetries: -5
  });
  assert.equal(pendingGate.allowed, false);
  assert.equal(pendingGate.status, "PENDING_APPROVAL");
  assert.equal(pendingGate.boundedMaxRetries, 0);

  const allowedSafe = evaluateAutomationPolicy({
    actionType: "prepare_promo_brief",
    requiresApproval: true,
    approvedByUser: true,
    maxRetries: 2
  });
  assert.equal(allowedSafe.allowed, true);
  assert.equal(allowedSafe.status, "READY");
  const unknown = evaluateAutomationPolicy({ actionType: "unregistered" as never, requiresApproval: false });
  assert.equal(unknown.allowed, false);
  assert.equal(unknown.status, "BLOCKED_UNSUPPORTED_ACTION");
});

test("AffiliateWorks referral validation strictly blocks self-referrals by UID or email", () => {
  assert.equal(validateAffiliateReferral("uid_1", "uid_1").valid, false);
  assert.equal(
    validateAffiliateReferral("uid_1", "uid_2", "Creator@Example.com", "creator@example.com").valid,
    false
  );
  assert.equal(
    validateAffiliateReferral("uid_1", "uid_2", "partner@example.com", "buyer@example.com").valid,
    true
  );
});

test("Shared Intelligence consumes the complete paginated historical index beyond legacy 15/30-row samples", async () => {
  const userId = "history-owner";
  const businessId = DEFAULT_BUSINESS_ID;
  const backfillId = createHash("sha256").update(`${userId}\u0000${businessId}`).digest("hex");
  const index: Record<string, any> = {};
  for (let i = 1; i <= 35; i++) {
    index[`post-${String(i).padStart(2, "0")}`] = {
      schemaVersion: 2,
      ownerId: userId,
      businessId,
      sourceCollection: "posts",
      sourceId: `source-${i}`,
      platformIds: [`source-${i}`, `platform-${i}`],
      topic: `Topic ${i}`,
      ...(i === 2 ? { status: "published", textSummary: "A short historical post; contact jane@example.com at 555-123-4567 https://private.example", isFavorite: true } : {}),
      publishedAt: `2026-11-${String((i % 28) + 1).padStart(2, "0")}T00:00:00Z`
    };
  }
  index["duplicate-import"] = {
    schemaVersion: 2,
    ownerId: userId,
    businessId,
    sourceCollection: "posts",
    sourceId: "duplicate-source",
    platformIds: ["duplicate-source", "platform-1"],
    topic: "Duplicate import topic",
    publishedAt: "2026-11-30T00:00:00Z"
  };
  for (let i = 1; i <= 34; i++) {
    index[`metric-${String(i).padStart(2, "0")}`] = {
      schemaVersion: 2,
      ownerId: userId,
      businessId,
      sourceCollection: "analytics_posts",
      sourceId: `metric-source-${i}`,
      linkedPostId: `source-${i}`,
      status: "published",
      metricsAvailable: true,
      metrics: { views: i, likes: 2, replies: 1, reposts: 1, quotes: 0 },
      metricFieldAvailability: { views: true, likes: true, replies: true, reposts: true, quotes: true },
      observedAt: i === 2 ? "2026-11-01T00:00:00Z" : "2026-11-29T00:00:00Z",
      metricFreshness: i === 2 ? "stale" : "current"
    };
  }
  index["metric-duplicate-latest"] = {
    schemaVersion: 2,
    ownerId: userId,
    businessId,
    sourceCollection: "analytics_posts",
    sourceId: "metric-source-duplicate",
    linkedPostId: "source-1",
    status: "published",
    metricsAvailable: true,
    metrics: { views: 10000, likes: 2, replies: 1, reposts: 1, quotes: 0 },
    metricFieldAvailability: { views: true, likes: true, replies: true, reposts: true, quotes: true },
    observedAt: "2026-11-30T00:00:00Z"
  };
  index["foreign-business"] = {
    schemaVersion: 2,
    ownerId: userId,
    businessId: "another-business",
    sourceCollection: "posts",
    sourceId: "private-to-other-business",
    topic: "Must not leak"
  };
  const db = createMockFirestore({
    shared_intelligence_backfill_runs: {
      [backfillId]: { userId, businessId, schemaVersion: 2, status: "complete" }
    },
    shared_intelligence_historical_content: index
  });
  const result = await retrieveSharedIntelligenceContext({
    userId,
    appId: "threadsworks",
    businessId,
    taskType: "write a post",
    domains: ["content", "performance"]
  }, db);

  assert.equal(result.contentContext?.historySource, "complete_historical_index");
  assert.equal(result.contentContext?.totalSavedPosts, 35);
  assert.equal(result.contentContext?.recentTopics.includes("Must not leak"), false);
  const example = result.contentContext?.examples?.find((item) => item.sourcePostId === "source-2");
  assert.equal(example?.textSnippet, "A short historical post; contact [email] at [phone] [link]");
  assert.equal(example?.isFavorite, true);
  assert.equal(example?.metrics?.views, 2);
  assert.equal(result.performanceSignals?.analyzedPostsCount, 34);
  assert.equal(result.performanceSignals?.medianViews, 19);
  assert.equal(result.performanceSignals?.topPerformingTopics.length, 3);
  assert.equal(result.performanceSignals?.staleMetricsCount, 1);
  assert.equal(result.performanceSignals?.historySource, "complete_historical_index");
});

 test("Brain memory rejects missing projects and separates experimental and production facts", async () => {
 const db = createMockFirestore({ projects: { p1: { userId: "user_a" }, p2: { userId: "user_a" } } });
 const fact = { userId: "user_a", sourceAppId: "offerworks", category: "offer" as const, factType: "note", data: { title: "Same idea" } };
 await assert.rejects(() => contributeSharedIntelligence({ ...fact, projectId: "missing" }, db), ProjectOwnershipError);
 const first = await contributeSharedIntelligence({ ...fact, projectId: "p1" }, db);
 const second = await contributeSharedIntelligence({ ...fact, projectId: "p2" }, db);
 const experiment = await contributeSharedIntelligence({ ...fact, projectId: "p1", sourceAppId: "projectz" }, db);
 assert.notEqual(first.id, second.id);
 assert.notEqual(first.id, experiment.id);
 const repeat = await contributeSharedIntelligence({ ...fact, projectId: "p1" }, db);
 assert.equal(repeat.id, first.id);
 });

 test("Brain validates selected project ownership and business even when project details are not requested", async () => {
 const db = createMockFirestore({ projects: { foreign: { userId: "user_b" }, other: { userId: "user_a", businessId: "second-business" } } });
 for (const projectId of ["foreign", "other", "missing"]) {
 await assert.rejects(() => retrieveSharedIntelligenceContext({ userId: "user_a", appId: "threadsworks", taskType: "content_plan", businessId: "primary", projectId, domains: ["identity"] }, db), ProjectOwnershipError);
 }
 });

 test("Brain reads current opted-in app assets without mixing businesses or experiments", async () => {
 const db = createMockFirestore({ ecosystem_assets: {
 current: { userId: "user_a", appId: "offerworks", businessId: "primary", contributeToIntelligence: true, title: "Revised offer", version: 2, sections: { offer: "Current" } },
 private: { userId: "user_a", appId: "offerworks", contributeToIntelligence: false },
 other: { userId: "user_a", appId: "offerworks", businessId: "other", contributeToIntelligence: true },
 experiment: { userId: "user_a", appId: "projectz", contributeToIntelligence: true },
 foreign: { userId: "user_b", appId: "offerworks", contributeToIntelligence: true }
 } });
 const ctx = await retrieveSharedIntelligenceContext({ userId: "user_a", appId: "threadsworks", taskType: "content_plan", domains: ["identity"] }, db);
 assert.deepEqual(ctx.savedContributions.map(c => c.id), ["current"]);
 assert.equal(ctx.savedContributions[0].data.version, 2);
 });

 test("Brain finds approved assets beyond the first page and respects revocation and deletion", async () => {
 const assets: Record<string, any> = {};
 for (let i = 0; i < 65; i++) assets["a" + String(i).padStart(3, "0")] = { userId: "user_a", appId: "offerworks", contributeToIntelligence: false };
 assets.z_approved = { userId: "user_a", appId: "offerworks", contributeToIntelligence: true, title: "Approved offer", version: 1, sections: { offer: "Current" } };
 const db = createMockFirestore({ ecosystem_assets: assets });
 const read = () => retrieveSharedIntelligenceContext({ userId: "user_a", appId: "threadsworks", taskType: "content_plan", domains: ["identity"] }, db);
 assert.deepEqual((await read()).savedContributions.map(c => c.id), ["z_approved"]);
 const ref = db.collection("ecosystem_assets").doc("z_approved");
 await ref.set({ contributeToIntelligence: false }, { merge: true });
 assert.deepEqual((await read()).savedContributions, []);
 await ref.set({ contributeToIntelligence: true, version: 2 }, { merge: true });
 assert.equal((await read()).savedContributions[0].data.version, 2);
 await ref.delete();
 assert.deepEqual((await read()).savedContributions, []);
 });
