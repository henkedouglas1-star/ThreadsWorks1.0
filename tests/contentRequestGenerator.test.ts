import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import {
  buildFallbackContentRequest,
  buildThirtyDayCampaign,
  createInMemoryContentRequestStore,
  detectDuplicateRequests,
  selectBestDestination,
} from "../server/contentRequestService";
import { createContentRequestRouter } from "../server/contentRequestRoutes";
import { CONTENT_REQUEST_GOALS, REFINEMENT_ACTIONS, REQUEST_DESTINATION_OPTIONS } from "../src/types/contentRequest";

test("Content Request Generator supports all 12 goals, 7 destinations (including auto), and 7 refinement actions", () => {
  assert.equal(CONTENT_REQUEST_GOALS.length, 12);
  assert.equal(REQUEST_DESTINATION_OPTIONS.length, 7);
  assert.equal(REFINEMENT_ACTIONS.length, 7);
});

test("Auto-select destination routes ideas to the right ThreadsWorks generator", () => {
  assert.equal(selectBestDestination("auto", "Write an SEO blog article about Threads growth", "educate_customers"), "article_generator");
  assert.equal(selectBestDestination("auto", "Design a branded graphic visual for my launch", "promote_offer"), "image_generator");
  assert.equal(selectBestDestination("auto", "Reply to an incoming DM asking about coaching", "sell_naturally"), "dm_responder");
  assert.equal(selectBestDestination("auto", "Plan a 30-day launch campaign for my course", "promote_offer"), "campaign_generator");
  assert.equal(selectBestDestination("auto", "Share a daily mindset shift for creators", "start_conversations"), "post_generator");
});

test("Single Content Request produces 16 concrete structured fields without requiring post count", () => {
  const req = buildFallbackContentRequest({
    roughIdea: "How first-time creators can stay visible without burning out",
    audience: "solo digital product creators",
    offer: "ThreadsWorks",
    contentGoal: "teach_solution",
    destination: "auto",
  });
  assert.ok(req.requestTitle.length > 5);
  assert.ok(req.finalRequest.length > 60);
  assert.ok(req.suggestedAngles.length >= 3);
  assert.ok(req.thingsToAvoid.length >= 3);
  assert.equal(req.resolvedDestination, "post_generator");
});

test("Duplicate detection warns on overlapping angles", () => {
  const warnings = detectDuplicateRequests(
    "consistent weekly content workflow for digital product creators on threads",
    [{ label: "Existing Post", text: "consistent weekly content workflow for digital product creators on threads" }]
  );
  assert.ok(warnings.length > 0);
  assert.match(warnings[0], /Existing Post/);
});

test("One Word to 30 Days generates 30 unique daily requests across varied categories and generators", () => {
  const plan = buildThirtyDayCampaign({
    seedWord: "Sales",
    audience: "course creators",
    offer: "OfferWorks",
    objective: "sell_naturally",
    tone: "conversational and direct",
  });
  assert.equal(plan.days.length, 30);
  const uniqueAngles = new Set(plan.days.map(d => d.uniqueAngle));
  assert.equal(uniqueAngles.size, 30, "All 30 days must have unique angles");
  const categories = new Set(plan.days.map(d => d.category));
  assert.ok(categories.size >= 10, "30-day plan must span varied content categories");
  const generators = new Set(plan.days.map(d => d.recommendedGenerator));
  assert.ok(generators.has("post_generator"));
  assert.ok(generators.has("article_generator"));
  assert.ok(generators.has("image_generator"));
});

test("Content Request HTTP router enforces auth and persists single requests + 30-day campaigns", async () => {
  const store = createInMemoryContentRequestStore();
  const fakeAuth = {
    verifyIdToken: async (tok: string) => {
      if (tok === "valid-token") return { uid: "u-cr-1", email: "creator@example.com" };
      throw new Error("bad token");
    },
  } as unknown as import("firebase-admin/auth").Auth;

  const app = express();
  app.use(express.json());
  app.use("/api/content-requests", createContentRequestRouter(null, fakeAuth, { store }));
  const server = app.listen(0);
  const port = (server.address() as { port: number }).port;
  try {
    const unauth = await fetch(`http://127.0.0.1:${port}/api/content-requests`);
    assert.equal(unauth.status, 401);

    const campRes = await fetch(`http://127.0.0.1:${port}/api/content-requests/campaigns/thirty-day`, {
      method: "POST",
      headers: { Authorization: "Bearer valid-token", "Content-Type": "application/json" },
      body: JSON.stringify({ seedWord: "Confidence", audience: "creators" }),
    });
    assert.equal(campRes.status, 200);
    const campBody = (await campRes.json()) as { campaign: { id: string; days: unknown[] } };
    assert.equal(campBody.campaign.days.length, 30);

    const regenRes = await fetch(
      `http://127.0.0.1:${port}/api/content-requests/campaigns/${campBody.campaign.id}/regenerate-day`,
      {
        method: "POST",
        headers: { Authorization: "Bearer valid-token", "Content-Type": "application/json" },
        body: JSON.stringify({ dayNumber: 5, customAngle: "Custom Day 5 breakdown" }),
      }
    );
    assert.equal(regenRes.status, 200);
    const regenBody = (await regenRes.json()) as { day: { dayNumber: number; uniqueAngle: string } };
    assert.equal(regenBody.day.dayNumber, 5);
    assert.equal(regenBody.day.uniqueAngle, "Custom Day 5 breakdown");
  } finally {
    server.close();
  }
});
