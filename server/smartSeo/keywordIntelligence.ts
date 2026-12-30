/**
 * Smart SEO V1 — Multi-Industry Intelligent Keyword & Phrase Engine
 *
 * Automatically identifies natural, relevant phrases from the creator's topic,
 * Creator Context, and optional discoverability preferences across diverse
 * industries (real estate, fitness, coaching, software, photography, local
 * businesses, digital products, education, e-commerce, personal brands,
 * freelancing, creative professionals, and social media).
 *
 * Strict rules:
 * - Never hardcode entrepreneurship/marketing jargon into unrelated niches.
 * - Never fabricate search volume, competition, rankings, or trending status.
 * - Respect keywordsToPrioritize, keywordsToAvoid, topicsToAvoid, and
 *   geographicMarket ONLY when supplied by the user.
 */

import type {
  DiscoverabilityDataSource,
  GrowthSignalEnrichment,
  KeywordIntelligenceResult,
  SearchIntentAnalysis,
  SmartSeoContextInput,
} from "./seoTypes";

interface IndustryLexicon {
  id: string;
  match: RegExp;
  industryTerms: string[];
  problemPhrases: string[];
  solutionPhrases: string[];
  commercialPhrases: string[];
}

const INDUSTRY_LEXICONS: IndustryLexicon[] = [
  {
    id: "threads_social_media",
    match: /\b(threads|threadsworks|social media|content calendar|scheduling|schedule posts|post consistently|followers|engagement|content creation|content workflow)\b/i,
    industryTerms: ["Threads content", "content calendar", "social media workflow", "audience engagement"],
    problemPhrases: ["post consistently on Threads", "running out of content ideas", "inconsistent posting"],
    solutionPhrases: ["schedule Threads posts", "Threads content calendar", "content creation workflow", "batch writing posts"],
    commercialPhrases: ["Threads scheduling tool", "AI content generator", "social media content planning"],
  },
  {
    id: "real_estate",
    match: /\b(real estate|realtor|homebuyer|home seller|listing|mortgage|open house|property|broker|escrow|staging)\b/i,
    industryTerms: ["real estate listing", "home staging", "local housing market", "buyer walk-through"],
    problemPhrases: ["preparing a home to sell", "pricing a listing accurately", "slow showing traffic"],
    solutionPhrases: ["home staging checklist", "listing photo preparation", "smooth closing timeline"],
    commercialPhrases: ["local real estate agent", "residential listing consultation", "home valuation"],
  },
  {
    id: "photography",
    match: /\b(photograph|photographer|portrait|wedding shoot|headshot|listing photos|camera|lighting|editing photos|photo session)\b/i,
    industryTerms: ["natural lighting", "photo composition", "session preparation", "visual storytelling"],
    problemPhrases: ["awkward camera poses", "cluttered photo backgrounds", "flat lighting"],
    solutionPhrases: ["listing photos", "real estate photographer", "photo shoot prep checklist"],
    commercialPhrases: ["residential photography", "portrait photography session", "brand photography"],
  },
  {
    id: "fitness_wellness",
    match: /\b(fitness|workout|strength training|nutrition|fat loss|marathon|running|gym|personal trainer|pilates|yoga|mobility|wellness)\b/i,
    industryTerms: ["strength training", "progressive overload", "daily movement", "recovery habits"],
    problemPhrases: ["staying consistent with workouts", "low energy after work", "plateauing in training"],
    solutionPhrases: ["sustainable workout routine", "beginner strength plan", "simple protein habits"],
    commercialPhrases: ["online fitness coaching", "personal training program", "custom workout plan"],
  },
  {
    id: "coaching_consulting",
    match: /\b(coach|coaching|consultant|consulting|mentor|client results|leadership|executive|career coach|life coach)\b/i,
    industryTerms: ["client clarity", "decision framework", "accountability rhythm", "leadership habits"],
    problemPhrases: ["feeling stuck on next steps", "unclear priorities", "inconsistent client pipeline"],
    solutionPhrases: ["structured coaching framework", "weekly review system", "clear client onboarding"],
    commercialPhrases: ["1-on-1 coaching", "strategy session", "advisory program"],
  },
  {
    id: "software_saas",
    match: /\b(saas|software|developer|engineering|product manager|startup|api|automation|no-code|ai tool|app)\b/i,
    industryTerms: ["product workflow", "user onboarding", "software reliability", "shipping cadence"],
    problemPhrases: ["manual repetitive tasks", "slow onboarding", "disconnected tools"],
    solutionPhrases: ["automated workflow", "lightweight software stack", "clear product onboarding"],
    commercialPhrases: ["workflow software", "team productivity tool", "self-serve trial"],
  },
  {
    id: "ecommerce_retail",
    match: /\b(ecommerce|e-commerce|shopify|online store|product page|sku|packaging|shipping|merch|boutique|retail)\b/i,
    industryTerms: ["product presentation", "checkout experience", "repeat customers", "inventory planning"],
    problemPhrases: ["abandoned carts", "low repeat purchase rate", "unclear product descriptions"],
    solutionPhrases: ["clear product photos", "simple unboxing experience", "customer retention emails"],
    commercialPhrases: ["online store essentials", "direct-to-consumer brand", "shop collection"],
  },
  {
    id: "education_courses",
    match: /\b(teacher|education|curriculum|student|course|workshop|lesson|tutor|learning|classroom|ebook|digital product)\b/i,
    industryTerms: ["practical lessons", "learning outcomes", "step-by-step curriculum", "student clarity"],
    problemPhrases: ["information overload", "learners dropping off", "structuring a first course"],
    solutionPhrases: ["actionable lesson outline", "beginner-friendly guide", "digital product framework"],
    commercialPhrases: ["self-paced course", "digital guide", "interactive workshop"],
  },
  {
    id: "freelancing_creative",
    match: /\b(freelanc|designer|copywriter|video editor|illustrator|agency|portfolio|client work|creative studio)\b/i,
    industryTerms: ["client brief", "creative process", "portfolio positioning", "scope clarity"],
    problemPhrases: ["scope creep", "underpricing creative work", "feast-or-famine months"],
    solutionPhrases: ["clear project scope", "repeatable client intake", "portfolio case study"],
    commercialPhrases: ["freelance design services", "creative retainer", "project inquiry"],
  },
  {
    id: "local_business",
    match: /\b(local business|coffee shop|bakery|salon|dentist|plumber|landscaping|restaurant|clinic|studio|contractor)\b/i,
    industryTerms: ["local service", "neighborhood customers", "in-person experience", "word-of-mouth trust"],
    problemPhrases: ["getting discovered locally", "slow weekday bookings", "standing out in town"],
    solutionPhrases: ["local customer tips", "behind-the-scenes craft", "simple booking process"],
    commercialPhrases: ["local appointment", "neighborhood service", "same-week booking"],
  },
];

const STOP_WORDS = new Set([
  "a", "an", "the", "and", "or", "but", "in", "on", "at", "to", "for", "of", "with", "by",
  "from", "up", "about", "into", "over", "after", "is", "are", "was", "were", "be", "been",
  "being", "have", "has", "had", "do", "does", "did", "will", "would", "shall", "should",
  "can", "could", "may", "might", "must", "i", "me", "my", "we", "our", "you", "your",
  "they", "their", "it", "its", "this", "that", "these", "those", "how", "what", "why",
  "when", "where", "who", "which", "make", "create", "write", "post", "posts", "help",
  "promote", "something", "really", "very", "just", "more", "most", "some", "any", "all",
]);

function dedupeClean(items: string[], avoidLower: Set<string>, limit = 8): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const clean = String(raw || "")
      .replace(/[\r\n\t]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!clean || clean.length < 2 || clean.length > 80) continue;
    const lower = clean.toLowerCase();
    if (seen.has(lower)) continue;
    let blocked = false;
    for (const avoid of avoidLower) {
      if (avoid && lower.includes(avoid)) {
        blocked = true;
        break;
      }
    }
    if (blocked) continue;
    seen.add(lower);
    out.push(clean);
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Extracts explicit geographic location mentions ONLY if present in user input
 * or user's creatorSeoPreferences.geographicMarket.
 */
function extractGeographicTerms(input: SmartSeoContextInput): string[] {
  const geo: string[] = [];
  if (input.creatorSeoPreferences?.geographicMarket?.trim()) {
    geo.push(input.creatorSeoPreferences.geographicMarket.trim());
  }
  const source = `${input.topic || ""} ${input.contentRequest || ""}`;
  // Match explicit "in <Proper City/Region>" e.g. "in Livermore", "in Austin, TX"
  const inLocationMatches = source.matchAll(/\b(?:in|around|near)\s+([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)?(?:,\s*[A-Z]{2})?)\b/g);
  for (const m of inLocationMatches) {
    const candidate = (m[1] || "").trim();
    if (candidate.length >= 3 && !STOP_WORDS.has(candidate.toLowerCase())) {
      geo.push(candidate);
    }
  }
  return Array.from(new Set(geo)).slice(0, 3);
}

/**
 * Extracts meaningful 1-3 word topical phrases directly from user-provided text.
 */
function extractTopicPhrases(text: string): string[] {
  const cleaned = String(text || "")
    .replace(/[^\w\s'-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return [];

  const tokens = cleaned.split(" ").filter(Boolean);
  const phrases: string[] = [];

  // Bigrams and trigrams with at least one meaningful non-stopword
  for (let i = 0; i < tokens.length; i++) {
    const w1 = tokens[i];
    if (!w1 || STOP_WORDS.has(w1.toLowerCase()) || w1.length < 3) continue;

    if (i + 1 < tokens.length) {
      const w2 = tokens[i + 1];
      if (w2 && !STOP_WORDS.has(w2.toLowerCase()) && w2.length >= 3) {
        phrases.push(`${w1} ${w2}`);
        if (i + 2 < tokens.length) {
          const w3 = tokens[i + 2];
          if (w3 && !STOP_WORDS.has(w3.toLowerCase()) && w3.length >= 3) {
            phrases.push(`${w1} ${w2} ${w3}`);
          }
        }
      }
    }
  }

  // Fallback to top standalone meaningful terms if short input
  if (phrases.length === 0) {
    for (const t of tokens) {
      if (t.length >= 4 && !STOP_WORDS.has(t.toLowerCase())) {
        phrases.push(t);
      }
    }
  }

  return phrases;
}

export function generateKeywordIntelligence(
  input: SmartSeoContextInput,
  intent: SearchIntentAnalysis,
  enrichment?: GrowthSignalEnrichment | null
): KeywordIntelligenceResult {
  const prefs = input.creatorSeoPreferences;
  const avoidLower = new Set<string>([
    ...(prefs?.keywordsToAvoid || []).map((k) => k.trim().toLowerCase()),
    ...(prefs?.topicsToAvoid || []).map((t) => t.trim().toLowerCase()),
  ].filter(Boolean));

  const combinedContext = [
    input.topic,
    input.contentRequest,
    input.niche,
    prefs?.primaryIndustry,
    input.audience,
    prefs?.targetAudience,
    input.productsOrServices,
    ...(prefs?.mainTopics || []),
    ...(prefs?.productsAndServices || []),
  ]
    .filter(Boolean)
    .join(" ");

  // Detect matching industry lexicons strictly from the creator's actual context
  const matchedLexicons = INDUSTRY_LEXICONS.filter((lex) => lex.match.test(combinedContext));

  const topicPhrases = extractTopicPhrases(`${input.topic || ""} ${input.contentRequest || ""}`);
  const contextPhrases = extractTopicPhrases(
    `${input.niche || ""} ${prefs?.primaryIndustry || ""} ${input.productsOrServices || ""}`
  );
  const geographicTerms = extractGeographicTerms(input);

  const verifiedQueries = enrichment?.accountAuthorized ? enrichment.verifiedSearchQueries : [];
  const historicalPhrases = [
    ...(enrichment?.accountAuthorized ? enrichment.historicalWinningPhrases : []),
    ...(input.historicalWinningPhrases || []),
  ];

  const dataSource: DiscoverabilityDataSource =
    verifiedQueries.length > 0
      ? "verified_analytics"
      : historicalPhrases.length > 0
        ? "historical_account"
        : "ai_inferred";

  const allowCommercial =
    input.businessRelevance !== "omit" &&
    (intent.searchIntent === "commercial" ||
      intent.searchIntent === "transactional" ||
      intent.searchIntent === "product_discovery" ||
      intent.searchIntent === "comparison");

  const primaryCandidates: string[] = [
    ...(prefs?.keywordsToPrioritize || []),
    ...verifiedQueries.slice(0, 2),
    ...topicPhrases.slice(0, 3),
    ...matchedLexicons.flatMap((l) => l.solutionPhrases.slice(0, 2)),
  ];

  const secondaryCandidates: string[] = [
    ...historicalPhrases.slice(0, 3),
    ...contextPhrases.slice(0, 3),
    ...matchedLexicons.flatMap((l) => l.industryTerms.slice(0, 3)),
    ...(prefs?.preferredTerminology || []),
    ...(prefs?.mainTopics || []),
  ];

  const longTailCandidates: string[] = [
    ...verifiedQueries.slice(0, 4),
    ...matchedLexicons.flatMap((l) => l.problemPhrases.slice(0, 2)),
    ...matchedLexicons.flatMap((l) => l.solutionPhrases.slice(0, 2)),
    ...geographicTerms.flatMap((g) =>
      topicPhrases.slice(0, 2).map((p) => `${p} in ${g}`)
    ),
  ];

  const industryTerms = dedupeClean(
    matchedLexicons.flatMap((l) => l.industryTerms),
    avoidLower,
    6
  );

  const customerProblemPhrases = dedupeClean(
    [
      ...(prefs?.audienceProblems || []),
      ...matchedLexicons.flatMap((l) => l.problemPhrases),
    ],
    avoidLower,
    6
  );

  const solutionPhrases = dedupeClean(
    [
      ...matchedLexicons.flatMap((l) => l.solutionPhrases),
      ...(prefs?.productsAndServices || []),
    ],
    avoidLower,
    6
  );

  const commercialIntentPhrases = allowCommercial
    ? dedupeClean(
        [
          ...matchedLexicons.flatMap((l) => l.commercialPhrases),
          ...(input.productsOrServices ? [input.productsOrServices] : []),
        ],
        avoidLower,
        5
      )
    : [];

  const audienceVocabulary = dedupeClean(
    [
      ...(prefs?.preferredTerminology || []),
      ...extractTopicPhrases(input.audience || prefs?.targetAudience || ""),
    ],
    avoidLower,
    6
  );

  const relevantEntities = dedupeClean(
    [
      ...geographicTerms,
      ...(matchedLexicons.some((l) => l.id === "threads_social_media") ? ["Threads"] : []),
      ...(prefs?.primaryIndustry ? [prefs.primaryIndustry] : []),
    ],
    avoidLower,
    5
  );

  return {
    primaryKeywords: dedupeClean(primaryCandidates, avoidLower, 5),
    secondaryKeywords: dedupeClean(secondaryCandidates, avoidLower, 6),
    longTailKeywords: dedupeClean(longTailCandidates, avoidLower, 6),
    semanticPhrases: dedupeClean(
      [...solutionPhrases, ...industryTerms, ...topicPhrases],
      avoidLower,
      8
    ),
    relatedConcepts: dedupeClean(
      [...(prefs?.mainTopics || []), ...contextPhrases],
      avoidLower,
      6
    ),
    customerProblemPhrases,
    solutionPhrases,
    industryTerms,
    naturalSearchQuestions: dedupeClean(intent.searchableQuestions, avoidLower, 4),
    commercialIntentPhrases,
    relevantEntities,
    audienceVocabulary,
    geographicTerms,
    dataSource,
  };
}
