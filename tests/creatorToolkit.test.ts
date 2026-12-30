import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import {
  computeToolkitAnalytics,
  createInMemoryCreatorToolkitStore,
  generateToolkitFirstReply,
  matchRelevantToolkitItems,
  renderPublicToolkitHtml,
  renderPublicToolkitNotFoundHtml,
  toPublicToolkitPayload,
  validateHandle,
  validateSafeHttpUrl,
} from "../server/creatorToolkitService";
import { createCreatorToolkitRouter, createPublicToolkitRouter } from "../server/creatorToolkitRoutes";
import { isContentPaysUsPublicPath } from "../src/lib/authContract";
import type { UserEntitlements } from "../server/entitlementService";
import type { ToolkitItem } from "../src/types/creatorToolkit";

function makeEnt(tier: "free" | "pro"): UserEntitlements {
  return {
    userId: "test-user",
    activePlanIds: tier === "pro" ? ["threadsworks-pro"] : [],
    accessibleAppIds: tier === "pro" ? ["threadsworks"] : [],
    isOwner: false,
    isProSubscriber: tier === "pro",
    isClubSubscriber: false,
    isBundleSubscriber: false,
    mode: tier === "pro" ? "pro" : "free",
  } as unknown as UserEntitlements;
}

test("1. URL validator rejects unsafe protocols and SSRF/internal hosts while accepting HTTPS", () => {
  assert.equal(validateSafeHttpUrl("javascript:alert(1)").valid, false);
  assert.equal(validateSafeHttpUrl("data:text/html,<h1>hi</h1>").valid, false);
  assert.equal(validateSafeHttpUrl("file:///etc/passwd").valid, false);
  assert.equal(validateSafeHttpUrl("http://127.0.0.1:8080/admin").valid, false);
  assert.equal(validateSafeHttpUrl("http://169.254.169.254/latest/meta-data").valid, false);
  assert.equal(validateSafeHttpUrl("http://localhost:3000").valid, false);
  const ok = validateSafeHttpUrl("https://example.com/resource?ref=creator");
  assert.equal(ok.valid, true);
  assert.equal(ok.url, "https://example.com/resource?ref=creator");
});

test("2. Handle validation blocks reserved names and public route contract allows /toolkit/:handle and /@handle/toolkit", () => {
  assert.equal(validateHandle("admin").valid, false);
  assert.equal(validateHandle("blog").valid, false);
  assert.equal(validateHandle("ab").valid, false);
  assert.equal(validateHandle("@alex-creates").handle, "alex-creates");
  assert.equal(validateHandle("@alex-creates").valid, true);

  assert.equal(isContentPaysUsPublicPath("/toolkit/alex-creates"), true);
  assert.equal(isContentPaysUsPublicPath("/@alex-creates/toolkit"), true);
  assert.equal(isContentPaysUsPublicPath("/creator-toolkit"), false);
});

test("3. Contextual AI matcher returns strong matches only and returns empty for unrelated topics", () => {
  const sampleItems: ToolkitItem[] = [
    {
      id: "i1",
      toolkitId: "tk1",
      ownerId: "u1",
      type: "affiliate_tool",
      title: "ConvertKit Email Automation",
      destinationUrl: "https://example.com/convertkit",
      publicSlug: "convertkit",
      category: "Email Marketing",
      tags: ["newsletter", "email", "automation"],
      shortDescription: "Automated newsletter sequences for creators.",
      whyIRecommend: "Keeps weekly newsletters simple.",
      ctaLabel: "Try Free",
      imageUrl: "",
      featured: true,
      active: true,
      sortOrder: 0,
      affiliateDisclosureRequired: true,
      disclosureText: "Affiliate link.",
      confirmedPersonalUse: true,
      trackingMode: "direct",
      clickCount: 0,
      createdAt: "",
      updatedAt: "",
    },
  ];

  const matched = matchRelevantToolkitItems(sampleItems, {
    postTopic: "How to build a weekly newsletter with email automation",
  });
  assert.equal(matched.length, 1);
  assert.equal(matched[0].item.id, "i1");

  const unrelated = matchRelevantToolkitItems(sampleItems, {
    postTopic: "Morning coffee routine and hiking trails",
  });
  assert.equal(unrelated.length, 0, "Must return no recommendation when there is no strong match");
});

test("4. First-reply generator enforces disclosure and only claims personal use when explicitly confirmed", async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const unconfirmedItem: ToolkitItem = {
      id: "i2",
      toolkitId: "tk1",
      ownerId: "u1",
      type: "affiliate_tool",
      title: "Audio Studio Mic",
      destinationUrl: "https://example.com/mic",
      publicSlug: "mic",
      category: "Podcasting",
      tags: ["audio"],
      shortDescription: "Clear podcast microphone.",
      whyIRecommend: "Solid value for beginners.",
      ctaLabel: "Check Mic",
      imageUrl: "",
      featured: false,
      active: true,
      sortOrder: 0,
      affiliateDisclosureRequired: true,
      disclosureText: "Affiliate link — I may earn a commission.",
      confirmedPersonalUse: false,
      trackingMode: "direct",
      clickCount: 0,
      createdAt: "",
      updatedAt: "",
    };

    const replyUnconfirmed = await generateToolkitFirstReply({
      postText: "Best beginner podcast setup",
      linkMode: "specific_item",
      publicToolkitUrl: "https://threadsworks.com/toolkit/alex",
      item: unconfirmedItem,
      defaultDisclosure: "Affiliate disclosure",
    });
    assert.ok(replyUnconfirmed.replyText.includes("https://example.com/mic"));
    assert.equal(replyUnconfirmed.includedDisclosure, true);
    assert.ok(!/\bI use\b/i.test(replyUnconfirmed.replyText), "Must not claim personal use unless confirmed");

    const replyConfirmed = await generateToolkitFirstReply({
      postText: "Best beginner podcast setup",
      linkMode: "specific_item",
      publicToolkitUrl: "https://threadsworks.com/toolkit/alex",
      item: { ...unconfirmedItem, confirmedPersonalUse: true },
      defaultDisclosure: "Affiliate disclosure",
    });
    assert.ok(/\bI use\b/i.test(replyConfirmed.replyText));
  } finally {
    if (prevKey) process.env.GEMINI_API_KEY = prevKey;
  }
});

test("5. Full HTTP integration: ownership isolation, draft privacy, affiliate disclosure, Free 5-item entitlement limit, click tracking & SSR", async () => {
  const store = createInMemoryCreatorToolkitStore();
  const fakeAuth = {
    verifyIdToken: async (tok: string) => {
      if (tok === "free-user") return { uid: "u-free", email: "free@example.com", name: "Free Creator" };
      if (tok === "pro-user") return { uid: "u-pro", email: "pro@example.com", name: "Pro Creator" };
      throw new Error("bad token");
    },
  } as unknown as import("firebase-admin/auth").Auth;

  const app = express();
  app.use(express.json());
  app.use(
    "/api/creator-toolkit",
    createCreatorToolkitRouter(null, fakeAuth, {
      store,
      getEntitlements: async (_db, uid) => makeEnt(uid === "u-pro" ? "pro" : "free"),
    })
  );
  app.use("/api/public/toolkit", createPublicToolkitRouter(store));

  const server = app.listen(0);
  const port = (server.address() as { port: number }).port;
  const base = `http://127.0.0.1:${port}`;

  try {
    // Unauthenticated private read rejected
    const unauth = await fetch(`${base}/api/creator-toolkit`);
    assert.equal(unauth.status, 401);

    // Create draft toolkit for free user
    const createRes = await fetch(`${base}/api/creator-toolkit`, {
      method: "PUT",
      headers: { Authorization: "Bearer free-user", "Content-Type": "application/json" },
      body: JSON.stringify({
        handle: "alex-tools",
        creatorName: "Alex",
        title: "Alex's Creator Stack",
        visibility: "draft",
      }),
    });
    assert.equal(createRes.status, 200);

    // Draft page must NOT be publicly visible (404)
    const draftPublic = await fetch(`${base}/api/public/toolkit/alex-tools`);
    assert.equal(draftPublic.status, 404);

    // User B cannot steal User A's handle
    const stealHandle = await fetch(`${base}/api/creator-toolkit`, {
      method: "PUT",
      headers: { Authorization: "Bearer pro-user", "Content-Type": "application/json" },
      body: JSON.stringify({ handle: "alex-tools", title: "Hijack" }),
    });
    assert.equal(stealHandle.status, 409);

    // Invalid URL rejected
    const badUrl = await fetch(`${base}/api/creator-toolkit/items`, {
      method: "POST",
      headers: { Authorization: "Bearer free-user", "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Bad", destinationUrl: "javascript:alert(1)", type: "free_resource" }),
    });
    assert.equal(badUrl.status, 400);

    // Free user can add 5 active items, 6th active item hits Free entitlement limit (403)
    let firstItemId = "";
    for (let i = 1; i <= 5; i++) {
      const r = await fetch(`${base}/api/creator-toolkit/items`, {
        method: "POST",
        headers: { Authorization: "Bearer free-user", "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `Tool ${i}`,
          destinationUrl: `https://example.com/tool-${i}`,
          type: i === 1 ? "affiliate_tool" : "free_resource",
          category: "Writing",
          trackingMode: i === 1 ? "tracked" : "direct",
        }),
      });
      assert.equal(r.status, 201);
      const b = (await r.json()) as { item: { id: string } };
      if (i === 1) firstItemId = b.item.id;
    }

    const sixth = await fetch(`${base}/api/creator-toolkit/items`, {
      method: "POST",
      headers: { Authorization: "Bearer free-user", "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Tool 6",
        destinationUrl: "https://example.com/tool-6",
        type: "free_resource",
      }),
    });
    assert.equal(sixth.status, 403);

    // Ownership isolation: pro-user cannot delete free-user's item
    const crossDelete = await fetch(`${base}/api/creator-toolkit/items/${firstItemId}`, {
      method: "DELETE",
      headers: { Authorization: "Bearer pro-user" },
    });
    assert.equal(crossDelete.status, 404);

    // Publish toolkit
    const pubRes = await fetch(`${base}/api/creator-toolkit`, {
      method: "PUT",
      headers: { Authorization: "Bearer free-user", "Content-Type": "application/json" },
      body: JSON.stringify({ handle: "alex-tools", visibility: "published" }),
    });
    assert.equal(pubRes.status, 200);

    // Public page now works without auth and exposes ZERO ownerId
    const pubGet = await fetch(`${base}/api/public/toolkit/alex-tools`);
    assert.equal(pubGet.status, 200);
    const pubData = (await pubGet.json()) as { toolkit: Record<string, unknown> };
    assert.equal(pubData.toolkit.ownerId, undefined, "Public payload must never expose ownerId");

    // Record click event (no raw IP stored)
    const clickRes = await fetch(`${base}/api/public/toolkit/alex-tools/click`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ itemId: firstItemId, source: "first_reply", sourcePostId: "post-42" }),
    });
    assert.equal(clickRes.status, 200);

    // Verify Free analytics reflects view + click while locking advanced breakdown
    const dashRes = await fetch(`${base}/api/creator-toolkit`, {
      headers: { Authorization: "Bearer free-user" },
    });
    const dashBody = (await dashRes.json()) as {
      analytics: ReturnType<typeof computeToolkitAnalytics>;
    };
    assert.equal(dashBody.analytics.pageViews, 1);
    assert.equal(dashBody.analytics.totalClicks, 1);
    assert.equal(dashBody.analytics.advancedAnalyticsLocked, true);

    // Free user is blocked from /suggest-fields (never consumes Gemini)
    const freeSuggest = await fetch(`${base}/api/creator-toolkit/suggest-fields`, {
      method: "POST",
      headers: { Authorization: "Bearer free-user", "Content-Type": "application/json" },
      body: JSON.stringify({ url: "https://example.com/tool", type: "affiliate_tool" }),
    });
    assert.equal(freeSuggest.status, 403);

    // Verify SSR HTML helper injects SEO/OG tags and noindex for 404
    const tk = await store.getToolkitByHandle("alex-tools");
    const items = await store.listItems("u-free");
    const html = renderPublicToolkitHtml("<html><head><title>Old</title></head><body></body></html>", toPublicToolkitPayload(tk!, items));
    assert.match(html, /og:title/);
    assert.match(html, /Alex's Creator Stack/);
    const notFoundHtml = renderPublicToolkitNotFoundHtml("<html><head><title>Old</title></head><body></body></html>");
    assert.match(notFoundHtml, /noindex, nofollow/);
  } finally {
    server.close();
  }
});

test("6. Review fixes: unique slugs, partner_offer disclosure, tracked first-reply URLs, frequency guard, bot-safe redirects & Pro aggregate analytics", async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  const store = createInMemoryCreatorToolkitStore();
  const fakeAuth = {
    verifyIdToken: async (tok: string) => {
      if (tok === "pro-user") return { uid: "u-pro", email: "pro@example.com", name: "Pro Creator" };
      throw new Error("bad token");
    },
  } as unknown as import("firebase-admin/auth").Auth;

  const app = express();
  app.use(express.json());
  app.use(
    "/api/creator-toolkit",
    createCreatorToolkitRouter(null, fakeAuth, {
      store,
      getEntitlements: async () => makeEnt("pro"),
    })
  );
  app.use("/api/public/toolkit", createPublicToolkitRouter(store));

  const server = app.listen(0);
  const port = (server.address() as { port: number }).port;
  const base = `http://127.0.0.1:${port}`;

  try {
    // Create published Pro toolkit with max_1_per_day frequency guard
    await fetch(`${base}/api/creator-toolkit`, {
      method: "PUT",
      headers: { Authorization: "Bearer pro-user", "Content-Type": "application/json" },
      body: JSON.stringify({
        handle: "pro-stack",
        creatorName: "Pro",
        title: "Pro Stack",
        visibility: "published",
        recommendationFrequency: "max_1_per_day",
      }),
    });

    // 1. partner_offer enforces mandatory affiliate disclosure (cannot bypass with blank disclosureText)
    const partnerMissing = await fetch(`${base}/api/creator-toolkit/items`, {
      method: "POST",
      headers: { Authorization: "Bearer pro-user", "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Partner Suite",
        destinationUrl: "https://example.com/partner",
        type: "partner_offer",
        affiliateDisclosureRequired: false,
        disclosureText: "",
      }),
    });
    assert.equal(partnerMissing.status, 400);

    // 2. Duplicate titles generate distinct unique publicSlugs
    const itemA = (await (
      await fetch(`${base}/api/creator-toolkit/items`, {
        method: "POST",
        headers: { Authorization: "Bearer pro-user", "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Favorite App",
          destinationUrl: "https://example.com/app-a",
          type: "partner_offer",
          trackingMode: "tracked",
          disclosureText: "Partner link disclosure.",
        }),
      })
    ).json()) as { item: ToolkitItem };

    const itemB = (await (
      await fetch(`${base}/api/creator-toolkit/items`, {
        method: "POST",
        headers: { Authorization: "Bearer pro-user", "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Favorite App",
          destinationUrl: "https://example.com/app-b",
          type: "free_resource",
          trackingMode: "tracked",
        }),
      })
    ).json()) as { item: ToolkitItem };

    assert.equal(itemA.item.publicSlug, "favorite-app");
    assert.equal(itemB.item.publicSlug, "favorite-app-2");

    // 3. Tracked first-reply emits transparent tracked redirect URL with source=first_reply & postId
    const replyRes = await fetch(`${base}/api/creator-toolkit/generate-first-reply`, {
      method: "POST",
      headers: { Authorization: "Bearer pro-user", "Content-Type": "application/json" },
      body: JSON.stringify({
        postText: "My favorite writing workflow",
        linkMode: "specific_item",
        itemId: itemA.item.id,
        sourcePostId: "post-99",
        origin: base,
      }),
    });
    assert.equal(replyRes.status, 200);
    const replyBody = (await replyRes.json()) as { replyText: string; linkUsed: string; includedDisclosure: boolean };
    assert.ok(replyBody.linkUsed.includes("/api/public/toolkit/pro-stack/go/favorite-app?source=first_reply&postId=post-99"));
    assert.equal(replyBody.includedDisclosure, true);

    // 4. Frequency guard blocks second recommendation reply within 24h (429)
    const secondReply = await fetch(`${base}/api/creator-toolkit/generate-first-reply`, {
      method: "POST",
      headers: { Authorization: "Bearer pro-user", "Content-Type": "application/json" },
      body: JSON.stringify({
        postText: "Another post right away",
        linkMode: "toolkit_page",
        origin: base,
      }),
    });
    assert.equal(secondReply.status, 429);

    // 5. Bot redirect still redirects safely (302) WITHOUT inflating click count; human redirect DOES record click
    const botGo = await fetch(`${base}/api/public/toolkit/pro-stack/go/favorite-app?source=first_reply&postId=post-99`, {
      redirect: "manual",
      headers: { "User-Agent": "Googlebot/2.1" },
    });
    assert.equal(botGo.status, 302);
    assert.equal(botGo.headers.get("location"), "https://example.com/app-a");

    const humanGo = await fetch(`${base}/api/public/toolkit/pro-stack/go/favorite-app?source=first_reply&postId=post-99`, {
      redirect: "manual",
      headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X)" },
    });
    assert.equal(humanGo.status, 302);

    // 6. Pro analytics unlocks full attribution and reflects exact human click (1, not 2)
    const proDash = (await (
      await fetch(`${base}/api/creator-toolkit`, { headers: { Authorization: "Bearer pro-user" } })
    ).json()) as { analytics: ReturnType<typeof computeToolkitAnalytics> };
    assert.equal(proDash.analytics.advancedAnalyticsLocked, false);
    assert.equal(proDash.analytics.totalClicks, 1);
    assert.equal(proDash.analytics.clicksBySource.first_reply, 1);
    assert.equal(proDash.analytics.topSourcePost?.sourceId, "post-99");
  } finally {
    if (prevKey) process.env.GEMINI_API_KEY = prevKey;
    server.close();
  }
});
