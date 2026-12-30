export type ThumbnailTransformMode =
  | "enhance"
  | "transform"
  | "thumbnailize"
  | "inspire"
  | "creative_remix";

export const THUMBNAIL_TRANSFORM_MODES: Array<{ id: ThumbnailTransformMode; label: string; description: string }> = [
  { id: "enhance", label: "Enhance", description: "Sharpen, boost lighting/contrast, crop focal point, and preserve original scene." },
  { id: "transform", label: "Transform", description: "Dramatic lighting, color grading, and environmental mood shift while keeping subject." },
  { id: "thumbnailize", label: "Thumbnailize", description: "YouTube-optimized focal zoom, strong contrast, and clean negative space for big text." },
  { id: "inspire", label: "Inspire", description: "Use the photo as visual inspiration for fresh composition and color tension." },
  { id: "creative_remix", label: "Creative Remix", description: "Bold stylistic interpretations (cinematic, high-energy, documentary, dark dramatic)." },
];

export type SubjectFidelityLevel =
  | "preserve_exact"
  | "preserve_identity"
  | "light_creative"
  | "strong_remix"
  | "loose_inspiration";

export const SUBJECT_FIDELITY_OPTIONS: Array<{ id: SubjectFidelityLevel; label: string }> = [
  { id: "preserve_exact", label: "Preserve subject exactly" },
  { id: "preserve_identity", label: "Preserve identity & major features" },
  { id: "light_creative", label: "Light creative transformation" },
  { id: "strong_remix", label: "Strong creative remix" },
  { id: "loose_inspiration", label: "Use image as loose inspiration" },
];

export type ThumbnailStylePreset =
  | "bold_creator"
  | "clean_educational"
  | "luxury_business"
  | "high_energy_challenge"
  | "documentary"
  | "minimal_expert"
  | "dark_cinematic"
  | "bright_personal_brand";

export const THUMBNAIL_STYLE_PRESETS: Array<{
  id: ThumbnailStylePreset;
  label: string;
  textColor: string;
  highlightColor: string;
  tintColor: string;
  contrast: number;
  saturation: number;
}> = [
  { id: "bold_creator", label: "Bold Creator", textColor: "#FFFFFF", highlightColor: "#EF4444", tintColor: "#0F172A", contrast: 1.18, saturation: 1.2 },
  { id: "clean_educational", label: "Clean Educational", textColor: "#FFFFFF", highlightColor: "#0284C7", tintColor: "#0C4A6E", contrast: 1.1, saturation: 1.08 },
  { id: "luxury_business", label: "Luxury Business", textColor: "#FDE68A", highlightColor: "#92400E", tintColor: "#1C1917", contrast: 1.15, saturation: 0.95 },
  { id: "high_energy_challenge", label: "High-Energy Challenge", textColor: "#FEF08A", highlightColor: "#DC2626", tintColor: "#1E1B4B", contrast: 1.25, saturation: 1.3 },
  { id: "documentary", label: "Documentary", textColor: "#F8FAFC", highlightColor: "#334155", tintColor: "#09090B", contrast: 1.16, saturation: 0.85 },
  { id: "minimal_expert", label: "Minimal Expert", textColor: "#FFFFFF", highlightColor: "#4F46E5", tintColor: "#111827", contrast: 1.08, saturation: 1.0 },
  { id: "dark_cinematic", label: "Dark Cinematic", textColor: "#FFFFFF", highlightColor: "#0EA5E9", tintColor: "#020617", contrast: 1.22, saturation: 1.1 },
  { id: "bright_personal_brand", label: "Bright Personal Brand", textColor: "#FFFFFF", highlightColor: "#10B981", tintColor: "#064E3B", contrast: 1.12, saturation: 1.18 },
];

export type ThumbnailConceptAngle =
  | "curiosity"
  | "transformation"
  | "opinion_conflict"
  | "question_mystery";

export interface ThumbnailConcept {
  id: string;
  angle: ThumbnailConceptAngle;
  conceptName: string;
  transformMode: ThumbnailTransformMode;
  treatmentLabel: string;
  viewerCuriosity: string;
  mainFocalPoint: string;
  headlineText: string;
  badgeText: string;
  colorDirection: string;
  composition: string;
  whyViewerClicks: string;
  truthfulnessCheck: string;
  stylePreset: ThumbnailStylePreset;
  textPlacement: "left" | "right" | "bottom";
}

export interface ThumbnailWarning {
  severity: "warning" | "error";
  code: string;
  message: string;
}

export interface ThumbnailEditorSettings {
  transformMode: ThumbnailTransformMode;
  fidelity: SubjectFidelityLevel;
  stylePreset: ThumbnailStylePreset;
  headlineText: string;
  badgeText: string;
  textColor: string;
  highlightColor: string;
  outlineColor: string;
  fontSize: number;
  textPlacement: "left" | "right" | "bottom";
  zoom: number;
  contrast: number;
  saturation: number;
  brightness: number;
  backgroundBlurPx: number;
  showHighlightBox: boolean;
  showArrowEmphasis: boolean;
}

export interface ThumbnailProject {
  id: string;
  videoTitle: string;
  videoTopic: string;
  videoDescription: string;
  targetAudience: string;
  mainPromise: string;
  desiredEmotion: string;
  transformMode: ThumbnailTransformMode;
  fidelity: SubjectFidelityLevel;
  concepts: ThumbnailConcept[];
  selectedConceptId?: string;
  editor: ThumbnailEditorSettings;
  warnings: ThumbnailWarning[];
  createdAt: string;
  updatedAt: string;
}
