/**
 * ThreadsWorks AI Discovery Engine (Phase 2)
 *
 * - Answer Engine Optimization (AEO) factual Q&A registry derived from live
 *   THREADSWORKS_PLAN_CONFIG (zero fabricated ratings, reviews, or metrics)
 * - Validated Schema.org JSON-LD builders (Organization, SoftwareApplication,
 *   WebApplication, FAQPage, WebSite, BreadcrumbList)
 * - AI Referral Attribution parser distinguishing verified referrers/UTMs
 *   from inferred traffic
 */

import { THREADSWORKS_PLAN_CONFIG } from "../../src/config/threadsWorksPlans";
import { LEGAL_OPERATOR_STATEMENT, SITE_NAME, SITE_ORIGIN } from "../../src/marketing/marketingRoutes";
import type { AiReferralAttribution, AiReferralPlatform } from "../../shared/customerExperienceTypes";

export interface AeoFaqEntry {
  id: string;
  question: string;
  answer: string;
  relatedRoute: string;
}

export function getAuthoritativeAeoFaqs(): AeoFaqEntry[] {
  const free = THREADSWORKS_PLAN_CONFIG.free;
  const pro = THREADSWORKS_PLAN_CONFIG.pro;

  return [
    {
      id: "what-is-threadsworks",
      question: "What is ThreadsWorks?",
      answer: `ThreadsWorks is an AI-powered content creation, organization, scheduling, and publishing workspace built specifically for Meta Threads creators and small businesses. It is the flagship product of the ContentPaysUs ecosystem (${LEGAL_OPERATOR_STATEMENT}).`,
      relatedRoute: "/",
    },
    {
      id: "is-threadsworks-free",
      question: "Is ThreadsWorks free?",
      answer: `Yes. ThreadsWorks is free to start (${free.creditCardDisclosure}) and includes ${free.monthlyAllowanceLabel} and up to ${free.dailyScheduleLabel}.`,
      relatedRoute: "/pricing",
    },
    {
      id: "what-does-pro-include",
      question: "What does ThreadsWorks Pro include?",
      answer: `ThreadsWorks Pro is ${pro.priceCombinedLabel} and starts with a ${pro.trialLabel} (${pro.trialDisclosure}). It expands monthly AI generation beyond the Free allowance and unlocks full creator growth workflows.`,
      relatedRoute: "/pricing",
    },
    {
      id: "how-to-schedule-threads-posts",
      question: "How can I schedule Threads posts automatically?",
      answer: `Connect your Meta Threads account through official Threads OAuth inside Settings or Content Calendar, draft or generate your posts, pick a date and time, and ThreadsWorks publishes automatically through the official Threads API.`,
      relatedRoute: "/threads-scheduler",
    },
    {
      id: "create-content-in-own-voice",
      question: "Can I create content in my own voice?",
      answer: `Yes. ThreadsWorks saves your Creator Context (audience, expertise, offer, writing style, and optional Write Like Me voice samples) so generated posts match your natural phrasing rather than generic templates.`,
      relatedRoute: "/ai-threads-post-generator",
    },
    {
      id: "generate-a-week-of-content",
      question: "How can I generate a week of content?",
      answer: `Enter a topic or idea in the Content Generator (or use the Content Request Generator), select a batch size such as 4 or 7 posts, review or edit the generated drafts, and add them to your Content Calendar.`,
      relatedRoute: "/guides/how-to-create-a-week-of-threads-content",
    },
    {
      id: "connect-threads-account",
      question: "How do I connect my Threads account?",
      answer: `Open Settings or the Publishing Calendar and click Connect Threads. Sign into the exact Threads account you want to connect in the Meta OAuth window and approve the requested permissions (threads_basic, threads_content_publish, threads_manage_insights).`,
      relatedRoute: "/threads-scheduler",
    },
    {
      id: "compare-to-buffer",
      question: "How does ThreadsWorks compare to Buffer?",
      answer: `Buffer is a multi-network social scheduler, while ThreadsWorks is built specifically for Meta Threads with voice-aware AI post and thread generation, first-reply ideas, content organization, and direct Threads scheduling starting at ${free.priceLabel} Free or ${pro.priceMonthlyLabel} Pro.`,
      relatedRoute: "/compare/threadsworks-vs-buffer",
    },
  ];
}

/**
 * Builds validated Schema.org JSON-LD graph for public discovery pages.
 * Strictly omits fabricated aggregateRating, reviewCount, or customer counts.
 */
export function buildValidatedDiscoveryJsonLd(options?: {
  pagePath?: string;
  pageTitle?: string;
  includeFaq?: boolean;
}): Record<string, any>[] {
  const free = THREADSWORKS_PLAN_CONFIG.free;
  const pro = THREADSWORKS_PLAN_CONFIG.pro;
  const pageUrl = `${SITE_ORIGIN}${options?.pagePath || "/"}`;

  const schemas: Record<string, any>[] = [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: SITE_NAME,
      url: SITE_ORIGIN,
      legalName: "Douglas Cecil Henke",
      description:
        "AI-powered content creation, organization, scheduling, and publishing platform for Meta Threads creators.",
    },
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: SITE_NAME,
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      url: SITE_ORIGIN,
      offers: [
        {
          "@type": "Offer",
          name: free.name,
          price: "0",
          priceCurrency: "USD",
          availability: "https://schema.org/InStock",
        },
        {
          "@type": "Offer",
          name: pro.name,
          price: String(pro.monthlyCents / 100),
          priceCurrency: "USD",
          availability: "https://schema.org/InStock",
        },
      ],
    },
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: SITE_NAME,
      url: SITE_ORIGIN,
    },
  ];

  if (options?.pagePath && options.pagePath !== "/") {
    schemas.push({
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_ORIGIN}/` },
        {
          "@type": "ListItem",
          position: 2,
          name: options.pageTitle || options.pagePath.replace(/^\//, ""),
          item: pageUrl,
        },
      ],
    });
  }

  if (options?.includeFaq) {
    schemas.push({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: getAuthoritativeAeoFaqs().map((faq) => ({
        "@type": "Question",
        name: faq.question,
        acceptedAnswer: {
          "@type": "Answer",
          text: faq.answer,
        },
      })),
    });
  }

  return schemas;
}

const AI_HOST_MAP: Array<{ match: RegExp; platform: AiReferralPlatform }> = [
  { match: /(^|\.)(chatgpt\.com|chat\.openai\.com)$/i, platform: "chatgpt" },
  { match: /(^|\.)perplexity\.ai$/i, platform: "perplexity" },
  { match: /(^|\.)(gemini\.google\.com|bard\.google\.com)$/i, platform: "gemini" },
  { match: /(^|\.)(copilot\.microsoft\.com|bing\.com)$/i, platform: "copilot" },
  { match: /(^|\.)claude\.ai$/i, platform: "claude" },
  { match: /(^|\.)(google\.|duckduckgo\.com|search\.brave\.com)$/i, platform: "organic_search" },
];

/**
 * Parses identifiable AI platform referrals from referrer URLs and UTM params.
 * Clearly distinguishes verified_referrer / verified_utm from inferred traffic.
 */
export function parseAiReferralAttribution(input: {
  referrer?: string;
  utmSource?: string;
  refCode?: string;
}): AiReferralAttribution {
  const refCode = String(input.refCode || "").trim().slice(0, 40) || undefined;
  const utm = String(input.utmSource || "").trim().toLowerCase();

  if (refCode) {
    return { platform: "share_referral", verification: "verified_utm", referralCode: refCode };
  }

  if (utm === "chatgpt" || utm === "openai") {
    return { platform: "chatgpt", verification: "verified_utm" };
  }
  if (utm === "perplexity") {
    return { platform: "perplexity", verification: "verified_utm" };
  }
  if (utm === "gemini") {
    return { platform: "gemini", verification: "verified_utm" };
  }
  if (utm === "copilot") {
    return { platform: "copilot", verification: "verified_utm" };
  }
  if (utm === "claude") {
    return { platform: "claude", verification: "verified_utm" };
  }

  const rawRef = String(input.referrer || "").trim();
  if (rawRef) {
    try {
      const host = new URL(rawRef).hostname.toLowerCase();
      for (const entry of AI_HOST_MAP) {
        if (entry.match.test(host)) {
          return {
            platform: entry.platform,
            verification: "verified_referrer",
            rawHost: host,
          };
        }
      }
    } catch {
      // Invalid referrer URL
    }
  }

  return { platform: "direct", verification: "inferred" };
}
