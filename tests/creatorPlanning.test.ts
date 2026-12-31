import test from "node:test";
import assert from "node:assert/strict";
import {
  fillSlots,
  checkWriting,
  windowSchema,
  contentMix,
  planSchema,
  trackedLink,
} from "../server/campaignPlanning";
test("Campaign ratios and source links preserve creator intent", () => {
  const p = planSchema.parse({ name: "News", topic: "Daily news", objective: "reach" });
  assert.equal(contentMix(p.mix, 50).filter((i) => i === "promotional").length, 5);
  assert.ok(!planSchema.safeParse({ ...p, mix: [30, 30, 30, 30] }).success);
  assert.equal(new URL(trackedLink("https://example.org/?ref=x", "c")).searchParams.get("ref"), "x");
  assert.throws(() => trackedLink("javascript:alert(1)", "c"));
  assert.ok(checkWriting(["A question", "A question", "https://bad"]).length >= 2);
});
test("Calendar planning preserves drafts, skips collisions and DST gaps and enforces daily plus rolling limits", () => {
  const drafts = Array.from({ length: 50 }, (_, i) => ({
    text: "P" + i,
    id: "d" + i,
    threadParts: ["P" + i],
    status: "draft",
  })) as any;
  const w = windowSchema.parse({
    timeZone: "America/Los_Angeles",
    start: "2027-03-14",
    end: "2027-03-14",
    startHour: 1,
    endHour: 5,
    interval: 30,
  });
  const now = Date.parse("2027-03-13T00:00Z");
  const calendar: any = [{ status: "scheduled", scheduledFor: "2027-03-14T09:00:00Z", threadParts: ["Existing"] }];
  const small = fillSlots(drafts, calendar, w, 5, 50, now);
  assert.deepEqual(
    small.posts.map((p) => p.scheduledFor.slice(11, 16)),
    ["09:30", "10:00", "10:30", "11:00"],
  );
  assert.equal(small.unslotted.length, 46);
  assert.equal(
    fillSlots(drafts, [], { ...w, startHour: 6, endHour: 24, interval: 20 }, null, 50, now).posts.length,
    50,
  );
  assert.equal(fillSlots(drafts, Array(250).fill(calendar[0]), w, null, 50, now).posts.length, 0);
  assert.throws(() => fillSlots([drafts[0], drafts[0]], [], w, 5, 5, now));
  assert.throws(() => windowSchema.parse({ ...w, interval: 0 }));
});
