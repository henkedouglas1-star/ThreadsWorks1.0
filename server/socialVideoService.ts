import { randomUUID } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { Type, ThinkingLevel } from "@google/genai";
import { getAI, callGenerateContentWithRetry } from "./geminiClient";
import { wrapUntrustedUserSource } from "./productworksService";
import type {
  SocialVideoProject,
  SocialVideoType,
  VideoFormatPreset,
  VideoScene,
} from "../src/types/socialVideo";

export interface SocialVideoStore {
  list(uid: string): Promise<SocialVideoProject[]>;
  get(uid: string, id: string): Promise<SocialVideoProject | null>;
  save(uid: string, project: SocialVideoProject): Promise<SocialVideoProject>;
  delete(uid: string, id: string): Promise<boolean>;
}

export function createInMemorySocialVideoStore(): SocialVideoStore {
  const map = new Map<string, Map<string, SocialVideoProject>>();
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

export function createFirestoreSocialVideoStore(db: Firestore): SocialVideoStore {
  const col = (uid: string) => db.collection("users").doc(uid).collection("social_video_projects");
  return {
    async list(uid) {
      const snap = await col(uid).orderBy("updatedAt", "desc").limit(50).get();
      return snap.docs.map(d => d.data() as SocialVideoProject);
    },
    async get(uid, id) {
      const snap = await col(uid).doc(id).get();
      return snap.exists ? (snap.data() as SocialVideoProject) : null;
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

export interface StoryboardInput {
  sourceIdea: string;
  videoType: SocialVideoType;
  format: VideoFormatPreset;
  targetDurationSec: 15 | 30 | 60;
  audience?: string;
  offer?: string;
  tone?: string;
  cta?: string;
}

export function buildFallbackVideoProject(input: StoryboardInput): SocialVideoProject {
  const now = new Date().toISOString();
  const idea = input.sourceIdea.trim();
  const audience = input.audience?.trim() || "creators";
  const cta = input.cta?.trim() || "Reply with your thoughts or save this for later";
  const sceneCount = input.targetDurationSec === 15 ? 3 : input.targetDurationSec === 60 ? 6 : 4;
  const perScene = Math.max(3, Math.round(input.targetDurationSec / sceneCount));

  const scenes: VideoScene[] = [
    {
      id: `scene-1-${randomUUID().slice(0, 6)}`,
      durationSec: perScene,
      heading: idea.slice(0, 56),
      subheading: `For ${audience}`,
      captionText: `Here is the simplest way to think about ${idea.slice(0, 60)}.`,
      voiceoverSegment: `Most ${audience} overcomplicate ${idea}. Let's make it practical.`,
      visualDirection: "Clean high-contrast portrait or workspace shot with bold typography.",
      backgroundColor: "#0F172A",
      accentColor: "#38BDF8",
      motionEffect: "ken_burns",
      transition: "fade",
    },
    {
      id: `scene-2-${randomUUID().slice(0, 6)}`,
      durationSec: perScene,
      heading: "Why most attempts stall",
      subheading: "The hidden bottleneck",
      captionText: "Clarity beats volume every single time.",
      voiceoverSegment: "The real bottleneck isn't effort—it's trying to do five things instead of one repeatable step.",
      visualDirection: "Close-up detail shot or minimal dark graphic with clean contrast.",
      backgroundColor: "#1E1B4B",
      accentColor: "#A78BFA",
      motionEffect: "zoom",
      transition: "slide",
    },
    {
      id: `scene-3-${randomUUID().slice(0, 6)}`,
      durationSec: perScene,
      heading: "The practical next step",
      subheading: "Apply this today",
      captionText: `Pick one concrete action tied to ${idea.slice(0, 45)} and ship it today.`,
      voiceoverSegment: `Start with one small, concrete step on ${idea} and notice how much lighter momentum feels.`,
      visualDirection: "Bright, encouraging framing with clear step callout.",
      backgroundColor: "#064E3B",
      accentColor: "#34D399",
      motionEffect: "pan",
      transition: "fade",
      ctaText: sceneCount === 3 ? cta : undefined,
    },
  ];

  if (sceneCount >= 4) {
    scenes.push({
      id: `scene-4-${randomUUID().slice(0, 6)}`,
      durationSec: perScene,
      heading: "Your turn",
      subheading: input.offer ? `Explore ${input.offer}` : "Start the conversation",
      captionText: cta,
      voiceoverSegment: cta,
      visualDirection: "Clean closing frame with brand colors and clear CTA.",
      backgroundColor: "#111827",
      accentColor: "#F59E0B",
      motionEffect: "scale",
      transition: "fade",
      ctaText: cta,
    });
  }

  return {
    id: `vid-${randomUUID().slice(0, 12)}`,
    title: `${idea.slice(0, 52)} (${input.targetDurationSec}s)`,
    sourceIdea: idea,
    videoType: input.videoType,
    format: input.format,
    targetDurationSec: input.targetDurationSec,
    openingHook: scenes[0].captionText,
    voiceoverScript: scenes.map(s => s.voiceoverSegment).join(" "),
    closingCta: cta,
    suggestedThumbnail: `High-contrast frame featuring "${scenes[0].heading}" with clean negative space.`,
    accessibilityDescription: `Short ${input.targetDurationSec}-second social video about ${idea} with on-screen captions and clear call to action.`,
    suggestedSocialCaption: `${idea}\n\n${cta}`,
    scenes,
    status: "draft",
    createdAt: now,
    updatedAt: now,
  };
}

export async function generateVideoStoryboard(input: StoryboardInput): Promise<SocialVideoProject> {
  const fallback = buildFallbackVideoProject(input);
  if (!process.env.GEMINI_API_KEY) return fallback;

  try {
    const ai = getAI();
    const res = await callGenerateContentWithRetry(
      ai,
      {
        model: "gemini-2.5-flash",
        contents: [
          "You are the ThreadsWorks Social Video Script & Storyboard Director.",
          "Write a concise, natural, human short-form social video script and scene-by-scene storyboard.",
          "Rules: Fit the target duration (15s/30s/60s). Avoid generic AI filler, invented stats, fake testimonials, or unsupported claims.",
          wrapUntrustedUserSource("social_video_input", JSON.stringify(input)),
        ].join("\n"),
        config: {
          responseMimeType: "application/json",
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              openingHook: { type: Type.STRING },
              voiceoverScript: { type: Type.STRING },
              closingCta: { type: Type.STRING },
              suggestedThumbnail: { type: Type.STRING },
              accessibilityDescription: { type: Type.STRING },
              suggestedSocialCaption: { type: Type.STRING },
              scenes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    durationSec: { type: Type.NUMBER },
                    heading: { type: Type.STRING },
                    subheading: { type: Type.STRING },
                    captionText: { type: Type.STRING },
                    voiceoverSegment: { type: Type.STRING },
                    visualDirection: { type: Type.STRING },
                    ctaText: { type: Type.STRING },
                  },
                  required: ["durationSec", "heading", "subheading", "captionText", "voiceoverSegment", "visualDirection"],
                },
              },
            },
            required: ["title", "openingHook", "voiceoverScript", "closingCta", "suggestedThumbnail", "accessibilityDescription", "suggestedSocialCaption", "scenes"],
          },
        },
      },
      2
    );

    const parsed = JSON.parse(res.text || "{}") as Partial<SocialVideoProject>;
    const palette = ["#0F172A", "#1E1B4B", "#064E3B", "#111827", "#1F2937"];
    const accents = ["#38BDF8", "#A78BFA", "#34D399", "#F59E0B", "#FB7185"];
    const motions: VideoScene["motionEffect"][] = ["ken_burns", "zoom", "pan", "scale", "fade"];

    const scenes: VideoScene[] =
      Array.isArray(parsed.scenes) && parsed.scenes.length >= 2
        ? parsed.scenes.slice(0, 8).map((s, idx) => ({
            id: `scene-${idx + 1}-${randomUUID().slice(0, 6)}`,
            durationSec: Math.max(2, Math.min(15, Math.round(Number(s.durationSec) || 5))),
            heading: String(s.heading || "").slice(0, 80),
            subheading: String(s.subheading || "").slice(0, 100),
            captionText: String(s.captionText || "").slice(0, 160),
            voiceoverSegment: String(s.voiceoverSegment || "").slice(0, 260),
            visualDirection: String(s.visualDirection || "").slice(0, 180),
            backgroundColor: palette[idx % palette.length],
            accentColor: accents[idx % accents.length],
            motionEffect: motions[idx % motions.length],
            transition: idx === 0 ? "fade" : "slide",
            ...(s.ctaText ? { ctaText: String(s.ctaText).slice(0, 80) } : {}),
          }))
        : fallback.scenes;

    return {
      ...fallback,
      title: parsed.title?.trim() || fallback.title,
      openingHook: parsed.openingHook?.trim() || fallback.openingHook,
      voiceoverScript: parsed.voiceoverScript?.trim() || fallback.voiceoverScript,
      closingCta: parsed.closingCta?.trim() || fallback.closingCta,
      suggestedThumbnail: parsed.suggestedThumbnail?.trim() || fallback.suggestedThumbnail,
      accessibilityDescription: parsed.accessibilityDescription?.trim() || fallback.accessibilityDescription,
      suggestedSocialCaption: parsed.suggestedSocialCaption?.trim() || fallback.suggestedSocialCaption,
      scenes,
    };
  } catch {
    return fallback;
  }
}
