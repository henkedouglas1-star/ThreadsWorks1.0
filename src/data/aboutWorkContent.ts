export interface AboutWorkChapterNavItem {
  id: string;
  number: string;
  label: string;
}

export interface AboutWorkDifferentiator {
  number: string;
  title: string;
  lead: string;
  body: string;
}

export interface AboutWorkFrameworkNode {
  label: string;
  detail: string;
}

export interface AboutWorkFramework {
  id: string;
  number: string;
  title: string;
  summary: string;
  layout: "flow" | "chain" | "lock" | "blocks";
  nodes: AboutWorkFrameworkNode[];
  takeaway: string;
}

export interface AboutWorkTimelineEntry {
  phase: string;
  title: string;
  description: string;
}

export const FOUNDER_PROFILE = {
  name: "Doug Key",
  personalBrand: "ContentPaysYou",
  threadsHandle: "@contentpaysyou",
  threadsUrl: "https://www.threads.com/@contentpaysyou",
  company: "ContentPaysUs",
  foundingApplication: "ThreadsWorks",
  websiteUrl: "https://threadsworks.com",
  positioning: "Working at a job. Building my own future. AI Developer.",
  roles: [
    "Creator",
    "Entrepreneur",
    "AI Software Developer",
    "Author",
    "Product Builder",
    "Founder of ContentPaysUs"
  ] as const
};

export const ABOUTWORK_HERO = {
  eyebrow: "AboutWork · Founder & Story",
  heading: "It Started With a Thread.",
  supportingStatement:
    "Before I built software for creators, I was a creator trying to figure it all out myself.",
  supportingParagraph:
    "Thousands of posts, countless experiments, lessons learned through experience, and a determination to understand how knowledge becomes opportunity eventually led me to build ThreadsWorks. What started as a solution to my own problems is becoming something much bigger.",
  primaryCtaLabel: "Explore ContentPaysUs",
  primaryCtaPath: "/applications",
  secondaryCtaLabel: "Follow My Journey",
  secondaryCtaUrl: FOUNDER_PROFILE.threadsUrl
};

export const ABOUTWORK_CHAPTERS: ReadonlyArray<AboutWorkChapterNavItem> = [
  { id: "chapter-1-before-the-software", number: "01", label: "Before the Software" },
  { id: "chapter-2-my-first-sale", number: "02", label: "My First Sale" },
  { id: "chapter-3-why-i-built-threadsworks", number: "03", label: "Why I Built ThreadsWorks" },
  { id: "chapter-4-birth-of-contentpaysus", number: "04", label: "The Birth of ContentPaysUs" },
  { id: "chapter-5-what-makes-me-different", number: "05", label: "What Makes Me Different" },
  { id: "chapter-6-my-philosophy", number: "06", label: "My Philosophy" },
  { id: "chapter-7-human-and-ai", number: "07", label: "Human & Artificial Intelligence" },
  { id: "chapter-8-who-i-am-building-for", number: "08", label: "Who I Am Building For" },
  { id: "chapter-9-academy", number: "09", label: "ContentPaysUs Academy" },
  { id: "chapter-10-first-sale-engine", number: "10", label: "The First Sale Engine" },
  { id: "chapter-11-our-mission", number: "11", label: "Our Mission" },
  { id: "chapter-12-the-future", number: "12", label: "The Future" },
  { id: "why-contentpaysus-exists", number: "13", label: "Why ContentPaysUs Exists" },
  { id: "founder-timeline", number: "14", label: "Founder Timeline" }
];

export const CHAPTER_ONE_CHALLENGES: ReadonlyArray<string> = [
  "Creating content consistently when energy and free hours are limited.",
  "Developing original ideas without recycling the same surface-level points.",
  "Earning genuine attention in feeds filled with noise and short attention spans.",
  "Building an audience from zero without an existing platform or network.",
  "Understanding what makes a post genuinely useful instead of merely visible.",
  "Turning quiet attention into real back-and-forth conversations.",
  "Turning conversations into honest business opportunities without pushy tactics.",
  "Balancing a day job with the discipline required to build an independent future."
];

export const VERIFIED_THREADSWORKS_CAPABILITIES: ReadonlyArray<{
  title: string;
  detail: string;
}> = [
  {
    title: "AI-Powered Content Creation",
    detail:
      "Draft 1, 4, or 7 structured posts from a single Content Request—or switch to Manual Mode anytime you want to write entirely on your own."
  },
  {
    title: "Multi-Part Threads Posts",
    detail:
      "Build standalone posts and chained multi-part threads with inline part editing and strict 500-character checks for Meta Threads."
  },
  {
    title: "Creator Context & Voice Preservation",
    detail:
      "Save your positioning, writing style, words to avoid, and approved links once so drafts stay grounded in how you actually think and write."
  },
  {
    title: "Smart Content Library",
    detail:
      "Save drafts, mark posts ready, refine hooks, and organize upcoming ideas in one private workspace."
  },
  {
    title: "Content Scheduling & Direct Publishing",
    detail:
      "Arrange single posts and multi-part reply chains on a visual calendar and publish through official Meta Threads OAuth."
  },
  {
    title: "Real Performance Analytics",
    detail:
      "Sync actual views, likes, replies, reposts, quotes, and engagement metrics from your connected Meta Threads account—with zero fabricated numbers."
  }
];

export const FOUNDER_DIFFERENTIATORS: ReadonlyArray<AboutWorkDifferentiator> = [
  {
    number: "01",
    title: "Experience Before Theory",
    lead: "I build from personal experience.",
    body: "Every workflow inside this platform begins with a problem I ran into directly while writing posts, studying audience responses, pursuing customers, and building products after work. Software built from real friction behaves differently from software designed around assumptions."
  },
  {
    number: "02",
    title: "Creator & Developer",
    lead: "I don’t simply teach people what to do. I build technology that helps them do it.",
    body: "Advice alone stops at the moment you close a book or finish a thread. Writing code lets me take the exact repeatable mechanisms that make publishing, planning, and selling clearer—and turn them into practical software you can use immediately."
  },
  {
    number: "03",
    title: "Education Should Be Accessible",
    lead: "Foundational creator skills should never sit behind a paywall.",
    body: "I believe knowledge should be accessible. ContentPaysUs Academy provides structured, practical courses designed to help creators learn clear principles and take concrete action before they ever spend a dollar on tools."
  },
  {
    number: "04",
    title: "Connected Systems",
    lead: "Entrepreneurship works through interconnected systems, not isolated tools.",
    body: "Most creators lose hours copying notes between unrelated apps and re-explaining their business to every new prompt. Every application in ContentPaysUs is designed to contribute to the larger business you are building through shared context."
  },
  {
    number: "05",
    title: "Building in Public",
    lead: "I document the work while actively building it.",
    body: "I share lessons, experiments, discoveries, technical hurdles, and real progress in public rather than pretending everything is already finished. You can watch the thinking evolve in real time on Threads at @contentpaysyou."
  },
  {
    number: "06",
    title: "Success Through Contribution",
    lead: "My ambition extends beyond developing software.",
    body: "I want to help everyday people recognize the practical value of what they already know and develop the skill to turn that knowledge into real opportunities for themselves and the people they serve."
  }
];

export const PHILOSOPHY_FRAMEWORKS: ReadonlyArray<AboutWorkFramework> = [
  {
    id: "recognition-revelation-result",
    number: "01",
    title: "Recognition → Revelation → Result",
    summary:
      "Strong educational writing meets a reader where they are, introduces a sharper lens, and makes the next practical outcome visible.",
    layout: "flow",
    nodes: [
      {
        label: "Recognition",
        detail: "Name a familiar situation clearly so the reader immediately recognizes the friction."
      },
      {
        label: "Revelation",
        detail: "Offer a grounded perspective or mechanism that explains why the usual approach stalls."
      },
      {
        label: "Result",
        detail: "Clarify the concrete outcome that becomes possible once the reader acts on the insight."
      }
    ],
    takeaway: "People rarely act on vague advice; they act when they see their situation clearly and understand what changes next."
  },
  {
    id: "future-chain",
    number: "02",
    title: "Future Chain",
    summary:
      "Communication is not decoration. The precision of your words sets off a chain reaction that shapes what someone decides to do next.",
    layout: "chain",
    nodes: [
      { label: "Word", detail: "The exact language you choose." },
      { label: "Meaning", detail: "How the reader interprets it." },
      { label: "Decision", detail: "The choice that follows clarity." },
      { label: "Action", detail: "The concrete step taken." },
      { label: "Consequence", detail: "The real-world feedback produced." },
      { label: "Future", detail: "The compounding direction built over time." }
    ],
    takeaway: "Change the clarity of the word, and you change the quality of the decision and every step that follows."
  },
  {
    id: "attention-conversations-clarity-sales",
    number: "03",
    title: "Attention → Conversations → Clarity → Sales",
    summary:
      "A sustainable creator business rarely jumps straight from a cold post to a checkout page. Trust moves through four clear stages.",
    layout: "flow",
    nodes: [
      {
        label: "Attention",
        detail: "Useful content introduces people to how you think and what you build."
      },
      {
        label: "Conversations",
        detail: "Replies and direct dialogue reveal real questions and everyday obstacles."
      },
      {
        label: "Clarity",
        detail: "Thoughtful answers build mutual understanding around the exact problem and fit."
      },
      {
        label: "Sales",
        detail: "When your solution matches a real need, purchasing becomes a logical next step."
      }
    ],
    takeaway: "Content opens the door; conversations uncover what people actually need help solving."
  },
  {
    id: "specificity-lock",
    number: "04",
    title: "Specificity Lock",
    summary:
      "Vague content blends into the feed. Locking five deliberate constraints turns a broad thought into a message people remember.",
    layout: "lock",
    nodes: [
      { label: "One Identifiable Audience", detail: "Speak to a real person in a real context." },
      { label: "One Specific Problem", detail: "Address one obstacle instead of five at once." },
      { label: "One Central Message", detail: "Hold a single clear thesis from start to finish." },
      { label: "One Valuable Insight", detail: "Give the reader a mechanism they can understand." },
      { label: "One Intended Outcome", detail: "Leave them with one clear takeaway or next step." }
    ],
    takeaway: "Clarity comes from choosing what to leave out so the core point stands cleanly on its own."
  },
  {
    id: "five-block-framework",
    number: "05",
    title: "5-Block Framework",
    summary:
      "A repeatable five-part structure for turning raw experience into clear posts, lessons, and threads that readers can apply right away.",
    layout: "blocks",
    nodes: [
      { label: "Hook", detail: "Open directly on the tension, observation, or question." },
      { label: "Recognition", detail: "Mirror the exact situation so the reader knows it applies." },
      { label: "Insight", detail: "Explain the underlying principle or practical mechanism." },
      { label: "Application", detail: "Show how to put the idea to work in concrete steps." },
      { label: "Resolution", detail: "Close with a crisp synthesis that stays memorable." }
    ],
    takeaway: "Structure does not flatten your voice—it gives your ideas a clear path from page to action."
  }
];

export const AI_ACCELERATES: ReadonlyArray<string> = [
  "Research",
  "Writing",
  "Organization",
  "Planning",
  "Product development",
  "Automation",
  "Execution"
];

export const HUMAN_CONTRIBUTES: ReadonlyArray<string> = [
  "Experience",
  "Judgment",
  "Creativity",
  "Empathy",
  "Relationships",
  "Purpose",
  "Decision-making"
];

export const INTENDED_AUDIENCE_GROUPS: ReadonlyArray<string> = [
  "Employees building businesses outside working hours",
  "Aspiring entrepreneurs taking their first deliberate steps",
  "Small content creators growing an audience from scratch",
  "Freelancers packaging practical expertise",
  "Digital product creators turning notes into useful resources",
  "Knowledge-based entrepreneurs teaching what they practice",
  "AI-powered solopreneurs running lean operations",
  "Personal brands built on clarity and trust",
  "People pursuing their very first customer",
  "People working steadily toward greater financial independence"
];

export const FIRST_SALE_JOURNEY_STAGES: ReadonlyArray<{
  step: string;
  stage: string;
  description: string;
}> = [
  { step: "01", stage: "Learn", description: "Study practical creator principles free in ContentPaysUs Academy." },
  { step: "02", stage: "Identify", description: "Clarify your positioning and validate real buyer problems." },
  { step: "03", stage: "Build", description: "Shape a clear commercial offer and structure helpful assets." },
  { step: "04", stage: "Attract", description: "Publish consistent, voice-preserved Meta Threads content." },
  { step: "05", stage: "Connect", description: "Build peer relationships and host organized buyer conversations." },
  { step: "06", stage: "Sell", description: "Guide interested readers cleanly from inquiry to a fair offer." },
  { step: "07", stage: "Deliver", description: "Fulfill products smoothly and organize honest customer proof." },
  { step: "08", stage: "Grow", description: "Review real metrics, refine systems, and scale with clarity." }
];

export const WHY_CONTENTPAYSUS_EXISTS_POINTS: ReadonlyArray<{
  title: string;
  description: string;
}> = [
  {
    title: "Accessible Creator Education",
    description:
      "Practical courses built directly into the platform so creators understand the fundamentals behind every tool."
  },
  {
    title: "AI-Powered Execution",
    description:
      "Assistance that speeds up drafting, planning, and organization while keeping your human voice and editorial judgment in control."
  },
  {
    title: "Connected Specialized Applications",
    description:
      "Focused tools built for distinct business jobs rather than forcing every workflow into one cluttered generic dashboard."
  },
  {
    title: "Shared Intelligence",
    description:
      "A persistent context layer so your brand identity, audience notes, and project objectives carry forward across applications."
  },
  {
    title: "An Active Builder-Founder",
    description:
      "Designed by someone actively publishing, experimenting, coding, and building alongside the creators using the platform."
  },
  {
    title: "A Guided Path Toward a First Sale",
    description:
      "Structured milestones inside the First Sale Engine that keep attention focused on earning a genuine first customer."
  },
  {
    title: "Practical Content & Business Workflows",
    description:
      "Direct bridges between daily Meta Threads publishing, offer structure, buyer conversations, delivery, and real reporting."
  },
  {
    title: "Community Built Around Shared Progress",
    description:
      "An ecosystem oriented around real builders exchanging honest feedback and moving forward together."
  }
];

/**
 * Chronological founder milestones maintained in structured data.
 * Uses truthful chronological sequence labels rather than invented dates.
 */
export const FOUNDER_TIMELINE: ReadonlyArray<AboutWorkTimelineEntry> = [
  {
    phase: "Phase 01",
    title: "Beginning the Creator Journey",
    description:
      "Started publishing in public while working a day job—learning firsthand what it takes to show clarity and discipline from zero."
  },
  {
    phase: "Phase 02",
    title: "Publishing Thousands of Posts",
    description:
      "Wrote and tested thousands of posts, studying what made readers pause, understand an idea, reply, and stay engaged."
  },
  {
    phase: "Phase 03",
    title: "Earning a First Sale",
    description:
      "Proved that practical knowledge shared with honesty and clarity can earn real buyer trust—crystallizing the Attention → Conversations → Clarity → Sales model."
  },
  {
    phase: "Phase 04",
    title: "Developing Educational Frameworks",
    description:
      "Codified repeatable thinking and writing systems including Recognition → Revelation → Result, Future Chain, Specificity Lock, and the 5-Block Framework."
  },
  {
    phase: "Phase 05",
    title: "Writing Creator Education Books",
    description:
      "Authored structured operating guides covering how to earn your first 1,000 genuine followers and how to build a repeatable path to your first sale."
  },
  {
    phase: "Phase 06",
    title: "Building ThreadsWorks",
    description:
      "Built the founding software application on ThreadsWorks.com to solve personal friction around drafting, voice preservation, and organizing Meta Threads content."
  },
  {
    phase: "Phase 07",
    title: "Introducing AI-Powered Scheduling & Publishing",
    description:
      "Connected the writing studio, Smart Content Library, visual calendar, official Meta Threads OAuth publishing, and real synced performance analytics."
  },
  {
    phase: "Phase 08",
    title: "Launching the ContentPaysUs Ecosystem",
    description:
      "Expanded ThreadsWorks into ContentPaysUs—an interconnected operating system of 20 specialized applications organized across Create & Sell, Connect & Grow, and Automate & Scale with Shared Intelligence."
  },
  {
    phase: "Phase 09",
    title: "Developing ContentPaysUs Academy",
    description:
      "Brought free, interactive creator courses directly into the platform so anyone can study foundational growth and first-sale systems alongside the tools."
  },
  {
    phase: "Phase 10",
    title: "Establishing the First Sale Mission",
    description:
      "Committed the entire ecosystem to one clear guiding mission: helping 1,000 everyday creators achieve their first verified sale."
  }
];

export const ABOUTWORK_CLOSING = {
  heading: "Turn What You Know Into What You Earn.",
  supportingStatement:
    "You don’t need to have everything figured out. You need somewhere to start, the willingness to learn, and the tools to keep moving forward.",
  secondLine: "ContentPaysUs is being built to help you take that next step.",
  brandStatement: "Learn for free. Build with AI. Grow together.",
  primaryButtonLabel: "Get Started Free",
  secondaryButtonLabel: "Explore the Academy",
  founderLinkLabel: "Follow @contentpaysyou"
};
