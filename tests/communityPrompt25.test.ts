import test from "node:test";
import assert from "node:assert/strict";
import {
  COMMUNITY_AUDIT_COLLECTION,
  COMMUNITY_POST_RATE_LIMIT_PER_MIN,
  CommunitySafetyError,
  createCommunityPostV2,
  deleteCommunityPost,
  getCommunityPostForViewer,
  queueOptInCommunityNotification,
  reportCommunityPost,
  resetCommunityRateLimitsForTesting,
  reviewModerationReport,
  updateUserSafetyControls
} from "../server/communitySafetyService";

function createMockDb() {
  const store = new Map<string, Record<string, any>>();
  let seq = 0;
  return {
    store,
    collection(col: string) {
      return {
        doc(id?: string) {
          const docId = id || `auto_${++seq}`;
          const key = `${col}/${docId}`;
          return {
            id: docId,
            async get() {
              const d = store.get(key);
              return { exists: Boolean(d), id: docId, data: () => (d ? structuredClone(d) : undefined) };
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

test("Prompt 25: visibility, private groups, block/mute, and deleted content inaccessibility enforced", async () => {
  resetCommunityRateLimitsForTesting();
  const db = createMockDb();

  const priv = await createCommunityPostV2(db, "author_1", {
    authorPublicName: "alice@private.com", // email must be stripped
    topic: "launch-feedback",
    title: "Private group critique",
    body: "Sharing our published checklist for peer review.",
    visibility: "private_group",
    allowedMemberIds: ["member_ok"]
  });
  assert.ok(!priv.authorPublicName.includes("@"), "Private email must never appear as public author name");

  // Uninvited user denied (403)
  await assert.rejects(
    () => getCommunityPostForViewer(db, "stranger", priv.id),
    (e: any) => e instanceof CommunitySafetyError && e.status === 403
  );
  // Invited member allowed
  const ok = await getCommunityPostForViewer(db, "member_ok", priv.id);
  assert.equal(ok.id, priv.id);

  // Blocking or muting hides the author's posts immediately
  await updateUserSafetyControls(db, "member_ok", { blockUserId: "author_1" });
  await assert.rejects(
    () => getCommunityPostForViewer(db, "member_ok", priv.id),
    (e: any) => e instanceof CommunitySafetyError && e.code === "hidden_by_user_safety"
  );

  // Deleted post is inaccessible even to allowed users
  await deleteCommunityPost(db, "author_1", priv.id);
  await assert.rejects(
    () => getCommunityPostForViewer(db, "author_1", priv.id),
    (e: any) => e instanceof CommunitySafetyError && e.status === 404
  );
});

test("Prompt 25: reports never auto-sanction, moderation decisions are role-gated & audited, spam & opt-in notifs enforced", async () => {
  resetCommunityRateLimitsForTesting();
  const db = createMockDb();

  const post = await createCommunityPostV2(db, "author_2", {
    authorPublicName: "Sam Creator",
    topic: "first-sale",
    title: "How I structured my checklist",
    body: "Here is what worked for my first resource.",
    visibility: "public"
  });

  // Report queues for review without automatic sanction
  const report = await reportCommunityPost(db, "reporter_1", post.id, "Needs review");
  assert.equal(report.autoSanctioned, false);
  const stillVisible = await getCommunityPostForViewer(db, null, post.id);
  assert.equal(stillVisible.moderationStatus, "active");

  // Non-moderator cannot execute moderation decision (403)
  await assert.rejects(
    () => reviewModerationReport(db, "regular_user", false, report.reportId, "remove_post", "nope"),
    (e: any) => e instanceof CommunitySafetyError && e.status === 403
  );

  // Moderator action is audited and removes post from public access
  const reviewed = await reviewModerationReport(db, "mod_1", true, report.reportId, "remove_post", "Confirmed policy violation");
  assert.equal(reviewed.audited, true);
  assert.ok([...db.store.keys()].some((k) => k.startsWith(`${COMMUNITY_AUDIT_COLLECTION}/`)));
  await assert.rejects(
    () => getCommunityPostForViewer(db, null, post.id),
    (e: any) => e instanceof CommunitySafetyError && e.status === 404
  );

  // Opt-in notifications deduplicated
  const blockedNotif = await queueOptInCommunityNotification(db, "u_notif", "reply_1", "New reply");
  assert.equal(blockedNotif.queued, false);
  await updateUserSafetyControls(db, "u_notif", { notificationsOptIn: true });
  const firstNotif = await queueOptInCommunityNotification(db, "u_notif", "reply_1", "New reply");
  assert.equal(firstNotif.queued, true);
  const dupNotif = await queueOptInCommunityNotification(db, "u_notif", "reply_1", "New reply");
  assert.equal(dupNotif.deduplicated, true);

  // Spam rate limit enforced (429)
  for (let i = 0; i < COMMUNITY_POST_RATE_LIMIT_PER_MIN - 1; i++) {
    await createCommunityPostV2(db, "author_2", {
      authorPublicName: "Sam",
      topic: "general",
      title: `Post ${i}`,
      body: `Valid body ${i}`
    });
  }
  await assert.rejects(
    () => createCommunityPostV2(db, "author_2", { authorPublicName: "Sam", topic: "general", title: "Too fast", body: "Spam body" }),
    (e: any) => e instanceof CommunitySafetyError && e.status === 429
  );
});
