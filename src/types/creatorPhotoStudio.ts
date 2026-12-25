export type CreatorPhotoMode =
  | "auto"
  | "brand_my_photo"
  | "make_a_statement"
  | "tell_a_story"
  | "teach_a_lesson"
  | "start_a_conversation"
  | "announce_something"
  | "promote_an_offer"
  | "share_opinion"
  | "behind_the_scenes"
  | "quote_card"
  | "carousel"
  | "turn_into_video"
  | "profile_banner"
  | "seasonal_post";

export const CREATOR_PHOTO_MODES: Array<{ id: CreatorPhotoMode; label: string; group: "auto" | "core" | "extended" }> = [
  { id: "auto", label: "Auto Mode (Recommended)", group: "auto" },
  { id: "brand_my_photo", label: "Brand My Photo", group: "core" },
  { id: "make_a_statement", label: "Make a Statement", group: "core" },
  { id: "tell_a_story", label: "Tell a Story", group: "core" },
  { id: "teach_a_lesson", label: "Teach a Lesson", group: "core" },
  { id: "start_a_conversation", label: "Start a Conversation", group: "core" },
  { id: "announce_something", label: "Announce Something", group: "core" },
  { id: "promote_an_offer", label: "Promote an Offer", group: "core" },
  { id: "share_opinion", label: "Share an Opinion", group: "extended" },
  { id: "behind_the_scenes", label: "Behind the Scenes", group: "extended" },
  { id: "quote_card", label: "Create a Quote Card", group: "extended" },
  { id: "carousel", label: "Create a Carousel", group: "extended" },
  { id: "turn_into_video", label: "Turn It Into a Video", group: "extended" },
  { id: "profile_banner", label: "Profile or Banner Image", group: "extended" },
  { id: "seasonal_post", label: "Seasonal Post", group: "extended" },
];

export type PhotoDesignPreset =
  | "clean_creator"
  | "bold_statement"
  | "editorial_portrait"
  | "quote_card"
  | "educational_tip"
  | "product_announcement"
  | "offer_graphic"
  | "conversation_starter"
  | "story_format"
  | "seasonal_design";

export const PHOTO_DESIGN_PRESETS: Array<{ id: PhotoDesignPreset; label: string; textColor: string; scrimColor: string; frameBorder: boolean }> = [
  { id: "clean_creator", label: "Clean Creator", textColor: "#FFFFFF", scrimColor: "#0F172A", frameBorder: false },
  { id: "bold_statement", label: "Bold Statement", textColor: "#FACC15", scrimColor: "#09090B", frameBorder: true },
  { id: "editorial_portrait", label: "Editorial Portrait", textColor: "#F8FAFC", scrimColor: "#1E293B", frameBorder: true },
  { id: "quote_card", label: "Quote Card", textColor: "#FFFFFF", scrimColor: "#312E81", frameBorder: true },
  { id: "educational_tip", label: "Educational Tip", textColor: "#ECFEFF", scrimColor: "#164E63", frameBorder: false },
  { id: "product_announcement", label: "Product Announcement", textColor: "#FFFFFF", scrimColor: "#14532D", frameBorder: true },
  { id: "offer_graphic", label: "Offer Graphic", textColor: "#FEF3C7", scrimColor: "#451A03", frameBorder: true },
  { id: "conversation_starter", label: "Conversation Starter", textColor: "#FFFFFF", scrimColor: "#4C1D95", frameBorder: false },
  { id: "story_format", label: "Story Format", textColor: "#FFFFFF", scrimColor: "#0F172A", frameBorder: false },
  { id: "seasonal_design", label: "Seasonal Design", textColor: "#FFFBEB", scrimColor: "#7C2D12", frameBorder: true },
];

export type PhotoPlatformFormat =
  | "threads_post"
  | "instagram_feed"
  | "instagram_story"
  | "instagram_carousel"
  | "profile_image"
  | "banner_cover"
  | "article_featured";

export const PHOTO_PLATFORM_FORMATS: Record<
  PhotoPlatformFormat,
  { label: string; width: number; height: number }
> = {
  threads_post: { label: "Threads Post (4:5)", width: 1080, height: 1350 },
  instagram_feed: { label: "Instagram Feed (1:1)", width: 1080, height: 1080 },
  instagram_story: { label: "Instagram Story (9:16)", width: 1080, height: 1920 },
  instagram_carousel: { label: "Instagram Carousel (4:5)", width: 1080, height: 1350 },
  profile_image: { label: "Profile Image (1:1)", width: 800, height: 800 },
  banner_cover: { label: "Banner / Cover (16:9)", width: 1600, height: 900 },
  article_featured: { label: "Article Featured (16:9)", width: 1600, height: 900 },
};

export interface PhotoCreativeConcept {
  id: string;
  conceptName: string;
  recommendedMode: Exclude<CreatorPhotoMode, "auto">;
  whyRecommended: string;
  visualDirection: string;
  mainStatement: string;
  supportingLine: string;
  captionDirection: string;
  audienceOutcome: string;
  conversationGoal: string;
  ctaDirection: string;
  recommendedFormats: PhotoPlatformFormat[];
  threadsPost: string;
  instagramCaption: string;
  storyText: string;
  carouselSlides: string[];
  conversationQuestion: string;
  altText: string;
  imageDescription: string;
  suggestedFilename: string;
  suggestedTags: string[];
}

export interface PhotoDesignSettings {
  preset: PhotoDesignPreset;
  format: PhotoPlatformFormat;
  headline: string;
  subheadline: string;
  badgeText: string;
  ctaText: string;
  brandName: string;
  textColor: string;
  scrimColor: string;
  scrimOpacity: number;
  fontSize: number;
  alignment: "left" | "center" | "right";
  position: "top" | "center" | "bottom";
  frameBorder: boolean;
  zoom: number;
  rotationDeg: 0 | 90 | 180 | 270;
  safeMarginPct: number;
}

export interface CreatorPhotoVersionSnapshot {
  versionId: string;
  savedAt: string;
  label: string;
  design: PhotoDesignSettings;
  threadsPost: string;
  instagramCaption: string;
}

export interface CreatorPhotoProject {
  id: string;
  title: string;
  mode: CreatorPhotoMode;
  meaningInput: string;
  audience: string;
  offer: string;
  tone: string;
  hasPhoto: boolean;
  selectedConceptId?: string;
  concepts: PhotoCreativeConcept[];
  design: PhotoDesignSettings;
  threadsPost: string;
  instagramCaption: string;
  storyText: string;
  conversationQuestion: string;
  altText: string;
  versions: CreatorPhotoVersionSnapshot[];
  status: "draft" | "saved" | "archived";
  createdAt: string;
  updatedAt: string;
}
