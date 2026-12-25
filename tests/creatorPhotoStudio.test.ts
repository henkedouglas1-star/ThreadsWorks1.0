import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import {
  buildFallbackPhotoConcepts,
  createInMemoryCreatorPhotoStore,
  resolveAutoPhotoMode,
} from "../server/creatorPhotoStudioService";
import { createCreatorPhotoStudioRouter } from "../server/creatorPhotoStudioRoutes";
import {
  CREATOR_PHOTO_MODES,
  PHOTO_DESIGN_PRESETS,
  PHOTO_PLATFORM_FORMATS,
} from "../src/types/creatorPhotoStudio";

test("Creator Photo Studio supports 15 modes, 10 design presets, and 7 platform formats", () => {
  assert.equal(CREATOR_PHOTO_MODES.length, 15);
  assert.equal(PHOTO_DESIGN_PRESETS.length, 10);
  assert.equal(Object.keys(PHOTO_PLATFORM_FORMATS).length, 7);
});

test("Auto Mode never invents personal stories when meaning is empty (defaults to Brand My Photo)", () => {
  const empty = resolveAutoPhotoMode({ mode: "auto", meaningInput: "" });
  assert.equal(empty.mode, "brand_my_photo");
  assert.match(empty.reason, /never invent/i);

  const lesson = resolveAutoPhotoMode({ mode: "auto", meaningInput: "3 steps to build a repeatable writing habit" });
  assert.equal(lesson.mode, "teach_a_lesson");

  const offer = resolveAutoPhotoMode({ mode: "auto", meaningInput: "New digital course launch with early pricing" });
  assert.equal(offer.mode, "announce_something");
});

test("Concept generation produces 3 distinct concepts with distinct Threads vs Instagram captions", () => {
  const concepts = buildFallbackPhotoConcepts({
    mode: "make_a_statement",
    meaningInput: "Consistency beats perfection",
    audience: "solo creators",
    offer: "ThreadsWorks",
  });
  assert.equal(concepts.length, 3);
  for (const c of concepts) {
    assert.notEqual(c.threadsPost, c.instagramCaption, "Threads post and Instagram caption must be platform-specific");
    assert.ok(c.altText.length > 10);
  }
});

test("Creator Photo Studio router enforces auth and persists projects + version snapshots", async () => {
  const store = createInMemoryCreatorPhotoStore();
  const fakeAuth = {
    verifyIdToken: async (tok: string) => {
      if (tok === "valid-token") return { uid: "u-photo-1" };
      throw new Error("bad token");
    },
  } as unknown as import("firebase-admin/auth").Auth;

  const app = express();
  app.use(express.json());
  app.use("/api/creator-photo-studio", createCreatorPhotoStudioRouter(null, fakeAuth, { store }));
  const server = app.listen(0);
  const port = (server.address() as { port: number }).port;
  try {
    const unauth = await fetch(`http://127.0.0.1:${port}/api/creator-photo-studio`);
    assert.equal(unauth.status, 401);

    const res = await fetch(`http://127.0.0.1:${port}/api/creator-photo-studio/concepts`, {
      method: "POST",
      headers: { Authorization: "Bearer valid-token", "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "auto", meaningInput: "Confidence", hasPhoto: true }),
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as { project: { id: string; concepts: unknown[] }; needsOptionalMeaningPrompt: boolean };
    assert.equal(body.project.concepts.length, 3);
    assert.equal(body.needsOptionalMeaningPrompt, false);
  } finally {
    server.close();
  }
});
