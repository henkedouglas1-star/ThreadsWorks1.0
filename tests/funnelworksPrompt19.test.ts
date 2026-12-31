import test from "node:test";
import assert from "node:assert/strict";
import {
  FUNNEL_LEADS_COLLECTION,
  FUNNEL_PAGES_COLLECTION,
  FUNNEL_SLUGS_COLLECTION,
  FunnelError,
  captureFunnelLead,
  createFunnelPage,
  getFunnelEmailProviderStatus,
  getFunnelStats,
  getPublicFunnelPage,
  listFunnelLeads,
  previewFollowUpSequence,
  renderFunnelPageHtml,
  resetFunnelRateLimitsForTesting,
  setFunnelPagePublished,
  unsubscribeFunnelLead,
  updateFunnelPage
} from "../server/funnelPagesService";
import { CRM_CONTACTS_COLLECTION } from "../server/offerSalesService";

function createMockDb() {
  const store = new Map<string, Record<string, any>>();
  let seq = 0;

  const makeQuery = (col: string, filters: Array<{ f: string; v: any }> = [], max = 500) => ({
    where(f: string, op: string, v: any) {
      assert.equal(op, "==");
      return makeQuery(col, [...filters, { f, v }], max);
    },
    limit(n: number) {
      return makeQuery(col, filters, n);
    },
    async get() {
      const docs = [...store.entries()]
        .filter(([k]) => k.startsWith(`${col}/`))
        .map(([k, data]) => ({ id: k.slice(col.length + 1), data: () => structuredClone(data) }))
        .filter((d) => filters.every(({ f, v }) => d.data()[f] === v))
        .slice(0, max);
      return { empty: docs.length === 0, docs };
    }
  });

  return {
    store,
    collection(col: string) {
      return {
        ...makeQuery(col),
        doc(id?: string) {
          const docId = id || `auto_${++seq}`;
          const key = `${col}/${docId}`;
          return {
            id: docId,
            async get() {
              const d = store.get(key);
              return { exists: Boolean(d), id: docId, data: () => (d ? structuredClone(d) : undefined) };
            },
            async create(data: Record<string, any>) {
              if (store.has(key)) {
                const err: any = new Error("Document already exists");
                err.code = 6;
                throw err;
              }
              store.set(key, structuredClone(data));
            },
            async set(data: Record<string, any>, opts?: { merge?: boolean }) {
              store.set(key, opts?.merge ? { ...(store.get(key) || {}), ...structuredClone(data) } : structuredClone(data));
            }
          };
        }
      };
    }
  } as any;
}

test("Prompt 19: lead captured once, consent logged, deduplicated into CRM, and unsubscribe permanently honored", async () => {
  resetFunnelRateLimitsForTesting();
  const db = createMockDb();

  const page = await createFunnelPage(db, "creator_1", {
    kind: "lead_magnet",
    title: "First Sale Checklist",
    deliveryListingId: "free_listing_1"
  });
  assert.equal(page.status, "draft");
  await assert.rejects(() => getPublicFunnelPage(db, page.slug), (e: any) => e instanceof FunnelError && e.status === 404);

  const published = await setFunnelPagePublished(db, "creator_1", page.id, true, {} as any);
  assert.equal(published.status, "published");

  // Missing consent rejected
  await assert.rejects(
    () => captureFunnelLead(db, page.slug, { email: "buyer@example.com", consent: false }, "fp1", {} as any),
    (e: any) => e instanceof FunnelError && e.code === "consent_required"
  );

  // First valid submission captured & synced to canonical crm_contacts
  const first = await captureFunnelLead(db, page.slug, { email: "Buyer@Example.com", name: "Alex", consent: true, utm_campaign:"camp-launch" }, "fp1", {} as any);
  assert.equal(first.deduplicated, false);
  assert.equal(first.leadStatus, "confirmed");
  assert.equal([...db.store.entries()].find(([k])=>k.startsWith(FUNNEL_LEADS_COLLECTION+"/"))?.[1].campaignId,"camp-launch");
  assert.equal(first.deliveryListingId, "free_listing_1");
  assert.ok(first.manageToken);

  // Duplicate submission is deduplicated (captured once)
  const dup = await captureFunnelLead(db, page.slug, { email: "buyer@example.com", consent: true }, "fp1", {} as any);
  assert.equal(dup.deduplicated, true);
  assert.equal(dup.manageToken, null);

  const leads = await listFunnelLeads(db, "creator_1", page.id);
  assert.equal(leads.length, 1);
  assert.ok(leads[0].consentText.length > 10);
  assert.ok(leads[0].consentedAt);

  // Owner isolation: another user cannot read leads (403)
  await assert.rejects(
    () => listFunnelLeads(db, "other_user", page.id),
    (e: any) => e instanceof FunnelError && e.status === 403
  );

  // Unsubscribe honored & suppresses CRM contact permanently
  const unsub = await unsubscribeFunnelLead(db, first.manageToken!);
  assert.equal(unsub.status, "unsubscribed");
  const crmEntry = [...db.store.entries()].find(([k]) => k.startsWith(`${CRM_CONTACTS_COLLECTION}/`));
  assert.ok(crmEntry);
  assert.equal(crmEntry![1].suppressed, true);

  // Resubmitting never re-subscribes an unsubscribed email
  const afterUnsub = await captureFunnelLead(db, page.slug, { email: "buyer@example.com", consent: true }, "fp2", {} as any);
  assert.equal(afterUnsub.deduplicated, true);
  assert.equal(afterUnsub.leadStatus, "unsubscribed");
});

test("Prompt 19: malicious input sanitized, mobile-friendly HTML preview, unique immutable slugs", async () => {
  const db = createMockDb();
  const p1 = await createFunnelPage(db, "creator_1", {
    kind: "landing",
    title: "Creator Guide",
    content: {
      headline: '<script>alert(1)</script>Grow Your Audience <img src=x onerror=alert(2)>',
      subheadline: "Click javascript:alert(3) for tips",
      bullets: ["<b>Honest</b> playbook", "<iframe src='evil'></iframe>Real examples"],
      ctaLabel: "Join",
      consentText: "I agree to emails.",
      purpose: "Send guide."
    }
  });
  // Second page with same title gets a unique slug
  const p2 = await createFunnelPage(db, "creator_1", { kind: "landing", title: "Creator Guide" });
  assert.notEqual(p1.slug, p2.slug);

  // Updating title preserves stable slug & records revision
  const updated = await updateFunnelPage(db, "creator_1", p1.id, { title: "Renamed Guide" });
  assert.equal(updated.slug, p1.slug);
  assert.equal(updated.version, 2);
  assert.equal(updated.revisions.length, 1);

  assert.ok(!/<script|<img|<iframe|onerror|javascript:/i.test(p1.content.headline + p1.content.subheadline));
  const html = renderFunnelPageHtml(p1);
  assert.ok(!/<script|<iframe|onerror/i.test(html));
  assert.ok(html.includes('name="viewport"'));
  assert.ok(html.includes("min-height:44px"));
  assert.ok(html.includes("font-size:16px"));
});

test("Prompt 19: missing email provider gives clear disabled state and stats are truthful", async () => {
  resetFunnelRateLimitsForTesting();
  const db = createMockDb();

  const disabled = getFunnelEmailProviderStatus({} as any);
  assert.equal(disabled.configured, false);
  assert.equal(disabled.mode, "disabled");
  assert.equal(disabled.liveSendsEnabled, false);
  assert.match(disabled.message, /disabled/i);

  const page = await createFunnelPage(db, "creator_1", { kind: "landing", title: "Checklist" });
  const seqPreview = previewFollowUpSequence(page, {} as any);
  assert.equal(seqPreview.provider.mode, "disabled");
  assert.ok(seqPreview.emails.every((e) => e.sent === false && e.deliveryStatus === "draft_not_sent"));

  // Double opt-in cannot publish while live email sending is disabled
  const doiPage = await createFunnelPage(db, "creator_1", { kind: "landing", title: "DOI Page", doubleOptIn: true });
  await assert.rejects(
    () => setFunnelPagePublished(db, "creator_1", doiPage.id, true, {} as any),
    (e: any) => e instanceof FunnelError && e.status === 422
  );

  // Honeypot bot submission ignored & stats never fabricate page views or conversion rates
  await setFunnelPagePublished(db, "creator_1", page.id, true, {} as any);
  const bot = await captureFunnelLead(db, page.slug, { email: "bot@example.com", consent: true, website: "http://spam" }, "fp_bot", {} as any);
  assert.equal(bot.leadStatus, "ignored");
  const stats = await getFunnelStats(db, "creator_1", page.id);
  assert.equal(stats.leadsCaptured, 0);
  assert.equal(stats.pageViews, null);
  assert.equal(stats.conversionRate, null);
  assert.ok(db.store.has(`${FUNNEL_PAGES_COLLECTION}/${page.id}`));
  assert.ok(db.store.has(`${FUNNEL_SLUGS_COLLECTION}/${page.slug}`));
  assert.equal([...db.store.keys()].filter((k) => k.startsWith(`${FUNNEL_LEADS_COLLECTION}/`)).length, 0);
});
