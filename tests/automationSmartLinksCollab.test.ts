import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import http from "node:http";
import {
  detectUrlsInContent,
  validateSafeExternalUrl,
} from "../shared/automationSmartLinksCollabTypes";
import {
  InMemorySmartLinksStore,
  FirestoreSmartLinksStore,
  recordSmartLinkClick,
  activateSmartLinkForPublishedPost,
  addSmartLink,
} from "../server/smartLinks/smartLinksService";
import {
  AutomationStore,
  registerWebhookSubscription,
  emitAutomationTrigger,
  isApprovedWebhookDestination,
  signWebhookPayload,
  verifyWebhookSignature,
} from "../server/automation/automationService";
import { CollaborationStore } from "../server/collaboration/collaborationService";
import { createAutomationSmartLinksCollabRouter } from "../server/automationSmartLinksCollabRoutes";

async function withServer(app: express.Express, fn: (baseUrl: string) => Promise<void>) {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test("Smart Links: safe URL validation blocks javascript:, localhost, and private IPs; detects URLs in posts", () => {
  assert.equal(validateSafeExternalUrl("javascript:alert(1)").ok, false);
  assert.equal(validateSafeExternalUrl("http://127.0.0.1:8080/admin").ok, false);
  assert.equal(validateSafeExternalUrl("http://169.254.169.254/latest/meta-data").ok, false);
  assert.equal(validateSafeExternalUrl("https://threadsworks.com/pricing").ok, true);

  const detected = detectUrlsInContent(
    "Check out our guide at https://threadsworks.com/guides and ignore http://localhost:3000/test."
  );
  assert.deepEqual(detected, ["https://threadsworks.com/guides"]);
});

test("Smart Links: retry deduplication, pending-to-active auto-activation, and Free 5-link limit", async () => {
  const store = new InMemorySmartLinksStore();
  const first = await addSmartLink(
    store,
    "u_free",
    {
      title: "Launch Guide",
      url: "https://example.com/guide",
      sourcePostId: "post_99",
      activateImmediately: false,
    },
    false
  );
  assert.equal(first.deduplicated, false);
  assert.equal(first.link.status, "pending_publish");

  const retry = await addSmartLink(
    store,
    "u_free",
    {
      title: "Launch Guide",
      url: "https://example.com/guide",
      sourcePostId: "post_99",
      activateImmediately: false,
    },
    false
  );
  assert.equal(retry.deduplicated, true);
  assert.equal(retry.link.id, first.link.id);

  const activated = await activateSmartLinkForPublishedPost(store, "u_free", "post_99");
  assert.ok(activated);
  assert.equal(activated!.status, "active");

  // Fill remaining 4 active Free slots (total 5)
  for (let i = 0; i < 4; i++) {
    await addSmartLink(store, "u_free", { title: `Link ${i}`, url: `https://example.com/${i}` }, false);
  }
  await assert.rejects(
    () => addSmartLink(store, "u_free", { title: "6th Link", url: "https://example.com/6" }, false),
    /up to 5 active Smart Links/
  );
});

test("Webhook HMAC-SHA256 signing & verification", () => {
  const secret = "whsec_tw_test_secret";
  const ts = "1735430400";
  const body = JSON.stringify({ event: "post.published", postId: "p_1" });
  const sig = signWebhookPayload(secret, ts, body);
  assert.ok(sig.startsWith("v1="));
  assert.equal(verifyWebhookSignature(secret, ts, body, sig), true);
  assert.equal(verifyWebhookSignature(secret, ts, body + "tampered", sig), false);
});

test("Versioned /api/v1 HTTP router: entitlements, scoped API key lifecycle, idempotency, Smart Links public/clicks, and Collaboration approval + manual co-authoring", async () => {
  const smartLinksStore = new InMemorySmartLinksStore();
  const automationStore = new AutomationStore();
  const collaborationStore = new CollaborationStore();

  const app = express();
  app.use(express.json());
  app.use(
    "/api/v1",
    createAutomationSmartLinksCollabRouter(null, null, {
      smartLinksStore,
      automationStore,
      collaborationStore,
      verifyToken: async (token) => {
        if (token === "tok_free") return { uid: "u_free", email: "free@example.com" };
        if (token === "tok_pro") return { uid: "u_pro", email: "pro@example.com" };
        return null;
      },
      checkIsProOrBundle: (uid) => uid === "u_pro",
    })
  );

  await withServer(app, async (base) => {
    // 1. Free user blocked from creating API keys (403)
    const freeKey = await fetch(`${base}/api/v1/automation/keys`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer tok_free" },
      body: JSON.stringify({ name: "Zapier" }),
    });
    assert.equal(freeKey.status, 403);

    // A valid key authenticates, but without durable Calendar storage scheduling must fail closed.
    const proKeyRes = await fetch(`${base}/api/v1/automation/keys`, {
      method:"POST", headers:{"Content-Type":"application/json", Authorization:"Bearer tok_pro"},
      body:JSON.stringify({name:"Zapier Live", scopes:["posts:schedule","posts:read","drafts:write"]})
    });
    assert.equal(proKeyRes.status, 201);
    const {key, plaintextKey} = await proKeyRes.json();
    const headers = {"Content-Type":"application/json","X-ThreadsWorks-API-Key":plaintextKey,"Idempotency-Key":"zap-run-001"};
    assert.equal((await fetch(`${base}/api/v1/automation/auth`, {headers})).status, 200);
    const unavailable = await fetch(`${base}/api/v1/automation/schedule`, {method:"POST",headers,body:JSON.stringify({text:"No detached schedule",scheduledFor:new Date(Date.now()+3600000).toISOString()})});
    assert.equal(unavailable.status, 503);
    assert.equal(automationStore.listPosts("u_pro").length,0);
    await fetch(`${base}/api/v1/automation/keys/${key.id}/revoke`,{method:"POST",headers:{Authorization:"Bearer tok_pro"}});
    assert.equal((await fetch(`${base}/api/v1/automation/auth`,{headers})).status,401);

    // 3. Smart Links public page & click tracking
    await fetch(`${base}/api/v1/smart-links/profile`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: "Bearer tok_pro" },
      body: JSON.stringify({ username: "douglas", displayName: "Douglas Henke", bio: "Creator OS" }),
    });
    const addedLink = await (
      await fetch(`${base}/api/v1/smart-links/links`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer tok_pro" },
        body: JSON.stringify({ title: "ThreadsWorks", url: "https://threadsworks.com" }),
      })
    ).json();

    const pubRes = await fetch(`${base}/api/v1/public/links/douglas?utm_campaign=threads_bio`);
    assert.equal(pubRes.status, 200);
    const pubData = await pubRes.json();
    assert.equal(pubData.page.links.length, 1);

    const clickRes = await fetch(`${base}/api/v1/public/links/douglas/click/${addedLink.link.id}`, {
      method: "POST",
    });
    assert.equal(clickRes.status, 200);

    // 4. Collaboration Scheduling enforces approval & transitions native co_authored_post to manual_action_required
    const colab = (
      await (
        await fetch(`${base}/api/v1/collaboration/items`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer tok_pro" },
          body: JSON.stringify({
            title: "Joint Creator Thread",
            contentText: "Here is our joint framework for growing on Threads.",
            collaboratorUsername: "@partnercreator",
            collaborationType: "co_authored_post",
            requiresApproval: true,
          }),
        })
      ).json()
    ).item;

    // Cannot schedule before approval
    const prematureSchedule = await fetch(`${base}/api/v1/collaboration/items/${colab.id}/transition`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer tok_pro" },
      body: JSON.stringify({ action: "schedule" }),
    });
    assert.equal(prematureSchedule.status, 400);

    // Approve -> Schedule -> honestly transitions to manual_action_required
    await fetch(`${base}/api/v1/collaboration/items/${colab.id}/transition`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer tok_pro" },
      body: JSON.stringify({ action: "approve" }),
    });
    const scheduledColab = await (
      await fetch(`${base}/api/v1/collaboration/items/${colab.id}/transition`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer tok_pro" },
        body: JSON.stringify({ action: "schedule" }),
      })
    ).json();
    assert.equal(scheduledColab.item.status, "manual_action_required");
    assert.ok(Array.isArray(scheduledColab.item.manualCompletionChecklist));

    // 5. AI Collaboration Assistant gated to Pro/Bundle
    const freeAi = await fetch(`${base}/api/v1/collaboration/assistant`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer tok_free" },
      body: JSON.stringify({ creatorNiche: "Fitness", collaboratorHandle: "coach" }),
    });
    assert.equal(freeAi.status, 403);

    const proAi = await fetch(`${base}/api/v1/collaboration/assistant`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer tok_pro" },
      body: JSON.stringify({ creatorNiche: "Fitness", collaboratorHandle: "coach" }),
    });
    assert.equal(proAi.status, 200);
    const proAiData = await proAi.json();
    assert.ok(proAiData.plan.collaborationIdeas.length >= 3);
  });
});

test("configured Firestore fails closed instead of returning a volatile Smart Links profile", async () => {
  const store = new FirestoreSmartLinksStore(null);
  await assert.rejects(() => store.getByOwner("owner"), /unavailable/);
  await assert.rejects(() => addSmartLink(store, "owner", {title:"A",url:"https://example.com"}, true), /unavailable/);
  await assert.rejects(() => recordSmartLinkClick(store, "owner", "link"), /unavailable/);
});

test("webhooks do not report success without actual HTTP delivery and restrict destinations", async () => {
  const store = new AutomationStore();
  assert.equal(isApprovedWebhookDestination("https://hooks.zapier.com/a"),true);
  for (const url of ["https://hooks.zapier.com.evil.example/a","http://hooks.zapier.com/a","https://127.0.0.1","https://hooks.zapier.com:444/a","https://user@hooks.zapier.com/a"]) assert.equal(isApprovedWebhookDestination(url),false);
  registerWebhookSubscription(store,"owner",{targetUrl:"https://hooks.zapier.com/a",events:["post.scheduled"]});
  const result = await emitAutomationTrigger(store,"owner","post.scheduled",{postId:"abc"});
  assert.equal(result[0].status,"failed");
  assert.equal(store.listLogs("owner")[0].httpStatus,0);
  assert.throws(() => registerWebhookSubscription(store,"owner",{targetUrl:"https://example.com/hook",events:["post.scheduled"]}));
});
