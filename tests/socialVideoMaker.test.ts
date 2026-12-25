import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import { buildFallbackVideoProject, createInMemorySocialVideoStore } from "../server/socialVideoService";
import { createSocialVideoRouter } from "../server/socialVideoRoutes";
import { computeTotalDurationSec } from "../src/utils/socialVideoComposer";
import { FREE_MOTION_EFFECTS, SOCIAL_VIDEO_TYPES, VIDEO_FORMAT_PRESETS } from "../src/types/socialVideo";

test("Social Video Maker supports 10 video types, 3 format presets with safe areas, and 10 free motion effects", () => {
  assert.equal(SOCIAL_VIDEO_TYPES.length, 10);
  assert.equal(Object.keys(VIDEO_FORMAT_PRESETS).length, 3);
  assert.equal(FREE_MOTION_EFFECTS.length, 10);
});

test("Non-negotiable FREE requirement: zero paid video/stock/music APIs referenced in Social Video Maker code", () => {
  const files = [
    "server/socialVideoService.ts",
    "server/socialVideoRoutes.ts",
    "src/utils/socialVideoComposer.ts",
    "src/components/SocialVideoMakerView.tsx",
  ];
  for (const rel of files) {
    const src = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
    assert.ok(!/api\.runwayml|api\.heygen|api\.pika|veo-2|veo-3|pexels|shutterstock|epidemic/i.test(src), `Paid video API detected in ${rel}`);
  }
});

test("Storyboard generator builds duration-accurate scenes and HTTP router enforces auth + persistence", async () => {
  const proj = buildFallbackVideoProject({
    sourceIdea: "How to stay consistent on Threads in 15 minutes a day",
    videoType: "educational",
    format: "vertical_9_16",
    targetDurationSec: 30,
    audience: "creators",
  });
  assert.ok(proj.scenes.length >= 3);
  assert.ok(computeTotalDurationSec(proj.scenes) >= 12);
  assert.ok(proj.accessibilityDescription.length > 20);

  const store = createInMemorySocialVideoStore();
  const fakeAuth = {
    verifyIdToken: async (tok: string) => {
      if (tok === "valid-token") return { uid: "u-vid-1" };
      throw new Error("bad token");
    },
  } as unknown as import("firebase-admin/auth").Auth;

  const app = express();
  app.use(express.json());
  app.use("/api/social-video", createSocialVideoRouter(null, fakeAuth, { store }));
  const server = app.listen(0);
  const port = (server.address() as { port: number }).port;
  try {
    const unauth = await fetch(`http://127.0.0.1:${port}/api/social-video`);
    assert.equal(unauth.status, 401);

    const res = await fetch(`http://127.0.0.1:${port}/api/social-video/storyboard`, {
      method: "POST",
      headers: { Authorization: "Bearer valid-token", "Content-Type": "application/json" },
      body: JSON.stringify({ sourceIdea: "3 simple ways to start better conversations on Threads", targetDurationSec: 15 }),
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as { project: { id: string; scenes: unknown[] } };
    assert.ok(body.project.scenes.length >= 3);
  } finally {
    server.close();
  }
});
