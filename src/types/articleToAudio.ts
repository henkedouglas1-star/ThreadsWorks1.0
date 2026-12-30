/**
 * Shared Data Contracts & Catalogs for ThreadsWorks Article to Audio Studio
 *
 * Used across:
 * - Frontend Article to Audio Studio (/article-to-audio)
 * - Server-side Gemini TTS generation, audio processing, Show Profiles, Audio Library
 * - Article Generator "Convert to Audio" handoff & Public Blog "Listen to This Article"
 */

export type AudioFormatId =
  | "article_narration"
  | "podcast_episode"
  | "educational_lesson"
  | "audiobook"
  | "motivational_speech"
  | "storytelling"
  | "news_broadcast"
  | "conversational_commentary"
  | "guided_meditation"
  | "custom";

export type ScriptPrepMode =
  | "exact"
  | "optimize_spoken"
  | "podcast"
  | "two_host_conversation"
  | "custom";

export type VoicePersonalityId =
  | "professional"
  | "warm"
  | "friendly"
  | "confident"
  | "authoritative"
  | "empathetic"
  | "inspirational"
  | "energetic"
  | "calm"
  | "dramatic"
  | "documentary"
  | "radio_host"
  | "podcast_host"
  | "custom";

export type EmotionalDelivery =
  | "balanced"
  | "warm"
  | "expressive"
  | "calm"
  | "energetic"
  | "serious";

export type PauseDurationPreset =
  | "short"
  | "natural"
  | "thoughtful"
  | "dramatic";

export type EnergyLevel = "low" | "moderate" | "high";

export type AudioExportFormat = "mp3" | "wav";

export type AudioEpisodeStatus =
  | "draft"
  | "preparing_script"
  | "generating_audio"
  | "processing_audio"
  | "finalizing_episode"
  | "ready"
  | "failed"
  | "canceled";

export type AudioSegmentStatus = "pending" | "generating" | "completed" | "failed";

export type AudioSourceType = "paste" | "article" | "upload" | "saved_script";

export interface AudioFormatOption {
  id: AudioFormatId;
  label: string;
  description: string;
  defaultPause: PauseDurationPreset;
  defaultPersonality: VoicePersonalityId;
  pacingGuidance: string;
}

export interface AudioVoiceOption {
  id: string;
  name: string;
  gender: "masculine" | "feminine";
  style: string;
  bestFor: string;
  accentNote: string;
  sampleLine: string;
}

export interface VoicePersonalityOption {
  id: VoicePersonalityId;
  label: string;
  direction: string;
}

export interface VoiceDeliverySettings {
  speakingSpeed: number; // 0.75 - 1.35 (pacing guidance + player speed)
  emotionalDelivery: EmotionalDelivery;
  pauseDuration: PauseDurationPreset;
  energyLevel: EnergyLevel;
  pronunciationNotes?: string;
  customDirection?: string;
  languageCode: string;
  accentHint?: string;
}

export interface AudioShowProfile {
  id: string;
  userId: string;
  showName: string;
  hostName: string;
  category?: string;
  description?: string;
  defaultVoiceId: string;
  secondaryVoiceId?: string;
  voicePersonality: VoicePersonalityId;
  speakingSpeed: number;
  targetAudience?: string;
  introTemplate?: string;
  closingTemplate?: string;
  defaultFormat: AudioFormatId;
  customInstructions?: string;
  episodeNumberingPrefix?: string;
  nextEpisodeNumber: number;
  createdAt: string;
  updatedAt: string;
}

export interface AudioSegmentRecord {
  index: number;
  id: string;
  text: string;
  speaker?: string;
  status: AudioSegmentStatus;
  durationSeconds: number;
  storageRef?: string;
  attempts: number;
  errorMessage?: string;
  updatedAt: string;
}

export interface AudioEpisodeProject {
  id: string;
  userId: string;
  title: string;
  showId?: string | null;
  showName?: string;
  hostName?: string;
  episodeNumber?: number | null;
  description?: string;
  coverImageUrl?: string;
  sourceType: AudioSourceType;
  sourceArticleId?: string | null;
  sourceArticleSlug?: string | null;
  rawContent: string;
  preparedScript: string;
  scriptPrepMode: ScriptPrepMode;
  customScriptInstructions?: string;
  format: AudioFormatId;
  customFormatInstructions?: string;
  voiceId: string;
  secondaryVoiceId?: string;
  voicePersonality: VoicePersonalityId;
  voiceSettings: VoiceDeliverySettings;
  status: AudioEpisodeStatus;
  stageLabel: string;
  segments: AudioSegmentRecord[];
  completedSegments: number;
  totalSegments: number;
  durationSeconds: number;
  wordCount: number;
  characterCount: number;
  estimatedDurationSeconds: number;
  estimatedCostUsd: number;
  actualCostUsd: number;
  exportFormat: AudioExportFormat;
  bitrateKbps: 96 | 128 | 192;
  audioStorageRef?: string | null;
  wavStorageRef?: string | null;
  audioByteSize: number;
  waveformPeaks: number[];
  version: number;
  previousAudioStorageRef?: string | null;
  previousWavStorageRef?: string | null;
  publishedToArticleId?: string | null;
  isPublicOnArticle?: boolean;
  idempotencyKey?: string | null;
  billingChargeJobId?: string | null;
  errorMessage?: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt?: string | null;
}

export interface AudioAllowanceSnapshot {
  tier: "free" | "pro" | "bundle" | "owner";
  monthlyMinutesLimit: number;
  minutesUsed: number;
  remainingMinutes: number;
  completedGenerations: number;
  failedGenerations: number;
  estimatedMonthlyCostUsd: number;
  monthKey: string;
}

export interface AudioProviderCapabilities {
  provider: "gemini-tts";
  primaryModel: string;
  liteModel: string;
  fallbackModel: string;
  configured: boolean;
  supportedExportFormats: AudioExportFormat[];
  unsupportedExportFormats: Array<{ format: string; reason: string }>;
  supportedControls: {
    speakingSpeed: boolean;
    pitch: boolean;
    emotionalDelivery: boolean;
    pauseDuration: boolean;
    energyLevel: boolean;
    pronunciationNotes: boolean;
    customDirection: boolean;
    multiSpeakerTwoHost: boolean;
  };
  pitchNote: string;
  maxUploadBytes: number;
  maxCharactersPerEpisode: number;
  supportedLanguages: Array<{ code: string; label: string }>;
}

export interface ArticleToAudioHandoffPayload {
  articleId: string;
  slug?: string;
  title: string;
  content: string;
  excerpt?: string;
  author?: string;
  coverImageUrl?: string;
  category?: string;
  transferredAt: string;
}

export const ARTICLE_TO_AUDIO_HANDOFF_KEY = "tw_article_to_audio_handoff_v1";

export const AUDIO_FORMAT_OPTIONS: readonly AudioFormatOption[] = [
  {
    id: "article_narration",
    label: "Article Narration",
    description: "Clean, engaging read-through ideal for blogs, essays, and newsletters.",
    defaultPause: "natural",
    defaultPersonality: "professional",
    pacingGuidance: "Steady, articulate narration with clear section breaks."
  },
  {
    id: "podcast_episode",
    label: "Podcast Episode",
    description: "Warm, host-led delivery with natural transitions and listener connection.",
    defaultPause: "natural",
    defaultPersonality: "podcast_host",
    pacingGuidance: "Conversational podcast cadence with expressive emphasis."
  },
  {
    id: "educational_lesson",
    label: "Educational Lesson",
    description: "Clear teaching pace that emphasizes key takeaways and practical steps.",
    defaultPause: "thoughtful",
    defaultPersonality: "confident",
    pacingGuidance: "Measured instructional cadence with brief pauses after key points."
  },
  {
    id: "audiobook",
    label: "Audiobook",
    description: "Immersive long-form narration with smooth chapter flow and steady timbre.",
    defaultPause: "thoughtful",
    defaultPersonality: "warm",
    pacingGuidance: "Unrushed, immersive audiobook narration with balanced rhythm."
  },
  {
    id: "motivational_speech",
    label: "Motivational Speech",
    description: "Uplifting, high-conviction delivery built to inspire action.",
    defaultPause: "dramatic",
    defaultPersonality: "inspirational",
    pacingGuidance: "Dynamic cadence building momentum with intentional pauses."
  },
  {
    id: "storytelling",
    label: "Storytelling",
    description: "Expressive narrative pacing with vivid emotional presence.",
    defaultPause: "thoughtful",
    defaultPersonality: "dramatic",
    pacingGuidance: "Expressive, story-driven cadence that lets moments land."
  },
  {
    id: "news_broadcast",
    label: "News Broadcast",
    description: "Crisp, authoritative briefing style for updates and industry insights.",
    defaultPause: "short",
    defaultPersonality: "authoritative",
    pacingGuidance: "Crisp, well-paced broadcast cadence with clean diction."
  },
  {
    id: "conversational_commentary",
    label: "Conversational Commentary",
    description: "Relaxed, relatable perspective like talking directly with a smart friend.",
    defaultPause: "natural",
    defaultPersonality: "friendly",
    pacingGuidance: "Natural peer-to-peer conversational delivery."
  },
  {
    id: "guided_meditation",
    label: "Guided Meditation",
    description: "Slow, soothing voice with generous breathing pauses.",
    defaultPause: "dramatic",
    defaultPersonality: "calm",
    pacingGuidance: "Gentle, slow, soothing cadence with spacious pauses."
  },
  {
    id: "custom",
    label: "Custom Format",
    description: "Define your own pacing, structure, and delivery style.",
    defaultPause: "natural",
    defaultPersonality: "custom",
    pacingGuidance: "Follow the creator's custom format and delivery instructions."
  }
];

export const SCRIPT_PREP_OPTIONS: ReadonlyArray<{
  id: ScriptPrepMode;
  label: string;
  description: string;
}> = [
  {
    id: "exact",
    label: "Read Exactly As Written",
    description: "Preserves your exact wording verbatim without AI rewriting."
  },
  {
    id: "optimize_spoken",
    label: "Optimize for Spoken Audio",
    description: "Cleans Markdown, smooths sentence flow, and adds natural spoken transitions without changing facts."
  },
  {
    id: "podcast",
    label: "Transform Into a Podcast",
    description: "Adapts your piece into an engaging solo host episode while preserving all original meaning."
  },
  {
    id: "two_host_conversation",
    label: "Transform Into a Two-Host Conversation",
    description: "Turns your content into a natural two-speaker dialogue using two distinct Gemini voices."
  },
  {
    id: "custom",
    label: "Custom Instructions",
    description: "Guide the AI script editor with your own instructions while keeping facts intact."
  }
];

export const VOICE_PERSONALITY_OPTIONS: readonly VoicePersonalityOption[] = [
  { id: "professional", label: "Professional", direction: "Polished, clear, articulate, and trustworthy." },
  { id: "warm", label: "Warm", direction: "Warm, mature, welcoming, and emotionally intelligent." },
  { id: "friendly", label: "Friendly", direction: "Approachable, upbeat, conversational, and encouraging." },
  { id: "confident", label: "Confident", direction: "Assured, grounded, steady, and decisive without sounding pushy." },
  { id: "authoritative", label: "Authoritative", direction: "Commanding, crisp, credible subject-matter expert." },
  { id: "empathetic", label: "Empathetic", direction: "Compassionate, thoughtful, understanding, and deeply human." },
  { id: "inspirational", label: "Inspirational", direction: "Uplifting, hopeful, energizing, and conviction-led." },
  { id: "energetic", label: "Energetic", direction: "Lively, dynamic, enthusiastic, and engaging." },
  { id: "calm", label: "Calm", direction: "Peaceful, unhurried, soothing, and reassuring." },
  { id: "dramatic", label: "Dramatic", direction: "Richly expressive with vivid pacing and emotional weight." },
  { id: "documentary", label: "Documentary", direction: "Measured, observant, resonant, and cinematic." },
  { id: "radio_host", label: "Radio Host", direction: "Smooth, resonant, charismatic broadcast voice." },
  { id: "podcast_host", label: "Podcast Host", direction: "Direct-to-listener mentor having a meaningful conversation." },
  { id: "custom", label: "Custom Personality", direction: "Use the creator's custom voice direction." }
];

/**
 * Curated Gemini TTS core prebuilt voices (supported across Gemini 3.8 Flash TTS,
 * Gemini 3.8 Flash-Lite TTS, and Gemini 2.5 Flash TTS, including native 2-speaker mode).
 */
export const GEMINI_TTS_VOICES: readonly AudioVoiceOption[] = [
  {
    id: "Orus",
    name: "Orus",
    gender: "masculine",
    style: "Mature, resonant, warm & grounded",
    bestFor: "Podcast host, mentoring shows (great for The Mr. DotWorks Show), audiobooks",
    accentNote: "Adapts naturally to selected language/accent",
    sampleLine: "Welcome back. Today we're turning one clear idea into a conversation worth remembering."
  },
  {
    id: "Charon",
    name: "Charon",
    gender: "masculine",
    style: "Informative, articulate & authoritative",
    bestFor: "Educational lessons, news broadcasts, documentary narration",
    accentNote: "Crisp neutral diction; supports regional accents",
    sampleLine: "Here is the practical breakdown you can put to work in the next ten minutes."
  },
  {
    id: "Fenrir",
    name: "Fenrir",
    gender: "masculine",
    style: "Expressive, energetic & conversational",
    bestFor: "Motivational talks, storytelling, lively commentary",
    accentNote: "Dynamic cadence; adapts to language selection",
    sampleLine: "Most creators overcomplicate this step—let's strip away the noise and focus on what works."
  },
  {
    id: "Puck",
    name: "Puck",
    gender: "masculine",
    style: "Upbeat, friendly & approachable",
    bestFor: "Creator newsletters, casual podcasts, co-host banter",
    accentNote: "Bright conversational tone",
    sampleLine: "Hey there—grab your coffee, because this one insight can save you hours every week."
  },
  {
    id: "Iapetus",
    name: "Iapetus",
    gender: "masculine",
    style: "Clear, relatable everyman tone",
    bestFor: "How-to guides, founder updates, everyday narration",
    accentNote: "Natural everyday cadence",
    sampleLine: "Let's walk through this step by step so nothing gets lost in translation."
  },
  {
    id: "Algieba",
    name: "Algieba",
    gender: "masculine",
    style: "Smooth, radio-ready & calm",
    bestFor: "Radio host style, guided reflections, evening podcasts",
    accentNote: "Warm broadcast timbre",
    sampleLine: "Take a breath, slow down for a moment, and notice what actually moves the needle."
  },
  {
    id: "Kore",
    name: "Kore",
    gender: "feminine",
    style: "Firm, clear & confident",
    bestFor: "Article narration, business briefings, educational courses",
    accentNote: "Clean, high-clarity articulation",
    sampleLine: "When your message is clear, the right listeners immediately recognize its value."
  },
  {
    id: "Aoede",
    name: "Aoede",
    gender: "feminine",
    style: "Warm, expressive & engaging",
    bestFor: "Podcast hosting, storytelling, personal brand audio",
    accentNote: "Natural conversational warmth",
    sampleLine: "Welcome to today's episode. I'm glad you're here—let's dive right into the story."
  },
  {
    id: "Despina",
    name: "Despina",
    gender: "feminine",
    style: "Smooth, polished & empathetic",
    bestFor: "Audiobooks, guided meditation, thoughtful commentary",
    accentNote: "Fluid, soothing pacing",
    sampleLine: "Progress rarely happens all at once; it grows through small, honest conversations."
  },
  {
    id: "Leda",
    name: "Leda",
    gender: "feminine",
    style: "Youthful, bright & energetic",
    bestFor: "Creator tips, co-host conversations, modern newsletters",
    accentNote: "Lively modern delivery",
    sampleLine: "Here's the exact shift that turns a quiet post into a real conversation."
  },
  {
    id: "Gacrux",
    name: "Gacrux",
    gender: "feminine",
    style: "Mature, authoritative & trustworthy",
    bestFor: "Documentary, executive briefings, leadership lessons",
    accentNote: "Measured, resonant diction",
    sampleLine: "Let's look closely at the principle behind the result, not just the headline."
  },
  {
    id: "Callirrhoe",
    name: "Callirrhoe",
    gender: "feminine",
    style: "Easy-going, friendly & conversational",
    bestFor: "Conversational commentary, co-host interviews, community updates",
    accentNote: "Relaxed natural rhythm",
    sampleLine: "If you've ever wondered how to make this feel more natural, you're in the right place."
  }
];

export const SUPPORTED_AUDIO_LANGUAGES: ReadonlyArray<{ code: string; label: string }> = [
  { code: "en-US", label: "English (US)" },
  { code: "en-GB", label: "English (UK)" },
  { code: "en-AU", label: "English (Australia)" },
  { code: "es-US", label: "Spanish (US / Latin America)" },
  { code: "es-ES", label: "Spanish (Spain)" },
  { code: "fr-FR", label: "French" },
  { code: "de-DE", label: "German" },
  { code: "pt-BR", label: "Portuguese (Brazil)" },
  { code: "it-IT", label: "Italian" },
  { code: "ja-JP", label: "Japanese" }
];

export const EXAMPLE_MR_DOTWORKS_SHOW: Omit<AudioShowProfile, "id" | "userId" | "createdAt" | "updatedAt"> = {
  showName: "The Mr. DotWorks Show",
  hostName: "Mr. DotWorks",
  category: "Personal Development and Networking",
  description:
    "Meaningful conversations on personal development, authentic networking, and building relationships that last.",
  defaultVoiceId: "Orus",
  secondaryVoiceId: "Aoede",
  voicePersonality: "podcast_host",
  speakingSpeed: 1.0,
  targetAudience: "Creators, entrepreneurs, and relationship-driven professionals",
  introTemplate: "Welcome back to The Mr. DotWorks Show.",
  closingTemplate: "I'm Mr. DotWorks. Connecting people, one conversation at a time.",
  defaultFormat: "podcast_episode",
  customInstructions:
    "Warm, mature, confident, emotionally intelligent, conversational, and naturally engaging. Speak directly to the listener. Use thoughtful pauses, natural emphasis, and genuine emotional expression. Sound like an experienced mentor having a meaningful conversation.",
  episodeNumberingPrefix: "Episode",
  nextEpisodeNumber: 1
};

export const DEFAULT_VOICE_DELIVERY_SETTINGS: VoiceDeliverySettings = {
  speakingSpeed: 1.0,
  emotionalDelivery: "warm",
  pauseDuration: "natural",
  energyLevel: "moderate",
  pronunciationNotes: "",
  customDirection: "",
  languageCode: "en-US",
  accentHint: ""
};
