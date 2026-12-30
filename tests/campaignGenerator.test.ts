import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import {
  auditCampaignQuality,
  buildFallbackCampaignBrief,
  createInMemoryCampaignStore,
  generateSingleCampaignAsset,
} from "../server/campaignGeneratorService";
import { createCampaignGeneratorRouter } from "../server/campaignGeneratorRoutes";
import { CAMPAIGN_ASSET_TYPES, CAMPAIGN_OBJECTIVES } from "../src/types/campaignGenerator";

test("Campaign Generator supports all 7 objectives and 12 selectable asset types", () => {
  assert.equal(CAMPAIGN_OBJECTIVES.length, 7);
  assert.equal(CAMPAIGN_ASSET_TYPES.length, 12);
});

test("Campaign Generator builds a shared Strategy Brief and staged per-asset outputs with lineage", async () => {
  const source = {
    sourceType: "product_offer" as const,
    campaignName: "Launch Week",
    mainIdea: "Turn creator ideas into digital products without burning out",
    audience: "solo creators",
    desiredTransformation: "publish their first digital product cleanly",
    offer: "ProductWorks",
    objective: "product_launch" as const,
    tone: "conversational and direct",
    cta: "Try ProductWorks free",
    durationDays: 7,
    cadence: "1 post per day",
    sourceAssetId: "src-123",
  };

  const brief = buildFallbackCampaignBrief(source);
  assert.ok(brief.coreMessage.length > 20);
  assert.ok(brief.recommendedSequence.length >= 4);

  const post = await generateSingleCampaignAsset("camp-1", source, brief, "threads_post");
  const article = await generateSingleCampaignAsset("camp-1", source, brief, "article_guide");
  assert.equal(post.campaignId, "camp-1");
  assert.equal(post.sourceAssetId, "src-123");
  assert.equal(post.platform, "threads");
  assert.equal(article.platform, "blog");
});

test("Quality controls emit practical warnings (no arbitrary numeric score) for unbalanced or unapproved campaigns", () => {
  const warnings = auditCampaignQuality({
    id: "camp-q",
    status: "draft",
    source: {
      sourceType: "blank_idea",
      campaignName: "Test",
      mainIdea: "Sales",
      audience: "creators",
      desiredTransformation: "more sales",
      offer: "Course",
      objective: "sales",
      tone: "direct",
      cta: "Buy now",
      durationDays: 7,
      cadence: "daily",
    },
    brief: null,
    assets: [
      { id: "a1", campaignId: "camp-q", assetType: "promotional_post", platform: "threads", title: "P1", body: "Same hook\nBody 1", tone: "direct", status: "ready", approvalStatus: "draft", createdAt: "", updatedAt: "" },
      { id: "a2", campaignId: "camp-q", assetType: "promotional_post", platform: "threads", title: "P2", body: "Same hook\nBody 2", tone: "direct", status: "failed", approvalStatus: "draft", errorMessage: "Timeout", createdAt: "", updatedAt: "" },
      { id: "a3", campaignId: "camp-q", assetType: "promo_summary", platform: "threads", title: "P3", body: "Summary", tone: "direct", status: "ready", approvalStatus: "draft", createdAt: "", updatedAt: "" },
    ],
    createdAt: "",
    updatedAt: "",
  });
  const codes = new Set(warnings.map(w => w.code));
  assert.ok(codes.has("MISSING_BRIEF"));
  assert.ok(codes.has("FAILED_ASSETS"));
  assert.ok(codes.has("NONE_APPROVED"));
  assert.ok(codes.has("HIGH_PROMO_RATIO"));
  assert.ok(codes.has("REPETITIVE_HOOK"));
});

test("Campaign Generator router enforces auth, persists brief + staged assets, and supports single-asset retry", async () => {
  const store = createInMemoryCampaignStore();
  const fakeAuth = {
    verifyIdToken: async (tok: string) => {
      if (tok === "valid-token") return { uid: "u-camp-1", email: "creator@example.com" };
      throw new Error("bad token");
    },
  } as unknown as import("firebase-admin/auth").Auth;

  const app = express();
  app.use(express.json());
  app.use("/api/campaigns", createCampaignGeneratorRouter(null, fakeAuth, { store }));
  const server = app.listen(0);
  const port = (server.address() as { port: number }).port;
  try {
    const unauth = await fetch(`http://127.0.0.1:${port}/api/campaigns`);
    assert.equal(unauth.status, 401);

    const briefRes = await fetch(`http://127.0.0.1:${port}/api/campaigns/brief`, {
      method: "POST",
      headers: { Authorization: "Bearer valid-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        source: {
          sourceType: "blank_idea",
          campaignName: "Creator Launch",
          mainIdea: "Weekly Threads system",
          audience: "creators",
          desiredTransformation: "consistent conversations",
          offer: "ThreadsWorks",
          objective: "engagement",
          tone: "conversational",
          cta: "Start free",
          durationDays: 7,
          cadence: "daily",
        },
      }),
    });
    assert.equal(briefRes.status, 200);
    const briefBody = (await briefRes.json()) as { campaign: { id: string } };

    const genRes = await fetch(`http://127.0.0.1:${port}/api/campaigns/${briefBody.campaign.id}/generate-assets`, {
      method: "POST",
      headers: { Authorization: "Bearer valid-token", "Content-Type": "application/json" },
      body: JSON.stringify({ assetTypes: ["threads_post", "dm_response"] }),
    });
    assert.equal(genRes.status, 200);
    const genBody = (await genRes.json()) as { campaign: { assets: Array<{ id: string; assetType: string }> } };
    assert.equal(genBody.campaign.assets.length, 2);

    // Replace just one asset without destroying the other
    const replaceRes = await fetch(`http://127.0.0.1:${port}/api/campaigns/${briefBody.campaign.id}/generate-assets`, {
      method: "POST",
      headers: { Authorization: "Bearer valid-token", "Content-Type": "application/json" },
      body: JSON.stringify({ assetTypes: ["threads_post"], replaceAssetId: genBody.campaign.assets[0].id }),
    });
    assert.equal(replaceRes.status, 200);
    const replaceBody = (await replaceRes.json()) as { campaign: { assets: Array<{ id: string }> } };
    assert.equal(replaceBody.campaign.assets.length, 2);
    assert.equal(replaceBody.campaign.assets[1].id, genBody.campaign.assets[1].id);
  } finally {
    server.close();
  }
});
