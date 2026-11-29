import type { EcosystemApp } from "./contentPaysUsRegistry";

export interface TutorialTocItem {
  id: string;
  number: string;
  label: string;
}

export interface GettingStartedItem {
  step: string;
  title: string;
  summary: string;
  details: string[];
  actionLabel?: string;
  actionPath?: string;
}

export interface FirstPostStep {
  step: string;
  title: string;
  uiPath: string;
  instruction: string;
  tip: string;
}

export interface BusinessJourneyStage {
  stage: EcosystemApp["journeyStage"];
  step: string;
  goal: string;
  dataHandoff: string;
  appIds: string[];
  includesAcademy?: boolean;
}

export interface AppTutorialGuide {
  whenToUse: string;
  howToUseSteps: string[];
  directDestinationLabel: string;
  directDestinationPath: string;
}

export interface TutorialFaqItem {
  question: string;
  answer: string;
}

export const HOW_TO_START_TOC: ReadonlyArray<TutorialTocItem> = [
  { id: "getting-started", number: "01", label: "Getting Started" },
  { id: "create-your-first-post", number: "02", label: "Create Your First Post" },
  { id: "build-your-creator-business", number: "03", label: "Build Your Creator Business" },
  { id: "application-directory", number: "04", label: "Complete Application Directory" },
  { id: "academy", number: "05", label: "ContentPaysUs Academy" },
  { id: "faq", number: "06", label: "Frequently Asked Questions" }
];

export const GETTING_STARTED_ITEMS: ReadonlyArray<GettingStartedItem> = [
  {
    step: "01",
    title: "Create Your Account",
    summary:
      "Sign up free at ThreadsWorks.com using Google Sign-In or email and password—no credit card is required to start.",
    details: [
      "Select Get Started Free from the header or homepage to open the sign-up portal.",
      "One account gives you access to ThreadsWorks and the connected ContentPaysUs workspace under a single identity.",
      "Your saved drafts, Creator Context, projects, and learning progress stay privately tied to your account."
    ],
    actionLabel: "Get Started Free",
    actionPath: "/?auth=signup"
  },
  {
    step: "02",
    title: "Set Up Creator Context & Business Information",
    summary:
      "Open Profile to configure your Creator Context & Intelligence Hub so every connected tool writes in your voice and reflects your real business.",
    details: [
      "Go to Profile → Creator Context & Intelligence Hub and describe who you are, who you help, your writing voice, and words to avoid.",
      "You can type directly or use voice dictation, then click Save Creator Context to sync your profile.",
      "Add approved destination URLs under Your Links so call-to-action links only reference destinations you explicitly authorize."
    ],
    actionLabel: "Open Profile & Context",
    actionPath: "/profile"
  },
  {
    step: "03",
    title: "Navigate the Workspace",
    summary:
      "Move between five core areas from the top bar (or bottom navigation on mobile) without losing your place.",
    details: [
      "Content (/create): Write single Meta Threads posts and multi-part threads with AI or Manual Mode.",
      "Workspace (/workspace): Access the First Sale Engine, all 21 ContentPaysUs applications by category, Shared Projects, Academy, Memberships, and Shared Intelligence Memory.",
      "Calendar (/calendar): Manage your 7-Day Plan, Month Grid, Smart Content Library, and Content Memory.",
      "Analytics (/analytics): Sync and inspect real performance from your connected Meta Threads account.",
      "Profile (/profile): Update Creator Context, Your Links, Partner Hub, and account settings."
    ],
    actionLabel: "Open Workspace",
    actionPath: "/workspace"
  },
  {
    step: "04",
    title: "Understand Shared Intelligence",
    summary:
      "Shared Intelligence keeps your brand identity, audience notes, business positioning, and saved artifacts connected across applications.",
    details: [
      "Update your Creator Context once and compatible applications read that context automatically—eliminating repetitive re-prompting.",
      "Inspect stored memory records anytime inside Workspace → Memory.",
      "AI hypotheses are explicitly separated from verified facts, zero performance metrics are fabricated, and Project Z experiments stay strictly isolated from live records."
    ],
    actionLabel: "Explore Workspace Memory",
    actionPath: "/workspace"
  },
  {
    step: "05",
    title: "Connect Your Meta Threads Account",
    summary:
      "Authorize your Meta Threads profile through official Meta OAuth so you can publish immediately, schedule posts, and sync real insights.",
    details: [
      "Click Connect Threads Account from the Content workspace header, Calendar, Analytics, or the Settings gear → Threads Connection tab.",
      "Approve the requested Meta permissions (basic profile, content publishing, and optional insights for Analytics).",
      "Tokens are stored server-side and can be refreshed or disconnected at any time from Settings."
    ],
    actionLabel: "Open Calendar & Connection",
    actionPath: "/calendar"
  },
  {
    step: "06",
    title: "Understand Available Membership Features",
    summary:
      "Start on the Free plan and upgrade only when your publishing volume or ecosystem needs grow.",
    details: [
      "Free ($0/month): Includes 150 AI generations per month (room for 60+ posts plus revisions), up to 5 scheduled Meta Threads posts per day, direct OAuth publishing, Creator Context, Content Library, and free Academy access.",
      "ThreadsWorks Pro ($7/month or $59/year): Unlocks unlimited AI content generations and unlimited daily scheduled Meta Threads posts.",
      "ContentPaysClub ($29/month) and ContentPaysBundle ($100/month) are listed in the membership catalog with gated checkout as additional ecosystem offerings expand."
    ],
    actionLabel: "Compare Plans",
    actionPath: "/pricing"
  }
];

export const FIRST_POST_STEPS: ReadonlyArray<FirstPostStep> = [
  {
    step: "01",
    title: "Open ThreadsWorks",
    uiPath: "Navigation → Content (/create)",
    instruction:
      "Sign in and select Content in the navigation bar to open the Create Content studio. Confirm that AI MODE — CREATE WITH ME is selected (or switch to MANUAL MODE — LET ME WRITE anytime you want to write with zero AI assistance).",
    tip: "Check the CREATOR CONTEXT status bar at the top of the studio. If it is empty, click Set Up Context or Edit Context first so drafts match your natural voice."
  },
  {
    step: "02",
    title: "Enter Your Content Idea",
    uiPath: "Content Request box · Speak · Save as Idea",
    instruction:
      "Type a rough topic, observation, teaching point, or question into the Content Request box. You can also tap Speak to dictate your thought using voice-to-text, or click Save as Idea to store the prompt in your idea bank for later.",
    tip: "Clear, specific observations produce stronger drafts than broad one-word topics—for example, describe a real lesson from your work and who it helps."
  },
  {
    step: "03",
    title: "Choose Your Generation Settings",
    uiPath: "How Many Posts (1, 4, or 7) · All AI Recommendations Active",
    instruction:
      "Choose how many drafts to create from the How Many Posts dropdown: 1 post, 4 posts (default), or 7 posts. By default, All AI Recommendations Active automatically chooses single-post vs. multi-part thread length, sentence pacing, and rotating writing angles. If you want a specific format—such as a 5-part thread or a single concise post—state that directly inside your Content Request.",
    tip: "Batch sizes of 4 or 7 automatically rotate across distinct writing angles so every draft explores a fresh perspective instead of repeating the same opener."
  },
  {
    step: "04",
    title: "Generate Your Drafts",
    uiPath: "Create Content button → GENERATED THREADS DRAFTS",
    instruction:
      "Click Create Content. ThreadsWorks runs a persistent generation job and populates your GENERATED THREADS DRAFTS cards below, enforcing Meta Threads' 500-character limit on every part.",
    tip: "Because generation runs as a persistent job, completed drafts are preserved and automatically recovered even if your mobile browser briefly loses connection."
  },
  {
    step: "05",
    title: "Review and Edit Each Draft",
    uiPath: "Inline title & PART bubbles · Score · + Add AI Part · Add Empty Part",
    instruction:
      "Click any draft title or PART text bubble to edit copy directly inline. Review the quality Score indicator on each card, click + Add AI Part to generate a continuation, click Add Empty Part to write your own follow-up reply, delete unwanted parts, or click the regenerate button on a single card for a fresh variation.",
    tip: "Always read Part 1 aloud before publishing. You retain complete editorial control over every word."
  },
  {
    step: "06",
    title: "Save Your Work to the Library",
    uiPath: "Save Draft · Mark Ready · Add to Week · Copy · Add All To Calendar",
    instruction:
      "Click Save Draft (or Update Draft after edits) to store a post in your private Smart Content Library, or click Mark Ready when it is approved for publishing. Use Copy to copy clean text, Add to Week to stage a post in your weekly plan, or Add All To Calendar to queue an entire batch.",
    tip: "Drafts generated by AI or transferred from other ContentPaysUs apps are never published automatically—nothing goes live until you explicitly schedule or publish it."
  },
  {
    step: "07",
    title: "Schedule or Publish to Meta Threads",
    uiPath: "Schedule · Publish to Threads · Calendar (/calendar)",
    instruction:
      "On any draft card, click Publish to Threads to post immediately through your connected Meta Threads account, or click Schedule to pick a specific date and time. Open Calendar to switch between the 7-Day Plan, Month Grid, Smart Content Library, and Memory views, reschedule slots, or edit queued posts before they publish.",
    tip: "Free accounts can schedule up to 5 Meta Threads posts per day; ThreadsWorks Pro removes the daily scheduling cap."
  },
  {
    step: "08",
    title: "Review Real Performance",
    uiPath: "Navigation → Analytics (/analytics)",
    instruction:
      "Open Analytics and click Sync to pull verified post metrics (views, likes, replies, reposts, quotes, and engagement rate) from your connected Meta Threads account. Filter by timeframe (1d, 7d, or 30d), content pillar, topic, or keyword, and open individual posts to see what resonated.",
    tip: "Analytics displays strictly real synced Meta Threads data—never simulated or placeholder numbers. Make sure insights permission was approved during Meta OAuth."
  }
];

export const CREATOR_BUSINESS_JOURNEY: ReadonlyArray<BusinessJourneyStage> = [
  {
    stage: "Learn",
    step: "01",
    goal: "Study foundational creator business frameworks in ContentPaysUs Academy before guessing what to build.",
    dataHandoff: "Interactive course checklists and worksheets clarify your starting path and feed your Creator Context.",
    appIds: [],
    includesAcademy: true
  },
  {
    stage: "Identify",
    step: "02",
    goal: "Clarify your personal positioning, voice, audience, and real buyer problems worth solving.",
    dataHandoff: "CreatorWorks saves approved brand identity to Shared Intelligence; DemandWorks passes documented buyer language to OfferWorks and ContentWorks.",
    appIds: ["creatorworks", "demandworks"]
  },
  {
    stage: "Build",
    step: "03",
    goal: "Shape your expertise into a clear commercial offer and package structured digital product assets.",
    dataHandoff: "OfferWorks sends offer blueprints into ProductWorks (In Development), StoreWorks, FunnelWorks, and SalesWorks.",
    appIds: ["offerworks", "productworks"]
  },
  {
    stage: "Attract",
    step: "04",
    goal: "Plan consistent content pillars and publish voice-preserved Meta Threads posts that earn attention and trust.",
    dataHandoff: "ContentWorks transfers structured content briefs directly into ThreadsWorks as drafts ready for your review.",
    appIds: ["contentworks", "threadsworks"]
  },
  {
    stage: "Connect",
    step: "05",
    goal: "Build peer relationships inside the creator network and host structured discovery or coaching conversations.",
    dataHandoff: "MeetingWorks logs agendas and summaries connected to SalesWorks contacts and DemandWorks buyer insights.",
    appIds: ["communityworks", "meetingworks"]
  },
  {
    stage: "Sell",
    step: "06",
    goal: "Guide interested readers from content to opt-ins, track buyer conversations in your CRM, and organize storefront listings.",
    dataHandoff: "FunnelWorks captures leads directly into SalesWorks CRM; StoreWorks organizes product catalogs and bundles connected to DeliveryWorks.",
    appIds: ["funnelworks", "salesworks", "storeworks"]
  },
  {
    stage: "Deliver",
    step: "07",
    goal: "Fulfill digital products smoothly, onboard customers cleanly, and collect honest, verification-tagged proof.",
    dataHandoff: "DeliveryWorks tracks fulfillment and onboarding feedback, routing verified customer outcomes to ProofWorks.",
    appIds: ["deliveryworks", "proofworks"]
  },
  {
    stage: "Grow",
    step: "08",
    goal: "Measure real data, coordinate collaborators, manage referrals, automate safe internal handoffs, track real P&L, plan ads, and test bold ideas safely.",
    dataHandoff: "GrowthWorks and FinanceWorks read strictly verified records; AutomationWorks orchestrates approval-gated handoffs; Project Z stays sandbox-isolated.",
    appIds: ["teamworks", "affiliateworks", "growthworks", "automationworks", "financeworks", "adsworks", "projectz"]
  }
];

export const FIRST_SALE_ENGINE_HIGHLIGHTS: ReadonlyArray<{
  title: string;
  body: string;
}> = [
  {
    title: "12 Dynamic Milestones Grounded in Real Records",
    body: "Open Workspace → First Sale Engine to inspect your progress across 12 practical milestones—from configuring Creator Context and documenting buyer demand to defining an offer, creating drafts, tracking buyer conversations, and recording your first verified sale. Click Refresh Progress anytime to re-evaluate your real workspace records."
  },
  {
    title: "Strict Verified-Sale Integrity",
    body: "A verified creator sale is counted only when it represents a genuine customer purchase of your product or service. Test payments, self-purchases, refunded transactions, and ThreadsWorks SaaS subscription fees are strictly excluded."
  },
  {
    title: "Shared Projects & Approval-Safe Transfers",
    body: "Group related work inside Workspace → Projects so multiple applications share a single project objective. When you transfer an artifact across apps—such as Save Draft to ThreadsWorks Library—it lands as an editable draft and never auto-publishes without your approval."
  }
];

/**
 * Tutorial-specific usage guidance keyed strictly by exact app.id from
 * src/data/contentPaysUsRegistry.ts. Names, descriptions, problems solved,
 * outputs, relationships, and availability statuses are always read live
 * from the registry—never duplicated here.
 */
export const APP_TUTORIAL_GUIDES: Record<string, AppTutorialGuide> = {
  "topic-sniper": {
    whenToUse: "Use TopicSniper when you want to find relevant Threads conversations based on your business and audience.",
    howToUseSteps: ["Open Workspace, then Connect & Grow and launch TopicSniper.", "Generate personalized search suggestions using your creator context and optional focus.", "Open a suggested search on Threads and review the actual conversations before responding."],
    directDestinationLabel: "Launch TopicSniper",
    directDestinationPath: "/workspace?app=topic-sniper"
  },
  creatorworks: {
    whenToUse:
      "Start here when launching your creator brand, refining your positioning, or tightening your voice guidelines before drafting posts or offers.",
    howToUseSteps: [
      "Open Workspace → Create & Sell → CreatorWorks and select one of the 11 live brand tools (such as Brand Positioning Blueprint, Creator Bio Suite, or Brand Voice & Tone Guidelines).",
      "Enter your expertise, audience, and real background details; Shared Intelligence preloads any context already saved in your Profile.",
      "Review and edit each generated section inline, then sync approved positioning or voice guidelines back to your Creator Profile and export or transfer them to DemandWorks, OfferWorks, or ContentWorks."
    ],
    directDestinationLabel: "Open CreatorWorks",
    directDestinationPath: "/workspace?app=creatorworks"
  },
  demandworks: {
    whenToUse:
      "Use before building a product or offer so your work is anchored in real audience questions and buyer interviews instead of guesswork.",
    howToUseSteps: [
      "Open Workspace → Create & Sell → DemandWorks to run live structured tools including Find Problems to Solve, Talk to Potential Customers, Create a Customer Survey, and Understand Your Customers.",
      "Paste real replies, DMs, or call notes into Understand Your Customers so AI hypotheses stay clearly separated from verified buyer evidence.",
      "Note: Automated live web scraping (Discover Trending Demand) is In Development and currently gated until an external research feed is connected."
    ],
    directDestinationLabel: "Open DemandWorks",
    directDestinationPath: "/workspace?app=demandworks"
  },
  offerworks: {
    whenToUse:
      "Use once you know the buyer problem you want to solve and need a clear promise, deliverable list, pricing tiers, bonuses, and honest refund terms.",
    howToUseSteps: [
      "Open Workspace → Create & Sell → OfferWorks and start with Core Offer Blueprint to define your offer promise, exact deliverables, and fit criteria.",
      "Use Pricing & Tier Architecture, Lead Magnet Concept Builder, Low-Ticket Starter Offer Designer, and Honest Offer FAQ Builder to complete your commercial packaging.",
      "Save versioned blueprints to your project and transfer them into StoreWorks, FunnelWorks, or SalesWorks."
    ],
    directDestinationLabel: "Open OfferWorks",
    directDestinationPath: "/workspace?app=offerworks"
  },
  productworks: {
    whenToUse:
      "Review the ProductWorks roadmap when planning future downloadable PDF playbooks, slide carousels, and companion promotional drafts.",
    howToUseSteps: [
      "ProductWorks is currently In Development. End-to-end digital product creation, downloadable PDF/carousel exports, and automated promotion workflows are not yet available.",
      "Visit /productworks to inspect the planned Idea → Product Assets → Promotion Drafts workflow.",
      "While ProductWorks is in development, you can define your offer in OfferWorks, structure curriculum or delivery plans in DeliveryWorks, and write launch content in ThreadsWorks."
    ],
    directDestinationLabel: "View ProductWorks Roadmap",
    directDestinationPath: "/productworks"
  },
  threadsworks: {
    whenToUse:
      "Use daily or weekly to turn ideas into voice-preserved Meta Threads posts and multi-part threads, organize drafts, schedule publishing, and track synced insights.",
    howToUseSteps: [
      "Open Content (/create), enter your idea in Content Request, choose 1, 4, or 7 posts, and click Create Content.",
      "Edit drafts inline, save approved posts to your Smart Content Library, and schedule or publish directly via official Meta Threads OAuth.",
      "Open Calendar (/calendar) to manage upcoming slots and Analytics (/analytics) to review real synced Meta Threads performance."
    ],
    directDestinationLabel: "Open ThreadsWorks",
    directDestinationPath: "/create"
  },
  contentworks: {
    whenToUse:
      "Use when mapping monthly content pillars, topic clusters, or product launch campaigns so your weekly Threads posts follow a cohesive strategy.",
    howToUseSteps: [
      "Open Workspace → Create & Sell → ContentWorks and pick from the 10 live editorial planning tools (such as Content Pillar Architecture or Multi-Week Editorial Calendar).",
      "Generate and refine your topic clusters or campaign briefs using your synced Creator Context.",
      "Transfer any finished content brief straight into ThreadsWorks as a draft ready for editing and scheduling."
    ],
    directDestinationLabel: "Open ContentWorks",
    directDestinationPath: "/workspace?app=contentworks"
  },
  funnelworks: {
    whenToUse:
      "Use when designing the path from public Meta Threads posts to your lead magnet, landing page, welcome sequence, and paid offer.",
    howToUseSteps: [
      "Open Workspace → Create & Sell → FunnelWorks to build landing page copy, opt-in flows, link-in-bio hubs, welcome sequences, launch emails, and newsletters.",
      "Use the live Firestore lead capture workflow to record incoming leads directly into your SalesWorks CRM.",
      "Note: Automated outbound email broadcasting is In Development and requires a connected ESP/SMTP provider before emails can be sent automatically."
    ],
    directDestinationLabel: "Open FunnelWorks",
    directDestinationPath: "/workspace?app=funnelworks"
  },
  salesworks: {
    whenToUse:
      "Use whenever you are managing real buyer conversations, writing a transparent sales page, preparing proposals, or tracking deals toward your first verified sale.",
    howToUseSteps: [
      "Open Workspace → Create & Sell → SalesWorks to add and track contacts across your persistent Customer CRM & Sales Pipeline.",
      "Use live sales copy tools to draft clear sales pages, outreach messages, objection responses, follow-up emails, proposals, and client agreements.",
      "Log closed customer outcomes accurately so DeliveryWorks, FinanceWorks, and the First Sale Engine reflect real results."
    ],
    directDestinationLabel: "Open SalesWorks",
    directDestinationPath: "/workspace?app=salesworks"
  },
  storeworks: {
    whenToUse:
      "Use when organizing your product catalog, pricing tiers, discount codes, and themed bundles in one structured storefront workspace.",
    howToUseSteps: [
      "Open Workspace → Create & Sell → StoreWorks to create persistent product listings, configure pricing tiers, organize discount codes, and assemble product bundles.",
      "Pull offer details from OfferWorks and connect fulfilled items to DeliveryWorks.",
      "Note: Live creator marketplace checkout and automated seller payouts are In Development and require Stripe Connect integration."
    ],
    directDestinationLabel: "Open StoreWorks",
    directDestinationPath: "/workspace?app=storeworks"
  },
  deliveryworks: {
    whenToUse:
      "Use as soon as you prepare to onboard buyers, deliver digital assets, host structured course modules, or collect post-purchase feedback.",
    howToUseSteps: [
      "Open Workspace → Create & Sell → DeliveryWorks to organize digital product delivery records and structured course modules, lessons, and quizzes.",
      "Generate clear welcome emails, customer onboarding checklists, support reply playbooks, and feedback prompts.",
      "Route verified customer feedback and real outcomes straight into ProofWorks."
    ],
    directDestinationLabel: "Open DeliveryWorks",
    directDestinationPath: "/workspace?app=deliveryworks"
  },
  communityworks: {
    whenToUse:
      "Use to connect with fellow creators inside ContentPaysUs, share progress, exchange peer feedback, join groups, and send direct messages.",
    howToUseSteps: [
      "Open Workspace → Connect & Grow → CommunityWorks to browse the internal creator feed, publish updates, comment, like, repost, and save helpful posts.",
      "Follow creators, join focused discussion groups, or send direct messages to collaborate.",
      "Share meeting invitations or product updates and use built-in report and block moderation controls whenever needed."
    ],
    directDestinationLabel: "Open CommunityWorks",
    directDestinationPath: "/workspace?app=communityworks"
  },
  meetingworks: {
    whenToUse:
      "Use when organizing customer discovery interviews, buyer Q&A calls, or coaching sessions that need clear agendas and documented follow-ups.",
    howToUseSteps: [
      "Open Workspace → Connect & Grow → MeetingWorks to schedule appointments, create persistent meeting rooms, share invitations, and manage structured agendas and in-room chat.",
      "Record host notes and generate AI meeting summaries, action items, and follow-up drafts tied to your SalesWorks contacts.",
      "Note: Live browser audio, video, and screen-sharing rooms are In Development and require external WebRTC media infrastructure."
    ],
    directDestinationLabel: "Open MeetingWorks",
    directDestinationPath: "/workspace?app=meetingworks"
  },
  proofworks: {
    whenToUse:
      "Use after delivering value to customers so genuine testimonials, reviews, and case studies are organized with transparent verification labels.",
    howToUseSteps: [
      "Open Workspace → Connect & Grow → ProofWorks to store customer quotes and outcomes inside your persistent Proof & Evidence Library.",
      "Tag every entry honestly by verification tier (self-reported, evidence-supported, or transaction-verified) and never fabricate or inflate results.",
      "Use testimonial request and case study builders to turn real outcomes into proof assets for SalesWorks, StoreWorks, and ThreadsWorks."
    ],
    directDestinationLabel: "Open ProofWorks",
    directDestinationPath: "/workspace?app=proofworks"
  },
  teamworks: {
    whenToUse:
      "Use when collaborating with editors, assistants, or co-creators who need clear roles, shared tasks, milestones, and approval checkpoints.",
    howToUseSteps: [
      "Open Workspace → Connect & Grow → TeamWorks to create shared team workspaces and assign role-based responsibilities.",
      "Track deliverables on task and milestone boards and route drafts through human approval gates before publishing.",
      "Draft co-marketing proposals and collaboration agreements while keeping owner permissions intact."
    ],
    directDestinationLabel: "Open TeamWorks",
    directDestinationPath: "/workspace?app=teamworks"
  },
  affiliateworks: {
    whenToUse:
      "Use when setting up partner referral terms, generating trackable links, or equipping customers and peers with honest swipe copy.",
    howToUseSteps: [
      "Open Workspace → Connect & Grow → AffiliateWorks to configure affiliate program terms, commission structures, and trackable referral links with built-in self-referral prevention.",
      "Draft partner swipe copy and launch invitation templates so collaborators describe your offer accurately.",
      "Review attribution alongside your existing Profile → Partner Hub and track commissions with FinanceWorks."
    ],
    directDestinationLabel: "Open AffiliateWorks",
    directDestinationPath: "/workspace?app=affiliateworks"
  },
  growthworks: {
    whenToUse:
      "Use during weekly or monthly reviews to inspect real workspace metrics and design focused, testable growth experiments.",
    howToUseSteps: [
      "Open Workspace → Connect & Grow → GrowthWorks to review real performance summaries read directly from your Firestore and synced ThreadsWorks records.",
      "Use the live experiment and quarterly goal planning tools to document hypotheses, success criteria, and review dates.",
      "Feed winning topics back into ContentWorks and ThreadsWorks instead of guessing your next move."
    ],
    directDestinationLabel: "Open GrowthWorks",
    directDestinationPath: "/workspace?app=growthworks"
  },
  automationworks: {
    whenToUse:
      "Use when you want repeatable internal handoffs between ContentPaysUs apps—such as preparing drafts or onboarding checklists—with human approval required before any external action.",
    howToUseSteps: [
      "Open Workspace → Automate & Scale → AutomationWorks to create trigger → condition → action workflows across your internal workspace.",
      "Configure mandatory human approval gates so external publishing or payment actions are never triggered without your review.",
      "Inspect idempotent execution logs and bounded retry history to verify every automated run."
    ],
    directDestinationLabel: "Open AutomationWorks",
    directDestinationPath: "/workspace?app=automationworks"
  },
  financeworks: {
    whenToUse:
      "Use to log business expenses, create clean client invoices, review real profit-and-loss rollups, and model clearly labeled budget scenarios.",
    howToUseSteps: [
      "Open Workspace → Automate & Scale → FinanceWorks to record real business expenses in your persistent ledger.",
      "Generate client invoices and download them as HTML, CSV, or print-ready PDF files.",
      "Review real P&L summaries built strictly from recorded expenses and verified sales, and separate clearly labeled forecast models from actual results."
    ],
    directDestinationLabel: "Open FinanceWorks",
    directDestinationPath: "/workspace?app=financeworks"
  },
  adsworks: {
    whenToUse:
      "Use only after validating your messaging and offer organically, when you are ready to draft disciplined paid campaign briefs and creative variations.",
    howToUseSteps: [
      "Open Workspace → Automate & Scale → AdsWorks to use live planning tools for ad copy variations, short-form video scripts, campaign strategy, targeting briefs, and budget models.",
      "Pull proven organic angles from ThreadsWorks and GrowthWorks alongside validated offers from OfferWorks.",
      "Note: Direct ad-account launch and live spend synchronization are In Development and require external Ad Platform OAuth integration."
    ],
    directDestinationLabel: "Open AdsWorks",
    directDestinationPath: "/workspace?app=adsworks"
  },
  projectz: {
    whenToUse:
      "Use when you want to stress-test a speculative business model or prototype an experimental multi-agent workflow without affecting live customer or financial data.",
    howToUseSteps: [
      "Open Workspace → Automate & Scale → Project Z and choose Hypothetical Business Scenario Simulator or Multi-Agent Creator Workflow Prototype.",
      "Run experiments using read-only context from your profile; all outputs remain clearly labeled hypothetical inside an isolated sandbox.",
      "Only promote an experiment into a real Shared Project when you decide it is ready for real-world validation."
    ],
    directDestinationLabel: "Open Project Z",
    directDestinationPath: "/workspace?app=projectz"
  }
};

export const HOW_TO_START_FAQS: ReadonlyArray<TutorialFaqItem> = [
  {
    question: "Can I read How To Start and explore ContentPaysUs without signing in?",
    answer:
      "Yes. How To Start (/how-to-start), the Applications directory (/applications), ContentPaysUs Academy (/learn), and About (/about) are publicly accessible. You only need a free account when you are ready to save Creator Context, generate and schedule posts, or use workspace tools."
  },
  {
    question: "How many posts can I create at once in ThreadsWorks, and how are drafts saved?",
    answer:
      "ThreadsWorks supports generating 1 post, 4 posts (default), or 7 posts per run. Every draft can be edited inline and saved to your private Smart Content Library via Save Draft or Mark Ready. Nothing is ever published automatically until you click Schedule or Publish to Threads."
  },
  {
    question: "Do I have to connect my Meta Threads account before writing drafts?",
    answer:
      "No. You can set up Creator Context, generate posts, edit multi-part threads, and save drafts to your Content Library right away. Connect your Meta Threads account via official Meta OAuth whenever you want 1-click publishing, automated calendar scheduling, or real performance syncing in Analytics."
  },
  {
    question: "What are the daily scheduling and monthly generation limits on the Free plan?",
    answer:
      "The Free plan includes 150 AI generations per month (room for 60+ finished posts plus revisions) and up to 5 scheduled Meta Threads posts per day—with no credit card required. ThreadsWorks Pro ($7/month or $59/year) unlocks unlimited AI generations and unlimited daily scheduled posts."
  },
  {
    question: "How do ContentPaysClub and ContentPaysBundle memberships work right now?",
    answer:
      "Free and ThreadsWorks Pro ($7/month or $59/year) are active today. ContentPaysClub ($29/month) and ContentPaysBundle ($100/month) are documented in the membership catalog with gated checkout while additional ecosystem offerings roll out."
  },
  {
    question: "How does Shared Intelligence work across applications, and can I edit or isolate it?",
    answer:
      "Shared Intelligence reads your saved Creator Context, business details, and project artifacts across compatible ContentPaysUs applications so you do not have to re-explain your brand every time. You can edit your profile anytime in Profile, inspect stored context in Workspace → Memory, and keep experimental simulations completely isolated inside Project Z."
  },
  {
    question: "What do the Available, In Development, and Planned status labels mean?",
    answer:
      "Available means the application's core tools are live and ready to use inside your workspace today. In Development means either specific external integrations (such as live web scraping, ESP email broadcasting, Stripe Connect payouts, WebRTC video rooms, or Ad Platform OAuth) or the application itself (such as ProductWorks) are still being built and are honestly gated rather than simulated. Planned indicates roadmap capabilities not yet launched."
  }
];
