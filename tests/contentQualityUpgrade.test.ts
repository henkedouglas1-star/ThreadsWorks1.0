import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  BATCH_FORMAT_VARIETY,
  CONTENT_QUALITY_CORE_STANDARD,
  HAPPINESS_FIRST_SALES_ARC,
  QUALITY_RUBRIC_THRESHOLDS,
  QUALITY_RUBRIC_WEIGHTS,
  SOLUTION_LED_STRUCTURE,
  buildBatchDiversityPlan,
  detectContentQualityDefects,
  evaluateContentQualityRubric,
  extractTopReplyExemplars,
  getQuickRewriteInstruction,
  getViralModeDirective,
  inferHiddenContentPlan,
  passesSpecificityLock,
  sanitizeVoiceSamples,
  scoreReplyMagnet
} from "../server/viralContentEngine";
import { buildGatedWriteContext } from "../server/writeContextGate";
import {
  composeBatchWriterSystemInstruction,
  composeReviewerSystemInstruction,
  composeSingleWriteSystemInstruction
} from "../server/writePromptComposer";
import { checkDraftNovelty, hasConversationTrigger } from "../server/writeDiversityEngine";

describe("ThreadsWorks Solution-Led, Happiness-First Content Engine (V3 Centralized Quality System)", () => {
  it("defines the exact 6-category Solution-Led weighted gate summing to 100%, structure, and 10 batch formats", () => {
    const sum =
      QUALITY_RUBRIC_WEIGHTS.readerHappiness +
      QUALITY_RUBRIC_WEIGHTS.educationalUsefulness +
      QUALITY_RUBRIC_WEIGHTS.solutionPath +
      QUALITY_RUBRIC_WEIGHTS.inspirationAndChange +
      QUALITY_RUBRIC_WEIGHTS.engagementAndReply +
      QUALITY_RUBRIC_WEIGHTS.offerFitAndSales;
    assert.ok(Math.abs(sum - 1.0) < 1e-9, `Expected weights to sum to 1.0, got ${sum}`);
    assert.equal(QUALITY_RUBRIC_WEIGHTS.readerHappiness, 0.25);
    assert.equal(QUALITY_RUBRIC_WEIGHTS.educationalUsefulness, 0.20);
    assert.equal(QUALITY_RUBRIC_WEIGHTS.solutionPath, 0.20);
    assert.equal(QUALITY_RUBRIC_WEIGHTS.inspirationAndChange, 0.15);
    assert.equal(QUALITY_RUBRIC_WEIGHTS.engagementAndReply, 0.10);
    assert.equal(QUALITY_RUBRIC_WEIGHTS.offerFitAndSales, 0.10);
    assert.equal(QUALITY_RUBRIC_THRESHOLDS.minCategoryScore, 6);
    assert.equal(QUALITY_RUBRIC_THRESHOLDS.targetOverallScore, 8.0);
    assert.equal(BATCH_FORMAT_VARIETY.length, 10);
    assert.equal(SOLUTION_LED_STRUCTURE, "Recognition -> Revelation -> Result -> Invitation");
    assert.equal(
      HAPPINESS_FIRST_SALES_ARC,
      "Recognition -> Entertainment -> Education -> Positive Reframe -> Invitation"
    );
    assert.ok(CONTENT_QUALITY_CORE_STANDARD.includes("Recognition -> Revelation -> Result -> Invitation"));
  });

  describe("Hidden Content Planning Fields, Specificity Lock, Batch Diversity & Offer-Fit Gating", () => {
    it("infers all 8 hidden planning fields automatically and positions ThreadsWorks ONLY when relevant", () => {
      const threadsPlan = inferHiddenContentPlan({
        contentRequest: "How to turn rough ideas into Threads posts that start conversations",
        audience: "solo creators",
        offer: "ThreadsWorks",
        businessRelevance: "full",
        slotIndex: 0
      });
      assert.equal(threadsPlan.offer_fit.relevant, true);
      assert.equal(threadsPlan.offer_fit.product, "ThreadsWorks");
      assert.ok(threadsPlan.reader_outcome.length > 20);
      assert.ok(threadsPlan.solution_path.length > 20);
      assert.ok(threadsPlan.emotional_shift.length > 20);

      const unrelatedPlan = inferHiddenContentPlan({
        contentRequest: "Best pour-over coffee grind size for dark roast",
        audience: "coffee lovers",
        offer: "ThreadsWorks",
        businessRelevance: "omit",
        slotIndex: 6
      });
      assert.equal(unrelatedPlan.offer_fit.relevant, false);
      assert.equal(unrelatedPlan.offer_fit.product, null);
      assert.notEqual(unrelatedPlan.primary_intent, "sell", "Must never force sell intent when businessRelevance is omit");
    });

    it("varies primary_intent, reply_type, and format across a 7-post batch", () => {
      const plan = buildBatchDiversityPlan(7, {
        contentRequest: "Helping solo creators get more replies on Threads",
        audience: "solo creators",
        offer: "ThreadsWorks",
        businessRelevance: "full"
      });
      assert.equal(plan.length, 7);
      const uniqueIntents = new Set(plan.map((p) => p.primary_intent));
      const uniqueReplyTypes = new Set(plan.map((p) => p.reply_type));
      const uniqueFormats = new Set(plan.map((p) => p.format));
      assert.ok(uniqueIntents.size >= 5, `Expected >= 5 distinct intents across 7 slots, got ${uniqueIntents.size}`);
      assert.ok(uniqueReplyTypes.size >= 5, `Expected >= 5 distinct reply types across 7 slots, got ${uniqueReplyTypes.size}`);
      assert.equal(uniqueFormats.size, 7);
      const sellCount = plan.filter((p) => p.primary_intent === "sell").length;
      assert.ok(sellCount <= 2, `Should not make every post a direct sales post (got ${sellCount})`);
    });

    it("enforces Specificity Lock against vague mindset/brand advice without concrete application", () => {
      assert.equal(passesSpecificityLock(["Improve your mindset and stay consistent to build your brand."]), false);
      assert.equal(
        passesSpecificityLock([
          "Instead of telling yourself to build your brand, show one real decision you made this week and the mistake it fixed."
        ]),
        true
      );
    });
  });

  describe("Regression fixtures across all 7 required post types", () => {
    const strongFixtures: Record<string, { threadParts: string[]; isPromotionalRequest?: boolean }> = {
      educational: {
        threadParts: [
          "Your first line isn't failing because your idea is bad.\n\nIt's failing because you buried the real point in line 3.\n\nCut the warm-up sentence and start with the punchline instead — which line in your last post was actually the best one?"
        ]
      },
      "personal-brand": {
        threadParts: [
          "I used to write Threads posts like I was turning in a college essay.\n\nZero replies. Ten views.\n\nThe second I started writing like I text a smart friend at coffee, real conversations actually started. Be honest — do your drafts sound like you or like a LinkedIn brochure?"
        ]
      },
      entertaining: {
        threadParts: [
          "AI can make your post grammatically perfect and spiritually empty.\n\nPerfect sentences do not create connection by themselves.\n\nAdd one real detail, one mistake, or one uncomfortable truth — that's where the human part begins.\n\nWhat real detail would make your next post funnier or sharper?"
        ]
      },
      promotional: {
        isPromotionalRequest: true,
        threadParts: [
          "Writing 7 sharp Threads posts from scratch on a Sunday night usually turns into staring at a blinking cursor for 2 hours.\n\nThe fix isn't forcing yourself to grind harder — it's starting with a clear angle instead of a blank page.\n\nThat's why we built a 1-click Viral Request generator inside ThreadsWorks so you get clearer drafts in 2 minutes.\n\nWould you try it for hot takes or relatable posts first?"
        ]
      },
      storytelling: {
        threadParts: [
          "Funny how the post you spend 45 minutes polishing gets 9 views, while the 2-line take you typed in line for coffee starts a 40-reply debate.\n\nTurns out people reply to real tension and clarity, not perfection — next time, publish the sharpest 2-line version first.\n\nWhat's the most accidental post that unexpectedly blew up for you?"
        ]
      },
      opinion: {
        threadParts: [
          "Posting 5 times a day with zero replies doesn't build an audience — it trains the feed to scroll right past you.\n\nOne sharp post that sparks 10 real replies beats five polite essays every single week.\n\nPick one: 1 high-reply post a day or 5 quick posts a day?"
        ]
      },
      conversation: {
        threadParts: [
          "Fill in the blank for creators building from scratch:\n\nThe fastest way to make a Threads post easier to reply to is _______.\n\nI'll go first: swapping 'Thoughts?' for a specific either/or choice."
        ]
      }
    };

    for (const [kind, fixture] of Object.entries(strongFixtures)) {
      it(`passes the 8+/10 Solution-Led Happiness bar, Specificity Lock, and reply path for ${kind} posts`, () => {
        const result = evaluateContentQualityRubric(
          { threadParts: fixture.threadParts },
          { isPromotionalRequest: fixture.isPromotionalRequest }
        );
        assert.equal(result.hardDefects.length, 0, `${kind} had unexpected hard defects: ${result.hardDefects.join("; ")}`);
        assert.equal(result.specificityLocked, true, `${kind} should pass Specificity Lock`);
        assert.ok(result.minCategoryScore >= 6, `${kind} minCategoryScore=${result.minCategoryScore} scores=${JSON.stringify(result.scores)}`);
        assert.ok(result.overall >= 8.0, `${kind} overall=${result.overall} scores=${JSON.stringify(result.scores)}`);
        assert.equal(result.passed, true, `${kind} should pass Solution-Led rubric`);
        assert.equal(hasConversationTrigger(fixture.threadParts), true, `${kind} should have a specific reply path`);
      });
    }
  });

  describe("Gold-Standard & Reject Benchmark Calibration (test-only, never published)", () => {
    const goldBenchmarks = [
      `Most creators don't have a content problem.\nThey have a translation problem.\nThey know what they mean.\nTheir audience only sees what they say.\n"Build your personal brand" is vague.\n"Show the decision you made, the mistake it caused, and what you would do differently" is useful.\nWhat idea do you need to translate more clearly?`,
      `I posted more than 1,100 times before I made my first sale.\nThe lesson wasn't "post more."\nIt was:\nA post can be consistent and still be unclear.\nPeople don't buy because you showed up.\nThey buy when they understand what you solve, who it is for, and why it matters.\nWhich is hardest for you: clarity, consistency, or confidence?`,
      `AI can create a 79-page workbook in a few hours.\nIt cannot decide whether anyone needs it.\nThat decision comes from conversations:\nWhat are people trying to do?\nWhere are they stuck?\nWhat have they already tried?\nThe product is the container.\nThe conversation is the research.\nWhat problem keeps showing up in your replies?`,
      `The easiest way to make a post more shareable:\nGive the reader a sentence they can borrow.\nNot:\n"You need better marketing."\nTry:\n"My content improved when I stopped explaining what I do and started showing the decision it helps people make."\nUseful ideas travel faster when people can repeat them.\nWhat sentence have you wanted to say but couldn't phrase?`,
      `A conversation starter should lower the effort of replying.\nInstead of:\n"What do you think?"\nTry:\n"Which is harder right now: getting attention, starting conversations, or making the offer?"\nSpecific questions create specific replies.\nWhat would your audience answer in one word?`,
      `Your first digital product should not try to solve your entire life.\nIt should solve one expensive, annoying, repeated problem.\nOne clear outcome is easier to:\nExplain.\nBuild.\nSell.\nDeliver.\nImprove.\nSmall scope is not a small ambition.\nIt is a faster path to proof.\nWhat problem could you solve in one focused product?`,
      `Some posts get likes because they are pleasant.\nSome get saves because they are useful.\nThe best ones get shared because the reader thinks:\n"This explains what I have been trying to say."\nThat is the goal.\nNot louder content.\nClearer content.\nWhat idea do you wish someone had explained to you sooner?`,
      `AI can make your post grammatically perfect and spiritually empty.\nPerfect sentences do not create connection by themselves.\nAdd one real detail.\nOne mistake.\nOne decision.\nOne example.\nOne uncomfortable truth.\nThat is usually where the human part begins.\nWhat real detail would make your next post stronger?`,
      `Creators often ask:\n"What should I post today?"\nA better question is:\n"What decision can I make easier for someone today?"\nThat question gives you:\nA problem.\nA point of view.\nA useful answer.\nA reason to respond.\nWhat decision does your audience keep postponing?`,
      `If every post asks people to buy, your audience stops learning from you and starts bracing for the pitch.\nTeach.\nEntertain.\nRecognize their problem.\nHelp them think.\nThen make the offer when it genuinely fits.\nTrust is built before the right hook.\nWhat could you teach today without asking for anything back?`,
      `The most useful content is often one step behind expertise.\nExperts want to explain everything.\nBeginners need the next step.\nDon't teach the whole mountain.\nShow the foothold.\nWhat is one thing you know well enough to make easier for someone else?`,
      `People rarely reply to a post because it contains a question mark.\nThey reply because the post gives them a place to stand:\nA choice.\nA memory.\nA disagreement.\nA story of their own.\nThe question is only the door.\nWhat kind of reply do you want more of: experiences, questions, or debate?`
    ];

    const rejectBenchmarks = [
      `Consistency is key.\nKeep showing up and success will come.\nThoughts?`,
      `In today's digital world, personal branding is more important than ever.\nHere are five tips to build your brand.`,
      `AI is changing everything.\nYou need to adapt or get left behind.`,
      `You can make money online if you believe in yourself and take action.`,
      `Share this with a creator who needs to hear it.`,
      `What do you think?`
    ];

    it("passes all 12 Gold-Standard Benchmark Examples at >= 8.0/10 with no category < 6/10", () => {
      goldBenchmarks.forEach((text, i) => {
        const res = evaluateContentQualityRubric({ threadParts: [text] });
        assert.equal(res.hardDefects.length, 0, `Gold #${i + 1} had hard defects: ${res.hardDefects.join("; ")}`);
        assert.ok(res.minCategoryScore >= 6, `Gold #${i + 1} minCategory=${res.minCategoryScore} scores=${JSON.stringify(res.scores)}`);
        assert.ok(res.overall >= 8.0, `Gold #${i + 1} overall=${res.overall} scores=${JSON.stringify(res.scores)}`);
        assert.equal(res.passed, true, `Gold #${i + 1} should pass`);
        assert.equal(hasConversationTrigger([text]), true, `Gold #${i + 1} should have a specific reply path`);
      });
    });

    it("rejects all 6 Reject Benchmark Examples", () => {
      rejectBenchmarks.forEach((text, i) => {
        const res = evaluateContentQualityRubric({ threadParts: [text] });
        assert.equal(res.passed, false, `Reject #${i + 1} should be rejected (got overall=${res.overall})`);
      });
    });
  });

  describe("Anti-AI Quality Filter: deterministic rejection of weak, generic, bait, fake positivity, manipulative, and ad-like drafts", () => {
    it("rejects generic motivational filler, fake positivity, and repetitive listicle openers", () => {
      const evalRes = evaluateContentQualityRubric({
        threadParts: ["Here are five tips to build your brand. Believe in yourself and never give up. Good vibes only!"]
      });
      assert.equal(evalRes.passed, false);
      assert.ok(evalRes.hardDefects.some((d) => d.includes("repetitive listicle opener")));
      assert.ok(evalRes.hardDefects.some((d) => d.includes("generic motivational filler")));
      assert.ok(evalRes.hardDefects.some((d) => d.includes("fake positivity")));
    });

    it("rejects lazy generic endings (Thoughts?, Agree?, What do you think?)", () => {
      for (const ending of ["Thoughts?", "Agree?", "What do you think?"]) {
        const parts = [`Writing every day helps you get better at writing over time.\n\n${ending}`];
        assert.equal(hasConversationTrigger(parts), false, `Expected '${ending}' to NOT count as a valid reply path`);
        const defects = detectContentQualityDefects(parts);
        assert.ok(defects.length > 0, `Expected '${ending}' to be flagged as a defect`);
      }
    });

    it('rejects forced "share this" and "repost if you agree" engagement bait', () => {
      const defects = detectContentQualityDefects([
        "Good hooks matter on social media. Share this with someone who needs to hear it and repost if you agree!"
      ]);
      assert.ok(defects.some((d) => d.includes("share this")));
      assert.ok(defects.some((d) => d.includes("repost if")));
    });

    it("rejects manipulative fear, fake scarcity, and unsupported income promises", () => {
      const evalRes = evaluateContentQualityRubric({
        threadParts: [
          "Only 2 spots left! You'll regret this forever if you miss this guaranteed income system."
        ]
      });
      assert.equal(evalRes.passed, false);
      assert.ok(evalRes.hardDefects.some((d) => d.includes("fake scarcity")));
      assert.ok(evalRes.hardDefects.some((d) => d.includes("manipulative fear")));
      assert.ok(evalRes.hardDefects.some((d) => d.includes("unsupported income promise")));
    });

    it("rejects unsolicited ad copy when request is not promotional", () => {
      const adParts = ["Limited time offer! Act now and buy now for an exclusive discount before it's gone!"];
      const nonPromo = evaluateContentQualityRubric({ threadParts: adParts }, { isPromotionalRequest: false });
      assert.equal(nonPromo.passed, false);
      assert.ok(nonPromo.hardDefects.some((d) => d.includes("unsolicited ad")));
    });

    it("rejects bland AI buzzwords via checkDraftNovelty so weak drafts auto-repair", () => {
      const novelty = checkDraftNovelty(
        {
          hook: "Let's delve into how to unlock your potential",
          threadParts: ["Let's delve into how to unlock your potential and streamline your workflow in today's fast-paced world. Agree?"]
        },
        { slotNumber: 1, acceptedDrafts: [] }
      );
      assert.equal(novelty.passed, false);
      assert.ok(novelty.defects.length >= 2);
    });
  });

  describe("Prompt composer, analytics reply learning, voice samples, and 1-click rewrites", () => {
    it("keeps batch writer prompt compact (< 4500 chars) across all 4 Viral Modes and wires Solution-Led gate into reviewer", () => {
      const gated = buildGatedWriteContext(
        { offer: "ThreadsWorks", audience: "solo creators", writingStyle: "punchy and witty" },
        { count: 4, characterLimit: 500 },
        "Why short posts get more replies than long essays"
      );

      for (const mode of ["spark_replies", "hot_take", "relatable", "story"] as const) {
        const prompt = composeBatchWriterSystemInstruction(gated, mode);
        assert.ok(prompt.length < 4500, `Mode ${mode} prompt length ${prompt.length} exceeded 4500`);
        assert.ok(prompt.includes("Recognition -> Revelation -> Result -> Invitation"), `Mode ${mode} should include Solution-Led structure`);
        assert.ok(prompt.includes("Specificity Lock"), `Mode ${mode} should include Specificity Lock`);
        assert.ok(prompt.includes("hookVariants"), `Mode ${mode} should instruct hookVariants`);
        assert.ok(prompt.includes("firstReply"), `Mode ${mode} should instruct firstReply`);
        assert.ok(getViralModeDirective(mode).length > 40);
      }

      const reviewer = composeReviewerSystemInstruction();
      assert.ok(reviewer.includes("Reader Happiness 25%"));
      assert.ok(reviewer.includes("Solution Path 20%"));
      assert.ok(reviewer.includes("Specificity Lock"));
      assert.ok(reviewer.includes("NO category < 6/10"));
      assert.ok(reviewer.includes("delivers its opening promise"));
      assert.ok(reviewer.includes("A crisp 1-part post is valid when complete"));

      const singlePrompt = composeSingleWriteSystemInstruction("OPTIMIZE_POST", gated);
      assert.ok(singlePrompt.includes("Solution-Led"));
    });

    it("prioritizes highest-reply posts in extractTopReplyExemplars", () => {
      const exemplars = extractTopReplyExemplars([
        { text: "High views zero replies essay post about marketing systems and funnels.", views: 400, replies: 0, likes: 5 },
        { text: "Short punchy debate post that sparked 14 replies in an hour!", views: 180, replies: 14, likes: 12, reposts: 3 },
        { text: "Another relatable question that brought 6 real creator replies.", views: 120, replies: 6, likes: 8, reposts: 1 }
      ]);
      assert.equal(exemplars.length, 3);
      assert.equal(exemplars[0].replies, 14);
      assert.equal(exemplars[1].replies, 6);
    });

    it("sanitizes and caps Write Like Me voice samples at 5 clean entries", () => {
      const raw = [
        "Too short",
        "First real sample post with punchy creator rhythm and personality.",
        "Second real sample post showing crisp contrast and humor.",
        "Second real sample post showing crisp contrast and humor.",
        "Third real sample post with a great 5-second reply hook.",
        "Fourth real sample post about shipping fast.",
        "Fifth real sample post about audience building.",
        "Sixth real sample post that should be trimmed by the 5-sample cap."
      ].join("\n---\n");

      const cleaned = sanitizeVoiceSamples(raw);
      assert.equal(cleaned.length, 5);
      assert.ok(cleaned[0].startsWith("First real sample"));
    });

    it("returns distinct rewrite directives and scores drafts cleanly via scoreReplyMagnet", () => {
      const spicier = getQuickRewriteInstruction("spicier");
      const shorter = getQuickRewriteInstruction("shorter");
      const replyable = getQuickRewriteInstruction("more_replyable");
      const entertaining = getQuickRewriteInstruction("more_entertaining");
      assert.ok(spicier.includes("SPICIER"));
      assert.ok(shorter.includes("SHORTER"));
      assert.ok(replyable.includes("REPLIES"));
      assert.ok(entertaining.includes("MORE ENTERTAINING"));

      const score = scoreReplyMagnet({
        threadParts: [
          "Everyone obsesses over posting times.\n\nMeanwhile your first line is putting people to sleep — fix line 1 and replies get easier fast.\n\nWhich matters more right now: better hooks or posting more often?"
        ]
      });
      assert.ok(score.score >= 80, `Expected high Reply-Magnet score, got ${score.score}`);
      assert.equal(score.tier, "Viral Magnet");
    });
  });
});
