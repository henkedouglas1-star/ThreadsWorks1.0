export type ContentRequestGoal =
  | "grow_audience"
  | "start_conversations"
  | "teach_solution"
  | "build_trust"
  | "inspire_action"
  | "promote_offer"
  | "generate_leads"
  | "sell_naturally"
  | "share_story"
  | "educate_customers"
  | "build_community"
  | "increase_engagement";

export const CONTENT_REQUEST_GOALS: Array<{ id: ContentRequestGoal; label: string }> = [
  { id: "grow_audience", label: "Grow an audience" },
  { id: "start_conversations", label: "Start conversations" },
  { id: "teach_solution", label: "Teach a solution" },
  { id: "build_trust", label: "Build trust" },
  { id: "inspire_action", label: "Inspire action" },
  { id: "promote_offer", label: "Promote an offer" },
  { id: "generate_leads", label: "Generate leads" },
  { id: "sell_naturally", label: "Sell naturally" },
  { id: "share_story", label: "Share a personal story" },
  { id: "educate_customers", label: "Educate customers" },
  { id: "build_community", label: "Build community" },
  { id: "increase_engagement", label: "Increase engagement" },
];

export type ContentRequestDestination =
  | "auto"
  | "post_generator"
  | "article_generator"
  | "image_generator"
  | "comment_responder"
  | "dm_responder"
  | "campaign_generator";

export const REQUEST_DESTINATION_OPTIONS: Array<{
  id: ContentRequestDestination;
  label: string;
  targetTab: string;
}> = [
  { id: "auto", label: "Auto-select best generator", targetTab: "engine" },
  { id: "post_generator", label: "Threads Post Generator", targetTab: "engine" },
  { id: "article_generator", label: "Article Generator", targetTab: "article-generator" },
  { id: "image_generator", label: "Image Generator / Visual Studio", targetTab: "library" },
  { id: "comment_responder", label: "Comment Responder", targetTab: "responder" },
  { id: "dm_responder", label: "DM Responder", targetTab: "messenger" },
  { id: "campaign_generator", label: "Full Content Campaign", targetTab: "apps" },
];

export type ContentRequestRefinement =
  | "more_specific"
  | "more_conversational"
  | "more_educational"
  | "more_entertaining"
  | "more_inspiring"
  | "more_sales_focused"
  | "more_personal";

export const REFINEMENT_ACTIONS: Array<{ id: ContentRequestRefinement; label: string }> = [
  { id: "more_specific", label: "More specific" },
  { id: "more_conversational", label: "More conversational" },
  { id: "more_educational", label: "More educational" },
  { id: "more_entertaining", label: "More entertaining" },
  { id: "more_inspiring", label: "More inspiring" },
  { id: "more_sales_focused", label: "More sales-focused" },
  { id: "more_personal", label: "More personal" },
];

export type ContentRequestStatus = "draft" | "saved" | "used" | "archived";

export interface ContentRequestInput {
  roughIdea: string;
  audience?: string;
  offer?: string;
  desiredTransformation?: string;
  mainProblem?: string;
  contentGoal: ContentRequestGoal;
  destination: ContentRequestDestination;
  sourceMaterial?: string;
  tone?: string;
  contentStyle?: string;
  cta?: string;
  thingsToInclude?: string;
  thingsToAvoid?: string;
}

export interface ContentRequestRecord {
  id: string;
  status: ContentRequestStatus;
  favorite: boolean;
  resolvedDestination: Exclude<ContentRequestDestination, "auto">;
  requestTitle: string;
  primaryObjective: string;
  targetAudience: string;
  coreTopic: string;
  audienceProblem: string;
  desiredTransformation: string;
  mainMessage: string;
  contentDirection: string;
  suggestedAngles: string[];
  voiceAndTone: string;
  requiredPoints: string[];
  thingsToAvoid: string[];
  ctaDirection: string;
  conversationDirection: string;
  qualityRequirements: string[];
  finalRequest: string;
  duplicateWarnings?: string[];
  createdAt: string;
  updatedAt: string;
}

export type ThirtyDayCategory =
  | "Education"
  | "Personal story"
  | "Opinion"
  | "Mistake"
  | "Myth"
  | "Framework"
  | "Question"
  | "Behind the scenes"
  | "Case example"
  | "Encouragement"
  | "Conversation starter"
  | "Offer-related content"
  | "Objection handling"
  | "Community-building";

export interface DailyContentRequest {
  id: string;
  dayNumber: number;
  category: ThirtyDayCategory;
  contentObjective: string;
  uniqueAngle: string;
  contentMode: string;
  hookDirection: string;
  coreLesson: string;
  conversationGoal: string;
  ctaDirection: string;
  recommendedGenerator: Exclude<ContentRequestDestination, "auto">;
  finalRequest: string;
  approved: boolean;
  status: "draft" | "approved" | "generated" | "scheduled";
  duplicateWarning?: string;
}

export interface ThirtyDayCampaignPlan {
  id: string;
  seedWord: string;
  campaignTitle: string;
  centralCampaignIdea: string;
  targetAudience: string;
  audienceProblem: string;
  desiredTransformation: string;
  corePromise: string;
  mainContentPillars: string[];
  recommendedCtaDirection: string;
  objective: ContentRequestGoal;
  tone: string;
  status: "draft" | "active" | "paused" | "completed" | "archived";
  days: DailyContentRequest[];
  createdAt: string;
  updatedAt: string;
}

export interface ContentRequestHandoffPayload {
  source: "content-request-generator";
  destination: Exclude<ContentRequestDestination, "auto">;
  title: string;
  finalRequest: string;
  audience?: string;
  problem?: string;
  transformation?: string;
  tone?: string;
  ctaDirection?: string;
  campaignId?: string;
  dayNumber?: number;
  createdAt: string;
}
