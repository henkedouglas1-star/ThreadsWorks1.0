import { randomUUID } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { Type, ThinkingLevel } from "@google/genai";
import { getAI, callGenerateContentWithRetry } from "./geminiClient";
import { wrapUntrustedUserSource } from "./productworksService";
import type {
  SubjectFidelityLevel,
  ThumbnailConcept,
  ThumbnailProject,
  ThumbnailTransformMode,
  ThumbnailWarning,
} from "../src/types/thumbnailStudio";

export interface ThumbnailStudioStore {
  list(uid: string): Promise<ThumbnailProject[]>;
  get(uid: string, id: string): Promise<ThumbnailProject | null>;
  save(uid: string, project: ThumbnailProject): Promise<ThumbnailProject>;
  delete(uid: string, id: string): Promise<boolean>;
}

export function createInMemoryThumbnailStore(): ThumbnailStudioStore {
  const map = new Map<string, Map<string, ThumbnailProject>>();
  const umap = (uid: string) => {
    let m = map.get(uid);
    if (!m) { m = new Map(); map.set(uid, m); }
    return m;
  };
  return {
    async list(uid) {
      return Array.from(umap(uid).values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    async get(uid, id) {
      return umap(uid).get(id) || null;
    },
    async save(uid, project) {
      umap(uid).set(project.id, project);
      return project;
    },
    async delete(uid, id) {
      return umap(uid).delete(id);
    },
  };
}

export function createFirestoreThumbnailStore(db: Firestore): ThumbnailStudioStore {
  const col = (uid: string) => db.collection("users").doc(uid).collection("thumbnail_projects");
  return {
    async list(uid) {
      const snap = await col(uid).orderBy("updatedAt", "desc").limit(50).get();
      return snap.docs.map(d => d.data() as ThumbnailProject);
    },
    async get(uid, id) {
      const snap = await col(uid).doc(id).get();
      return snap.exists ? (snap.data() as ThumbnailProject) : null;
    },
    async save(uid, project) {
      await col(uid).doc(project.id).set(project, { merge: true });
      return project;
    },
    async delete(uid, id) {
      await col(uid).doc(id).delete();
      return true;
    },
  };
}

const DECEPTIVE_CLICKBAIT_PATTERNS: RegExp[] = [
  /\b(100%\s*guaranteed|overnight\s+millionaire|instant\s+rich|secret\s+they\s+banned|you\s+won't\s+believe\s+what\s+happened\s+next)\b/i,
  /\b(fake\s+screenshot|fake\s+earnings|photoshop\s+bank\s+balance)\b/i,
];

/**
 * Practical truthfulness, readability, and title-thumbnail alignment validator.
 * Never returns an arbitrary numerical "CTR score".
 */
export function validateThumbnailAlignment(params: {
  videoTitle: string;
  headlineText: string;
  fontSize: number;
  videoDescription?: string;
}): ThumbnailWarning[] {
  const warnings: ThumbnailWarning[] = [];
  const title = params.videoTitle.trim();
  const headline = params.headlineText.trim();

  if (!title) {
    warnings.push({
      severity: "error",
      code: "MISSING_TITLE",
      message: "Enter your YouTube video title or topic so the thumbnail stays truthful to the video.",
    });
  }

  const words = headline.split(/\s+/).filter(Boolean);
  if (words.length > 6) {
    warnings.push({
      severity: "warning",
      code: "TOO_MANY_WORDS",
      message: `Thumbnail text has ${words.length} words. Keep it to 2–5 punchy words so it stays readable on mobile feeds.`,
    });
  }

  if (params.fontSize < 60) {
    warnings.push({
      severity: "warning",
      code: "TEXT_TOO_SMALL",
      message: "Headline font size below 60px may be hard to read in mobile YouTube suggested feeds.",
    });
  }

  if (title && headline && title.toLowerCase() === headline.toLowerCase()) {
    warnings.push({
      severity: "warning",
      code: "TITLE_DUPLICATION",
      message: "Thumbnail text repeats the exact video title. Complement the title with a shorter curiosity angle instead.",
    });
  }

  const combined = `${title} ${headline} ${params.videoDescription || ""}`;
  for (const pat of DECEPTIVE_CLICKBAIT_PATTERNS) {
    if (pat.test(combined)) {
      warnings.push({
        severity: "error",
        code: "MISLEADING_CLAIM",
        message: "Detected potential misleading clickbait or unsupported promise. Keep curiosity truthful to what the video delivers.",
      });
      break;
    }
  }

  return warnings;
}

export interface ThumbnailConceptInput {
  videoTitle: string;
  videoTopic?: string;
  videoDescription?: string;
  targetAudience?: string;
  mainPromise?: string;
  desiredEmotion?: string;
  transformMode: ThumbnailTransformMode;
  fidelity: SubjectFidelityLevel;
  exactText?: string;
}

export function buildFallbackThumbnailConcepts(input: ThumbnailConceptInput): ThumbnailConcept[] {
  const title = input.videoTitle.trim();
  const topic = input.videoTopic?.trim() || title;
  const promise = input.mainPromise?.trim() || `clear, honest guidance on ${topic}`;
  const custom = input.exactText?.trim();

  return [
    {
      id: `thumb-curiosity-${randomUUID().slice(0, 6)}`,
      angle: "curiosity",
      conceptName: "1. Curiosity Gap (Original Enhanced)",
      transformMode: "enhance",
      treatmentLabel: "Browser Enhanced Photo (Subject Preserved)",
      viewerCuriosity: `Makes viewers curious about the overlooked mechanism behind "${topic}".`,
      mainFocalPoint: "Close-framed subject with sharpened contrast and crisp lighting.",
      headlineText: custom || "THE REAL REASON",
      badgeText: "TRUTH",
      colorDirection: "High-contrast white headline over deep navy scrim with crimson badge.",
      composition: "Subject right, bold 3-word curiosity stack left (avoids YouTube timestamp).",
      whyViewerClicks: "Complements the video title without repeating it, sparking honest curiosity.",
      truthfulnessCheck: `Accurately previews "${title}" and delivers on ${promise}.`,
      stylePreset: "bold_creator",
      textPlacement: "left",
    },
    {
      id: `thumb-transform-${randomUUID().slice(0, 6)}`,
      angle: "transformation",
      conceptName: "2. Transformation / Result (Thumbnailized)",
      transformMode: "thumbnailize",
      treatmentLabel: "YouTube Thumbnailized Focal Crop",
      viewerCuriosity: `Highlights the tangible before-to-after shift explained in "${title}".`,
      mainFocalPoint: "Tight subject zoom with directional highlight box and arrow emphasis.",
      headlineText: custom || "WHAT ACTUALLY WORKS",
      badgeText: "RESULT",
      colorDirection: "Clean educational blue & crisp white for immediate authority.",
      composition: "Zoomed subject left, clear outcome headline right.",
      whyViewerClicks: "Signals a practical outcome viewers can apply immediately.",
      truthfulnessCheck: `Grounded strictly in the real result covered in "${title}"—no fabricated claims.`,
      stylePreset: "clean_educational",
      textPlacement: "right",
    },
    {
      id: `thumb-opinion-${randomUUID().slice(0, 6)}`,
      angle: "opinion_conflict",
      conceptName: "3. Strong Opinion / Conflict (Transformed)",
      transformMode: "transform",
      treatmentLabel: "Dramatic Contrast & Color Grade",
      viewerCuriosity: `Challenges a common mistake viewers make with "${topic}".`,
      mainFocalPoint: "High-contrast dramatic lighting separating subject from darkened backdrop.",
      headlineText: custom || "STOP DOING THIS",
      badgeText: "MISTAKE",
      colorDirection: "Dark cinematic background with high-visibility yellow/white typography.",
      composition: "Subject right with subtle backdrop blur, bold warning text left.",
      whyViewerClicks: "Creates immediate pattern interrupt for viewers wanting to avoid wasted effort.",
      truthfulnessCheck: `Directly tied to the specific mistake analyzed in "${title}".`,
      stylePreset: "dark_cinematic",
      textPlacement: "left",
    },
    {
      id: `thumb-question-${randomUUID().slice(0, 6)}`,
      angle: "question_mystery",
      conceptName: "4. Question / Mystery (Creative Remix)",
      transformMode: "creative_remix",
      treatmentLabel: "High-Energy Creative Remix",
      viewerCuriosity: `Poses the exact unanswered question the video resolves about "${topic}".`,
      mainFocalPoint: "Expressive subject framing with bold bottom typography bar.",
      headlineText: custom || "WORTH IT?",
      badgeText: "HONEST TEST",
      colorDirection: "Warm luxury/documentary contrast for mobile clarity.",
      composition: "Centered expressive framing with clean bottom safe-area question.",
      whyViewerClicks: "Short 2-word question reads instantly even on tiny mobile screens.",
      truthfulnessCheck: `The video directly answers this question about "${topic}".`,
      stylePreset: "high_energy_challenge",
      textPlacement: "bottom",
    },
  ];
}

export async function generateThumbnailConcepts(input: ThumbnailConceptInput): Promise<ThumbnailConcept[]> {
  const fallback = buildFallbackThumbnailConcepts(input);
  if (!process.env.GEMINI_API_KEY) return fallback;

  try {
    const ai = getAI();
    const res = await callGenerateContentWithRetry(
      ai,
      {
        model: "gemini-2.5-flash",
        contents: [
          "You are the ThreadsWorks Image-First YouTube Thumbnail Strategist.",
          "Create FOUR genuinely distinct, truthful YouTube thumbnail concepts: (1) Curiosity, (2) Transformation/Result, (3) Strong Opinion/Conflict, (4) Question/Mystery.",
          "Rules:",
          "- Each headlineText MUST be 2 to 4 punchy words that COMPLEMENT (never copy) the YouTube video title.",
          "- Never promise results the video does not deliver. Zero misleading clickbait, fake screenshots, or fabricated earnings.",
          wrapUntrustedUserSource("thumbnail_studio_input", JSON.stringify(input)),
        ].join("\n"),
        config: {
          responseMimeType: "application/json",
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              concepts: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    conceptName: { type: Type.STRING },
                    headlineText: { type: Type.STRING },
                    badgeText: { type: Type.STRING },
                    viewerCuriosity: { type: Type.STRING },
                    whyViewerClicks: { type: Type.STRING },
                    truthfulnessCheck: { type: Type.STRING },
                  },
                  required: ["conceptName", "headlineText", "badgeText", "viewerCuriosity", "whyViewerClicks", "truthfulnessCheck"],
                },
              },
            },
            required: ["concepts"],
          },
        },
      },
      2
    );
    const parsed = JSON.parse(res.text || "{}") as { concepts?: Partial<ThumbnailConcept>[] };
    if (!Array.isArray(parsed.concepts) || parsed.concepts.length < 4) return fallback;
    return fallback.map((base, idx) => {
      const c = parsed.concepts![idx] || {};
      return {
        ...base,
        conceptName: c.conceptName?.trim() || base.conceptName,
        headlineText: input.exactText?.trim() || c.headlineText?.trim().slice(0, 32) || base.headlineText,
        badgeText: c.badgeText?.trim().slice(0, 18) || base.badgeText,
        viewerCuriosity: c.viewerCuriosity?.trim() || base.viewerCuriosity,
        whyViewerClicks: c.whyViewerClicks?.trim() || base.whyViewerClicks,
        truthfulnessCheck: c.truthfulnessCheck?.trim() || base.truthfulnessCheck,
      };
    });
  } catch {
    return fallback;
  }
}
