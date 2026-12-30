import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_CONSOLIDATION_FLAGS,
  isExperimentalAutomationEnabled,
  resolveConsolidationFlags
} from "../shared/featureFlags";
import {
  THREADSWORKS_UNIFIED_STUDIOS,
  UNIFIED_APPLICATIONS,
  getAllLegacyIdsMappedToUnifiedApp,
  getThreadsWorksStudioById,
  getUnifiedAppById,
  getUnifiedAppByObjective,
  resolveLegacyIdToUnifiedApp,
  searchUnifiedCapabilities
} from "../shared/unifiedAppsRegistry";
import {
  hasConsolidatedAppAccess,
  mapLegacyEntitlementsToUnifiedApps
} from "../shared/unifiedEntitlementMapper";
import { CONTENT_PAYS_US_APPS } from "../src/data/contentPaysUsRegistry";
import {
  UnifiedAiError,
  checkUnifiedAiRateLimit,
  executeUnifiedAiGeneration,
  resetUnifiedAiRateLimitForTests
} from "../server/unifiedAiService";
import {
  createUnifiedCrossAppHandoff,
  requiresExplicitApproval
} from "../server/unifiedDataService";
import {
  getLastUnifiedActivity,
  loadUnifiedRecentActivity,
  recordUnifiedActivity
} from "../src/lib/unifiedActivityTracker";

test("Phase 1–2: Exactly 7 consolidated primary applications map all 7 objectives and all 21 legacy apps", () => {
  assert.equal(UNIFIED_APPLICATIONS.length, 7);
  assert.deepEqual(
    UNIFIED_APPLICATIONS.map((a) => a.objective),
    ["Build", "Create", "Monetize", "Connect", "Grow", "Automate", "Manage"]
  );
  assert.deepEqual(
    UNIFIED_APPLICATIONS.map((a) => a.id),
    [
      "productworks",
      "threadsworks",
      "salesworks",
      "communityworks",
      "growthworks",
      "automationworks",
      "financeworks"
    ]
  );

  // Every single one of the 21 legacy ContentPaysUs apps maps deterministically to one of the 7 unified apps
  for (const legacyApp of CONTENT_PAYS_US_APPS) {
    const resolved = resolveLegacyIdToUnifiedApp(legacyApp.id);
    assert.ok(resolved, `Legacy app "${legacyApp.id}" must map to a consolidated primary app`);
    assert.ok(
      getUnifiedAppById(resolved.unifiedApp.id),
      `Mapped unified app "${resolved.unifiedApp.id}" must exist`
    );
  }

  // Verify specific consolidation groupings from spec
  assert.equal(resolveLegacyIdToUnifiedApp("creatorworks")?.unifiedApp.id, "productworks");
  assert.equal(resolveLegacyIdToUnifiedApp("demandworks")?.unifiedApp.id, "productworks");
  assert.equal(resolveLegacyIdToUnifiedApp("offerworks")?.unifiedApp.id, "productworks");
  assert.equal(resolveLegacyIdToUnifiedApp("contentworks")?.unifiedApp.id, "threadsworks");
  assert.equal(resolveLegacyIdToUnifiedApp("funnelworks")?.unifiedApp.id, "salesworks");
  assert.equal(resolveLegacyIdToUnifiedApp("storeworks")?.unifiedApp.id, "salesworks");
  assert.equal(resolveLegacyIdToUnifiedApp("deliveryworks")?.unifiedApp.id, "salesworks");
  assert.equal(resolveLegacyIdToUnifiedApp("affiliateworks")?.unifiedApp.id, "salesworks");
  assert.equal(resolveLegacyIdToUnifiedApp("crmworks")?.unifiedApp.id, "salesworks");
  assert.equal(resolveLegacyIdToUnifiedApp("meetingworks")?.unifiedApp.id, "communityworks");
  assert.equal(resolveLegacyIdToUnifiedApp("teamworks")?.unifiedApp.id, "communityworks");
  assert.equal(resolveLegacyIdToUnifiedApp("proofworks")?.unifiedApp.id, "growthworks");
  assert.equal(resolveLegacyIdToUnifiedApp("adsworks")?.unifiedApp.id, "growthworks");
  assert.equal(resolveLegacyIdToUnifiedApp("topic-sniper")?.unifiedApp.id, "growthworks");
  assert.equal(resolveLegacyIdToUnifiedApp("growth")?.unifiedApp.id, "growthworks");
  assert.equal(resolveLegacyIdToUnifiedApp("projectz")?.unifiedApp.id, "automationworks");
  assert.equal(resolveLegacyIdToUnifiedApp("projectz")?.isExperimental, true);
  assert.equal(resolveLegacyIdToUnifiedApp("financeworks")?.unifiedApp.id, "financeworks");

  assert.equal(getUnifiedAppByObjective("Monetize")?.id, "salesworks");
  assert.ok(getAllLegacyIdsMappedToUnifiedApp("productworks").includes("offerworks"));
});

test("Phase 1–2: ThreadsWorks defines all 9 consolidated internal studios and searchable capabilities", () => {
  assert.equal(THREADSWORKS_UNIFIED_STUDIOS.length, 9);
  assert.deepEqual(
    THREADSWORKS_UNIFIED_STUDIOS.map((s) => s.id),
    [
      "ai-writing",
      "idea",
      "campaign",
      "conversation",
      "visual",
      "media",
      "article",
      "creator-profile",
      "publishing"
    ]
  );

  assert.equal(getThreadsWorksStudioById("visual")?.name, "Visual Studio");
  assert.equal(resolveLegacyIdToUnifiedApp("thumbnail-studio")?.studioId, "visual");
  assert.equal(resolveLegacyIdToUnifiedApp("article-to-audio")?.studioId, "media");
  assert.equal(resolveLegacyIdToUnifiedApp("post-responder")?.studioId, "conversation");

  const searchRes = searchUnifiedCapabilities("thumbnail");
  assert.ok(searchRes.studios.some((s) => s.id === "visual"));
  assert.ok(searchRes.apps.some((a) => a.id === "threadsworks"));
});

test("Phase 2: Feature flags are reversible and strictly isolate experimental automation agents", () => {
  assert.equal(DEFAULT_CONSOLIDATION_FLAGS.unifiedConsolidationV1, true);
  assert.equal(DEFAULT_CONSOLIDATION_FLAGS.experimentalAutomationAgents, false);
  assert.equal(isExperimentalAutomationEnabled({}), false);
  assert.equal(isExperimentalAutomationEnabled({ EXPERIMENTAL_AUTOMATION_AGENTS: "true" }), true);

  // Disabling master flag cleanly disables dependent consolidation views
  const reverted = resolveConsolidationFlags({ UNIFIED_CONSOLIDATION_V1: "false" });
  assert.equal(reverted.unifiedConsolidationV1, false);
  assert.equal(reverted.unifiedStudiosV1, false);
  assert.equal(reverted.unifiedAppHubV1, false);
});

test("Phase 2: Legacy-to-consolidated entitlement mapper preserves Stripe plans, Pro, Bundle, Owner, and single-app access", () => {
  // Single legacy app subscription unlocks its consolidated primary app without altering legacy IDs
  const offerUser = mapLegacyEntitlementsToUnifiedApps({
    accessibleAppIds: ["offerworks"],
    activePlanIds: ["app-offerworks"]
  });
  assert.ok(offerUser.legacyAccessibleAppIds.includes("offerworks"));
  assert.ok(offerUser.unifiedAccessibleAppIds.includes("productworks"));
  assert.equal(hasConsolidatedAppAccess("productworks", { accessibleAppIds: ["offerworks"] }), true);
  assert.equal(hasConsolidatedAppAccess("salesworks", { accessibleAppIds: ["offerworks"] }), false);

  // ThreadsWorks Pro unlocks ThreadsWorks
  const proUser = mapLegacyEntitlementsToUnifiedApps({
    activePlanIds: ["threadsworks-pro"],
    isProSubscriber: true
  });
  assert.deepEqual(proUser.unifiedAccessibleAppIds, ["threadsworks"]);

  // ContentPaysBundle unlocks all 7 consolidated applications
  const bundleUser = mapLegacyEntitlementsToUnifiedApps({
    activePlanIds: ["contentpaysbundle"],
    isBundleSubscriber: true
  });
  assert.equal(bundleUser.unifiedAccessibleAppIds.length, 7);

  // Founder/Owner unlocks all 7 consolidated applications
  assert.equal(hasConsolidatedAppAccess("financeworks", { isOwner: true }), true);
});

test("Phase 2: Unified AI Service enforces auth, entitlements, rate limits, Shared Intelligence, and structured output", async () => {
  resetUnifiedAiRateLimitForTests();

  // Reject unauthenticated calls
  await assert.rejects(
    () => executeUnifiedAiGeneration({ userId: "anonymous", mode: "threads_post", prompt: "Hello world" }),
    (err: unknown) => err instanceof UnifiedAiError && err.statusCode === 401
  );

  // Enforce server-authoritative entitlement check on paid app modes
  await assert.rejects(
    () =>
      executeUnifiedAiGeneration(
        { userId: "user_free_1", mode: "product_blueprint", prompt: "Build a creator checklist" },
        {
          getEntitlements: async () => ({
            userId: "user_free_1",
            activePlanIds: [],
            accessibleAppIds: [],
            isBundleSubscriber: false,
            isOwner: false,
            isClubSubscriber: false,
            isProSubscriber: false,
            mode: "free"
          })
        }
      ),
    (err: unknown) => err instanceof UnifiedAiError && err.code === "ENTITLEMENT_REQUIRED" && err.statusCode === 403
  );

  // Legacy offerworks entitlement grants access to consolidated ProductWorks AI mode
  const res = await executeUnifiedAiGeneration(
    {
      userId: "user_offer_1",
      mode: "product_blueprint",
      appId: "offerworks",
      prompt: "Create a 2-page PDF playbook for Threads creators"
    },
    {
      getEntitlements: async () => ({
        userId: "user_offer_1",
        activePlanIds: ["app-offerworks"],
        accessibleAppIds: ["offerworks"],
        isBundleSubscriber: false,
        isOwner: false,
        isClubSubscriber: false,
        isProSubscriber: false,
        mode: "live"
      }),
      invokeModel: async ({ prompt }) => {
        assert.match(prompt, /ProductWorks Research & Offer Blueprint/);
        return JSON.stringify({
          headline: "Threads Creator Playbook",
          body: "Step-by-step guide.",
          deliverables: ["2-page PDF"],
          hypotheses: ["Audience wants faster hooks"]
        });
      }
    }
  );
  assert.equal(res.appId, "productworks");
  assert.equal(res.output.headline, "Threads Creator Playbook");
  assert.ok(res.requestId.startsWith("uai_"));

  // Sliding-window rate limiter enforces quota cleanly
  for (let i = 0; i < 3; i++) {
    assert.equal(checkUnifiedAiRateLimit("rate_test_uid", 1_000_000 + i, 3).allowed, true);
  }
  const blocked = checkUnifiedAiRateLimit("rate_test_uid", 1_000_010, 3);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds >= 1);
});

test("Phase 2: Cross-application handoffs enforce explicit user approval for consequential actions", async () => {
  assert.equal(requiresExplicitApproval("product_to_storefront"), false);
  assert.equal(requiresExplicitApproval("sale_to_finance_ledger"), true);
  assert.equal(requiresExplicitApproval("approved_workflow_dispatch"), true);

  // Internal ProductWorks -> SalesWorks handoff is ready immediately
  const internalHandoff = await createUnifiedCrossAppHandoff(null, {
    userId: "creator_1",
    sourceAppId: "offerworks",
    targetAppId: "storeworks",
    actionType: "product_to_storefront",
    projectId: "proj_1",
    title: "Creator Playbook Listing",
    summary: "Create storefront draft from ProductWorks"
  });
  assert.equal(internalHandoff.sourceAppId, "productworks");
  assert.equal(internalHandoff.targetAppId, "salesworks");
  assert.equal(internalHandoff.approvalStatus, "approved");

  // Consequential financial action without approval stays pending_approval
  const unapprovedFinance = await createUnifiedCrossAppHandoff(null, {
    userId: "creator_1",
    sourceAppId: "salesworks",
    targetAppId: "financeworks",
    actionType: "sale_to_finance_ledger",
    title: "Record $49 Product Sale",
    summary: "Sync sale entry",
    userApproved: false
  });
  assert.equal(unapprovedFinance.requiresUserApproval, true);
  assert.equal(unapprovedFinance.approvalStatus, "pending_approval");
  assert.equal(unapprovedFinance.status, "awaiting_approval");
});

test("Phase 2: Server mounts /api/thumbnail-studio and /api/unified, and centralizes Gemini clients", () => {
  const serverSource = fs.readFileSync(path.join(process.cwd(), "server.ts"), "utf8");
  assert.match(serverSource, /app\.use\("\/api\/thumbnail-studio",\s*createThumbnailStudioRouter/);
  assert.match(serverSource, /app\.use\("\/api\/unified",\s*createUnifiedRouter/);

  const salesComm = fs.readFileSync(path.join(process.cwd(), "server/salesCommunicatorService.ts"), "utf8");
  assert.doesNotMatch(salesComm, /new GoogleGenAI\(/);
  assert.match(salesComm, /callGenerateContentWithRetry\(getAI\(\)/);

  const postArt = fs.readFileSync(path.join(process.cwd(), "server/postArtRouter.ts"), "utf8");
  assert.doesNotMatch(postArt, /new GoogleGenAI\(/);
  assert.match(postArt, /getAI\(\)/);
});

test("Phase 2: Recent activity tracker persists per-UID continue-where-you-left-off entries", () => {
  recordUnifiedActivity("uid_alpha", {
    appId: "productworks",
    stageId: "offer",
    label: "ProductWorks · Offer",
    route: "/apps/productworks?stage=offer"
  });
  recordUnifiedActivity("uid_alpha", {
    appId: "threadsworks",
    studioId: "visual",
    label: "ThreadsWorks · Visual Studio",
    route: "/create?studio=visual"
  });

  const last = getLastUnifiedActivity("uid_alpha");
  assert.equal(last?.appId, "threadsworks");
  assert.equal(last?.studioId, "visual");
  assert.equal(loadUnifiedRecentActivity("uid_alpha").length, 2);
  assert.equal(loadUnifiedRecentActivity("uid_beta").length, 0);
});
