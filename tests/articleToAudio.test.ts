import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import zlib from "node:zlib";
import express from "express";
import {
  EXAMPLE_MR_DOTWORKS_SHOW,
  GEMINI_TTS_VOICES
} from "../src/types/articleToAudio";
import {
  STANDARD_SAMPLE_RATE,
  buildCleanAudioFilename,
  computeWaveformPeaks,
  concatenatePcmSegments,
  encodePcmToMp3,
  encodePcmToWav,
  extractPcmFromProviderAudio,
  extractTextFromUploadedFile,
  normalizeAndTrimPcm
} from "../server/audioProcessing";
import {
  ArticleToAudioService,
  InMemoryAudioBinaryStore,
  applyShowIntroAndClosing,
  createInMemoryArticleToAudioStore,
  segmentScriptForTts,
  type TtsSynthesizerFn
} from "../server/articleToAudioService";
import {
  createArticleToAudioRouter,
  createPublicArticleAudioRouter
} from "../server/articleToAudioRoutes";
import {
  createInMemoryArticleStudioStore
} from "../server/articleStudioService";
import { createArticleStudioRouter } from "../server/articleStudioRoutes";
import { APP_HUB_REGISTRY } from "../src/data/appHubRegistry";

/** Generates a deterministic 440Hz sine wave WAV buffer (like Gemini 3.8 TTS unary output). */
function makeSyntheticWav(durationSec = 0.4, amplitude = 12000): Buffer {
  const sampleCount = Math.round(STANDARD_SAMPLE_RATE * durationSec);
  const samples = new Int16Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    samples[i] = Math.round(Math.sin((2 * Math.PI * 440 * i) / STANDARD_SAMPLE_RATE) * amplitude);
  }
  return encodePcmToWav(samples, STANDARD_SAMPLE_RATE);
}

/** Generates a minimal valid DOCX ZIP buffer containing word/document.xml for upload testing. */
function makeMinimalDocx(paragraphs: string[]): Buffer {
  const xmlBody = paragraphs.map((p) => `<w:p><w:r><w:t>${p}</w:t></w:r></w:p>`).join("");
  const xml = `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${xmlBody}</w:body></w:document>`;
  const raw = Buffer.from(xml, "utf8");
  const compressed = zlib.deflateRawSync(raw);
  const name = Buffer.from("word/document.xml", "utf8");

  const header = Buffer.alloc(30 + name.length);
  header.writeUInt32LE(0x04034b50, 0); // local file header sig
  header.writeUInt16LE(20, 4); // version
  header.writeUInt16LE(0, 6); // flags
  header.writeUInt16LE(8, 8); // deflate
  header.writeUInt32LE(compressed.length, 18);
  header.writeUInt32LE(raw.length, 22);
  header.writeUInt16LE(name.length, 26);
  header.writeUInt16LE(0, 28);
  name.copy(header, 30);

  return Buffer.concat([header, compressed]);
}

function makeMinimalPdf(text: string): Buffer {
  const stream = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;
  const pdf = `%PDF-1.4\n1 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n%%EOF`;
  return Buffer.from(pdf, "latin1");
}

async function startServer(app: express.Express): Promise<{ server: http.Server; baseUrl: string }> {
  return new Promise((resolve) => {
    const server = app.listen(0, "127.0.0.1", () => {
      const addr = server.address() as { port: number };
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

test("audioProcessing: WAV & raw PCM parsing, normalization, stitching, waveform peaks, and MP3 + ID3v2.3 encoding", async () => {
  const wav = makeSyntheticWav(0.35, 9000);
  const parsedWav = extractPcmFromProviderAudio(wav, "audio/wav");
  assert.equal(parsedWav.sampleRate, STANDARD_SAMPLE_RATE);
  assert.ok(parsedWav.durationSeconds > 0.3);

  // Raw 16-bit LE PCM (Gemini 2.5 style)
  const rawPcm = wav.subarray(44);
  const parsedRaw = extractPcmFromProviderAudio(rawPcm, "audio/L16;rate=24000");
  assert.equal(parsedRaw.samples.length, parsedWav.samples.length);

  // Normalization keeps peak safely under clipping
  const norm = normalizeAndTrimPcm(parsedWav.samples, STANDARD_SAMPLE_RATE);
  let maxPeak = 0;
  for (let i = 0; i < norm.length; i++) maxPeak = Math.max(maxPeak, Math.abs(norm[i]));
  assert.ok(maxPeak > 1000 && maxPeak <= 32767, "Normalized audio should be audible and unclipped");

  // Concatenate 2 segments with natural pause
  const stitched = concatenatePcmSegments([norm, norm], "natural", STANDARD_SAMPLE_RATE);
  assert.ok(stitched.length > norm.length * 2, "Stitched audio should include inter-segment pause");

  // Waveform peaks
  const peaks = computeWaveformPeaks(stitched, 48);
  assert.equal(peaks.length, 48);
  assert.ok(peaks.every((p) => p >= 0.05 && p <= 1));

  // Real MP3 + ID3v2.3 metadata
  const mp3 = await encodePcmToMp3(stitched, {
    sampleRate: STANDARD_SAMPLE_RATE,
    bitrateKbps: 128,
    metadata: {
      title: "The Power of Empathy",
      showName: "The Mr. DotWorks Show",
      creatorName: "Mr. DotWorks",
      episodeNumber: 2
    }
  });
  assert.equal(mp3.subarray(0, 3).toString("ascii"), "ID3", "MP3 should begin with ID3v2.3 header");
  assert.ok(mp3.length > 2000, "Encoded MP3 should contain real audio frames");
});

test("audioProcessing: clean filename builder and TXT/DOCX/PDF upload extractor", () => {
  const filename = buildCleanAudioFilename({
    showName: "Mr. DotWorks",
    episodeNumber: 2,
    title: "The Power of Empathy!",
    format: "mp3"
  });
  assert.equal(filename, "Mr-DotWorks-Episode-02-The-Power-of-Empathy.mp3");

  // TXT
  const txtRes = extractTextFromUploadedFile({
    buffer: Buffer.from("Hello creators.\n\nThis is a test script.", "utf8"),
    filename: "episode.txt",
    mimeType: "text/plain"
  });
  assert.equal(txtRes.detectedType, "txt");
  assert.match(txtRes.text, /Hello creators/);

  // DOCX
  const docxRes = extractTextFromUploadedFile({
    buffer: makeMinimalDocx(["Welcome back to the show.", "Here is lesson one."]),
    filename: "episode.docx"
  });
  assert.equal(docxRes.detectedType, "docx");
  assert.match(docxRes.text, /Welcome back to the show/);
  assert.match(docxRes.text, /Here is lesson one/);

  // Text PDF
  const pdfRes = extractTextFromUploadedFile({
    buffer: makeMinimalPdf("Networking starts with genuine curiosity and listening."),
    filename: "notes.pdf",
    mimeType: "application/pdf"
  });
  assert.equal(pdfRes.detectedType, "pdf");
  assert.match(pdfRes.text, /genuine curiosity/);

  // Scanned/empty PDF rejected clearly
  assert.throws(
    () =>
      extractTextFromUploadedFile({
        buffer: Buffer.from("%PDF-1.4\n%%EOF", "latin1"),
        filename: "scan.pdf"
      }),
    /No selectable text/
  );

  // Oversized file rejected
  assert.throws(
    () =>
      extractTextFromUploadedFile({
        buffer: Buffer.alloc(1024),
        filename: "big.txt",
        maxBytes: 100
      }),
    /maximum allowed size/
  );
});

test("articleToAudioService: intro/closing deduplication, long-form segmentation, exact vs AI script prep", async () => {
  const intro = EXAMPLE_MR_DOTWORKS_SHOW.introTemplate!;
  const closing = EXAMPLE_MR_DOTWORKS_SHOW.closingTemplate!;

  // Adds intro & closing when missing
  const wrapped = applyShowIntroAndClosing("Today we talk about empathy.", intro, closing);
  assert.ok(wrapped.startsWith(intro));
  assert.ok(wrapped.endsWith(closing));

  // Does NOT duplicate if already present
  const deduped = applyShowIntroAndClosing(wrapped, intro, closing);
  assert.equal(deduped.split("Welcome back to The Mr. DotWorks Show").length - 1, 1);
  assert.equal(deduped.split("Connecting people, one conversation at a time").length - 1, 1);

  // Long-form intelligent segmentation
  const longArticle = Array.from({ length: 8 }, (_, i) =>
    `Paragraph ${i + 1}: ` + "Building genuine creator relationships takes consistent, thoughtful outreach every single week. ".repeat(5)
  ).join("\n\n");
  const segments = segmentScriptForTts(longArticle);
  assert.ok(segments.length >= 3, "Long article should split into multiple ordered segments");
  assert.equal(segments[0].index, 0);
  assert.equal(segments[segments.length - 1].index, segments.length - 1);

  // Exact preservation vs AI optimization
  let aiCalled = 0;
  const service = new ArticleToAudioService({
    dataStore: createInMemoryArticleToAudioStore(),
    binaryStore: new InMemoryAudioBinaryStore(),
    scriptOptimizer: async () => {
      aiCalled++;
      return "Clean spoken version without markdown symbols.";
    }
  });

  const exactRes = await service.prepareScript({
    rawContent: "## Keep This Exact **Text**",
    mode: "exact",
    format: "article_narration"
  });
  assert.equal(aiCalled, 0);
  assert.equal(exactRes.wasModifiedByAi, false);
  assert.equal(exactRes.preparedScript, "## Keep This Exact **Text**");

  const aiRes = await service.prepareScript({
    rawContent: "## Heading\n\nSome **bold** points.",
    mode: "optimize_spoken",
    format: "podcast_episode"
  });
  assert.equal(aiCalled, 1);
  assert.equal(aiRes.wasModifiedByAi, true);
  assert.equal(aiRes.preparedScript, "Clean spoken version without markdown symbols.");
});

test("articleToAudioService: multi-segment generation, failure recovery, idempotent billing, single-segment regen, and delete cleanup", async () => {
  const dataStore = createInMemoryArticleToAudioStore();
  const binaryStore = new InMemoryAudioBinaryStore();

  let synthCalls = 0;
  let failOnceOnSegment2 = true;
  const mockTts: TtsSynthesizerFn = async (req) => {
    synthCalls++;
    if (failOnceOnSegment2 && req.text.includes("SEGMENT_TWO_MARKER")) {
      failOnceOnSegment2 = false;
      throw new Error("Simulated transient TTS error");
    }
    return {
      audioBuffer: makeSyntheticWav(0.3),
      mimeType: "audio/wav",
      modelUsed: "gemini-3.8-flash-tts"
    };
  };

  const service = new ArticleToAudioService({
    dataStore,
    binaryStore,
    ttsSynthesizer: mockTts,
    resolveUserTier: async () => "pro"
  });

  // 1. Voice preview caches repeated calls
  const preview1 = await service.generateVoicePreview({ userId: "user_1", voiceId: GEMINI_TTS_VOICES[0].id });
  const callsAfterFirstPreview = synthCalls;
  const preview2 = await service.generateVoicePreview({ userId: "user_1", voiceId: GEMINI_TTS_VOICES[0].id });
  assert.equal(synthCalls, callsAfterFirstPreview, "Repeated voice preview should hit cache");
  assert.equal(preview1.subarray(0, 3).toString("ascii"), "ID3");
  assert.equal(preview1.length, preview2.length);

  // 2. Save Show Profile (Mr. DotWorks)
  const show = await service.createOrUpdateShow("user_1", EXAMPLE_MR_DOTWORKS_SHOW);
  assert.equal(show.showName, "The Mr. DotWorks Show");

  // 3. Multi-segment episode where segment 2 fails on first attempt, then succeeds on retry/resume
  const longText = [
    "Paragraph 1. ".repeat(70),
    "SEGMENT_TWO_MARKER " + "Paragraph 2. ".repeat(70)
  ].join("\n\n");

  const draft = await service.saveDraftEpisode("user_1", {
    title: "The Power of Empathy",
    showId: show.id,
    showName: show.showName,
    hostName: show.hostName,
    episodeNumber: 2,
    rawContent: longText,
    preparedScript: longText,
    format: "podcast_episode",
    voiceId: "Orus"
  });

  const started = await service.startGeneration("user_1", draft.id, {
    idempotencyKey: "idem_empathy_1",
    awaitCompletion: true
  });
  assert.equal(started.episode.status, "ready", "Internal segment retry should recover and finish cleanly");
  assert.equal(started.episode.totalSegments, started.episode.completedSegments);
  assert.ok(started.episode.audioStorageRef);
  assert.ok(started.episode.wavStorageRef);
  assert.ok(started.episode.waveformPeaks.length === 96);

  // 4. Duplicate request prevention with same idempotencyKey
  const dup = await service.startGeneration("user_1", draft.id, {
    idempotencyKey: "idem_empathy_1",
    awaitCompletion: true
  });
  assert.equal(dup.deduplicated, true);

  // 5. Allowance charged once
  const allowanceAfter = await service.getAllowanceSnapshot("user_1");
  assert.equal(allowanceAfter.completedGenerations, 1);
  assert.ok(allowanceAfter.minutesUsed > 0);

  // 6. Regenerate single segment preserves previous version reference & increments version
  const prevAudioRef = started.episode.audioStorageRef;
  const updatedEp = await service.regenerateSegment("user_1", draft.id, 0, "Updated opening paragraph.");
  assert.equal(updatedEp.version, 2);
  assert.equal(updatedEp.previousAudioStorageRef, prevAudioRef);
  assert.notEqual(updatedEp.audioStorageRef, prevAudioRef);

  // 7. Permanent delete cleans up Firestore & all stored audio objects
  assert.ok(binaryStore.objects.size > 0);
  await service.deleteEpisode("user_1", draft.id);
  assert.equal(binaryStore.objects.size, 0, "All episode audio objects should be deleted from storage");
});


test("articleToAudio quota: full final script must fit before any synthesis, including show templates", async () => {
  const dataStore = createInMemoryArticleToAudioStore();
  let calls = 0;
  const service = new ArticleToAudioService({
    dataStore, binaryStore: new InMemoryAudioBinaryStore(),
    resolveUserTier: async () => "free",
    env: { AUDIO_FREE_MONTHLY_MINUTES: "1" },
    ttsSynthesizer: async () => {
      calls++;
      return { audioBuffer: makeSyntheticWav(0.3), mimeType: "audio/wav", modelUsed: "mock" };
    }
  });
  const long = await service.saveDraftEpisode("quota", { preparedScript: "Long sentence for quota enforcement. ".repeat(70) });
  await assert.rejects(service.startGeneration("quota", long.id, { awaitCompletion: true }), { code: "ALLOWANCE_EXCEEDED" });
  const show = await service.createOrUpdateShow("quota", {
    showName: "Long intro", introTemplate: "Welcome to the conversation. ".repeat(17),
    closingTemplate: "Thank you for listening to us today. ".repeat(13)
  });
  const wrapped = await service.saveDraftEpisode("quota", { showId: show.id, preparedScript: "A brief article about empathy." });
  await assert.rejects(service.startGeneration("quota", wrapped.id, { awaitCompletion: true }), { code: "ALLOWANCE_EXCEEDED" });
  assert.equal(calls, 0, "Oversized scripts must not reach the provider");
});

test("articleToAudio quota: concurrent instances share atomic usage, duplicate episode leases, and measured actual minutes", async () => {
  const dataStore = createInMemoryArticleToAudioStore();
  const binaryStore = new InMemoryAudioBinaryStore();
  let calls = 0;
  let signalEntered!: () => void;
  let releaseProvider!: () => void;
  const entered = new Promise<void>(resolve => { signalEntered = resolve; });
  const gate = new Promise<void>(resolve => { releaseProvider = resolve; });
  const opts = {
    dataStore, binaryStore,
    resolveUserTier: async () => "free" as const,
    env: { AUDIO_FREE_MONTHLY_MINUTES: "1" },
    ttsSynthesizer: async () => {
      calls++;
      signalEntered();
      await gate;
      return { audioBuffer: makeSyntheticWav(0.6), mimeType: "audio/wav", modelUsed: "mock" };
    }
  };
  const first = new ArticleToAudioService(opts);
  const second = new ArticleToAudioService(opts);
  const text = "Narration sentence. ".repeat(32);
  const one = await first.saveDraftEpisode("concurrent", { preparedScript: text });
  const two = await first.saveDraftEpisode("concurrent", { preparedScript: text });
  const inFlight = first.startGeneration("concurrent", one.id, { awaitCompletion: true });
  await entered;
  try {
    const duplicate = await second.startGeneration("concurrent", one.id, { awaitCompletion: true });
    assert.equal(duplicate.deduplicated, true);
    await assert.rejects(second.startGeneration("concurrent", two.id, { awaitCompletion: true }), { code: "ALLOWANCE_EXCEEDED" });
    assert.equal(calls, 1, "Second instance must not spend the reserved minutes");
  } finally {
    releaseProvider();
  }
  const result = await inFlight;
  assert.equal(result.episode.status, "ready");
  const usage = await dataStore.getUsage("concurrent", new Date().toISOString().slice(0, 7));
  assert.ok(usage && Math.abs(usage.minutesUsed - 0.01) < 0.003, "Successful attempt reconciles to measured provider duration");
  assert.equal(Object.keys(usage?.pendingReservations ?? {}).length, 0);
});

test("articleToAudio quota: ambiguous failures retain admission charge; resume, regeneration, and voice previews cannot bypass quota", async () => {
  const dataStore = createInMemoryArticleToAudioStore();
  const binaryStore = new InMemoryAudioBinaryStore();
  let calls = 0;
  let fail = true;
  const opts = {
    dataStore, binaryStore,
    resolveUserTier: async () => "free" as const,
    env: { AUDIO_FREE_MONTHLY_MINUTES: "1" },
    ttsSynthesizer: async () => {
      calls++;
      if (fail) throw new Error("Ambiguous provider failure");
      return { audioBuffer: makeSyntheticWav(0.3), mimeType: "audio/wav", modelUsed: "mock" };
    }
  };
  const first = new ArticleToAudioService(opts);
  const draft = await first.saveDraftEpisode("retry", { preparedScript: "Narration sentence. ".repeat(32) });
  const failed = await first.startGeneration("retry", draft.id, { awaitCompletion: true });
  assert.equal(failed.episode.status, "failed");
  assert.equal(calls, 1, "Internal retry must stop rather than exceed allowance");
  const snapshot = await first.getAllowanceSnapshot("retry");
  assert.ok(snapshot.minutesUsed > 0.5);
  const restarted = new ArticleToAudioService(opts);
  await assert.rejects(restarted.resumeGeneration("retry", draft.id, { awaitCompletion: true }), { code: "ALLOWANCE_EXCEEDED" });
  assert.equal(calls, 1);

  fail = false;
  const readyDraft = await first.saveDraftEpisode("regen", { preparedScript: "A concise spoken lesson." });
  const ready = await first.startGeneration("regen", readyDraft.id, { awaitCompletion: true });
  assert.equal(ready.episode.status, "ready");
  const monthKey = new Date().toISOString().slice(0, 7);
  const record = await dataStore.getUsage("regen", monthKey);
  assert.ok(record);
  await dataStore.saveUsage({ ...record!, minutesUsed: 1 });
  const before = calls;
  await assert.rejects(restarted.regenerateSegment("regen", readyDraft.id, 0, "New paragraph."), { code: "ALLOWANCE_EXCEEDED" });
  await assert.rejects(restarted.generateVoicePreview({ userId: "regen", voiceId: "Orus", customText: "A unique sample." }), { code: "ALLOWANCE_EXCEEDED" });
  assert.equal(calls, before);
  assert.equal((await restarted.getEpisodeForOwner("regen", readyDraft.id)).audioStorageRef, ready.episode.audioStorageRef);
});

test("articleToAudio quota: expired durable lease cannot be renewed or release a replacement worker", async () => {
  const store = createInMemoryArticleToAudioStore();
  assert.equal(await store.claimEpisodeWork("ep", "old", 0), true);
  assert.equal(await store.claimEpisodeWork("ep", "other", 1000), false);
  const expired = 3 * 60 * 60 * 1000;
  assert.equal(await store.renewEpisodeWork("ep", "old", expired), false);
  assert.equal(await store.claimEpisodeWork("ep", "new", expired), true);
  await store.releaseEpisodeWork("ep", "old");
  assert.equal(await store.claimEpisodeWork("ep", "other", expired + 1), false);
  assert.equal(await store.renewEpisodeWork("ep", "new", expired + 1), true);
});

test("articleToAudioRoutes + Public Blog Audio: auth, owner isolation, Safari Range streaming, allowance 429, and public article audio privacy", async () => {
  const dataStore = createInMemoryArticleToAudioStore();
  const binaryStore = new InMemoryAudioBinaryStore();
  const articleStore = createInMemoryArticleStudioStore();

  const audioService = new ArticleToAudioService({
    dataStore,
    binaryStore,
    ttsSynthesizer: async () => ({
      audioBuffer: makeSyntheticWav(0.35),
      mimeType: "audio/wav",
      modelUsed: "gemini-3.8-flash-lite-tts"
    }),
    resolveUserTier: async (uid) => (uid === "free_exhausted" ? "free" : "owner")
  });

  // Exhaust free_exhausted user's monthly minutes
  const nowMonth = new Date().toISOString().slice(0, 7);
  await dataStore.saveUsage({
    userId: "free_exhausted",
    monthKey: nowMonth,
    minutesUsed: 10,
    completedGenerations: 5,
    failedGenerations: 0,
    estimatedCostUsd: 0.12,
    billedJobIds: ["j1"],
    updatedAt: new Date().toISOString()
  });

  const verifyToken = async (token: string) => {
    if (token === "tok_owner") return { uid: "owner_1", email: "owner@threadsworks.com" };
    if (token === "tok_other") return { uid: "other_2", email: "other@example.com" };
    if (token === "tok_exhausted") return { uid: "free_exhausted", email: "free@example.com" };
    throw new Error("UNAUTHORIZED");
  };

  const app = express();
  app.use(express.json());
  app.use(
    "/api/article-to-audio",
    createArticleToAudioRouter(null, null, {
      service: audioService,
      dataStore,
      binaryStore,
      verifyToken
    })
  );
  app.use(
    "/api/article-studio",
    createArticleStudioRouter(null, null, {
      store: articleStore,
      audioService,
      verifyToken: async (t) => verifyToken(t).catch(() => null),
      isOwnerAdmin: async (uid) => uid === "owner_1"
    })
  );
  app.use("/api/public", createPublicArticleAudioRouter(articleStore, audioService));

  const { server, baseUrl } = await startServer(app);
  try {
    // 1. Unauthenticated blocked (401)
    const unauth = await fetch(`${baseUrl}/api/article-to-audio/bootstrap`);
    assert.equal(unauth.status, 401);

    // 2. Owner creates & generates episode
    const createRes = await fetch(`${baseUrl}/api/article-to-audio/episodes`, {
      method: "POST",
      headers: { Authorization: "Bearer tok_owner", "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Public Article Narration",
        rawContent: "Welcome to this practical guide on Threads growth.",
        preparedScript: "Welcome to this practical guide on Threads growth.",
        voiceId: "Orus"
      })
    });
    assert.equal(createRes.status, 201);
    const { episode } = (await createRes.json()) as any;

    const genRes = await fetch(`${baseUrl}/api/article-to-audio/episodes/${episode.id}/generate`, {
      method: "POST",
      headers: { Authorization: "Bearer tok_owner", "Content-Type": "application/json" },
      body: JSON.stringify({ awaitCompletion: true })
    });
    assert.equal(genRes.status, 200);
    const genData = (await genRes.json()) as any;
    assert.equal(genData.episode.status, "ready");

    // 3. Another user cannot access owner's private episode (403)
    const forbidden = await fetch(`${baseUrl}/api/article-to-audio/episodes/${episode.id}`, {
      headers: { Authorization: "Bearer tok_other" }
    });
    assert.equal(forbidden.status, 403);

    // 4. Signed URL + HTTP Range (206 Partial Content) for Safari playback & download
    const signRes = await fetch(`${baseUrl}/api/article-to-audio/episodes/${episode.id}/signed-url`, {
      method: "POST",
      headers: { Authorization: "Bearer tok_owner", "Content-Type": "application/json" },
      body: JSON.stringify({ format: "mp3", download: true })
    });
    assert.equal(signRes.status, 200);
    const { url, filename } = (await signRes.json()) as any;
    assert.equal(filename, "Public-Article-Narration.mp3");

    const rangeRes = await fetch(`${baseUrl}${url}`, {
      headers: { Range: "bytes=0-127" }
    });
    assert.equal(rangeRes.status, 206);
    assert.equal(rangeRes.headers.get("accept-ranges"), "bytes");
    assert.match(rangeRes.headers.get("content-disposition") || "", /attachment; filename="Public-Article-Narration\.mp3"/);

    // 5. Exhausted Free plan user receives 429 ALLOWANCE_EXCEEDED
    const freeDraftRes = await fetch(`${baseUrl}/api/article-to-audio/episodes`, {
      method: "POST",
      headers: { Authorization: "Bearer tok_exhausted", "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Over Limit Test",
        rawContent: "This should be blocked by the monthly minutes cap."
      })
    });
    const freeDraft = ((await freeDraftRes.json()) as any).episode;
    const freeGenRes = await fetch(`${baseUrl}/api/article-to-audio/episodes/${freeDraft.id}/generate`, {
      method: "POST",
      headers: { Authorization: "Bearer tok_exhausted", "Content-Type": "application/json" },
      body: JSON.stringify({ awaitCompletion: true })
    });
    assert.equal(freeGenRes.status, 429);

    // 6. Published article audio privacy: 404 before explicit attach, 200/206 after attach, 404 after detach
    await articleStore.saveArticle({
      id: "art_audio_1",
      workspaceId: "owner_1",
      slug: "threads-audio-guide",
      status: "published",
      title: "Threads Audio Guide",
      excerpt: "Turn articles into audio.",
      blocks: [{ id: "b1", type: "paragraph", text: "Hello world." }],
      faqs: [],
      primaryKeyword: "threads audio",
      secondaryKeywords: [],
      searchIntent: "informational",
      articleType: "how_to",
      category: "Guides",
      tags: [],
      seoTitle: "Threads Audio Guide",
      metaDescription: "Turn articles into audio.",
      canonicalUrl: "https://threadsworks.com/blog/threads-audio-guide",
      author: "Douglas",
      cta: { heading: "Try ThreadsWorks", body: "Start free.", buttonLabel: "Start", buttonUrl: "/create" },
      internalLinks: [],
      relatedArticleIds: [],
      indexable: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      publishedAt: new Date().toISOString(),
      version: 1,
      createdBy: "owner_1",
      updatedBy: "owner_1"
    });

    const beforeAttach = await fetch(`${baseUrl}/api/public/blog/threads-audio-guide/audio`);
    assert.equal(beforeAttach.status, 404, "Unattached audio must not be publicly accessible");

    const attachRes = await fetch(`${baseUrl}/api/article-studio/articles/art_audio_1/attach-audio`, {
      method: "POST",
      headers: { Authorization: "Bearer tok_owner", "Content-Type": "application/json" },
      body: JSON.stringify({ episodeId: episode.id })
    });
    assert.equal(attachRes.status, 200);

    const afterAttach = await fetch(`${baseUrl}/api/public/blog/threads-audio-guide/audio`, {
      headers: { Range: "bytes=0-63" }
    });
    assert.equal(afterAttach.status, 206, "Explicitly attached audio on published article should stream publicly");

    const detachRes = await fetch(`${baseUrl}/api/article-studio/articles/art_audio_1/attach-audio`, {
      method: "DELETE",
      headers: { Authorization: "Bearer tok_owner" }
    });
    assert.equal(detachRes.status, 200);

    const afterDetach = await fetch(`${baseUrl}/api/public/blog/threads-audio-guide/audio`);
    assert.equal(afterDetach.status, 404, "Detached audio must return 404 immediately");
  } finally {
    server.close();
  }
});

test("App Hub registry registers Article to Audio at /article-to-audio", () => {
  const entry = APP_HUB_REGISTRY.find((e) => e.id === "article-to-audio");
  assert.ok(entry, "Article to Audio must be registered in APP_HUB_REGISTRY");
  assert.equal(entry.name, "Article to Audio");
  assert.equal(entry.canonicalRoute, "/article-to-audio");
});
