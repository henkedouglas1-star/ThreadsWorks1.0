export type SocialVideoType =
  | "educational"
  | "product_explainer"
  | "promotional"
  | "quote"
  | "story"
  | "list_tips"
  | "article_summary"
  | "personal_brand"
  | "offer_announcement"
  | "conversation_starting";

export const SOCIAL_VIDEO_TYPES: Array<{ id: SocialVideoType; label: string }> = [
  { id: "educational", label: "Educational video" },
  { id: "product_explainer", label: "Product explainer" },
  { id: "promotional", label: "Promotional video" },
  { id: "quote", label: "Quote video" },
  { id: "story", label: "Story video" },
  { id: "list_tips", label: "List or tips video" },
  { id: "article_summary", label: "Article summary" },
  { id: "personal_brand", label: "Personal-brand video" },
  { id: "offer_announcement", label: "Offer announcement" },
  { id: "conversation_starting", label: "Conversation-starting video" },
];

export type VideoFormatPreset = "vertical_9_16" | "square_1_1" | "landscape_16_9";

export const VIDEO_FORMAT_PRESETS: Record<
  VideoFormatPreset,
  { label: string; width: number; height: number; safeMarginPct: number }
> = {
  vertical_9_16: { label: "Vertical Social (9:16)", width: 720, height: 1280, safeMarginPct: 10 },
  square_1_1: { label: "Square Social (1:1)", width: 900, height: 900, safeMarginPct: 8 },
  landscape_16_9: { label: "Landscape (16:9)", width: 1280, height: 720, safeMarginPct: 8 },
};

export type FreeMotionEffect =
  | "ken_burns"
  | "pan"
  | "zoom"
  | "fade"
  | "slide"
  | "wipe"
  | "scale"
  | "parallax"
  | "blur_reveal"
  | "color_overlay";

export const FREE_MOTION_EFFECTS: Array<{ id: FreeMotionEffect; label: string }> = [
  { id: "ken_burns", label: "Ken Burns" },
  { id: "pan", label: "Smooth Pan" },
  { id: "zoom", label: "Slow Zoom" },
  { id: "fade", label: "Fade" },
  { id: "slide", label: "Slide" },
  { id: "wipe", label: "Wipe" },
  { id: "scale", label: "Scale Pop" },
  { id: "parallax", label: "Parallax" },
  { id: "blur_reveal", label: "Blur Reveal" },
  { id: "color_overlay", label: "Color Overlay" },
];

export interface VideoScene {
  id: string;
  durationSec: number;
  heading: string;
  subheading: string;
  captionText: string;
  voiceoverSegment: string;
  visualDirection: string;
  imageDataUrl?: string;
  backgroundColor: string;
  accentColor: string;
  motionEffect: FreeMotionEffect;
  transition: "fade" | "slide" | "cut";
  ctaText?: string;
}

export interface SocialVideoProject {
  id: string;
  title: string;
  sourceIdea: string;
  videoType: SocialVideoType;
  format: VideoFormatPreset;
  targetDurationSec: 15 | 30 | 60;
  openingHook: string;
  voiceoverScript: string;
  closingCta: string;
  suggestedThumbnail: string;
  accessibilityDescription: string;
  suggestedSocialCaption: string;
  logoDataUrl?: string;
  audioDataUrl?: string;
  scenes: VideoScene[];
  status: "draft" | "rendered" | "scheduled";
  createdAt: string;
  updatedAt: string;
}
