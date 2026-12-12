import test from "node:test";
import assert from "node:assert/strict";
import {
  ACADEMY_FIRST_SALE_LESSONS,
  AcademyError,
  checkLessonEntitlement,
  completeAcademyLesson,
  getUserAcademyProgress
} from "../server/academyProgressService";
import { ACADEMY_COURSES } from "../src/data/academy";

function createMockDb() {
  const store = new Map<string, Record<string, any>>();
  return {
    store,
    collection(col: string) {
      return {
        doc(id: string) {
          const key = `${col}/${id}`;
          return {
            id,
            async get() {
              const d = store.get(key);
              return { exists: Boolean(d), id, data: () => (d ? structuredClone(d) : undefined) };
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

test("Prompt 24: existing courses preserved, assignment deep links valid, and entitlements enforced", () => {
  assert.ok(Array.isArray(ACADEMY_COURSES) && ACADEMY_COURSES.length >= 1, "Existing Academy courses must remain intact");
  assert.ok(ACADEMY_FIRST_SALE_LESSONS.length >= 5);
  for (const lesson of ACADEMY_FIRST_SALE_LESSONS) {
    assert.ok(lesson.deepLinkPath.startsWith("/"));
  }

  assert.equal(checkLessonEntitlement("fs_01_define_offer", "free").allowed, true);
  assert.equal(checkLessonEntitlement("fs_04_lead_capture", "free").allowed, false);
  assert.equal(checkLessonEntitlement("fs_04_lead_capture", "pro").allowed, true);
  assert.equal(checkLessonEntitlement("fs_04_lead_capture", "owner").allowed, true);
});

test("Prompt 24: progress persists across devices, blocks unentitled lessons, and never counts as a verified sale", async () => {
  const db = createMockDb();

  // Free user cannot complete Pro-gated lesson
  await assert.rejects(
    () => completeAcademyLesson(db, "u1", "fs_04_lead_capture", "free"),
    (e: any) => e instanceof AcademyError && e.status === 403
  );

  // Completing free lesson persists cross-device with project evidence and never counts as a sale
  const p1 = await completeAcademyLesson(db, "u1", "fs_01_define_offer", "free", {
    projectId: "proj_1",
    evidenceNote: "Drafted offer v1 in OfferWorks"
  });
  assert.equal(p1.completedCount, 1);
  assert.equal(p1.lastLessonId, "fs_01_define_offer");
  assert.equal(p1.nextRecommendedLessonId, "fs_02_build_asset");
  assert.equal(p1.completedLessons.fs_01_define_offer.countsAsVerifiedSale, false);
  assert.equal(p1.verifiedSaleCount, 0);

  // Reading from a second device returns persisted state
  const reloaded = await getUserAcademyProgress(db, "u1");
  assert.equal(reloaded.completedCount, 1);
  assert.equal(reloaded.completedLessons.fs_01_define_offer.projectId, "proj_1");
});
