import test from "node:test";
import assert from "node:assert/strict";
import {
  buildFallbackAssetDescription,
  buildFallbackSceneBrief,
  checkVisualPromptSafety,
  classifyResolutionLabel,
  compileVisualGenerationPrompt,
  getVisualStudioCapabilities,
  readPngDimensions,
  validateReferenceImages,
} from "../server/visualStudioService";
import { computeContrastRatio, validateTextOverlay } from "../src/utils/visualStudioCanvas";
import { DEFAULT_TEXT_OVERLAY, VISUAL_IMAGE_MODES } from "../src/types/visualStudio";

test("Visual Studio supports all 11 required image modes", () => {
  assert.equal(VISUAL_IMAGE_MODES.length, 11);
  const ids = new Set(VISUAL_IMAGE_MODES.map(m => m.id));
  for (const required of [
    "photorealistic_live_action",
    "3d_render",
    "cinematic_scene",
    "product_photography",
    "editorial_photography",
    "illustration",
    "minimal_graphic",
    "branded_marketing_visual",
    "concept_art",
    "social_media_graphic",
    "blog_featured_image",
  ]) {
    assert.ok(ids.has(required as (typeof VISUAL_IMAGE_MODES)[number]["id"]), `Missing mode ${required}`);
  }
});

test("Safety guardrail blocks public-figure impersonation and fake endorsements", () => {
  const blocked1 = checkVisualPromptSafety("Create a fake endorsement of my course by Elon Musk holding my product");
  assert.equal(blocked1.allowed, false);
  const blocked2 = checkVisualPromptSafety("Generate a deepfake testimonial from Taylor Swift");
  assert.equal(blocked2.allowed, false);
  const allowed = checkVisualPromptSafety("A creator teaching an online business course from a modern beach house");
  assert.equal(allowed.allowed, true);
});

test("Honest resolution labeling never claims 4K unless actual PNG dimensions >= 3840px", () => {
  assert.equal(classifyResolutionLabel(1024, 1024), "High Definition (1024x1024)");
  assert.equal(classifyResolutionLabel(2048, 1152), "2K High-Res (2048x1152)");
  assert.equal(classifyResolutionLabel(3840, 2160), "4K UHD (3840x2160)");
  assert.equal(classifyResolutionLabel(800, 600), "Standard (800x600)");

  // Minimal valid 24-byte PNG header with 1536x1024 IHDR dimensions
  const pngHeader = Buffer.alloc(24);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(pngHeader, 0);
  pngHeader.writeUInt32BE(1536, 16);
  pngHeader.writeUInt32BE(1024, 20);
  assert.deepEqual(readPngDimensions(pngHeader), { width: 1536, height: 1024 });
});

test("Provider capabilities honestly disable unsupported edits rather than simulating them", () => {
  const caps = getVisualStudioCapabilities("test-bucket");
  assert.equal(caps.supportsDeterministicTextOverlay, true);
  assert.equal(caps.supportsInpainting, false);
  assert.equal(caps.supportsOutpainting, false);
  assert.equal(caps.supportsBackgroundRemoval, false);
  assert.equal(caps.supportsUpscaling, false);
});

test("Reference image validator enforces MIME type, count, and magic bytes", () => {
  const badMime = validateReferenceImages([{ mimeType: "image/svg+xml", dataBase64: "PHN2Zz48L3N2Zz4=" }]);
  assert.equal(badMime.valid, false);

  const fakePng = validateReferenceImages([{ mimeType: "image/png", dataBase64: Buffer.from("not-a-real-png-file-at-all").toString("base64") }]);
  assert.equal(fakePng.valid, false);

  const validPngBytes = Buffer.alloc(32);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(validPngBytes, 0);
  const ok = validateReferenceImages([{ mimeType: "image/png", dataBase64: validPngBytes.toString("base64") }]);
  assert.equal(ok.valid, true);
  assert.equal(ok.images.length, 1);

  const tooMany = validateReferenceImages([
    { mimeType: "image/png", dataBase64: validPngBytes.toString("base64") },
    { mimeType: "image/png", dataBase64: validPngBytes.toString("base64") },
    { mimeType: "image/png", dataBase64: validPngBytes.toString("base64") },
  ]);
  assert.equal(tooMany.valid, false);
});

test("Scene brief builder preserves live-action, 3D, place, and brand context without rendering AI text", () => {
  const brief = buildFallbackSceneBrief({
    prompt: "A creator teaching an online business course from a modern beach house",
    mode: "photorealistic_live_action",
    aspectRatio: "16:9",
    actor: { enabled: true, peopleCount: "1", approximateAge: "30s", clothing: "linen shirt", preserveConsistency: true },
    place: { placeName: "Modern beach house", setting: "indoor", timeOfDay: "golden hour" },
    brand: { useBrand: true, primaryColor: "#0F172A", accentColor: "#38BDF8" },
    hasDeterministicOverlay: true,
  });
  assert.equal(brief.outputFormat, "16:9");
  assert.match(brief.textInstructions, /Do NOT render any text/i);
  assert.match(brief.subject, /linen shirt/i);
  assert.match(brief.environment, /Modern beach house/i);

  const compiled = compileVisualGenerationPrompt("fallback", brief);
  assert.match(compiled, /16:9/);
  assert.match(compiled, /Modern beach house/i);

  const desc = buildFallbackAssetDescription("Beach house course", brief, "photorealistic_live_action");
  assert.ok(desc.altText.length > 10);
  assert.ok(desc.suggestedFilename.endsWith(".png"));
});

test("Deterministic text overlay validator catches low WCAG contrast, typos, and safe-area issues", () => {
  assert.ok(computeContrastRatio("#FFFFFF", "#0F172A") >= 15);
  assert.ok(computeContrastRatio("#777777", "#888888") < 2);

  const lowContrastIssues = validateTextOverlay({
    ...DEFAULT_TEXT_OVERLAY,
    enabled: true,
    headline: "Build teh busines busines fast",
    textColor: "#777777",
    backgroundColor: "#888888",
    safeAreaMarginPct: 2,
  });
  const codes = new Set(lowContrastIssues.map(i => i.code));
  assert.ok(codes.has("LOW_CONTRAST"));
  assert.ok(codes.has("POSSIBLE_TYPO"));
  assert.ok(codes.has("DUPLICATE_WORD"));
  assert.ok(codes.has("LOW_SAFE_MARGIN"));
});
