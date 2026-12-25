import { randomUUID } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { Type, ThinkingLevel } from "@google/genai";
import { getAI, callGenerateContentWithRetry } from "./geminiClient";
import { wrapUntrustedUserSource } from "./productworksService";
import type {
  CreatorPhotoMode,
  CreatorPhotoProject,
  PhotoCreativeConcept,
} from "../src/types/creatorPhotoStudio";

export interface CreatorPhotoStore {
  list(uid: string): Promise<CreatorPhotoProject[]>;
  get(uid: string, id: string): Promise<CreatorPhotoProject | null>;
  save(uid: string, project: CreatorPhotoProject): Promise<CreatorPhotoProject>;
  delete(uid: string, id: string): Promise<boolean>;
}

export function createInMemoryCreatorPhotoStore(): CreatorPhotoStore {
  const map = new Map<string, Map<string, CreatorPhotoProject>>();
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

export function createFirestoreCreatorPhotoStore(db: Firestore): CreatorPhotoStore {
  const col = (uid: string) => db.collection("users").doc(uid).collection("creator_photo_projects");
  return {
    async list(uid) {
      const snap = await col(uid).orderBy("updatedAt", "desc").limit(50).get();
      return snap.docs.map(d => d.data() as CreatorPhotoProject);
    },
    async get(uid, id) {
      const snap = await col(uid).doc(id).get();
      return snap.exists ? (snap.data() as CreatorPhotoProject) : null;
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

export interface PhotoConceptInput {
  mode: CreatorPhotoMode;
  meaningInput: string;
  audience?: string;
  offer?: string;
  tone?: string;
  goal?: string;
  brandName?: string;
}

/**
 * Recommends the best mode in Auto Mode without ever inferring personal history
 * or sensitive attributes from a photo alone.
 */
export function resolveAutoPhotoMode(input: PhotoConceptInput): {
  mode: Exclude<CreatorPhotoMode, "auto">;
  reason: string;
} {
  const meaning = String(input.meaningInput || "").trim();
  if (!meaning) {
    return {
      mode: "brand_my_photo",
      reason: "No meaning context was supplied yet—starting with Brand My Photo visual styling so we never invent a personal story from your photo.",
    };
  }
  const lower = meaning.toLowerCase();
  if (/\b(launch|announc|new |event|milestone|release)\b/.test(lower)) {
    return { mode: "announce_something", reason: "Your input describes a timely announcement or milestone." };
  }
  if (/\b(offer|course|product|price|discount|coaching|buy|enroll)\b/.test(lower)) {
    return { mode: "promote_an_offer", reason: "Your input focuses on an offer or product benefit." };
  }
  if (/\b(learn|steps?|how to|framework|lessons?|tips?|mistakes?)\b/.test(lower)) {
    return { mode: "teach_a_lesson", reason: "Your input shares practical expertise that works best as an educational lesson." };
  }
  if (/\b(question|agree|debate|what do you|which one)\b/.test(lower)) {
    return { mode: "start_a_conversation", reason: "Your input invites direct replies and community dialogue." };
  }
  return {
    mode: "make_a_statement",
    reason: "A crisp creator statement paired with your photo creates immediate recognition and conversation.",
  };
}

export function buildFallbackPhotoConcepts(input: PhotoConceptInput): PhotoCreativeConcept[] {
  const auto = resolveAutoPhotoMode(input);
  const primaryMode = input.mode === "auto" ? auto.mode : input.mode;
  const meaning = input.meaningInput.trim() || "Consistent creator momentum";
  const audience = input.audience?.trim() || "creators and solo business owners";
  const offer = input.offer?.trim();
  const slug = meaning.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 36) || "creator-photo";

  const makeConcept = (
    idx: number,
    conceptName: string,
    recommendedMode: Exclude<CreatorPhotoMode, "auto">,
    whyRecommended: string,
    statement: string,
    supporting: string,
    question: string
  ): PhotoCreativeConcept => ({
    id: `concept-${idx}-${randomUUID().slice(0, 6)}`,
    conceptName,
    recommendedMode,
    whyRecommended,
    visualDirection: `Preserve your original photo identity; apply clean safe-area framing with crisp typography for "${conceptName}".`,
    mainStatement: statement,
    supportingLine: supporting,
    captionDirection: `Distinct platform-ready captions tailored for ${audience} around "${meaning}".`,
    audienceOutcome: `Clarity, recognition, and one practical takeaway around ${meaning}.`,
    conversationGoal: question,
    ctaDirection: offer ? `Invite curious readers to explore ${offer} naturally` : "Invite readers to reply with their experience",
    recommendedFormats: ["threads_post", "instagram_feed", "instagram_story"],
    threadsPost: `${statement}\n\n${supporting}\n\n${question}`,
    instagramCaption: `${statement}\n.\n${supporting}\n\nSave this reminder for later and tell me in the comments: ${question}`,
    storyText: `${statement} — ${supporting}`,
    carouselSlides: [
      statement,
      `Why this matters for ${audience}: ${supporting}`,
      `Practical next step: apply one small piece of "${meaning}" today.`,
      question,
    ],
    conversationQuestion: question,
    altText: `Creator portrait paired with text overlay reading "${statement}".`,
    imageDescription: `Branded creator visual keeping the uploaded photo intact with deterministic typography highlighting "${statement}".`,
    suggestedFilename: `${slug}-${recommendedMode}.png`,
    suggestedTags: [recommendedMode.replace(/_/g, " "), "creator", ...meaning.toLowerCase().split(/\s+/).slice(0, 3)],
  });

  return [
    makeConcept(
      1,
      "Direct Statement & Conversation",
      primaryMode,
      input.mode === "auto" ? auto.reason : `Aligned directly with your selected ${primaryMode.replace(/_/g, " ")} mode.`,
      `${meaning}: clarity beats complexity every time.`,
      `One small repeatable step beats waiting for the perfect day.`,
      `What is the one part of ${meaning} you are simplifying this week?`
    ),
    makeConcept(
      2,
      "Practical Lesson Breakdown",
      "teach_a_lesson",
      "Turns your photo into an educational anchor people save and share.",
      `A simpler way to approach ${meaning}`,
      `Focus on the single behavior that actually creates momentum for ${audience}.`,
      `Which habit around ${meaning} made the biggest difference for you?`
    ),
    makeConcept(
      3,
      "Personal Perspective & Community Prompt",
      "start_a_conversation",
      "Uses your recognizable photo to spark peer-to-peer replies without feeling like an ad.",
      `The real truth about ${meaning}`,
      `Progress feels much lighter when you stop copying everyone else's pace.`,
      `If you could give one honest tip about ${meaning}, what would it be?`
    ),
  ];
}

export async function generatePhotoConcepts(input: PhotoConceptInput): Promise<PhotoCreativeConcept[]> {
  const fallback = buildFallbackPhotoConcepts(input);
  if (!process.env.GEMINI_API_KEY || !input.meaningInput.trim()) return fallback;

  try {
    const ai = getAI();
    const res = await callGenerateContentWithRetry(
      ai,
      {
        model: "gemini-2.5-flash",
        contents: [
          "You are the ThreadsWorks Creator Photo Studio Director.",
          "Generate THREE genuinely distinct creative concepts pairing the user's supplied meaning with their photo.",
          "Rules:",
          "- Never invent personal history, emotions, locations, pricing, testimonials, or unsupported claims.",
          "- Make Threads post and Instagram caption distinctly written for each platform (never identical).",
          "- Avoid generic motivational clichés and empty 'Thoughts?' endings.",
          wrapUntrustedUserSource("creator_photo_input", JSON.stringify(input)),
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
                    whyRecommended: { type: Type.STRING },
                    mainStatement: { type: Type.STRING },
                    supportingLine: { type: Type.STRING },
                    threadsPost: { type: Type.STRING },
                    instagramCaption: { type: Type.STRING },
                    storyText: { type: Type.STRING },
                    conversationQuestion: { type: Type.STRING },
                  },
                  required: [
                    "conceptName",
                    "whyRecommended",
                    "mainStatement",
                    "supportingLine",
                    "threadsPost",
                    "instagramCaption",
                    "storyText",
                    "conversationQuestion",
                  ],
                },
              },
            },
            required: ["concepts"],
          },
        },
      },
      2
    );

    const parsed = JSON.parse(res.text || "{}") as { concepts?: Partial<PhotoCreativeConcept>[] };
    if (!Array.isArray(parsed.concepts) || parsed.concepts.length < 3) return fallback;
    return fallback.map((base, idx) => {
      const c = parsed.concepts![idx] || {};
      return {
        ...base,
        conceptName: c.conceptName?.trim() || base.conceptName,
        whyRecommended: c.whyRecommended?.trim() || base.whyRecommended,
        mainStatement: c.mainStatement?.trim() || base.mainStatement,
        supportingLine: c.supportingLine?.trim() || base.supportingLine,
        threadsPost: c.threadsPost?.trim() || base.threadsPost,
        instagramCaption: c.instagramCaption?.trim() || base.instagramCaption,
        storyText: c.storyText?.trim() || base.storyText,
        conversationQuestion: c.conversationQuestion?.trim() || base.conversationQuestion,
      };
    });
  } catch {
    return fallback;
  }
}
