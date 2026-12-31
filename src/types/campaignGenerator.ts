export type CampaignSourceType =
  | "blank_idea"
  | "topic_keyword"
  | "pasted_text"
  | "existing_post"
  | "existing_article"
  | "product_offer"
  | "saved_asset";

export type CampaignObjective =
  | "website_traffic"
  | "brand_authority"
  | "reach"
  | "engagement"
  | "education"
  | "lead_generation"
  | "sales"
  | "product_launch"
  | "community_building";

export const CAMPAIGN_OBJECTIVES: Array<{ id: CampaignObjective; label: string }> = [
  { id: "website_traffic", label: "Website traffic" },
  { id: "brand_authority", label: "Brand authority" },
  { id: "reach", label: "Reach" },
  { id: "engagement", label: "Engagement" },
  { id: "education", label: "Education" },
  { id: "lead_generation", label: "Lead generation" },
  { id: "sales", label: "Sales" },
  { id: "product_launch", label: "Product launch" },
  { id: "community_building", label: "Community building" },
];

export type CampaignAssetType =
  | "threads_post"
  | "educational_post"
  | "conversation_starter"
  | "story_post"
  | "promotional_post"
  | "article_guide"
  | "image_prompt"
  | "comment_response"
  | "dm_response"
  | "cta_variation"
  | "faq_item"
  | "promo_summary";

export const CAMPAIGN_ASSET_TYPES: Array<{
  id: CampaignAssetType;
  label: string;
  targetGenerator: string;
}> = [
  { id: "threads_post", label: "Threads Posts", targetGenerator: "Post Generator" },
  { id: "educational_post", label: "Educational Posts", targetGenerator: "Post Generator" },
  { id: "conversation_starter", label: "Conversation Starters", targetGenerator: "Post Generator" },
  { id: "story_post", label: "Story-Based Posts", targetGenerator: "Post Generator" },
  { id: "promotional_post", label: "Promotional Posts", targetGenerator: "Post Generator" },
  { id: "article_guide", label: "Article / SEO Guide", targetGenerator: "Article Generator" },
  { id: "image_prompt", label: "Image Prompts", targetGenerator: "AI Visual Studio" },
  { id: "comment_response", label: "Comment Responses", targetGenerator: "Comment Responder" },
  { id: "dm_response", label: "DM Responses", targetGenerator: "DM Responder" },
  { id: "cta_variation", label: "CTA Variations", targetGenerator: "Post Generator" },
  { id: "faq_item", label: "FAQ Content", targetGenerator: "Article Generator" },
  { id: "promo_summary", label: "Short Promotional Summary", targetGenerator: "Post Generator" },
];

export interface CampaignSourceInput {
  plan?: import("../../server/campaignPlanning").Plan;
  sourceType: CampaignSourceType;
  campaignName: string;
  mainIdea: string;
  audience: string;
  desiredTransformation: string;
  offer: string;
  objective: CampaignObjective;
  tone: string;
  cta: string;
  durationDays: number;
  cadence: string;
  sourceMaterial?: string;
  restrictions?: string;
  sourceAssetId?: string;
}

export interface CampaignBrief {
  coreMessage: string;
  audienceProblem: string;
  desiredTransformation: string;
  mainPromise: string;
  contentAngle: string;
  supportingPoints: string[];
  contentPillars: string[];
  emotionalDirection: string;
  offerPositioning: string;
  ctaStrategy: string;
  conversationStrategy: string;
  recommendedSequence: string[];
}

export interface CampaignAssetRecord {
  id: string;
  campaignId: string;
  sourceAssetId?: string;
  assetType: CampaignAssetType;
  platform: "threads" | "blog" | "visual" | "dm" | "multi";
  title: string;
  body: string;
  tone: string;
  status: "ready" | "failed" | "scheduled" | "published";
  approvalStatus: "draft" | "approved";
  scheduledDate?: string;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CampaignQualityWarning {
  severity: "warning" | "error";
  code: string;
  message: string;
}

export interface CampaignRecord {
  id: string;
  status: "draft" | "paused" | "active" | "completed" | "archived";
  source: CampaignSourceInput;
  brief: CampaignBrief | null;
  assets: CampaignAssetRecord[];
  createdAt: string;
  updatedAt: string;
}
