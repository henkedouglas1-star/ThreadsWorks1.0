import test from "node:test";
import assert from "node:assert/strict";
import {
  detectSocialPlatformFromUrl,
  mergeDiscoveryIntoBusinessProfile,
  normalizeSocialProfileUrl,
  normalizeWebsiteUrl,
  type UnifiedDiscoveryIntelligence
} from "../src/types/businessDiscovery";
import { createEmptyBusinessProfile } from "../src/types/businessProfile";
import {
  DefaultHttpWebsiteRetrievalProvider,
  UnsafeUrlError,
  extractVerifiedCssBrandSignals,
  isPrivateOrReservedIp,
  parseHtmlPageSnapshot,
  parseRobotsDisallowPaths,
  safePublicFetch,
  validatePublicUrlAndResolve
} from "../server/websiteRetrievalService";
import { retrieveSocialIntelligence } from "../server/socialIntelligenceService";
import {
  buildDeterministicWebsiteBase,
  DiscoveryAccessError,
  applyBusinessDiscoveryReview,
  clearDiscoveryDerivedIntelligence,
  getDiscoveryJob,
  isStaleDiscoveryJob,
  DISCOVERY_STALE_JOB_MS,
  loadApprovedDiscoveryContextSummary,
  loadBusinessDiscoveryState,
  skipDiscoveryOnboarding,
  startBusinessDiscoveryJob
} from "../server/businessDiscoveryService";
import { loadBusinessProfile, saveBusinessProfile } from "../server/businessProfileService";
import { retrieveSharedIntelligenceContext } from "../server/sharedIntelligenceService";

// Minimal deterministic in-memory Firestore mock matching Firebase Admin SDK surface used by services
function createMockFirestore(transactional = false) {
  const store = new Map<string, Map<string, Record<string, any>>>();

  function getCol(name: string) {
    if (!store.has(name)) store.set(name, new Map());
    return store.get(name)!;
  }

  function makeCollectionRef(name: string): any {
    return {
      doc(id?: string) {
        const docId = id || `auto_${Math.random().toString(36).slice(2, 10)}`;
        return {
          id: docId,
          async get() {
            const data = getCol(name).get(docId);
            return {
              id: docId,
              exists: Boolean(data),
              data: () => (data ? structuredClone(data) : undefined)
            };
          },
          async set(payload: Record<string, any>, opts?: { merge?: boolean }) {
            const col = getCol(name);
            const prev = col.get(docId) || {};
            col.set(docId, opts?.merge ? { ...prev, ...structuredClone(payload) } : structuredClone(payload));
          },
          async delete() {
            getCol(name).delete(docId);
          },
          collection(subName: string) {
            return makeCollectionRef(`${name}/${docId}/${subName}`);
          }
        };
      },
      where(field: string, op: string, value: any) {
        const filters = [{ field, op, value }];
        const queryObj: any = {
          where(f2: string, o2: string, v2: any) {
            filters.push({ field: f2, op: o2, value: v2 });
            return queryObj;
          },
          limit(n: number) {
            return {
              async get() {
                const entries = Array.from(getCol(name).entries()).filter(([, doc]) =>
                  filters.every((f) => (f.op === "==" ? doc[f.field] === f.value : true))
                );
                const sliced = entries.slice(0, n);
                return {
                  empty: sliced.length === 0,
                  size: sliced.length,
                  docs: sliced.map(([id, data]) => ({
                    id,
                    ref: makeCollectionRef(name).doc(id),
                    data: () => structuredClone(data)
                  }))
                };
              }
            };
          },
          async get() {
            return queryObj.limit(100).get();
          }
        };
        return queryObj;
      },
      limit(n: number) {
        return {
          async get() {
            const entries = Array.from(getCol(name).entries()).slice(0, n);
            return {
              empty: entries.length === 0,
              size: entries.length,
              docs: entries.map(([id, data]) => ({
                id,
                ref: makeCollectionRef(name).doc(id),
                data: () => structuredClone(data)
              }))
            };
          }
        };
      }
    };
  }

  let tail: Promise<unknown> = Promise.resolve();
  return {
    collection: makeCollectionRef,
    _store: store,
    ...(transactional ? {
      runTransaction: (work: (tx: any) => Promise<unknown>) => {
        const result = tail.then(async () => {
          const writes: Array<() => Promise<void>> = [];
          const value = await work({
            get: (ref: any) => ref.get(),
            set: (ref: any, data: any, options: any) => writes.push(() => ref.set(data, options))
          });
          for (const write of writes) await write();
          return value;
        });
        tail = result.catch(() => {});
        return result;
      }
    } : {})
  };
}

const PUBLIC_DNS = async (_host: string) => [{ address: "93.184.216.34", family: 4 }];

function makeHtmlResponse(html: string, status = 200, headers: Record<string, string> = {}) {
  return new Response(html, {
    status,
    headers: { "content-type": "text/html; charset=utf-8", ...headers }
  });
}

// =========================================================================
// 1. SSRF, URL NORMALIZATION & SOCIAL PLATFORM AUTO-DETECTION
// =========================================================================

test("normalizeWebsiteUrl normalizes public domains and rejects dangerous schemes/hosts", () => {
  const ok = normalizeWebsiteUrl("acme-creators.com");
  assert.equal(ok.valid, true);
  assert.equal(ok.normalizedUrl, "https://acme-creators.com");

  assert.equal(normalizeWebsiteUrl("javascript:alert(1)").valid, false);
  assert.equal(normalizeWebsiteUrl("file:///etc/passwd").valid, false);
  assert.equal(normalizeWebsiteUrl("https://user:pass@example.com").valid, false);
  assert.equal(normalizeWebsiteUrl("http://localhost:3000").valid, false);
  assert.equal(normalizeWebsiteUrl("http://metadata.google.internal").valid, false);
});

test("detectSocialPlatformFromUrl and normalizeSocialProfileUrl support all 7 platforms", () => {
  assert.equal(detectSocialPlatformFromUrl("https://www.threads.com/@contentpaysyou"), "threads");
  assert.equal(detectSocialPlatformFromUrl("https://instagram.com/creator"), "instagram");
  assert.equal(detectSocialPlatformFromUrl("https://facebook.com/mybrand"), "facebook");
  assert.equal(detectSocialPlatformFromUrl("https://www.linkedin.com/in/dougkey"), "linkedin");
  assert.equal(detectSocialPlatformFromUrl("https://x.com/creator"), "x");
  assert.equal(detectSocialPlatformFromUrl("https://www.youtube.com/@channel"), "youtube");
  assert.equal(detectSocialPlatformFromUrl("https://www.tiktok.com/@creator"), "tiktok");

  const byHandle = normalizeSocialProfileUrl("@contentpaysyou", "threads");
  assert.equal(byHandle.valid, true);
  assert.equal(byHandle.platform, "threads");
  assert.equal(byHandle.normalizedUrl, "https://www.threads.com/@contentpaysyou");
  assert.equal(byHandle.handle, "contentpaysyou");
});

test("SSRF guard blocks loopback, RFC1918, cloud metadata, IPv6 private, and redirect-hop SSRF", async () => {
  for (const badIp of [
    "127.0.0.1",
    "10.0.0.5",
    "172.16.0.1",
    "192.168.1.10",
    "169.254.169.254",
    "::1",
    "fc00::1",
    "fe80::1",
    "::ffff:127.0.0.1",
    "::ffff:169.254.169.254"
  ]) {
    assert.equal(isPrivateOrReservedIp(badIp), true, `Expected ${badIp} to be blocked`);
  }
  assert.equal(isPrivateOrReservedIp("93.184.216.34"), false);

  await assert.rejects(
    () => validatePublicUrlAndResolve("http://169.254.169.254/latest/meta-data/"),
    UnsafeUrlError
  );
  await assert.rejects(
    () => validatePublicUrlAndResolve("http://2130706433/"),
    UnsafeUrlError
  );
  await assert.rejects(
    () =>
      validatePublicUrlAndResolve("https://rebind.example.com", async () => [
        { address: "169.254.169.254", family: 4 }
      ]),
    UnsafeUrlError
  );

  // Redirect hop SSRF check: public site redirects to 127.0.0.1 -> MUST throw UnsafeUrlError
  const redirectFetch: typeof fetch = async () =>
    new Response(null, {
      status: 302,
      headers: { location: "http://127.0.0.1:8080/internal-admin" }
    });

  await assert.rejects(
    () =>
      safePublicFetch("https://public-site.example.com", {
        fetchFn: redirectFetch,
        dnsLookupFn: PUBLIC_DNS
      }),
    UnsafeUrlError
  );
});

// =========================================================================
// 2. HTML / CSS / ROBOTS EXTRACTION
// =========================================================================

test("parseHtmlPageSnapshot and extractVerifiedCssBrandSignals extract verified brand data safely", () => {
  const html = `<!doctype html>
  <html>
    <head>
      <title>Acme Studio | Creator Tools</title>
      <meta name="description" content="Practical software and playbooks for solo digital creators." />
      <meta name="theme-color" content="#4F46E5" />
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;700&display=swap" />
      <style>:root { --brand-primary: #4f46e5; --brand-accent: #10b981; } body { font-family: 'Plus Jakarta Sans', sans-serif; }</style>
      <script type="application/ld+json">
        {"@type":"Organization","name":"Acme Studio","founder":{"name":"Jordan Avery"},"sameAs":["https://www.threads.com/@acmestudio"]}
      </script>
    </head>
    <body>
      <nav>Navigation noise ignored</nav>
      <main>
        <h1>Build Your Creator Business Without Burnout</h1>
        <p>We help independent creators launch digital products and grow daily on Threads.</p>
        <a href="/about">About</a>
        <a href="/pricing">Pricing</a>
        <a href="https://instagram.com/acmestudio">Instagram</a>
        <button>Get Started Free</button>
      </main>
      <script>window.evil = "ignore this script";</script>
    </body>
  </html>`;

  const snap = parseHtmlPageSnapshot(html, "https://acmestudio.example", "https://acmestudio.example", 200);
  assert.equal(snap.title, "Acme Studio | Creator Tools");
  assert.equal(snap.metaDescription, "Practical software and playbooks for solo digital creators.");
  assert.ok(snap.headings.includes("Build Your Creator Business Without Burnout"));
  assert.ok(!snap.visibleText.includes("ignore this script"));
  assert.ok(!snap.visibleText.includes("Navigation noise ignored"));
  assert.ok(snap.verifiedCssColors.some((c) => c.hex === "#4F46E5" && c.verification === "verified_css"));
  assert.ok(snap.verifiedCssColors.some((c) => c.hex === "#10B981" && c.role === "accent"));
  assert.ok(snap.verifiedFonts.includes("Inter"));
  assert.ok(snap.socialLinks.some((s) => s.platform === "threads" && s.isAuthenticatedConnection === false));
  assert.ok(snap.socialLinks.some((s) => s.platform === "instagram" && s.isAuthenticatedConnection === false));

  const disallowed = parseRobotsDisallowPaths("User-agent: *\nDisallow: /private\nDisallow: /admin");
  assert.deepEqual(disallowed, ["/private", "/admin"]);
});

// =========================================================================
// 3. SEVEN END-TO-END AI BUSINESS DISCOVERY SCENARIOS
// =========================================================================

function createMockWebsiteFetch(options: { failSubpage?: boolean } = {}): typeof fetch {
  return async (input: any) => {
    const url = String(input);
    if (url.endsWith("/robots.txt")) {
      return new Response("User-agent: *\nDisallow: /admin\n", {
        status: 200,
        headers: { "content-type": "text/plain" }
      });
    }
    if (url.includes("/about")) {
      if (options.failSubpage) {
        return new Response("Forbidden", { status: 403, headers: { "content-type": "text/html" } });
      }
      return makeHtmlResponse(
        `<html><head><title>About | Acme Studio</title></head><body><h1>Founded by Jordan Avery</h1><p>Mission: Help 10,000 solo creators make their first digital product sale.</p></body></html>`
      );
    }
    if (url.includes("/pricing")) {
      return makeHtmlResponse(
        `<html><head><title>Pricing | Acme Studio</title></head><body><h1>Creator Launch Kit — $49</h1><p>One-time toolkit for turning expertise into a digital offer.</p></body></html>`
      );
    }
    return makeHtmlResponse(
      `<html>
        <head>
          <title>Acme Studio | Creator Operating System</title>
          <meta name="description" content="Actionable systems for creators building digital products." />
          <meta name="theme-color" content="#4F46E5" />
          <script type="application/ld+json">
            {"@type":"Organization","name":"Acme Studio","founder":{"name":"Jordan Avery"}}
          </script>
        </head>
        <body>
          <h1>Turn Content Into Products That Pay You</h1>
          <p>Acme Studio helps solo creators package their expertise and publish consistently.</p>
          <a href="/about">About Us</a>
          <a href="/pricing">Pricing</a>
          <a href="https://www.threads.com/@acmestudio">Threads</a>
        </body>
      </html>`
    );
  };
}

const MOCK_AI_SYNTHESIZER = async ({ websiteCrawl, socialSnapshot }: any) => {
  const out: Record<string, any> = {};
  if (websiteCrawl) {
    out.website = {
      businessInformation: {
        businessName: { value: "Acme Studio", confidence: "verified_from_source", explicit: true },
        businessDescription: {
          value: "Actionable systems for solo creators building digital products.",
          confidence: "verified_from_source",
          explicit: true
        },
        industry: { value: "Creator Economy & Digital Education", confidence: "strongly_supported", explicit: true },
        missionStatement: {
          value: "Help 10,000 solo creators make their first digital product sale.",
          confidence: "verified_from_source",
          explicit: true
        }
      },
      founderInformation: {
        founderName: { value: "Jordan Avery", confidence: "verified_from_source", explicit: true },
        areasOfExpertise: {
          value: ["Digital Product Creation", "Threads Audience Growth"],
          confidence: "strongly_supported",
          explicit: true
        }
      },
      audienceIntelligence: {
        targetAudience: {
          value: "Solo creators and digital entrepreneurs building their first offer",
          confidence: "strongly_supported",
          explicit: true
        },
        customerProblems: {
          value: ["Inconsistent publishing", "Struggling to monetize small audiences"],
          confidence: "strongly_supported",
          explicit: true
        }
      },
      productsAndServices: [
        {
          name: "Creator Launch Kit",
          description: "One-time toolkit for turning expertise into a digital offer.",
          category: "digital_product",
          pricing: "$49",
          billingFrequency: "one_time",
          benefits: "Fast product launch without complex tech",
          customerOutcomes: "First digital sale in 14 days",
          confidence: "verified_from_source",
          explicit: true
        }
      ],
      marketingIntelligence: {
        uniqueSellingPropositions: {
          value: ["Built specifically for small-audience monetization"],
          confidence: "strongly_supported",
          explicit: true
        },
        callsToAction: { value: ["Get the Creator Launch Kit"], confidence: "verified_from_source", explicit: true }
      },
      brandVoice: {
        writingTone: { value: "Direct, calm, encouraging", confidence: "ai_inferred", explicit: false },
        personality: { value: "Pragmatic builder", confidence: "ai_inferred", explicit: false }
      },
      contentIntelligence: {
        contentPillars: {
          value: ["First Digital Product", "Daily Content Systems", "Creator Monetization"],
          confidence: "ai_inferred",
          explicit: false
        }
      }
    };
  }
  if (socialSnapshot) {
    out.social = {
      publicProfileName: { value: socialSnapshot.displayName || "Jordan Avery", confidence: "verified_from_source", explicit: true },
      profileBiography: { value: socialSnapshot.biography || "Building tools for creators.", confidence: "verified_from_source", explicit: true },
      writingVoice: { value: "Punchy, conversational, zero-fluff peer-to-peer", confidence: "strongly_supported", explicit: false },
      personality: { value: "Warm, transparent founder sharing daily lessons", confidence: "strongly_supported", explicit: false },
      communicationStyle: { value: "Short hook lines followed by numbered practical takeaways", confidence: "strongly_supported", explicit: false },
      contentTopics: { value: ["Threads growth", "First digital product sale"], confidence: "strongly_supported", explicit: false },
      storytellingPatterns: { value: ["Build-in-public milestones", "Before/after creator pivots"], confidence: "strongly_supported", explicit: false }
    };
  }
  return out;
};

test("Scenario 1: Website-only onboarding populates verified facts and queues voice recommendations for approval", async () => {
  const db = createMockFirestore();
  const provider = new DefaultHttpWebsiteRetrievalProvider();

  const res = await startBusinessDiscoveryJob(db, {
    userId: "user_web_only",
    websiteUrl: "acmestudio.example",
    websiteProvider: provider,
    websiteOptions: { fetchFn: createMockWebsiteFetch(), dnsLookupFn: PUBLIC_DNS },
    aiSynthesizer: MOCK_AI_SYNTHESIZER,
    runSynchronously: true
  });

  assert.equal(res.job.status, "ready_for_review");
  assert.equal(res.job.pagesAnalyzed, 3);
  assert.equal(res.state.onboardingStatus, "ready_for_review");
  assert.equal(res.state.websiteSource.status, "completed");

  const loadedProfile = await loadBusinessProfile(db, "user_web_only");
  assert.equal(loadedProfile.profile.businessProfile.businessName, "Acme Studio");
  assert.equal(loadedProfile.profile.creatorProfile.creatorName, "Jordan Avery");
  assert.equal(loadedProfile.profile.productsAndOffers.length, 1);
  assert.equal(loadedProfile.profile.productsAndOffers[0].name, "Creator Launch Kit");
  // Voice MUST NOT be auto-applied without approval — must be queued in pendingUpdates!
  assert.equal(loadedProfile.profile.creatorProfile.writingVoice, "");
  assert.ok(res.state.pendingUpdates.some((u) => u.fieldPath === "creatorProfile.writingVoice"));
});

test("Scenario 2: Social-only onboarding prioritizes authorized Threads API & uses synced real metrics only", async () => {
  const db = createMockFirestore();
  await db.collection("connections").doc("user_threads").set({
    userId: "user_threads",
    connectionStatus: "connected",
    threadsUserId: "999111",
    threadsUsername: "jordanavery",
    tokenMetadata: { grantedScopes: ["threads_basic", "threads_manage_insights"] }
  });
  await db.collection("connections_secure").doc("user_threads").set({
    threadsAccessToken: "valid_test_token"
  });
  await db.collection("analytics_posts").doc("ap1").set({
    userId: "user_threads",
    text: "How I built my first $49 creator toolkit in one weekend",
    metrics: { views: 2400, likes: 85, replies: 19, reposts: 12, quotes: 3 }
  });

  const threadsApiFetch: typeof fetch = async (input: any) => {
    const url = String(input);
    if (url.includes("/v1.0/me/threads")) {
      return new Response(
        JSON.stringify({
          data: [
            { id: "t1", text: "You don't need 10,000 followers to make your first sale on Threads." },
            { id: "t2", text: "Here is the exact 3-step loop I use to write 5 posts in 20 minutes." }
          ]
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    return new Response(
      JSON.stringify({
        id: "999111",
        username: "jordanavery",
        name: "Jordan Avery",
        threads_biography: "Helping solo creators make their first digital sale."
      }),
      { status: 200, headers: { "content-type": "application/json" } }
    );
  };

  const res = await startBusinessDiscoveryJob(db, {
    userId: "user_threads",
    useConnectedThreads: true,
    socialFetchFn: threadsApiFetch,
    aiSynthesizer: MOCK_AI_SYNTHESIZER,
    runSynchronously: true
  });

  assert.equal(res.job.status, "ready_for_review");
  assert.equal(res.state.socialSource.retrievalMode, "threads_oauth_api");
  assert.equal(res.state.socialSource.postsAnalyzedCount, 2);
  assert.equal(res.state.latestExtraction?.social?.hasAuthorizedMetrics, true);
  assert.match(res.state.latestExtraction?.social?.authorizedPerformancePatterns?.value || "", /2400 views/);
});

test("Scenario 3: Combined Website + Social onboarding synthesizes both sources and feeds Shared Intelligence Hub", async () => {
  const db = createMockFirestore();
  const provider = new DefaultHttpWebsiteRetrievalProvider();

  const res = await startBusinessDiscoveryJob(db, {
    userId: "user_combined",
    websiteUrl: "https://acmestudio.example",
    socialProfileUrl: "https://www.instagram.com/acmestudio",
    manualSocialBio: "Founder of Acme Studio. Sharing daily digital product lessons.",
    manualSocialPosts: [
      "Stop waiting for 10k followers before launching your first offer.",
      "Build a simple $49 guide solving one painful bottleneck."
    ],
    websiteProvider: provider,
    websiteOptions: { fetchFn: createMockWebsiteFetch(), dnsLookupFn: PUBLIC_DNS },
    socialFetchFn: async () => new Response("Login required", { status: 403 }),
    socialDnsLookupFn: PUBLIC_DNS,
    aiSynthesizer: MOCK_AI_SYNTHESIZER,
    runSynchronously: true
  });

  assert.equal(res.state.websiteSource.status, "completed");
  assert.equal(res.state.socialSource.retrievalMode, "manual_sample");
  assert.ok((res.state.latestExtraction?.synthesisNotes.length || 0) > 0);

  // User reviews and approves voice & profile
  const reviewed = await applyBusinessDiscoveryReview(db, {
    userId: "user_combined",
    fieldUpdates: {
      "creatorProfile.writingVoice": "Punchy, conversational, zero-fluff peer-to-peer"
    },
    approveVoiceAndContent: true
  });
  assert.equal(reviewed.state.onboardingStatus, "completed");
  assert.equal(reviewed.profile.creatorProfile.writingVoice, "Punchy, conversational, zero-fluff peer-to-peer");

  // Verify Shared Intelligence Hub exposes compact discovery intelligence to all ContentPaysUs apps
  const shared = await retrieveSharedIntelligenceContext(
    { userId: "user_combined", appId: "productworks", taskType: "outline" },
    db as any
  );
  assert.ok(shared.discoveryIntelligence?.summaryText.includes("First Digital Product"));
  assert.ok(shared.discoveryIntelligence?.brandColors.includes("primary:#4F46E5"));

  const compactSummary = await loadApprovedDiscoveryContextSummary(db, "user_combined");
  assert.equal(compactSummary.hasDiscoveryIntelligence, true);
  assert.ok(compactSummary.socialStorytellingPatterns.includes("Build-in-public milestones"));
});

test("Scenario 4: Skipped onboarding marks skipped cleanly and never blocks access", async () => {
  const db = createMockFirestore();
  const state = await skipDiscoveryOnboarding(db, "user_skip");
  assert.equal(state.onboardingStatus, "skipped");
  assert.ok(state.onboardingDismissedAt);

  const reloaded = await loadBusinessDiscoveryState(db, "user_skip");
  assert.equal(reloaded.onboardingStatus, "skipped");
});

test("Scenario 5: Unavailable / restricted social data degrades gracefully without fabricating metrics", async () => {
  const snapshot = await retrieveSocialIntelligence({
    userId: "user_restricted",
    profileUrl: "https://www.linkedin.com/in/creator-profile",
    fetchFn: async () => new Response("Authwall", { status: 403 }),
    dnsLookupFn: PUBLIC_DNS
  });

  assert.equal(snapshot.platform, "linkedin");
  assert.equal(snapshot.retrievalMode, "limited");
  assert.equal(snapshot.hasAuthorizedMetrics, false);
  assert.equal(snapshot.posts.length, 0);
  assert.ok(snapshot.accessLimitation.length > 20);
});

test("Scenario 6: Conflicting intelligence never overwrites manual entries; clearDiscoveryDerived preserves manual fields", async () => {
  const db = createMockFirestore();
  const existing = createEmptyBusinessProfile("user_manual");
  existing.businessProfile.businessName = "My Handcrafted Brand Name";
  existing.businessProfile.mission = "My custom handwritten mission.";
  await saveBusinessProfile(db, "user_manual", existing);

  const extraction: UnifiedDiscoveryIntelligence = {
    schemaVersion: 1,
    synthesizedAt: new Date().toISOString(),
    website: {
      businessInformation: {
        businessName: {
          value: "Different Website Name",
          sourceUrl: "https://example.com",
          sourceType: "website",
          confidence: "verified_from_source",
          extractedAt: new Date().toISOString(),
          verificationStatus: "verified",
          explicitOrInferred: "explicit",
          reviewStatus: "pending_review",
          sourceAttribution: "website"
        },
        industry: {
          value: "Creator Software",
          sourceUrl: "https://example.com",
          sourceType: "website",
          confidence: "verified_from_source",
          extractedAt: new Date().toISOString(),
          verificationStatus: "verified",
          explicitOrInferred: "explicit",
          reviewStatus: "pending_review",
          sourceAttribution: "website"
        }
      },
      founderInformation: {},
      audienceIntelligence: {},
      productsAndServices: [],
      marketingIntelligence: {},
      brandVoice: {},
      brandIdentity: {
        colors: [],
        primaryFonts: [],
        secondaryFonts: [],
        logoUrls: [],
        faviconUrl: "",
        socialSharingImageUrl: "",
        brandImageryUrls: []
      },
      socialPresence: [],
      contentIntelligence: {}
    },
    social: null,
    synthesisNotes: [],
    discoveredFieldCount: 2
  };

  const merged = mergeDiscoveryIntoBusinessProfile({
    existingProfile: existing,
    userId: "user_manual",
    extraction,
    manualOverrideFields: ["businessProfile.businessName"]
  });

  // Manual field MUST remain untouched and conflict MUST be queued in pendingUpdates!
  assert.equal(merged.mergedProfile.businessProfile.businessName, "My Handcrafted Brand Name");
  assert.equal(merged.mergedProfile.businessProfile.industry, "Creator Software");
  assert.ok(
    merged.pendingUpdates.some(
      (u) => u.fieldPath === "businessProfile.businessName" && u.reason === "conflict_with_existing"
    )
  );

  // Now run full pipeline + clear-derived and verify manual fields survive intact!
  const provider = new DefaultHttpWebsiteRetrievalProvider();
  await startBusinessDiscoveryJob(db, {
    userId: "user_manual",
    websiteUrl: "https://acmestudio.example",
    websiteProvider: provider,
    websiteOptions: { fetchFn: createMockWebsiteFetch(), dnsLookupFn: PUBLIC_DNS },
    aiSynthesizer: MOCK_AI_SYNTHESIZER,
    runSynchronously: true
  });

  const cleared = await clearDiscoveryDerivedIntelligence(db, "user_manual");
  assert.equal(cleared.profile.businessProfile.businessName, "My Handcrafted Brand Name");
  assert.equal(cleared.profile.businessProfile.mission, "My custom handwritten mission.");
  assert.equal(cleared.profile.businessProfile.industry, "");
});

test("Scenario 7: Partial analysis success + cross-user job access isolation", async () => {
  const db = createMockFirestore();
  const provider = new DefaultHttpWebsiteRetrievalProvider();

  const res = await startBusinessDiscoveryJob(db, {
    userId: "user_partial",
    websiteUrl: "https://acmestudio.example",
    websiteProvider: provider,
    websiteOptions: { fetchFn: createMockWebsiteFetch({ failSubpage: true }), dnsLookupFn: PUBLIC_DNS },
    aiSynthesizer: MOCK_AI_SYNTHESIZER,
    runSynchronously: true
  });

  assert.equal(res.job.status, "partially_completed");
  assert.equal(res.job.pagesAnalyzed, 2); // homepage + pricing succeeded while /about returned 403
  assert.ok(res.job.warnings.length > 0);

  // Cross-user isolation check on job retrieval
  await assert.rejects(
    () => getDiscoveryJob(db, "different_attacker_uid", res.job.id),
    DiscoveryAccessError
  );
});


test("Interrupted discovery jobs expire only while running, not after completion", () => {
  const now = Date.now();
  const stale = { status: "analyzing_business", updatedAt: new Date(now - DISCOVERY_STALE_JOB_MS).toISOString() } as Parameters<typeof isStaleDiscoveryJob>[0];
  assert.equal(isStaleDiscoveryJob(stale, now), true);
  assert.equal(isStaleDiscoveryJob({ ...stale, status: "ready_for_review" }, now), false);
  assert.equal(isStaleDiscoveryJob({ ...stale, updatedAt: new Date(now - 1000).toISOString() }, now), false);
});


test("website discovery retains products with missing optional offers and URLs", () => {
  const url = "https://example.com";
  const page = parseHtmlPageSnapshot(`<html><head><title>Creator Tools</title><script type="application/ld+json">[{"@type":"SoftwareApplication","name":"Creator App"},{"@type":"Product","name":"Playbook","offers":null},{"@type":"Course","name":"Course","offers":{"url":"https://example.com/buy"}}]</script></head><body><main>Creator tools and courses</main></body></html>`, url, url, 200);
  const result = buildDeterministicWebsiteBase({ normalizedUrl: url, pages: [page], retrievedAt: new Date().toISOString(), pagesAnalyzed: 1, pagesDiscovered: 1, warnings: [], partialSuccess: false } as Parameters<typeof buildDeterministicWebsiteBase>[0]);
  assert.equal(result.productsAndServices.length, 3);
  assert.equal(result.productsAndServices[0].purchaseUrl, "");
  assert.equal(result.productsAndServices[0].productUrl, url);
  assert.equal(result.productsAndServices[1].purchaseUrl, "");
  assert.equal(result.productsAndServices[2].purchaseUrl, "https://example.com/buy");
});


test("transactional discovery deduplicates concurrent identical requests and rejects competing sources", async () => {
  const db = createMockFirestore(true);
  const provider = new DefaultHttpWebsiteRetrievalProvider();
  let release!: () => void;
  let entered!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const started = new Promise<void>(resolve => { entered = resolve; });
  const input = {
    userId: "user_concurrent_discovery",
    websiteUrl: "https://acmestudio.example",
    websiteProvider: provider,
    websiteOptions: { fetchFn: createMockWebsiteFetch(), dnsLookupFn: PUBLIC_DNS },
    aiSynthesizer: async (params: any) => {
      entered();
      await gate;
      return MOCK_AI_SYNTHESIZER(params);
    },
    runSynchronously: true
  };
  const first = startBusinessDiscoveryJob(db, input);
  try {
    await started;
    const duplicate = await startBusinessDiscoveryJob(db, { ...input, forceRescan: true });
    assert.equal(duplicate.deduplicated, true);
    assert.equal(duplicate.job.status, "analyzing_business");
    await assert.rejects(() => startBusinessDiscoveryJob(db, { ...input, websiteUrl: "https://different.example" }), /already running/);
    const state = await loadBusinessDiscoveryState(db, input.userId);
    assert.equal(state.activeJobId, duplicate.job.id);
  } finally {
    release();
  }
  const result = await first;
  assert.equal(result.job.status, "ready_for_review");
  assert.equal(result.state.activeJobId, null);
  assert.equal(result.state.lastJobId, result.job.id);
  assert.ok(result.state.latestExtraction);
  assert.equal((await loadBusinessProfile(db, input.userId)).profile.businessProfile.businessName, "Acme Studio");
});
