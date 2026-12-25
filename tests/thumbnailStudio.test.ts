import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import {
  buildFallbackThumbnailConcepts,
  createInMemoryThumbnailStore,
  validateThumbnailAlignment,
} from "../server/thumbnailStudioService";
import { createThumbnailStudioRouter } from "../server/thumbnailStudioRoutes";
import {
  SUBJECT_FIDELITY_OPTIONS,
  THUMBNAIL_STYLE_PRESETS,
  THUMBNAIL_TRANSFORM_MODES,
} from "../src/types/thumbnailStudio";

test("Thumbnail Studio supports 5 image-first transform modes, 5 subject fidelity levels, and 8 style presets", () => {
  assert.equal(THUMBNAIL_TRANSFORM_MODES.length, 5);
  assert.equal(SUBJECT_FIDELITY_OPTIONS.length, 5);
  assert.equal(THUMBNAIL_STYLE_PRESETS.length, 8);
});

test("Generates 4 genuinely different truthful thumbnail concepts (Curiosity, Transformation, Opinion, Question)", () => {
  const concepts = buildFallbackThumbnailConcepts({
    videoTitle: "How to Plan 30 Days of Threads Content in 2 Hours",
    videoTopic: "Threads content planning",
    transformMode: "thumbnailize",
    fidelity: "preserve_identity",
  });
  assert.equal(concepts.length, 4);
  const angles = new Set(concepts.map(c => c.angle));
  assert.deepEqual(angles, new Set(["curiosity", "transformation", "opinion_conflict", "question_mystery"]));
  const headlines = new Set(concepts.map(c => c.headlineText));
  assert.equal(headlines.size, 4, "Each concept must have a distinct thumbnail headline");
});

test("Title-thumbnail alignment validator catches title duplication, small text, long headlines, and misleading clickbait", () => {
  const warnings = validateThumbnailAlignment({
    videoTitle: "How to Make 100% Guaranteed Overnight Millionaire Money",
    headlineText: "How to Make 100% Guaranteed Overnight Millionaire Money",
    fontSize: 44,
  });
  const codes = new Set(warnings.map(w => w.code));
  assert.ok(codes.has("TOO_MANY_WORDS"));
  assert.ok(codes.has("TEXT_TOO_SMALL"));
  assert.ok(codes.has("TITLE_DUPLICATION"));
  assert.ok(codes.has("MISLEADING_CLAIM"));
});

test("Thumbnail Studio router enforces auth, requires video title/topic, and persists projects", async () => {
  const store = createInMemoryThumbnailStore();
  const fakeAuth = {
    verifyIdToken: async (tok: string) => {
      if (tok === "valid-token") return { uid: "u-yt-1" };
      throw new Error("bad token");
    },
  } as unknown as import("firebase-admin/auth").Auth;

  const app = express();
  app.use(express.json());
  app.use("/api/thumbnail-studio", createThumbnailStudioRouter(null, fakeAuth, { store }));
  const server = app.listen(0);
  const port = (server.address() as { port: number }).port;
  try {
    const unauth = await fetch(`http://127.0.0.1:${port}/api/thumbnail-studio`);
    assert.equal(unauth.status, 401);

    const missingTitle = await fetch(`http://127.0.0.1:${port}/api/thumbnail-studio/concepts`, {
      method: "POST",
      headers: { Authorization: "Bearer valid-token", "Content-Type": "application/json" },
      body: JSON.stringify({ transformMode: "thumbnailize" }),
    });
    assert.equal(missingTitle.status, 400);

    const okRes = await fetch(`http://127.0.0.1:${port}/api/thumbnail-studio/concepts`, {
      method: "POST",
      headers: { Authorization: "Bearer valid-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        videoTitle: "How I Built a Repeatable Weekly Content System",
        transformMode: "thumbnailize",
        fidelity: "preserve_identity",
      }),
    });
    assert.equal(okRes.status, 200);
    const body = (await okRes.json()) as { project: { id: string; concepts: unknown[] } };
    assert.equal(body.project.concepts.length, 4);
  } finally {
    server.close();
  }
});
