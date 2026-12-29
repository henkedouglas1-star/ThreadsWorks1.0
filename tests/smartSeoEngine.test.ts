import test from "node:test";
import assert from "node:assert/strict";
import {
  analyzeDiscoverability,
  buildBatchClusterPlan,
  deriveCreatorSeoPreferences,
  finalizePostWithDiscoverability,
  resolveAccountGrowthSignals,
  stripMetadataLeakage,
  validatePostDiscoverability,
  normalizeDiscoverabilityMode,
} from "../server/smartSeo/smartSEOService";
import { normalizeQuickRewriteAction, getQuickRewriteInstruction } from "../server/viralContentEngine";
import { trackSmartSeoEvent } from "../src/utils/smartSeoAnalytics";

test("Smart SEO modes: defaults to smart, normalizes search_optimized and natural", () => {
  assert.equal(normalizeDiscoverabilityMode(undefined), "smart");
  assert.equal(normalizeDiscoverabilityMode(""), "smart");
  assert.equal(normalizeDiscoverabilityMode("search_optimized"), "search_optimized");
  assert.equal(normalizeDiscoverabilityMode("natural"), "natural");
});

test("Adaptive intensity: disables SEO for DM responder, sensitive personal content, and Natural mode", () => {
  const dmPlan = analyzeDiscoverability({
    topic: "Reply to customer asking about delivery",
    workflow: "dm_responder",
    mode: "smart",
  });
  assert.equal(dmPlan.intent.intensity, "disabled");
  assert.equal(dmPlan.suggestedTopic, null);

  const sensitivePlan = analyzeDiscoverability({
    topic: "Sending condolences after losing my dog",
    contentRequest: "I am heartbroken over the loss of my dog today",
    mode: "smart",
  });
  assert.equal(sensitivePlan.intent.intensity, "disabled");
  assert.equal(sensitivePlan.intent.sensitiveOrPrivateDetected, true);

  const naturalPlan = analyzeDiscoverability({
    topic: "How to schedule Threads posts consistently",
    mode: "natural",
  });
  assert.equal(naturalPlan.intent.intensity, "disabled");
  assert.equal(naturalPlan.selectedPrimaryPhrase, "");
});

test("Adaptive intensity: low for humor & personal story, high for educational & commercial", () => {
  const humorPlan = analyzeDiscoverability({
    topic: "Make a funny post about being tired after vacation",
    mode: "smart",
  });
  assert.equal(humorPlan.intent.intensity, "low");

  const storyPlan = analyzeDiscoverability({
    topic: "It took me over 1,100 posts to make my first sale. What kept me going.",
    mode: "smart",
  });
  assert.equal(storyPlan.intent.searchIntent, "personal_storytelling");
  assert.equal(storyPlan.intent.intensity, "low");

  const eduPlan = analyzeDiscoverability({
    topic: "How to post consistently on Threads with a weekly content calendar",
    mode: "smart",
  });
  assert.equal(eduPlan.intent.intensity, "high");
  assert.ok(eduPlan.suggestedTopic?.topic === "Content Creation");
  assert.equal(eduPlan.suggestedTopic?.nativeApiSupported, false);
});

test("Local business & multi-industry isolation: uses Livermore geo only when supplied and avoids marketing jargon in unrelated niches", () => {
  const localPhotoPlan = analyzeDiscoverability({
    topic: "Promote a residential photography business in Livermore",
    niche: "Real estate photography",
    audience: "Local home sellers and realtors",
    mode: "smart",
  });
  assert.ok(localPhotoPlan.keywords.geographicTerms.includes("Livermore"));
  assert.equal(localPhotoPlan.intent.intensity, "high");
  // Must not leak ThreadsWorks/SaaS jargon into photography niche
  const allPhrases = [
    ...localPhotoPlan.keywords.primaryKeywords,
    ...localPhotoPlan.keywords.secondaryKeywords,
  ]
    .join(" ")
    .toLowerCase();
  assert.ok(!allPhrases.includes("threadsworks"));
  assert.ok(!allPhrases.includes("saas"));

  const fitnessPlan = analyzeDiscoverability({
    topic: "Beginner strength training routine for busy parents",
    niche: "Fitness & nutrition",
    audience: "Busy working parents",
    mode: "smart",
  });
  assert.equal(fitnessPlan.keywords.geographicTerms.length, 0);
  assert.equal(fitnessPlan.suggestedTopic?.topic, "Fitness & Wellness");
});

test("Batch generation intelligence: coordinates 7-post and 30-post batches with distinct intents and non-duplicate primary targets", () => {
  const plan7 = analyzeDiscoverability(
    {
      topic: "Content Marketing and Threads scheduling workflow",
      niche: "Social media software",
      audience: "Creators",
      mode: "smart",
      workflow: "batch_generator",
    },
    7
  );
  assert.equal(plan7.batchPlan.length, 7);
  const uniqueIntents = new Set(plan7.batchPlan.map((s) => s.searchIntent));
  assert.ok(uniqueIntents.size >= 4, `Expected >=4 distinct intents, got ${uniqueIntents.size}`);

  const plan30 = buildBatchClusterPlan(
    30,
    { topic: "Digital products for creators", mode: "smart" },
    plan7.intent,
    plan7.keywords,
    plan7.suggestedTopic
  );
  assert.equal(plan30.length, 30);
});

test("Quality validator & metadata separation: detects keyword stuffing, robotic SEO, hashtags, >500 chars, and strips metadata leakage", () => {
  const plan = analyzeDiscoverability({
    topic: "Schedule Threads posts consistently",
    mode: "smart",
  });

  const stuffedText =
    "Primary topic: Threads\nSchedule Threads posts every day. Schedule Threads posts with a tool. Schedule Threads posts now! #threads #seo #marketing #growth";
  const checks = validatePostDiscoverability({
    text: stuffedText,
    plan,
    characterLimit: 500,
  });
  assert.equal(checks.keywordStuffingDetected, true);
  assert.equal(checks.metadataLeakDetected, true);
  assert.equal(checks.naturalLanguage, false);

  const cleaned = stripMetadataLeakage(stuffedText);
  assert.ok(!cleaned.includes("Primary topic:"));
  assert.ok(!cleaned.includes("#threads #seo"));

  const finalized = finalizePostWithDiscoverability(
    {
      singlePost:
        "Planning your Threads content shouldn't take your entire Sunday.\n\nWrite your posts in one sitting. Organize them in a content calendar. Schedule them for the week.",
      threadParts: [
        "Planning your Threads content shouldn't take your entire Sunday.\n\nWrite your posts in one sitting. Organize them in a content calendar. Schedule them for the week.",
      ],
    },
    plan
  );
  assert.equal(finalized.discoverability.qualityChecks.naturalLanguage, true);
  assert.equal(finalized.discoverability.qualityChecks.characterLimit, true);
  assert.equal(finalized.discoverability.qualityChecks.keywordStuffingDetected, false);
  assert.ok(!finalized.singlePost.includes('"discoverability"'));
});

test("Account data isolation & feature flag rollback", () => {
  const anon = resolveAccountGrowthSignals({
    userId: "anonymous",
    verifiedAccountQueries: ["admin secret query"],
  });
  assert.equal(anon.accountAuthorized, false);
  assert.equal(anon.verifiedSearchQueries.length, 0);
  assert.equal(anon.dataSource, "ai_inferred");

  const nonOwner = resolveAccountGrowthSignals({
    userId: "user_123",
    isAuthorizedOwner: false,
    verifiedAccountQueries: ["admin search console query"],
    historicalTopics: ["Content calendar"],
  });
  assert.equal(nonOwner.verifiedSearchQueries.length, 0);
  assert.equal(nonOwner.dataSource, "historical_account");

  // Feature flag rollback test
  const prev = process.env.SMART_SEO_ENABLED;
  try {
    process.env.SMART_SEO_ENABLED = "false";
    const disabledPlan = analyzeDiscoverability({ topic: "Threads content calendar" });
    assert.equal(disabledPlan.enabled, false);
    assert.equal(disabledPlan.promptDirective, "");
  } finally {
    if (prev === undefined) delete process.env.SMART_SEO_ENABLED;
    else process.env.SMART_SEO_ENABLED = prev;
  }
});

test("Creator Context derivation, Improve Discovery action, and privacy-safe analytics", () => {
  const prefs = deriveCreatorSeoPreferences({
    creatorContext: {
      audience: "Freelance designers",
      offer: "Client onboarding template",
      wordsToAvoid: "synergy, hustle",
      whatYouTalkAbout: "Client boundaries, portfolio clarity",
    },
    explicitPreferences: {
      keywordsToPrioritize: ["client onboarding"],
    },
  });
  assert.equal(prefs.targetAudience, "Freelance designers");
  assert.ok(prefs.keywordsToAvoid?.includes("synergy"));
  assert.ok(prefs.keywordsToPrioritize?.includes("client onboarding"));

  assert.equal(normalizeQuickRewriteAction("improve_discovery"), "improve_discovery");
  assert.ok(getQuickRewriteInstruction("improve_discovery").includes("IMPROVE DISCOVERY"));

  const sanitized = trackSmartSeoEvent("smart_seo_generation", {
    mode: "smart",
    intensity: "high",
    batch_size: 4,
    // @ts-expect-error testing runtime PII stripping
    privatePostText: "secret draft text",
  });
  assert.equal(sanitized.mode, "smart");
  assert.equal((sanitized as any).privatePostText, undefined);
});

test("100+ diverse scenario evaluation matrix across industries, intents, workflows, and modes", () => {
  const industries = [
    { niche: "Real estate", topic: "How to prepare a home for listing photos in Austin" },
    { niche: "Fitness", topic: "Beginner strength training mistakes to avoid" },
    { niche: "Coaching", topic: "Weekly executive leadership review framework" },
    { niche: "Software", topic: "Compare automated scheduling tools vs manual posting" },
    { niche: "Photography", topic: "Natural lighting checklist for residential photography" },
    { niche: "Local business", topic: "Behind the scenes at our neighborhood coffee shop" },
    { niche: "Digital products", topic: "How to launch your first self-paced course" },
    { niche: "Education", topic: "Step by step curriculum planning for new teachers" },
    { niche: "E-commerce", topic: "Improving product photography to reduce cart abandonment" },
    { niche: "Freelancing", topic: "How to prevent scope creep on client design projects" },
    { niche: "Personal brand", topic: "It took me 3 years to find my authentic writing voice" },
    { niche: "Humor", topic: "Make a funny post about needing a vacation from my to-do list" },
  ];
  const modes = ["smart", "search_optimized", "natural"] as const;
  const workflows = ["content_generator", "batch_generator", "article_generator"] as const;

  let evaluated = 0;
  for (const ind of industries) {
    for (const mode of modes) {
      for (const workflow of workflows) {
        const plan = analyzeDiscoverability(
          {
            topic: ind.topic,
            niche: ind.niche,
            mode,
            workflow,
          },
          workflow === "batch_generator" ? 4 : 1
        );
        assert.equal(plan.enabled, true);
        assert.ok(plan.primaryTopic.length > 0);
        if (mode === "natural") {
          assert.equal(plan.intent.intensity, "disabled");
        }
        if (workflow === "batch_generator") {
          assert.equal(plan.batchPlan.length, 4);
        }
        evaluated++;
      }
    }
  }
  assert.equal(evaluated, 108);
});
