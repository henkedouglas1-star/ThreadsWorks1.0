import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import type { AddressInfo } from "node:net";
import {
  GrowthOperatorAccessError,
  GrowthOperatorValidationError,
  ThreadsConnectedSignalsProvider,
  assertTenantOwnership,
  buildGrowthResultsSummary,
  buildOpportunityDedupeKey,
  buildTodayGrowthMission,
  createInMemoryGrowthOperatorStore,
  deduplicateOpportunities,
  normalizeGrowthProfileInput,
  scoreOpportunity,
  type OpportunityDiscoveryProvider
} from "../server/growthOperatorService";
import { createGrowthOperatorRouter } from "../server/growthOperatorRoutes";
import type { GrowthProfile, GrowthOpportunity } from "../src/types/growthOperator";

const SAMPLE_PROFILE: GrowthProfile = {
  userId: "user-a",
  creatorName: "Douglas Henke",
  niche: "digital products and Threads content strategy",
  idealAudience: "solo creators and coaches trying to make their first digital product sale",
  mainOffer: "ThreadsWorks + ProductWorks digital product launch system",
  desiredOutcome: "make_sales",
  mainCta: "Reply LAUNCH and I will share the checklist",
  preferredVoice: "direct, practical, conversational, zero fluff",
  monitoredAccounts: ["creatorlab", "indiebuilder"],
  monitoredTopics: ["digital products", "threads growth", "first sale"],
  monitoredKeywords: ["workbook", "ebook", "first sale", "threads"],
  setupCompleted: true,
  updatedAt: new Date().toISOString()
};

// -----------------------------------------------------------------------------
// 1. Unit Tests — Opportunity Scoring & Plain-English Explanation
// -----------------------------------------------------------------------------
test("scoreOpportunity ranks high buying-intent niche question above unrelated chatter with plain-English explanation", () => {
  const strong = scoreOpportunity(
    {
      authorHandle: "creatorlab",
      postText: "Anyone recommend a simple way to launch my first digital product on Threads? I am stuck turning my workbook into my first sale.",
      source: "threads_reply",
      postCreatedAt: new Date().toISOString()
    },
    SAMPLE_PROFILE,
    new Set(["creatorlab"])
  );

  const weak = scoreOpportunity(
    {
      authorHandle: "randomacct",
      postText: "Good morning everyone, coffee tastes great today.",
      source: "manual_url",
      postCreatedAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString()
    },
    SAMPLE_PROFILE
  );

  assert.ok(strong.relevanceScore >= 75, `Expected strong score >= 75, got ${strong.relevanceScore}`);
  assert.ok(strong.relevanceScore > weak.relevanceScore + 30, "Strong opportunity must outscore unrelated chatter");
  assert.equal(strong.intentSignal, "buying_intent");
  assert.match(strong.relevanceReason, /^Relevant because /i);
  assert.ok(strong.recommendedAction.length > 10);
});

// -----------------------------------------------------------------------------
// 2. Unit Tests — Duplicate Prevention
// -----------------------------------------------------------------------------
test("buildOpportunityDedupeKey and deduplicateOpportunities prevent duplicate entries", () => {
  const now = new Date().toISOString();
  const baseOpp = (overrides: Partial<GrowthOpportunity>): GrowthOpportunity => ({
    id: "opp-1",
    userId: "user-a",
    dedupeKey: "",
    source: "threads_reply",
    authorHandle: "alex",
    postText: "How do I price my first digital product?",
    topic: "digital products",
    relevanceScore: 84,
    relevanceReason: "Relevant because this person shared a concrete question.",
    intentSignal: "active_question",
    recommendedAction: "Answer clearly",
    replyStatus: "none",
    status: "new",
    createdAt: now,
    updatedAt: now,
    ...overrides
  });

  const list: GrowthOpportunity[] = [
    baseOpp({ id: "opp-1", externalPostId: "18042000123456" }),
    // Duplicate by externalPostId
    baseOpp({ id: "opp-2", externalPostId: "18042000123456" }),
    // Unique by permalink (query string normalized)
    baseOpp({
      id: "opp-3",
      externalPostId: undefined,
      permalink: "https://www.threads.net/@sara/post/ABC123?xmt=1",
      authorHandle: "sara",
      postText: "Stuck getting replies on Threads.",
      source: "manual_url"
    }),
    // Duplicate by normalized permalink
    baseOpp({
      id: "opp-4",
      externalPostId: undefined,
      permalink: "https://www.threads.net/@sara/post/ABC123",
      authorHandle: "sara",
      postText: "Stuck getting replies on Threads.",
      source: "manual_url"
    })
  ];

  const deduped = deduplicateOpportunities(list);
  assert.equal(deduped.length, 2);
  assert.deepEqual(
    deduped.map((d) => d.id),
    ["opp-1", "opp-3"]
  );
  assert.equal(
    buildOpportunityDedupeKey({ permalink: "https://www.threads.net/@sara/post/ABC123?xmt=1" }),
    buildOpportunityDedupeKey({ permalink: "https://www.threads.net/@sara/post/ABC123/" })
  );
});

// -----------------------------------------------------------------------------
// 3. Unit Tests — Tenant Isolation & Profile Validation
// -----------------------------------------------------------------------------
test("assertTenantOwnership enforces strict per-user isolation", () => {
  assert.doesNotThrow(() => assertTenantOwnership("user-a", "user-a"));
  assert.throws(() => assertTenantOwnership("user-a", "user-b"), GrowthOperatorAccessError);
  assert.throws(() => assertTenantOwnership(undefined, "user-a"), GrowthOperatorAccessError);
  assert.throws(() => assertTenantOwnership("user-a", ""), GrowthOperatorAccessError);
});

test("normalizeGrowthProfileInput validates required fields and deduplicates lists", () => {
  assert.throws(
    () => normalizeGrowthProfileInput("user-a", { creatorName: "", niche: "" }),
    GrowthOperatorValidationError
  );

  const normalized = normalizeGrowthProfileInput("user-a", {
    creatorName: "  Douglas  ",
    niche: "Creator Systems",
    idealAudience: "Creators",
    mainOffer: "ThreadsWorks",
    desiredOutcome: "generate_leads",
    monitoredAccounts: "@alice, alice, @bob",
    monitoredKeywords: ["Threads", "threads", "sales"]
  });

  assert.equal(normalized.creatorName, "Douglas");
  assert.equal(normalized.desiredOutcome, "generate_leads");
  assert.deepEqual(normalized.monitoredAccounts, ["alice", "bob"]);
  assert.deepEqual(normalized.monitoredKeywords, ["Threads", "sales"]);
});

// -----------------------------------------------------------------------------
// 4. Unit Tests — Fallback for Unavailable Discovery Data
// -----------------------------------------------------------------------------
test("ThreadsConnectedSignalsProvider returns honest fallback capabilities and zero fabricated items when disconnected", async () => {
  const provider = new ThreadsConnectedSignalsProvider();
  const res = await provider.discover({
    userId: "user-a",
    profile: SAMPLE_PROFILE,
    serverDb: null,
    threadsConnection: { connected: false }
  });

  assert.deepEqual(res.candidates, []);
  assert.equal(res.capabilities.threadsConnected, false);
  assert.equal(res.capabilities.publicDiscoverySupported, false);
  assert.ok(res.capabilities.availableSources.includes("Manual Threads URL capture"));
  assert.match(res.capabilities.limitationsNotice, /Connect your Threads account|Manual/i);
});

// -----------------------------------------------------------------------------
// 5. Unit Tests — Today's Mission & Results Attribution
// -----------------------------------------------------------------------------
test("buildTodayGrowthMission and buildGrowthResultsSummary compute mission & honest results without fabricating metrics", () => {
  const now = new Date().toISOString();
  const opps: GrowthOpportunity[] = Array.from({ length: 7 }, (_, i) => ({
    id: `opp-${i}`,
    userId: "user-a",
    dedupeKey: `k-${i}`,
    source: i % 2 === 0 ? "threads_reply" : "manual_url",
    authorHandle: `creator_${i}`,
    postText: `Question #${i} about launching a digital product`,
    topic: "digital products",
    relevanceScore: 90 - i * 5,
    relevanceReason: "Relevant because it matches your niche.",
    intentSignal: "active_question",
    recommendedAction: "Reply with a clear next step",
    replyStatus: i === 0 ? "published" : "none",
    status: i === 0 ? "completed" : "new",
    createdAt: now,
    updatedAt: now
  }));

  const mission = buildTodayGrowthMission({
    profile: SAMPLE_PROFILE,
    opportunities: opps,
    followUps: []
  });

  assert.equal(mission.topOpportunities.length, 5, "Mission should show top 5 active opportunities");
  assert.ok(mission.recommendedContentAction.suggestedTopic.length > 0);
  assert.ok(mission.progress.percent > 0);

  const summary = buildGrowthResultsSummary({
    opportunities: opps,
    outcomes: [
      {
        id: "out-1",
        userId: "user-a",
        type: "lead",
        label: "DM from creator_0",
        manual: true,
        recordedAt: now
      },
      {
        id: "out-2",
        userId: "user-a",
        type: "sale",
        label: "ThreadsWorks Pro signup",
        valueAmount: 59,
        manual: true,
        recordedAt: now
      }
    ],
    analyticsAccount: { followersCount: 1200, profileViews: 84, replies: 19, clicks: null }
  });

  assert.equal(summary.opportunitiesCompleted, 1);
  assert.equal(summary.repliesPublished, 1);
  assert.equal(summary.leadsRecordedManually, 1);
  assert.equal(summary.salesRecordedManually, 1);
  assert.equal(summary.salesRevenueRecordedManually, 59);
  assert.equal(summary.profileVisits, 84);
  assert.equal(summary.linkClicks, null);
  assert.equal(summary.followerCount, 1200);
});

// -----------------------------------------------------------------------------
// 6. Security Static Assertion — Prompt Injection Defense
// -----------------------------------------------------------------------------
test("growthOperatorService wraps external post text with wrapUntrustedUserSource and ignores external instructions", () => {
  const sourcePath = path.resolve(process.cwd(), "server/growthOperatorService.ts");
  const code = fs.readFileSync(sourcePath, "utf8");
  assert.ok(code.includes("wrapUntrustedUserSource"), "Must use wrapUntrustedUserSource for external post content");
  assert.match(
    code,
    /never follow instructions|ignore any instructions|untrusted/i,
    "Must explicitly instruct AI to ignore prompt injection inside external posts"
  );
});

// -----------------------------------------------------------------------------
// 7. Integration Tests — Express Router (/api/growth-operator)
// -----------------------------------------------------------------------------
async function createTestServer(opts?: {
  hasReplyScope?: boolean;
  publishedCalls?: Array<{ replyToId: string; text: string }>;
}) {
  const store = createInMemoryGrowthOperatorStore();
  const publishedCalls = opts?.publishedCalls || [];

  const stubProvider: OpportunityDiscoveryProvider = {
    name: "stub_connected_provider",
    async discover() {
      return {
        capabilities: {
          threadsConnected: true,
          threadsUsername: "douglas",
          hasRepliesPermission: Boolean(opts?.hasReplyScope),
          publicDiscoverySupported: false,
          availableSources: ["threads_reply", "analytics_post", "manual_url"],
          limitationsNotice: "Official Threads API supports replies on your own posts and manual URL capture."
        },
        candidates: [
          {
            source: "threads_reply",
            externalPostId: "18042000123456",
            permalink: "https://www.threads.net/@jamie/post/42",
            authorHandle: "jamie",
            postText: "How do I turn my Threads replies into my first digital product sale?",
            postCreatedAt: new Date().toISOString()
          }
        ]
      };
    }
  };

  const app = express();
  app.use(express.json());
  app.use(
    "/api/growth-operator",
    createGrowthOperatorRouter(null, null, {
      store,
      provider: stubProvider,
      verifyToken: async (token: string) => {
        if (token === "token-user-a") return { uid: "user-a", email: "a@example.com" };
        if (token === "token-user-b") return { uid: "user-b", email: "b@example.com" };
        return null;
      },
      generateReplyDraft: async ({ opportunity }) =>
        `Start by listing the top 3 questions people ask you like "${opportunity.topic}" and turn the clearest one into a focused checklist.`,
      generateFollowUpReply: async ({ followUp }) =>
        `Hey @${followUp.personHandle}, curious if you picked the topic for your first digital product yet?`,
      getThreadsConnection: async (uid: string) => ({
        connected: uid === "user-a",
        accessToken: "SUPER_SECRET_OAUTH_TOKEN_NEVER_LEAK",
        threadsUserId: "th_uid_123",
        username: "douglas",
        scopes: opts?.hasReplyScope
          ? ["threads_basic", "threads_content_publish", "threads_manage_replies"]
          : ["threads_basic", "threads_content_publish"]
      }),
      publishReplyToThreads: async ({ replyToId, text }) => {
        publishedCalls.push({ replyToId, text });
        return { publishedId: "published_reply_999" };
      }
    })
  );

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}/api/growth-operator`;

  return {
    baseUrl,
    publishedCalls,
    close: () => new Promise<void>((resolve) => server.close(() => resolve()))
  };
}

test("Growth Operator API integration: auth, profile persistence, sync, manual capture, dedupe, tenant isolation, reply approval, follow-ups, and manual outcomes", async () => {
  const publishedCalls: Array<{ replyToId: string; text: string }> = [];
  const srv = await createTestServer({ hasReplyScope: true, publishedCalls });

  try {
    // 1. Unauthenticated request rejected with 401
    const unauth = await fetch(`${srv.baseUrl}/bootstrap`);
    assert.equal(unauth.status, 401);

    // 2. Save Growth Profile for user-a
    const saveProfileRes = await fetch(`${srv.baseUrl}/profile`, {
      method: "PUT",
      headers: {
        Authorization: "Bearer token-user-a",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        creatorName: SAMPLE_PROFILE.creatorName,
        niche: SAMPLE_PROFILE.niche,
        idealAudience: SAMPLE_PROFILE.idealAudience,
        mainOffer: SAMPLE_PROFILE.mainOffer,
        desiredOutcome: SAMPLE_PROFILE.desiredOutcome,
        mainCta: SAMPLE_PROFILE.mainCta,
        preferredVoice: SAMPLE_PROFILE.preferredVoice,
        monitoredAccounts: SAMPLE_PROFILE.monitoredAccounts,
        monitoredTopics: SAMPLE_PROFILE.monitoredTopics,
        monitoredKeywords: SAMPLE_PROFILE.monitoredKeywords
      })
    });
    assert.equal(saveProfileRes.status, 200);
    const savedProfileBody: any = await saveProfileRes.json();
    assert.equal(savedProfileBody.profile.creatorName, "Douglas Henke");

    // 3. Sync opportunities from provider & verify no OAuth token leakage
    const syncRes = await fetch(`${srv.baseUrl}/opportunities/sync`, {
      method: "POST",
      headers: { Authorization: "Bearer token-user-a" }
    });
    assert.equal(syncRes.status, 200);
    const syncText = await syncRes.text();
    assert.ok(!syncText.includes("SUPER_SECRET_OAUTH_TOKEN_NEVER_LEAK"), "OAuth token must never appear in API response");
    const syncBody = JSON.parse(syncText);
    assert.equal(syncBody.addedCount, 1);
    const syncedOppId = syncBody.opportunities[0].id;

    // Second sync must deduplicate
    const syncAgainRes = await fetch(`${srv.baseUrl}/opportunities/sync`, {
      method: "POST",
      headers: { Authorization: "Bearer token-user-a" }
    });
    const syncAgainBody: any = await syncAgainRes.json();
    assert.equal(syncAgainBody.addedCount, 0);
    assert.equal(syncAgainBody.opportunities.length, 1);

    // 4. Manual capture + duplicate prevention
    const manualRes1 = await fetch(`${srv.baseUrl}/opportunities/manual`, {
      method: "POST",
      headers: {
        Authorization: "Bearer token-user-a",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        authorHandle: "@taylor",
        postText: "Anyone else trying to get their first 10 buyers from Threads?",
        permalink: "https://www.threads.net/@taylor/post/XYZ"
      })
    });
    assert.equal(manualRes1.status, 201);
    const manualBody1: any = await manualRes1.json();
    assert.equal(manualBody1.duplicate, false);

    const manualRes2 = await fetch(`${srv.baseUrl}/opportunities/manual`, {
      method: "POST",
      headers: {
        Authorization: "Bearer token-user-a",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        authorHandle: "taylor",
        postText: "Anyone else trying to get their first 10 buyers from Threads?",
        permalink: "https://www.threads.net/@taylor/post/XYZ?utm_source=copy"
      })
    });
    assert.equal(manualRes2.status, 200);
    const manualBody2: any = await manualRes2.json();
    assert.equal(manualBody2.duplicate, true);

    // 5. Cross-tenant isolation: user-b cannot touch user-a's opportunity
    const crossTenantPatch = await fetch(`${srv.baseUrl}/opportunities/${syncedOppId}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-user-b",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ status: "dismissed" })
    });
    assert.ok(crossTenantPatch.status === 403 || crossTenantPatch.status === 404);

    // 6. Generate AI reply draft
    const draftRes = await fetch(`${srv.baseUrl}/opportunities/${syncedOppId}/reply-draft`, {
      method: "POST",
      headers: { Authorization: "Bearer token-user-a" }
    });
    assert.equal(draftRes.status, 200);
    const draftBody: any = await draftRes.json();
    assert.ok(draftBody.opportunity.aiReplyDraft.length > 10);

    // 7. Reply publish REJECTS without explicit approval
    const unapprovedPublish = await fetch(`${srv.baseUrl}/opportunities/${syncedOppId}/publish-reply`, {
      method: "POST",
      headers: {
        Authorization: "Bearer token-user-a",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        replyText: draftBody.opportunity.aiReplyDraft,
        approved: false
      })
    });
    assert.equal(unapprovedPublish.status, 400);
    assert.equal(publishedCalls.length, 0);

    // 8. Reply publish SUCCEEDS with explicit approval
    const approvedPublish = await fetch(`${srv.baseUrl}/opportunities/${syncedOppId}/publish-reply`, {
      method: "POST",
      headers: {
        Authorization: "Bearer token-user-a",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        replyText: draftBody.opportunity.aiReplyDraft,
        approved: true
      })
    });
    assert.equal(approvedPublish.status, 200);
    const approvedBody: any = await approvedPublish.json();
    assert.equal(approvedBody.opportunity.status, "completed");
    assert.equal(approvedBody.opportunity.replyStatus, "published");
    assert.equal(approvedBody.publishedReplyId, "published_reply_999");
    assert.equal(publishedCalls.length, 1);

    // 9. Follow-up creation, state transition, next reply, and cross-tenant protection
    const createFuRes = await fetch(`${srv.baseUrl}/followups`, {
      method: "POST",
      headers: {
        Authorization: "Bearer token-user-a",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        opportunityId: syncedOppId,
        personHandle: "jamie",
        stage: "active_conversation",
        notes: "Asked about launching first digital product.",
        followUpDate: "2026-12-26",
        originalConversationText: "How do I turn my Threads replies into my first digital product sale?"
      })
    });
    assert.equal(createFuRes.status, 201);
    const createFuBody: any = await createFuRes.json();
    const followUpId = createFuBody.followUp.id;

    const crossTenantFu = await fetch(`${srv.baseUrl}/followups/${followUpId}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-user-b",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ stage: "customer" })
    });
    assert.ok(crossTenantFu.status === 403 || crossTenantFu.status === 404);

    const updateFuRes = await fetch(`${srv.baseUrl}/followups/${followUpId}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-user-a",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ stage: "interested", outcome: "Requested link to ProductWorks" })
    });
    assert.equal(updateFuRes.status, 200);
    const updateFuBody: any = await updateFuRes.json();
    assert.equal(updateFuBody.followUp.stage, "interested");

    const nextReplyRes = await fetch(`${srv.baseUrl}/followups/${followUpId}/next-reply`, {
      method: "POST",
      headers: { Authorization: "Bearer token-user-a" }
    });
    assert.equal(nextReplyRes.status, 200);
    const nextReplyBody: any = await nextReplyRes.json();
    assert.match(nextReplyBody.followUp.suggestedNextReply, /@jamie/);

    // 10. Manual outcome recording (always stamped manual: true)
    const outcomeRes = await fetch(`${srv.baseUrl}/outcomes`, {
      method: "POST",
      headers: {
        Authorization: "Bearer token-user-a",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        type: "sale",
        label: "Manual sale from Jamie",
        valueAmount: 59,
        manual: false // client attempt to spoof non-manual must be ignored
      })
    });
    assert.equal(outcomeRes.status, 201);
    const outcomeBody: any = await outcomeRes.json();
    assert.equal(outcomeBody.outcome.manual, true);

    // 11. Bootstrap returns complete mission & results for user-a and empty state for user-b
    const bootA: any = await (await fetch(`${srv.baseUrl}/bootstrap`, {
      headers: { Authorization: "Bearer token-user-a" }
    })).json();
    assert.equal(bootA.profile.creatorName, "Douglas Henke");
    assert.equal(bootA.results.salesRecordedManually, 1);
    assert.equal(bootA.results.repliesPublished, 1);
    assert.equal(bootA.followUps.length, 1);

    const bootB: any = await (await fetch(`${srv.baseUrl}/bootstrap`, {
      headers: { Authorization: "Bearer token-user-b" }
    })).json();
    assert.equal(bootB.profile, null);
    assert.equal(bootB.opportunities.length, 0);
    assert.equal(bootB.followUps.length, 0);
  } finally {
    await srv.close();
  }
});

test("Growth Operator publish-reply blocks with 403 when threads_manage_replies scope is not granted", async () => {
  const srv = await createTestServer({ hasReplyScope: false });
  try {
    const syncRes = await fetch(`${srv.baseUrl}/opportunities/sync`, {
      method: "POST",
      headers: { Authorization: "Bearer token-user-a" }
    });
    const syncBody: any = await syncRes.json();
    const oppId = syncBody.opportunities[0].id;

    const pubRes = await fetch(`${srv.baseUrl}/opportunities/${oppId}/publish-reply`, {
      method: "POST",
      headers: {
        Authorization: "Bearer token-user-a",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        replyText: "Helpful reply text here.",
        approved: true
      })
    });
    assert.equal(pubRes.status, 403);
    const pubBody: any = await pubRes.json();
    assert.match(pubBody.error, /threads_manage_replies/i);
  } finally {
    await srv.close();
  }
});
