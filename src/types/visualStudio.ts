export type VisualImageMode =
  | "photorealistic_live_action"
  | "3d_render"
  | "cinematic_scene"
  | "product_photography"
  | "editorial_photography"
  | "illustration"
  | "minimal_graphic"
  | "branded_marketing_visual"
  | "concept_art"
  | "social_media_graphic"
  | "blog_featured_image";

export type VisualAspectRatio = "1:1" | "4:5" | "9:16" | "16:9" | "3:2" | "2:3";

export interface VisualModeOption {
  id: VisualImageMode;
  label: string;
  shortDescription: string;
  defaultAspectRatio: VisualAspectRatio;
}

export const VISUAL_IMAGE_MODES: VisualModeOption[] = [
  {
    id: "photorealistic_live_action",
    label: "Photorealistic Live-Action",
    shortDescription: "Natural photography with real-world lighting, cameras, and human subjects.",
    defaultAspectRatio: "4:5",
  },
  {
    id: "3d_render",
    label: "3D Render",
    shortDescription: "Dimensional objects, realistic materials, studio reflections, and depth.",
    defaultAspectRatio: "1:1",
  },
  {
    id: "cinematic_scene",
    label: "Cinematic Scene",
    shortDescription: "Story-driven wide framing, dramatic atmosphere, and film lighting.",
    defaultAspectRatio: "16:9",
  },
  {
    id: "product_photography",
    label: "Product Photography",
    shortDescription: "Clean commercial framing with studio highlights and surface reflections.",
    defaultAspectRatio: "1:1",
  },
  {
    id: "editorial_photography",
    label: "Editorial Photography",
    shortDescription: "Magazine-grade lifestyle and portrait storytelling.",
    defaultAspectRatio: "4:5",
  },
  {
    id: "illustration",
    label: "Illustration",
    shortDescription: "Expressive custom artwork with clean shapes and stylized texture.",
    defaultAspectRatio: "4:5",
  },
  {
    id: "minimal_graphic",
    label: "Minimal Graphic",
    shortDescription: "Uncluttered geometric composition with generous negative space for text.",
    defaultAspectRatio: "1:1",
  },
  {
    id: "branded_marketing_visual",
    label: "Branded Marketing Visual",
    shortDescription: "Campaign-ready hero visual aligned with your brand palette and offer.",
    defaultAspectRatio: "4:5",
  },
  {
    id: "concept_art",
    label: "Concept Art",
    shortDescription: "Imaginative environments, world-building, and atmospheric visual studies.",
    defaultAspectRatio: "16:9",
  },
  {
    id: "social_media_graphic",
    label: "Social Media Graphic",
    shortDescription: "Scroll-stopping feed visual sized for Threads and social sharing.",
    defaultAspectRatio: "4:5",
  },
  {
    id: "blog_featured_image",
    label: "Blog / Article Featured Image",
    shortDescription: "Wide editorial header artwork designed for articles and guides.",
    defaultAspectRatio: "16:9",
  },
];

export interface LiveActionActorConfig {
  enabled: boolean;
  peopleCount: string;
  approximateAge: string;
  appearance: string;
  clothing: string;
  pose: string;
  facialExpression: string;
  action: string;
  bodyLanguage: string;
  cameraRelationship: string;
  emotionalMood: string;
  sceneRole: string;
  preserveConsistency: boolean;
}

export interface ThreeDOutputConfig {
  materials: string[];
  lightingStyle: string;
  shadowsAndReflections: string;
  cameraAngle: string;
  depthOfField: string;
  composition: string;
}

export interface PlaceEnvironmentConfig {
  placeName: string;
  locationType: string;
  setting: "indoor" | "outdoor" | "mixed";
  architecture: string;
  backgroundDetails: string;
  timeOfDay: string;
  season: string;
  weather: string;
  lighting: string;
  atmosphere: string;
  visualReferences: string;
}

export interface VisualSceneBrief {
  improvedPrompt: string;
  subject: string;
  action: string;
  environment: string;
  composition: string;
  camera: string;
  lighting: string;
  colorPalette: string;
  materials: string;
  style: string;
  mood: string;
  textInstructions: string;
  outputFormat: VisualAspectRatio;
  negativeGuidance: string;
  qualityChecks: string[];
}

export type TextOverlayPreset =
  | "headline"
  | "subheadline"
  | "caption"
  | "cta"
  | "badge"
  | "price_label"
  | "product_name"
  | "quote_card"
  | "promotional_graphic";

export interface TextOverlayLayer {
  enabled: boolean;
  preset: TextOverlayPreset;
  headline: string;
  subheadline: string;
  badgeText: string;
  ctaText: string;
  fontFamily: "Inter, system-ui, sans-serif" | "Georgia, serif" | "'Courier New', monospace";
  fontSize: number;
  fontWeight: "400" | "600" | "700" | "800";
  textColor: string;
  alignment: "left" | "center" | "right";
  lineSpacing: number;
  backgroundStyle: "none" | "pill" | "scrim" | "card";
  backgroundColor: string;
  backgroundOpacity: number;
  position: "top" | "center" | "bottom";
  safeAreaMarginPct: number;
}

export interface OverlayValidationIssue {
  severity: "warning" | "error";
  code: string;
  message: string;
}

export interface VisualAssetDescription {
  plainLanguageDescription: string;
  altText: string;
  shortSocialCaption: string;
  seoDescription: string;
  suggestedFilename: string;
  tags: string[];
  postContext: string;
  articleContext: string;
}

export interface VisualBrandContext {
  useBrand: boolean;
  brandName?: string;
  niche?: string;
  audience?: string;
  offer?: string;
  tone?: string;
  primaryColor?: string;
  accentColor?: string;
}

export interface ReferenceImageInput {
  name: string;
  mimeType: string;
  dataBase64: string;
  width?: number;
  height?: number;
}

export interface VisualStudioCapabilities {
  provider: string;
  model: string;
  configured: boolean;
  supportsReferenceImages: boolean;
  supportsInpainting: boolean;
  supportsOutpainting: boolean;
  supportsBackgroundRemoval: boolean;
  supportsUpscaling: boolean;
  supportsDeterministicTextOverlay: boolean;
  supportedAspectRatios: VisualAspectRatio[];
  maxReferenceImageBytes: number;
  maxReferenceImages: number;
  allowedReferenceMimeTypes: string[];
  honestResolutionNote: string;
  allowance?: {
    limit: number;
    period: string;
    start: string;
    end: string;
    usedInCurrentPeriod: boolean;
    estimatedCostNote: string;
  };
}

export interface VisualAssetRecord {
  id: string;
  postId: string;
  createdAt?: string;
  width?: number;
  height?: number;
  resolutionLabel?: string;
  mode?: VisualImageMode;
  aspectRatio?: VisualAspectRatio;
  parentAssetId?: string;
  variationType?: string;
  favorite?: boolean;
  promptSummary?: string;
  description?: VisualAssetDescription;
  attachedTo?: {
    type: "post" | "article" | "campaign";
    targetId?: string;
    label?: string;
  };
}

export const DEFAULT_QUALITY_CHECKLIST: string[] = [
  "Check hands, fingers, and human anatomy for natural proportions",
  "Inspect faces and eyes for clarity and realistic symmetry",
  "Verify objects and props have clean, undistorted geometry",
  "Confirm no unwanted or garbled AI-rendered text appears in the image",
  "Ensure main subjects are not awkwardly cropped at edges",
  "Check for unwanted duplicate people or floating limbs",
  "Confirm lighting, shadows, and reflections match across the scene",
  "Verify sharp focus on the primary subject without unintended blur",
  "Confirm framing fits the selected aspect ratio and safe-area margins",
];

export const DEFAULT_TEXT_OVERLAY: TextOverlayLayer = {
  enabled: false,
  preset: "headline",
  headline: "",
  subheadline: "",
  badgeText: "",
  ctaText: "",
  fontFamily: "Inter, system-ui, sans-serif",
  fontSize: 48,
  fontWeight: "700",
  textColor: "#FFFFFF",
  alignment: "center",
  lineSpacing: 1.25,
  backgroundStyle: "scrim",
  backgroundColor: "#0F172A",
  backgroundOpacity: 0.72,
  position: "bottom",
  safeAreaMarginPct: 8,
};

export const DEFAULT_ACTOR_CONFIG: LiveActionActorConfig = {
  enabled: false,
  peopleCount: "1",
  approximateAge: "",
  appearance: "",
  clothing: "",
  pose: "",
  facialExpression: "",
  action: "",
  bodyLanguage: "",
  cameraRelationship: "looking naturally toward camera",
  emotionalMood: "confident and approachable",
  sceneRole: "primary subject",
  preserveConsistency: false,
};

export const DEFAULT_3D_CONFIG: ThreeDOutputConfig = {
  materials: ["glass", "metal"],
  lightingStyle: "soft studio key light with rim highlight",
  shadowsAndReflections: "grounded soft contact shadows with crisp surface reflections",
  cameraAngle: "three-quarter hero angle",
  depthOfField: "subtle shallow depth of field",
  composition: "centered hero product composition with clean negative space",
};

export const DEFAULT_PLACE_CONFIG: PlaceEnvironmentConfig = {
  placeName: "",
  locationType: "",
  setting: "indoor",
  architecture: "",
  backgroundDetails: "",
  timeOfDay: "golden hour",
  season: "",
  weather: "clear",
  lighting: "natural directional window light",
  atmosphere: "clean, inviting, authentic",
  visualReferences: "",
};
