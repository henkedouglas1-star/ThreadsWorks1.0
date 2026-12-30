import test from "node:test";
import assert from "node:assert/strict";
import {
  OFFERWORKS_COLLECTION,
  CRM_CONTACTS_COLLECTION,
  OfferSalesError,
  createOffer,
  createOfferHandoffDraft,
  createOrDeduplicateCrmContact,
  deduplicateUserContacts,
  generateGroundedOfferDraft,
  generateSalesContactDraft,
  getOfferById,
  listCrmContacts,
  normalizeCrmStage,
  restoreOfferRevision,
  updateCrmContact,
  updateOffer
} from "../server/offerSalesService";
const DOMAIN_EVENTS_COLLECTION = "ecosystem_domain_events";

function createInMemoryFirestore() {
  const store = new Map<string, Map<string, Record<string, any>>>();
  let seq = 1;

  const getCol = (name: string) => {
    if (!store.has(name)) store.set(name, new Map());
    return store.get(name)!;
  };

  const makeQuery = (name: string, filters: Array<{ field: string; op: string; value: any }> = []) => ({
    where(field: string, op: string, value: any) {
      return makeQuery(name, [...filters, { field, op, value }]);
    },
    orderBy() {
      return makeQuery(name, filters);
    },
    limit(n: number) {
      return {
        async get() {
          const entries = [...getCol(name).entries()].filter(([, data]) =>
            filters.every((f) => (f.op === "==" ? data[f.field] === f.value : true))
          );
          const sliced = entries.slice(0, n);
          return {
            size: sliced.length,
            empty: sliced.length === 0,
            docs: sliced.map(([id, data]) => ({ id, data: () => ({ ...data }) }))
          };
        }
      };
    },
    async get() {
      const entries = [...getCol(name).entries()].filter(([, data]) =>
        filters.every((f) => (f.op === "==" ? data[f.field] === f.value : true))
      );
      return {
        size: entries.length,
        empty: entries.length === 0,
        docs: entries.map(([id, data]) => ({ id, data: () => ({ ...data }) }))
      };
    }
  });

  return {
    _store: store,
    collection(name: string) {
      return {
        doc(id?: string) {
          const docId = id || `${name}_${seq++}`;
          return {
            id: docId,
            async get() {
              const data = getCol(name).get(docId);
              return {
                id: docId,
                exists: Boolean(data),
                data: () => (data ? { ...data } : undefined)
              };
            },
            async set(data: Record<string, any>, options?: { merge?: boolean }) {
              if (options?.merge) {
                const prev = getCol(name).get(docId) || {};
                getCol(name).set(docId, { ...prev, ...data });
              } else {
                getCol(name).set(docId, { ...data });
              }
            },
            async delete() {
              getCol(name).delete(docId);
            },
            collection(subName: string) {
              return makeQuery(`${name}/${docId}/${subName}`);
            }
          };
        },
        where(field: string, op: string, value: any) {
          return makeQuery(name, [{ field, op, value }]);
        },
        limit(n: number) {
          return makeQuery(name).limit(n);
        }
      };
    }
  };
}

test("Prompt 16: OfferWorks revisions preserve originals, validate honesty, and create draft-only handoffs", async () => {
  const db = createInMemoryFirestore() as any;
  const uid = "creator_offer_1";

  // Grounded draft generation without fabricated proof
  const draftResult = await generateGroundedOfferDraft(db, uid, {
    title: "Threads Launch Playbook",
    audience: "Solo creators starting from scratch",
    priceCents: 2900,
    projectId: "proj_1",
    productId: "prod_1"
  });
  assert.equal(draftResult.groundedOnly, true);
  assert.equal(draftResult.validation.hasUnverifiedClaimWarning, false);
  assert.ok(draftResult.draft.evidence.includes("real proof"));

  // Create v1 offer
  const v1 = await createOffer(db, uid, {
    ...draftResult.draft,
    evidence: "Built from my own 30-day posting workflow and notes."
  });
  assert.equal(v1.version, 1);
  assert.equal(v1.revisions.length, 0);
  assert.equal(v1.projectId, "proj_1");
  assert.equal(v1.productId, "prod_1");

  // Edit -> v2 preserves original v1 verbatim
  const v2 = await updateOffer(db, uid, v1.id, {
    title: "Threads Launch Playbook (Pro Edition)",
    priceCents: 4900,
    changeSummary: "Expanded scope and updated pricing"
  });
  assert.equal(v2.version, 2);
  assert.equal(v2.revisions.length, 1);
  assert.equal(v2.revisions[0].version, 1);
  assert.equal(v2.revisions[0].fields.title, "Threads Launch Playbook");
  assert.equal(v2.revisions[0].fields.priceCents, 2900);

  // Flag guaranteed-results wording in safety checklist
  const v3 = await updateOffer(db, uid, v1.id, {
    outcome: "100% guaranteed income and guaranteed results in 7 days"
  });
  assert.equal(v3.version, 3);
  assert.equal(v3.hasUnverifiedClaimWarning, true);
  assert.equal(v3.revisions.length, 2);
  assert.equal(v3.revisions[0].fields.title, "Threads Launch Playbook");

  // Non-destructive restore of v1 creates v4 while keeping all 3 prior snapshots
  const v4 = await restoreOfferRevision(db, uid, v1.id, 1);
  assert.equal(v4.version, 4);
  assert.equal(v4.title, "Threads Launch Playbook");
  assert.equal(v4.hasUnverifiedClaimWarning, false);
  assert.equal(v4.revisions.length, 3);

  // Draft-only handoffs to StoreWorks, ProductWorks, and ThreadsWorks
  const storeHandoff = await createOfferHandoffDraft(db, uid, v1.id, "storeworks");
  assert.equal(storeHandoff.draftOnly, true);
  assert.equal(storeHandoff.published, false);
  assert.ok(storeHandoff.recordId);
  const savedStoreDraft = db._store.get("store_listings")?.get(storeHandoff.recordId);
  assert.equal(savedStoreDraft?.status, "draft");
  assert.equal(savedStoreDraft?.sourceOfferId, v1.id);

  const productHandoff = await createOfferHandoffDraft(db, uid, v1.id, "productworks");
  assert.equal(productHandoff.draftOnly, true);
  assert.ok(productHandoff.draftContent.includes("Threads Launch Playbook"));

  const threadsHandoff = await createOfferHandoffDraft(db, uid, v1.id, "threadsworks");
  assert.equal(threadsHandoff.draftOnly, true);
  assert.ok(threadsHandoff.draftContent.includes("Draft Post 1"));
});

test("Prompt 16: SalesWorks CRM pipeline, follow-up dates, deduplication, suppression, draft-only outreach, and idempotent won event", async () => {
  const db = createInMemoryFirestore() as any;
  const uid = "creator_sales_1";

  // Backward-compatible legacy stage aliases normalize cleanly
  assert.equal(normalizeCrmStage("lead"), "discovered");
  assert.equal(normalizeCrmStage("meeting_booked"), "conversation");
  assert.equal(normalizeCrmStage("proposal_sent"), "offer_sent");
  assert.equal(normalizeCrmStage("won_verified"), "won");
  assert.equal(normalizeCrmStage("closed_lost"), "lost");

  // Create contact with consent source & follow-up date
  const first = await createOrDeduplicateCrmContact(db, uid, {
    name: "Jordan Taylor",
    handle: "@jordantaylor",
    email: "Jordan@Example.com",
    consentSource: "inbound_reply",
    stage: "discovered",
    followUpDue: "2026-12-15",
    nextAction: "Send starter outline",
    confirmedValueCents: 4900
  });
  assert.equal(first.deduplicated, false);
  assert.equal(first.contact.stage, "discovered");
  assert.equal(first.contact.followUpDue, "2026-12-15");
  assert.equal(first.contact.consentSource, "inbound_reply");

  // Duplicate email/handle merges instead of creating duplicate contact
  const dup = await createOrDeduplicateCrmContact(db, uid, {
    name: "Jordan T.",
    handle: "jordantaylor",
    notes: "Asked about starter bundle",
    stage: "conversation"
  });
  assert.equal(dup.deduplicated, true);
  assert.equal(dup.contact.id, first.contact.id);
  assert.equal(dup.contact.stage, "conversation");
  assert.equal(db._store.get(CRM_CONTACTS_COLLECTION)?.size, 1);

  // Explicit deduplication helper merges pre-existing legacy duplicates.
  // The canonical contact is the oldest; use relative timestamps so the fixture never expires.
  const duplicateCreatedAt = new Date(Date.parse(first.contact.createdAt) + 1_000).toISOString();
  await db.collection(CRM_CONTACTS_COLLECTION).doc("legacy_dup").set({
    id: "legacy_dup",
    userId: uid,
    name: "Jordan Duplicate",
    email: "jordan@example.com",
    stage: "lead",
    notes: "Legacy note",
    createdAt: duplicateCreatedAt,
    updatedAt: duplicateCreatedAt
  });
  const dedupeSummary = await deduplicateUserContacts(db, uid);
  assert.equal(dedupeSummary.mergedCount, 1);
  assert.equal(dedupeSummary.remainingCount, 1);

  // Pipeline update & follow-up date persist
  const updated = await updateCrmContact(db, uid, first.contact.id, {
    stage: "offer_sent",
    followUpDue: "2026-12-20",
    nextAction: "Check in politely",
    outcome: "booked_call"
  });
  assert.equal(updated.contact.stage, "offer_sent");
  assert.equal(updated.contact.followUpDue, "2026-12-20");
  assert.equal(updated.contact.outcome, "booked_call");

  // AI drafts are strictly draft-only and NEVER send messages
  const draft = await generateSalesContactDraft(db, uid, first.contact.id, {
    draftType: "discovery_questions"
  });
  assert.equal(draft.deliveryMode, "draft_only");
  assert.equal(draft.sent, false);
  assert.equal(draft.autoSendEnabled, false);
  assert.ok(draft.questions.length >= 3);

  // Suppression / opt-out blocks outreach draft generation with 409
  await updateCrmContact(db, uid, first.contact.id, {
    suppressed: true,
    suppressionReason: "Prospect asked not to follow up"
  });
  await assert.rejects(
    () => generateSalesContactDraft(db, uid, first.contact.id, { draftType: "follow_up" }),
    (err: any) => err instanceof OfferSalesError && err.status === 409 && err.code === "contact_suppressed"
  );

  // Won event is strictly idempotent across repeated updates
  const won1 = await updateCrmContact(db, uid, first.contact.id, {
    stage: "won",
    outcome: "purchased",
    confirmedValueCents: 4900
  });
  assert.ok(won1.wonEvent);
  assert.equal(won1.wonEvent.deduplicated, false);

  const won2 = await updateCrmContact(db, uid, first.contact.id, {
    stage: "won",
    notes: "Updated thank-you note"
  });
  assert.ok(won2.wonEvent);
  assert.equal(won2.wonEvent.deduplicated, true);
  assert.equal(won2.wonEvent.eventId, won1.wonEvent.eventId);

  const wonEvents = [...(db._store.get(DOMAIN_EVENTS_COLLECTION)?.values() || [])].filter(
    (ev) => ev.eventType === "sales.deal_won" && ev.entityId === first.contact.id
  );
  assert.equal(wonEvents.length, 1);

  // Archiving hides contact from default list, visible with includeArchived
  await updateCrmContact(db, uid, first.contact.id, { archived: true });
  assert.equal((await listCrmContacts(db, uid)).length, 0);
  assert.equal((await listCrmContacts(db, uid, { includeArchived: true })).length, 1);
});

test("Prompt 16: Cross-account access is denied (403) and transaction_verified spoofing is rejected", async () => {
  const db = createInMemoryFirestore() as any;
  const ownerUid = "owner_A";
  const intruderUid = "intruder_B";

  const offer = await createOffer(db, ownerUid, {
    title: "Owner Private Offer",
    problem: "Concrete workflow problem for testing isolation.",
    audience: "Creators",
    outcome: "Clear workflow.",
    offerScope: "Checklist and templates."
  });

  await assert.rejects(
    () => getOfferById(db, intruderUid, offer.id),
    (err: any) => err instanceof OfferSalesError && err.status === 403
  );
  await assert.rejects(
    () => updateOffer(db, intruderUid, offer.id, { title: "Hijacked" }),
    (err: any) => err instanceof OfferSalesError && err.status === 403
  );
  await assert.rejects(
    () => createOfferHandoffDraft(db, intruderUid, offer.id, "storeworks"),
    (err: any) => err instanceof OfferSalesError && err.status === 403
  );

  const { contact } = await createOrDeduplicateCrmContact(db, ownerUid, {
    name: "Private Lead",
    handle: "@privatelead"
  });

  await assert.rejects(
    () => updateCrmContact(db, intruderUid, contact.id, { stage: "won" }),
    (err: any) => err instanceof OfferSalesError && err.status === 403
  );
  await assert.rejects(
    () => generateSalesContactDraft(db, intruderUid, contact.id, { draftType: "sales_reply" }),
    (err: any) => err instanceof OfferSalesError && err.status === 403
  );

  // Client cannot spoof transaction_verified on create or update
  await assert.rejects(
    () =>
      createOrDeduplicateCrmContact(db, ownerUid, {
        name: "Spoofed Buyer",
        verificationStatus: "transaction_verified"
      }),
    (err: any) => err instanceof OfferSalesError && err.status === 403
  );
  await assert.rejects(
    () =>
      updateCrmContact(db, ownerUid, contact.id, {
        verificationStatus: "transaction_verified"
      }),
    (err: any) => err instanceof OfferSalesError && err.status === 403
  );

  // Confirm single canonical offer collection used
  assert.equal(db._store.get(OFFERWORKS_COLLECTION)?.size, 1);
});
