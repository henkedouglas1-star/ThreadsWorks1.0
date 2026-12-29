/**
 * Educational Resource Center Registry (/guides + creator guides)
 *
 * Single source of truth used by:
 * - Build-time static pre-rendering (scripts/prerender-marketing.ts)
 * - Express server HTML & sitemap.xml serving (server.ts + marketingRoutes.ts)
 * - Client-side React Educational Resource Center (src/components/PublicGuidePage.tsx)
 *
 * Content Standards:
 * - Zero invented statistics, fake founder anecdotes, or unverified claims.
 * - Grounded in actual Meta Threads platform facts (500-character limit per post,
 *   official Meta Threads OAuth API) and real ThreadsWorks capabilities.
 */

export interface GuideStep {
  title: string;
  body: string;
}

export interface GuideExample {
  label: string;
  content: string;
}

export interface GuideToolLink {
  path: string;
  label: string;
  description: string;
}

export interface PublicGuideArticle {
  slug: string;
  path: string;
  outputFile: string;
  category: "Scheduling" | "Content Creation" | "Automation" | "Creator Business" | "Growth & Analytics";
  title: string;
  description: string;
  h1: string;
  directAnswer: string;
  readTimeMinutes: number;
  datePublished: string;
  dateModified: string;
  stepsHeading: string;
  steps: GuideStep[];
  examplesHeading: string;
  examples: GuideExample[];
  setupLinks?: { label: string; url: string }[];
  platformNotes: string[];
  honestLimitations: string[];
  recommendedTools: GuideToolLink[];
  relatedSlugs: string[];
  ctaHeading: string;
  ctaBody: string;
  ctaLabel: string;
  ctaPath: string;
}

export const GUIDES_HUB_META = {
  path: "/guides",
  outputFile: "guides/index.html",
  title: "Threads Growth & Content Guides | ThreadsWorks Resources",
  description:
    "Practical step-by-step guides for writing, scheduling, automating, and growing on Meta Threads with AI. Free tools and real examples included.",
  h1: "Meta Threads Guides & Playbooks",
  lead: "Step-by-step workflows for writing clearer posts, batching a week or month of content, scheduling on Threads, and turning conversations into customers."
};

export const PUBLIC_GUIDE_ARTICLES: PublicGuideArticle[] = [
  {
    slug: "how-to-schedule-posts-on-threads",
    path: "/guides/how-to-schedule-posts-on-threads",
    outputFile: "guides/how-to-schedule-posts-on-threads.html",
    category: "Scheduling",
    title: "How to Schedule Posts on Threads (Step-by-Step Guide)",
    description:
      "Learn how to schedule Meta Threads posts in advance using native scheduling or the official Threads API with ThreadsWorks. Free to start.",
    h1: "How to Schedule Posts on Threads",
    directAnswer:
      "You can schedule Meta Threads posts either natively inside the Threads composer for individual posts, or in batches using an official Threads API scheduler like ThreadsWorks—which lets you draft, organize, and auto-publish up to 5 scheduled posts per day on the free plan.",
    readTimeMinutes: 5,
    datePublished: "2026-12-24",
    dateModified: "2026-12-24",
    stepsHeading: "Step-by-Step: Schedule Threads Posts in Advance",
    steps: [
      {
        title: "1. Draft and tighten your posts to Meta Threads limits",
        body: "Each Meta Threads text post supports up to 500 characters. Keep one clear idea per post, break long thoughts into short lines for mobile readability, and verify length before scheduling."
      },
      {
        title: "2. Connect your Threads account via official Meta OAuth",
        body: "In ThreadsWorks, open Settings or Calendar and click Connect Threads. Authorize through Meta's official OAuth screen—ThreadsWorks never asks for your Meta password."
      },
      {
        title: "3. Pick consistent time slots in your local time zone",
        body: "Spread posts across morning, midday, and evening windows rather than clustering them together. Consistent spacing gives each post room to collect replies before the next post goes live."
      },
      {
        title: "4. Queue single posts or multi-part threads",
        body: "Assign each approved draft to a date and time on the ThreadsWorks Calendar. Background workers publish automatically via the official Threads API even when your browser is closed."
      },
      {
        title: "5. Stay available to reply after publishing",
        body: "Scheduling removes the friction of writing every day, but real growth happens in the replies. Reserve 10 minutes after your scheduled post goes live to answer comments."
      }
    ],
    examplesHeading: "Example Weekly Scheduling Rhythm",
    examples: [
      {
        label: "Monday (Practical Insight)",
        content: "Most creators don't run out of ideas—they run out of energy at 8 PM trying to write from scratch.\n\nDraft 5 posts on Sunday in 20 minutes.\nSchedule them for the week.\nSpend your daily 10 minutes replying instead of staring at a blank cursor.\n\nDo you batch ahead or write live?"
      },
      {
        label: "Wednesday (Specific Mistake & Fix)",
        content: "Scheduling fails when every post sounds like a billboard.\n\nTry this split instead:\n- 3 helpful observations or lessons\n- 1 personal story or behind-the-scenes decision\n- 1 clear invitation to check out your offer\n\nWhich of those three is hardest for you to write consistently?"
      }
    ],
    platformNotes: [
      "Meta Threads text posts have a 500-character limit per individual post.",
      "Automated publishing uses Meta's official Threads API (threads_basic and threads_content_publish permissions).",
      "ThreadsWorks Free includes up to 5 scheduled Threads posts per day; Pro ($7/month) expands scheduling and unlimited AI generation."
    ],
    honestLimitations: [
      "Scheduling posts does not automatically reply to comments for you—authentic human replies remain essential for Threads reach.",
      "If your Meta OAuth token expires or is revoked in Threads settings, you will need to reconnect your account before queued posts can publish."
    ],
    recommendedTools: [
      { path: "/threads-scheduler", label: "Threads Scheduler Overview", description: "See how automated Meta Threads scheduling works." },
      { path: "/create", label: "Free Threads Post Generator", description: "Draft ready-to-schedule Threads posts in seconds." },
      { path: "/tools/threads-character-counter", label: "Threads Character Counter", description: "Verify every post fits cleanly inside 500 characters." }
    ],
    relatedSlugs: [
      "how-to-create-a-week-of-threads-content",
      "how-to-automate-threads-content-creation",
      "how-to-plan-a-month-of-threads-content"
    ],
    ctaHeading: "Ready to schedule your next week of Threads posts?",
    ctaBody: "Generate drafts free on ThreadsWorks, connect your Meta Threads account, and schedule up to 5 posts per day at no cost.",
    ctaLabel: "Generate My Posts Free",
    ctaPath: "/create"
  },
  {
    slug: "how-to-create-a-week-of-threads-content",
    path: "/guides/how-to-create-a-week-of-threads-content",
    outputFile: "guides/how-to-create-a-week-of-threads-content.html",
    category: "Content Creation",
    title: "How to Create a Week of Threads Content in 30 Minutes",
    description:
      "Turn one core topic into 7 varied Meta Threads posts—mixing insights, stories, myth-busting, and conversation starters—without sounding repetitive.",
    h1: "How to Create a Week of Threads Content",
    directAnswer:
      "To create a full week of Threads content quickly without repeating yourself, start with one specific audience problem and rotate it across 7 distinct formats: practical insight, myth vs. reality, mistake and fix, short story, mini-framework, comparison, and an invitation post.",
    readTimeMinutes: 6,
    datePublished: "2026-12-24",
    dateModified: "2026-12-24",
    stepsHeading: "The 30-Minute Weekly Batching Workflow",
    steps: [
      {
        title: "1. Pick one real problem your audience asks about",
        body: "Skip broad topics like 'marketing' or 'productivity.' Choose one concrete bottleneck—such as 'turning replies into digital product sales' or 'writing hooks without sounding clickbaity.'"
      },
      {
        title: "2. Map 7 distinct angles before writing a word",
        body: "Assign one format to each day (Monday: practical tip, Tuesday: common myth, Wednesday: specific mistake, Thursday: quick comparison, Friday: short lesson, Saturday: conversation prompt, Sunday: soft offer invitation)."
      },
      {
        title: "3. Draft all 7 posts in one focused session",
        body: "Use the Free Threads Post Generator to create structured first drafts, then edit each post to add one real detail from your own work or perspective."
      },
      {
        title: "4. Tighten every opening line and reply question",
        body: "Replace vague endings like 'Thoughts?' with specific either/or choices or concrete questions readers can answer in five seconds."
      },
      {
        title: "5. Load all 7 posts into your Threads Content Calendar",
        body: "Schedule one post per day so your account stays active all week while you focus on client work and replying to comments."
      }
    ],
    examplesHeading: "Sample 3-Day Slice From One Core Topic",
    examples: [
      {
        label: "Day 1 — Myth vs. Reality",
        content: "Myth: You need a massive audience to sell a digital product on Threads.\n\nReality: You need 20 people with the same annoying problem who trust how clearly you explain the fix.\n\nWhat problem do people already ask you for help with?"
      },
      {
        label: "Day 2 — Mini-Framework",
        content: "A simple 3-line structure when you don't know what to post:\n\n1. Name a specific mistake you see often.\n2. Show the simpler alternative in one concrete sentence.\n3. Ask which part trips people up most.\n\nClear beats clever every single time."
      }
    ],
    platformNotes: [
      "ThreadsWorks' 7-post and 4-post batch workflows automatically rotate rhetorical lenses so consecutive posts do not share the same structure.",
      "Every generated draft can be edited, copied, saved to your Content Library, or scheduled directly."
    ],
    honestLimitations: [
      "AI drafts give you structure and speed, but adding one authentic personal observation or real client question is what makes readers recognize your voice."
    ],
    recommendedTools: [
      { path: "/create", label: "Free Threads Post Generator", description: "Turn one idea into ready-to-edit Threads drafts." },
      { path: "/threads-content-planner", label: "Free Threads Content Planner", description: "Map your 7-day Threads calendar in minutes." },
      { path: "/threads-hook-generator", label: "Free Threads Hook Generator", description: "Sharpen your opening lines before scheduling." }
    ],
    relatedSlugs: [
      "how-to-schedule-posts-on-threads",
      "how-to-plan-a-month-of-threads-content",
      "how-to-stay-consistent-on-threads-working-full-time"
    ],
    ctaHeading: "Turn one idea into your next week of Threads posts",
    ctaBody: "Try the Free Threads Post Generator right now—no signup required to generate your first batch.",
    ctaLabel: "Generate My Posts Free",
    ctaPath: "/create"
  },
  {
    slug: "how-to-write-better-threads-posts-with-ai",
    path: "/guides/how-to-write-better-threads-posts-with-ai",
    outputFile: "guides/how-to-write-better-threads-posts-with-ai.html",
    category: "Content Creation",
    title: "How to Write Better Threads Posts With AI (No Generic Fluff)",
    description:
      "Stop getting robotic AI posts. Learn how to give AI specific creator context, clear structure, and better reply questions for Meta Threads.",
    h1: "How to Write Better Threads Posts With AI",
    directAnswer:
      "AI writes generic Threads posts when you give it vague prompts like 'write a post about mindset.' To get human, reply-worthy posts, feed it four concrete inputs: one specific audience, one real bottleneck, one clear takeaway, and a concrete reply format.",
    readTimeMinutes: 5,
    datePublished: "2026-12-24",
    dateModified: "2026-12-24",
    stepsHeading: "5 Steps to Eliminate Generic AI Output",
    steps: [
      {
        title: "1. Replace broad topics with concrete situations",
        body: "Instead of 'tips for freelancers,' prompt with 'why freelance designers lose deals after sending a PDF quote without walking through scope first.'"
      },
      {
        title: "2. Specify who the post is for",
        body: "Tell the writer whether you are speaking to beginners, experienced operators, or local small-business owners. Vocabulary and examples shift immediately."
      },
      {
        title: "3. Ban empty filler phrases",
        body: "Cut openings like 'In today's digital world' and endings like 'Thoughts?' or 'Agree?'. Replace them with a specific either/or choice or personal experience prompt."
      },
      {
        title: "4. Format for mobile scanning",
        body: "Threads is read primarily on phones. Use short paragraphs, crisp contrast lines, and one idea per post so readers never hit a wall of text."
      },
      {
        title: "5. Do a 20-second human pass before publishing",
        body: "Swap one generic phrase for a word you actually say out loud, and verify that every claim is honest and grounded in your real experience."
      }
    ],
    examplesHeading: "Before vs. After Prompt Quality",
    examples: [
      {
        label: "Weak Prompt → Generic Output",
        content: "Prompt: 'Write a Threads post about consistency.'\nResult: 'Consistency is key. Keep showing up every day and success will follow. Thoughts?'"
      },
      {
        label: "Specific Prompt → Useful, Shareable Output",
        content: "Prompt: 'Explain why posting daily fails when your bio and posts don't clarify who you help.'\nResult: 'Showing up daily doesn't fix an unclear message.\n\nIf a stranger reads 3 of your posts and still can't tell who you help or what problem you solve, volume just repeats the confusion.\n\nWhich is harder for you right now: clarity or consistency?'"
      }
    ],
    platformNotes: [
      "ThreadsWorks' AI writer is calibrated specifically for Meta Threads' 500-character structure and mobile formatting.",
      "Saving your Creator Profile once lets ThreadsWorks remember your audience, voice, and offer across every future generation."
    ],
    honestLimitations: [
      "AI cannot invent real personal stories or verified customer metrics—always supply real facts and review drafts before posting."
    ],
    recommendedTools: [
      { path: "/create", label: "Free Threads Post Generator", description: "Test specific prompts and get 3 varied drafts immediately." },
      { path: "/tools/threads-post-formatter", label: "Free Threads Post Formatter", description: "Clean up mobile line breaks in one click." },
      { path: "/tools/threads-reply-generator", label: "Free Threads Reply Generator", description: "Draft thoughtful replies without sounding robotic." }
    ],
    relatedSlugs: [
      "how-to-write-threads-posts-in-your-own-voice",
      "how-to-create-a-week-of-threads-content",
      "how-to-automate-threads-content-creation"
    ],
    ctaHeading: "Try a Threads-specific AI writer right now",
    ctaBody: "Enter one specific idea and compare three structured, mobile-ready Threads posts in seconds.",
    ctaLabel: "Generate My Posts Free",
    ctaPath: "/create"
  },
  {
    slug: "how-to-automate-threads-content-creation",
    path: "/guides/how-to-automate-threads-content-creation",
    outputFile: "guides/how-to-automate-threads-content-creation.html",
    category: "Automation",
    title: "How to Automate Threads Content | A Three-Post Routine",
    description: "Turn a reader question into three Threads drafts, review each for accuracy and schedule a week of posts. Includes a practical pre-publish checklist.",
    h1: "How to automate Threads content one week at a time",
    directAnswer: "Pick one reader question, draft three different answers and schedule the ones you approve. Start with a single scheduled post. Check it on your Threads profile before you fill the rest of the week.",
    readTimeMinutes: 3,
    datePublished: "2026-12-24",
    dateModified: "2026-12-28",
    stepsHeading: "Turn one question into three posts",
    steps: [
      {
        title: "1. Choose a question you can answer from experience",
        body: "For example, a creator asks how to post during a busy workweek. Write down one thing they could do on a short break. Remove personal details if the question came from a private message."
      },
      {
        title: "2. Draft a tip, a demonstration and a question",
        body: "Give your writer one task at a time. Ask for a specific action, show what it looks like and invite readers to describe their own routine. Save each draft separately."
      },
      {
        title: "3. Read each post on its own",
        body: "Someone who sees Wednesday’s post may have missed Monday’s. Replace vague references with the actual tip. Remove any claims or personal stories you cannot verify."
      },
      {
        title: "4. Schedule the first post",
        body: "Connect the intended Threads profile. Check the date, local time and final text on your calendar. After the post goes live, verify it on your profile before scheduling the others."
      },
      {
        title: "5. Review the queue before adding more",
        body: "Look for duplicate drafts and outdated offers. If a post seems late, check its status and your live profile before retrying. Pick a question from the replies for next week."
      }
    ],
    examplesHeading: "A sample week for a creator with limited time",
    examples: [
      { label: "Monday · Quick tip", content: "Keep a note called “Questions I answered today.” When you sit down to write, pick one and give the shortest useful answer." },
      { label: "Wednesday · Demonstration", content: "A note that says “post more” gives me nothing to write. “What can I draft on a ten-minute break?” gives me a question I can answer." },
      { label: "Friday · Conversation", content: "When you finally have ten minutes to write, which part takes the longest? Picking an idea, starting the post or deciding it’s finished?" }
    ],
    platformNotes: [
      "You can draft before connecting an account. Scheduled publishing needs an authorized Threads connection.",
      "ThreadsWorks runs scheduled publishing on the server. You can close your browser after confirming the schedule."
    ],
    honestLimitations: [
      "An expired connection or a publishing error can interrupt the schedule. Check the result before you reuse a time slot."
    ],
    recommendedTools: [
      { path: "/threads-scheduler", label: "Threads Scheduler", description: "Automated background publishing via official Meta OAuth." },
      { path: "/create", label: "Free Threads Post Generator", description: "Draft structured posts in seconds." },
      { path: "/content-ideas", label: "Free Threads Content Ideas", description: "Keep a steady pipeline of real topics." }
    ],
    relatedSlugs: [
      "how-to-schedule-posts-on-threads",
      "how-to-create-a-week-of-threads-content",
      "how-to-stay-consistent-on-threads-working-full-time"
    ],
    ctaHeading: "Automate the busywork, keep the human voice",
    ctaBody: "Start free on ThreadsWorks with 15 free generated posts per month and up to 5 scheduled Threads posts per day—no credit card required.",
    ctaLabel: "Generate My Posts Free",
    ctaPath: "/create"
  },
  {
    slug: "how-to-plan-a-month-of-threads-content",
    path: "/guides/how-to-plan-a-month-of-threads-content",
    outputFile: "guides/how-to-plan-a-month-of-threads-content.html",
    category: "Scheduling",
    title: "How to Plan a Month of Threads Content (30-Day System)",
    description:
      "A practical 4-pillar system to plan 30 days of Meta Threads posts in one sitting—balancing education, trust, conversations, and offers.",
    h1: "How to Plan a Month of Threads Content",
    directAnswer:
      "Planning 30 days of Threads content is simple when you organize your month into 4 repeating weekly pillars: Audience Problems (Week 1), Practical How-Tos (Week 2), Behind-the-Scenes & Proof (Week 3), and Offer & Next Steps (Week 4).",
    readTimeMinutes: 6,
    datePublished: "2026-12-24",
    dateModified: "2026-12-24",
    stepsHeading: "The 4-Week Monthly Planning System",
    steps: [
      {
        title: "1. Define 3 to 4 repeatable content pillars",
        body: "Anchor your month around what your audience needs to understand before buying: the problem they face, your practical method, common mistakes, and how your product or service helps."
      },
      {
        title: "2. Assign a simple weekly mix (5–7 posts/week)",
        body: "Mix 3 educational posts, 2 conversation or opinion posts, 1 relatable story, and 1 soft offer invitation so your feed never feels like a nonstop ad."
      },
      {
        title: "3. Build your calendar outline first",
        body: "Use the Free Threads Content Planner to lay out your dates and angles before drafting full copy."
      },
      {
        title: "4. Generate and edit in weekly batches",
        body: "Even when planning 30 days ahead, leave 20% of slots open for timely thoughts, replies to trending conversations, and fresh customer questions."
      }
    ],
    examplesHeading: "Sample 4-Week Pillar Rotation",
    examples: [
      {
        label: "Weeks 1 & 2 — Clarity & Education",
        content: "Week 1: Name the 5 most common mistakes your ideal customer makes before they find a better workflow.\nWeek 2: Share 5 short step-by-step walkthroughs that solve one piece of the puzzle each."
      },
      {
        label: "Weeks 3 & 4 — Trust & Conversion",
        content: "Week 3: Share real decisions, tradeoffs, and behind-the-scenes lessons from building your work.\nWeek 4: Answer pre-purchase questions clearly and invite readers to try your free tool or offer."
      }
    ],
    platformNotes: [
      "ThreadsWorks supports 4-post, 7-post, and 30-post batch generation alongside a visual Content Calendar."
    ],
    honestLimitations: [
      "Planning 30 days ahead works best as a flexible baseline—leave room each week to respond to real questions your audience asks in the replies."
    ],
    recommendedTools: [
      { path: "/threads-content-planner", label: "Free Threads Content Planner", description: "Build a structured weekly or monthly Threads plan." },
      { path: "/content-ideas", label: "Free Threads Content Ideas", description: "Fill every pillar with concrete post angles." },
      { path: "/threads-scheduler", label: "Threads Scheduler", description: "Queue your monthly calendar automatically." }
    ],
    relatedSlugs: [
      "how-to-create-a-week-of-threads-content",
      "how-to-schedule-posts-on-threads",
      "how-to-promote-digital-products-on-threads"
    ],
    ctaHeading: "Build your next 30-day Threads plan free",
    ctaBody: "Start with the Free Threads Content Planner, then turn your plan into scheduled posts inside ThreadsWorks.",
    ctaLabel: "Open Free Content Planner",
    ctaPath: "/threads-content-planner"
  },
  {
    slug: "how-to-write-threads-posts-in-your-own-voice",
    path: "/guides/how-to-write-threads-posts-in-your-own-voice",
    outputFile: "guides/how-to-write-threads-posts-in-your-own-voice.html",
    category: "Content Creation",
    title: "How to Make ChatGPT Write Threads Posts in Your Voice",
    description: "Build a reusable ChatGPT prompt from your own writing samples. Compare two versions of a Threads post and edit the draft until it sounds like you.",
    h1: "How to Make ChatGPT Write Threads Posts in Your Voice",
    directAnswer: "Give ChatGPT three short posts you wrote, one idea and a list of phrases you avoid. Ask it to describe your style before drafting. That gives you a chance to correct its assumptions.",
    readTimeMinutes: 5,
    datePublished: "2026-12-24",
    dateModified: "2026-12-28",
    stepsHeading: "How to Lock In Your Authentic Voice",
    steps: [
      {
        title: "1. Save 3 real writing samples you are proud of",
        body: "Grab an email, reply, or post where you sounded completely natural. Notice sentence length, rhythm, and how you open a thought."
      },
      {
        title: "2. Write a short 'Never Say This' list",
        body: "Identify clichés that make you cringe (like 'game-changer,' 'unlock your potential,' or 'let's dive in'). Removing what isn't you is faster than trying to invent a persona."
      },
      {
        title: "3. Lead with a clear point of view",
        body: "Neutral summaries sound like textbooks. State what you actually recommend, why it works, and where it has tradeoffs."
      },
      {
        title: "4. Read your draft out loud once",
        body: "If you stumble over a sentence or would never say it to a peer over coffee, shorten it until it sounds effortless."
      }
    ],
    examplesHeading: "Generic Corporate Tone vs. Natural Peer-to-Peer Voice",
    examples: [
      {
        label: "Corporate Tone (Easy to Scroll Past)",
        content: "Leveraging strategic content frameworks is essential for maximizing audience engagement and driving sustainable brand growth."
      },
      {
        label: "Natural Voice (Clear & Human)",
        content: "Most posts get ignored because the first sentence takes too long to say anything.\n\nCut the warm-up line. Start with the actual lesson."
      }
    ],
    platformNotes: [
      "ThreadsWorks' Creator Profile and 'Write Like Me' controls store your voice, audience, and phrasing preferences so drafts match how you actually write."
    ],
    honestLimitations: [
      "Voice calibration improves as you edit and save real posts you like—treat your first generated batch as a starting point you refine."
    ],
    recommendedTools: [
      { path: "/create", label: "Free Threads Post Generator", description: "Specify your tone and get posts tailored to your style." },
      { path: "/tools/threads-bio-generator", label: "Free Threads Bio Generator", description: "Match your profile bio to your natural voice." }
    ],
    relatedSlugs: [
      "how-to-write-better-threads-posts-with-ai",
      "how-to-create-a-week-of-threads-content",
      "how-to-use-threads-for-a-small-business"
    ],
    ctaHeading: "Draft Threads posts that actually sound like you",
    ctaBody: "Enter your topic and tone in the Free Threads Post Generator and edit the results in seconds.",
    ctaLabel: "Generate My Posts Free",
    ctaPath: "/create"
  },
  {
    slug: "how-to-promote-digital-products-on-threads",
    path: "/guides/how-to-promote-digital-products-on-threads",
    outputFile: "guides/how-to-promote-digital-products-on-threads.html",
    category: "Creator Business",
    title: "How to Promote Digital Products on Threads Without Being Pushy",
    description:
      "Turn helpful Meta Threads posts and real replies into digital product sales using solution-led content instead of nonstop sales pitches.",
    h1: "How to Promote Digital Products on Threads",
    directAnswer:
      "The most effective way to promote a digital product on Threads is solution-led teaching: share the exact problem your product solves, teach one useful step in the post, invite replies from people stuck on that problem, and mention your product naturally when it fits.",
    readTimeMinutes: 6,
    datePublished: "2026-12-24",
    dateModified: "2026-12-24",
    stepsHeading: "A Non-Pushy 4-Step Digital Product Promotion Loop",
    steps: [
      {
        title: "1. Clarify the single problem your product solves",
        body: "People rarely buy vague bundles. Show clearly who the product is for, what annoying bottleneck it removes, and what they walk away with."
      },
      {
        title: "2. Teach the 'what' and 'why' in public posts",
        body: "Give away genuinely useful frameworks, checklists, and decision rules. Helpful posts build trust faster than discount countdowns."
      },
      {
        title: "3. Start conversations in the replies",
        body: "End posts with a concrete question connected to the problem. When someone replies describing where they are stuck, help them directly first."
      },
      {
        title: "4. Make a clear, low-pressure invitation",
        body: "Once or twice a week, explain what your product includes and link to it cleanly—without fake scarcity or exaggerated income promises."
      }
    ],
    examplesHeading: "Solution-Led Product Post Example",
    examples: [
      {
        label: "Helpful Teaching + Natural Invitation",
        content: "Most first digital products stall because the creator tries to teach everything they know in 200 pages.\n\nPick one repeated problem your audience asks about.\nBuild a focused guide or template that solves just that step.\n\nIf you want the exact outline I use, reply OUTLINE and I'll share it."
      }
    ],
    platformNotes: [
      "ThreadsWorks is part of the ContentPaysUs ecosystem, designed around the mission: 1,000 creators, 1,000 first sales.",
      "You can pair your Creator Profile offer with ThreadsWorks' Attention, Trust, and Sales post goals so promotional posts stay relevant."
    ],
    honestLimitations: [
      "No content tool can guarantee sales—conversion depends on genuine audience-product fit, clear positioning, and consistent follow-through in conversations."
    ],
    recommendedTools: [
      { path: "/create", label: "Free Threads Post Generator", description: "Create educational and solution-led Threads posts." },
      { path: "/tools/threads-reply-generator", label: "Free Threads Reply Generator", description: "Turn replies into helpful buyer conversations." },
      { path: "/how-to-start", label: "How To Start Guide", description: "Walk through the full creator-to-first-sale path." }
    ],
    relatedSlugs: [
      "how-to-use-threads-for-a-small-business",
      "how-to-plan-a-month-of-threads-content",
      "how-to-analyze-your-threads-performance"
    ],
    ctaHeading: "Create solution-led Threads posts for your offer",
    ctaBody: "Draft posts that teach clearly, invite real replies, and introduce your digital product naturally.",
    ctaLabel: "Generate My Posts Free",
    ctaPath: "/create"
  },
  {
    slug: "how-to-use-threads-for-a-small-business",
    path: "/guides/how-to-use-threads-for-a-small-business",
    outputFile: "guides/how-to-use-threads-for-a-small-business.html",
    category: "Creator Business",
    title: "How to Use Threads for a Small Business (Practical Playbook)",
    description:
      "A practical guide for small business owners and solo founders to build local or niche trust, answer customer questions, and generate leads on Meta Threads.",
    h1: "How to Use Threads for a Small Business",
    directAnswer:
      "Small businesses win on Meta Threads by acting like a helpful neighbor rather than a corporate billboard: optimize your bio to state what you do, answer one real customer question per post, and reply daily to people in your industry or local community.",
    readTimeMinutes: 5,
    datePublished: "2026-12-24",
    dateModified: "2026-12-24",
    stepsHeading: "Small Business Threads Playbook",
    steps: [
      {
        title: "1. Make your Threads bio crystal clear",
        body: "In under 150 characters, state what your business does, who you serve, and how someone can take the next step."
      },
      {
        title: "2. Turn your FAQ inbox into weekly posts",
        body: "Every question a customer asks by email, phone, or DM is a ready-made Threads post. Answer one question clearly per post."
      },
      {
        title: "3. Show your process and standards",
        body: "Behind-the-scenes explanations of how you deliver quality work build far more confidence than generic promotional flyers."
      },
      {
        title: "4. Batch and schedule once a week",
        body: "As a business owner you do not have hours to spend on social apps. Batch 4–5 posts once a week, schedule them, and check replies for 10 minutes a day."
      }
    ],
    examplesHeading: "Small Business Post Ideas That Spark Real Replies",
    examples: [
      {
        label: "Customer Question Post",
        content: "A client asked us today whether they should fix X before investing in Y.\n\nShort answer: fix X first, otherwise Y leaks money every month.\n\nWhat's the biggest decision you're weighing in your business this week?"
      }
    ],
    platformNotes: [
      "ThreadsWorks is free to start (15 generated posts/month, up to 5 scheduled posts/day) and $7/month for Pro (with a 7-day free trial)—built to stay affordable for solo operators and small businesses."
    ],
    honestLimitations: [
      "Threads is a text-first conversation network; if your business relies primarily on visual storefront catalogs or paid local ad targeting, treat Threads as a trust and conversation channel alongside your core site."
    ],
    recommendedTools: [
      { path: "/tools/threads-bio-generator", label: "Free Threads Bio Generator", description: "Clarify your small-business bio in under 150 characters." },
      { path: "/create", label: "Free Threads Post Generator", description: "Turn customer FAQs into clear Threads posts." },
      { path: "/pricing", label: "ThreadsWorks Pricing", description: "Compare Free and $7/month Pro plans." }
    ],
    relatedSlugs: [
      "how-to-promote-digital-products-on-threads",
      "how-to-stay-consistent-on-threads-working-full-time",
      "how-to-schedule-posts-on-threads"
    ],
    ctaHeading: "Turn your business expertise into weekly Threads posts",
    ctaBody: "Start free on ThreadsWorks—no credit card required.",
    ctaLabel: "Generate My Posts Free",
    ctaPath: "/create"
  },
  {
    slug: "how-to-analyze-your-threads-performance",
    path: "/guides/how-to-analyze-your-threads-performance",
    outputFile: "guides/how-to-analyze-your-threads-performance.html",
    category: "Growth & Analytics",
    title: "How to Analyze Threads Engagement | Free Reply Calculator",
    description: "Compare replies per 1,000 views on two Threads posts. Use the free calculator and a weekly review to decide which conversation to follow up on.",
    h1: "How to Analyze Threads Engagement",
    directAnswer: "To compare posts with different reach, divide replies by views and multiply by 1,000. Use the same time window for both posts, then read the replies to see which conversation is worth continuing.",
    readTimeMinutes: 5,
    datePublished: "2026-12-24",
    dateModified: "2026-12-28",
    stepsHeading: "A 15-Minute Weekly Threads Analytics Review",
    steps: [
      {
        title: "1. Identify your top 3 posts by replies, not just impressions",
        body: "Look for specific questions, objections or stories. A long exchange with one person can inflate the count, so read the replies before drawing conclusions."
      },
      {
        title: "2. Spot your highest-share and repost angles",
        body: "Posts that earn reposts or quotes usually give readers a clear sentence they want to repeat to their own audience."
      },
      {
        title: "3. Compare hooks across your weakest posts",
        body: "Check whether low-performing posts opened with vague generalities, lacked a specific audience, or ended without a natural reason to reply."
      },
      {
        title: "4. Turn winning topics into next week's follow-up posts",
        body: "Take the best question from your replies and turn it into a dedicated post or multi-part thread next week."
      }
    ],
    examplesHeading: "Simple Weekly Review Scorecard",
    examples: [
      {
        label: "4 Questions to Ask Every Sunday",
        content: "1. Which post sparked the most thoughtful replies?\n2. Which opening hook stopped readers best?\n3. What question appeared repeatedly in the comments?\n4. Which post format fell flat so I can drop it next week?"
      }
    ],
    platformNotes: [
      "Connecting your Threads account with the official threads_manage_insights permission lets ThreadsWorks sync your real post views, likes, replies, reposts, and quotes.",
      "ThreadsWorks never fabricates performance numbers—metrics display strictly from synced Meta Threads data or your manually logged outcomes."
    ],
    honestLimitations: [
      "Meta's official Threads Insights API exposes post-level and account-level engagement metrics, but does not automatically track off-platform checkout conversions without manual logging or external attribution."
    ],
    recommendedTools: [
      { path: "/create", label: "Free Threads Post Generator", description: "Turn your winning topics into fresh follow-up posts." },
      { path: "/threads-hook-generator", label: "Free Threads Hook Generator", description: "Test sharper opening hooks for your best topics." },
      { path: "/threads-content-planner", label: "Free Threads Content Planner", description: "Build next week's plan around what worked." }
    ],
    relatedSlugs: [
      "how-to-create-a-week-of-threads-content",
      "how-to-write-better-threads-posts-with-ai",
      "how-to-promote-digital-products-on-threads"
    ],
    ctaHeading: "Turn what works into your next week of content",
    ctaBody: "Pick one question from your replies and plan a week of posts that answer it from different angles.",
    ctaLabel: "Plan My Week Free",
    ctaPath: "/threads-content-planner"
  },
  {
    slug: "how-to-stay-consistent-on-threads-working-full-time",
    path: "/guides/how-to-stay-consistent-on-threads-working-full-time",
    outputFile: "guides/how-to-stay-consistent-on-threads-working-full-time.html",
    category: "Growth & Analytics",
    title: "How to Stay Consistent on Threads While Working Full Time",
    description:
      "A realistic 90-minute weekly system for full-time workers and side-project founders to post consistently on Meta Threads without burning out.",
    h1: "How to Stay Consistent on Threads While Working Full Time",
    directAnswer:
      "You don't need to live on Threads all day to stay consistent. Separate capturing ideas (2 minutes when they happen), batch drafting & scheduling (30 minutes once a week), and replying (10 minutes during a daily break).",
    readTimeMinutes: 5,
    datePublished: "2026-12-24",
    dateModified: "2026-12-24",
    stepsHeading: "The Realistic Full-Time Worker Routine (90 Minutes/Week)",
    steps: [
      {
        title: "1. Lower the daily bar to 1 strong post per day",
        body: "One clear, thoughtful post every weekday beats posting five rushed thoughts on Monday and disappearing for two weeks."
      },
      {
        title: "2. Keep one quick idea inbox",
        body: "Jot down one-line observations during breaks or commutes. Never sit down to write with an empty list."
      },
      {
        title: "3. Batch and schedule 5–7 posts on the weekend",
        body: "Spend 30 minutes on Saturday or Sunday turning your saved notes into finished drafts and queuing them on your Threads Calendar."
      },
      {
        title: "4. Spend 10 minutes a day replying",
        body: "With publishing handled automatically, use one short daily window to answer comments on your posts and leave 3–5 helpful replies on peers' posts."
      }
    ],
    examplesHeading: "Sample Weekly Time Budget",
    examples: [
      {
        label: "Total: ~90 Minutes Per Week",
        content: "- Sunday (30 min): Generate, edit, and schedule 5–7 posts for the week.\n- Mon–Fri (10 min/day = 50 min): Reply to comments and join 3 relevant threads.\n- Saturday (10 min): Review which 2 posts got the best replies and save 3 ideas for next week."
      }
    ],
    platformNotes: [
      "ThreadsWorks is built specifically for busy creators and founders working full time—mobile-first design lets you capture ideas, review drafts, and manage your calendar from your phone."
    ],
    honestLimitations: [
      "Consistency compounds slowly; expect weeks of steady clarity and conversations rather than overnight viral spikes."
    ],
    recommendedTools: [
      { path: "/create", label: "Free Threads Post Generator", description: "Draft your week's posts in minutes." },
      { path: "/threads-scheduler", label: "Threads Scheduler", description: "Auto-publish while you are at work." },
      { path: "/threads-content-planner", label: "Free Threads Content Planner", description: "Map out a sustainable 5-post weekly cadence." }
    ],
    relatedSlugs: [
      "how-to-schedule-posts-on-threads",
      "how-to-create-a-week-of-threads-content",
      "how-to-automate-threads-content-creation"
    ],
    ctaHeading: "Build a Threads routine that fits your real schedule",
    ctaBody: "Batch your week in minutes and schedule up to 5 posts per day free on ThreadsWorks.",
    ctaLabel: "Generate My Posts Free",
    ctaPath: "/create"
  },
  {
    slug: "how-to-connect-threads-to-chatgpt",
    path: "/guides/how-to-connect-threads-to-chatgpt",
    outputFile: "guides/how-to-connect-threads-to-chatgpt.html",
    category: "Growth & Analytics",
    title: "How to Connect Threads to ChatGPT Using Windsor.ai",
    description: "Connect your Threads profile to ChatGPT through Windsor.ai, check that the right account is linked and find a question worth answering in your next post.",
    h1: "How to connect Threads to ChatGPT",
    directAnswer: "For live Threads data, connect your profile to Windsor.ai, then connect Windsor.ai in ChatGPT. This uses a separate service. ThreadsWorks does not currently offer a public ChatGPT connector. If you only want help writing, you can skip account linking and paste a draft into ChatGPT.",
    readTimeMinutes: 3,
    datePublished: "2026-12-28",
    dateModified: "2026-12-28",
    stepsHeading: "Connect one profile and check the result",
    steps: [
      {
        title: "1. Choose your Threads profile in Windsor.ai",
        body: "Sign in to Windsor.ai and open Threads in its data sources. Review the requested permissions and authorize the profile you want to use. If you manage several accounts, select just the one you want to test."
      },
      {
        title: "2. Link the same Windsor.ai account in ChatGPT",
        body: "Open ChatGPT Settings, choose Plugins and search for Windsor.ai. Install it if prompted, then select Connect and sign in to the Windsor.ai account you just used. Review the permissions before accepting."
      },
      {
        title: "3. Check one post you recognize",
        body: "Start a new chat and use the first prompt below. Compare the profile, publication date and opening words with a post on your Threads profile. If they differ, check the account selection before continuing."
      },
      {
        title: "4. Choose one question for your next post",
        body: "Look for a reply that asks how you did something. Remove names and private details. Answer that one question in a draft, then decide whether to add it to your calendar."
      }
    ],
    setupLinks: [
      { label: "Open Windsor.ai’s Threads setup instructions", url: "https://windsor.ai/documentation/connectors/threads/" },
      { label: "Check OpenAI’s app connection instructions", url: "https://help.openai.com/en/articles/11487775-connected-apps-in-chatgpt" }
    ],
    examplesHeading: "Two prompts to test the connection",
    examples: [
      {
        label: "Verify your account",
        content: "Use Windsor.ai to show my connected Threads profile and the date and first line of my most recent post in the last 30 days. If several profiles appear, ask me to choose one. Read only. Do not publish or reply."
      },
      {
        label: "Find a follow-up topic",
        content: "From that same profile, list my three posts with the most replies over the last 30 days. Show each post link and reply count. Summarize one question a reader actually asked, without their name. If replies are unavailable, say so. Do not post anything."
      }
    ],
    platformNotes: [
      "Windsor.ai and ThreadsWorks use separate connections. Connecting one does not give the other access.",
      "You can draft from a topic or a short excerpt without sharing account credentials. Never put passwords, access tokens or sign-in codes in a prompt."
    ],
    honestLimitations: [
      "Plugin availability can depend on your workspace. If the option is missing, check with your administrator or use a short, anonymized excerpt instead.",
      "An empty result can mean the date range contains no posts. Try a period when you know you published before reconnecting."
    ],
    recommendedTools: [
      { path: "/threads-content-planner", label: "Free content planner", description: "Give your follow-up idea a place in the week." },
      { path: "/tools/threads-character-counter", label: "Character counter", description: "Check the length of a finished draft." }
    ],
    relatedSlugs: ["how-to-schedule-threads-posts-with-chatgpt", "how-to-analyze-your-threads-performance", "how-to-write-threads-posts-in-your-own-voice"],
    ctaHeading: "Turn a reader’s question into your next draft",
    ctaBody: "Bring one question to the free writer and compare a few ways to answer it.",
    ctaLabel: "Draft a follow-up",
    ctaPath: "/create"
  },
  {
    slug: "how-to-schedule-threads-posts-with-chatgpt",
    path: "/guides/how-to-schedule-threads-posts-with-chatgpt",
    outputFile: "guides/how-to-schedule-threads-posts-with-chatgpt.html",
    category: "Scheduling",
    title: "How to Schedule Threads Posts With ChatGPT Drafts",
    description: "Draft a week of Threads posts in ChatGPT, copy approved text into ThreadsWorks and verify the scheduled dates, profile and time zone before publishing.",
    h1: "How to schedule Threads posts with ChatGPT drafts",
    directAnswer: "Write the posts in ChatGPT, then copy each approved draft into ThreadsWorks and schedule it on the calendar. A date in a ChatGPT response is only a suggestion. The post enters your queue when you schedule it in ThreadsWorks.",
    readTimeMinutes: 3,
    datePublished: "2026-12-28",
    dateModified: "2026-12-28",
    stepsHeading: "Try one post before scheduling the week",
    steps: [
      {
        title: "1. Ask for separate drafts",
        body: "Give ChatGPT a topic, a reader and one fact from your own experience. Ask it to keep suggested dates and editorial notes outside the post text so you can copy just the words you want to publish."
      },
      {
        title: "2. Check the first draft",
        body: "Read it aloud. Replace generic advice with one action your reader can take. Verify every claim and remove any invented results. Copy the post without its heading, date or quotation marks."
      },
      {
        title: "3. Choose the account and time in ThreadsWorks",
        body: "Open ThreadsWorks and connect your intended Threads profile if needed. Paste the text into a draft, open the scheduling controls and choose a future date and time. Check the time zone and the account before you confirm."
      },
      {
        title: "4. Verify the calendar entry",
        body: "Open the calendar again and find the post by its first line. Check that it appears once at the expected time. If it is missing, check your drafts and scheduled list before trying again."
      },
      {
        title: "5. Confirm delivery",
        body: "After the scheduled time, open your Threads profile and check the published text. If it is missing, check the connection and posting status before rescheduling. Once the first post works, repeat the process for your remaining drafts."
      }
    ],
    examplesHeading: "Plan three posts around one question",
    examples: [
      {
        label: "Copy this into ChatGPT",
        content: "I help [audience] with [problem]. One thing I tried was [real example]. Draft three standalone Threads posts for next week. Give me a practical tip for Monday, a demonstration for Wednesday and an open question for Friday. Keep each under 500 characters. Put the day above each draft on its own line. Do not invent results or publish anything."
      },
      {
        label: "Example Monday post to paste into the editor",
        content: "Before you close your laptop today, write down one question you answered at work. Tomorrow, open that note and explain your answer in three sentences. That’s your first draft."
      }
    ],
    platformNotes: [
      "You can follow this workflow without connecting ChatGPT to your Threads account. ThreadsWorks needs an authorized Threads connection for publishing.",
      "Check the actual calendar date when you plan around a weekend or travel between time zones."
    ],
    honestLimitations: [
      "ThreadsWorks does not currently import this chat or schedule posts directly from ChatGPT. Copy edits into the calendar yourself.",
      "Changing the ChatGPT draft later leaves the scheduled version unchanged. Review the saved text in ThreadsWorks."
    ],
    recommendedTools: [
      { path: "/tools/threads-character-counter", label: "Check your draft", description: "Count the characters in the text you intend to publish." },
      { path: "/threads-content-planner", label: "Plan a week", description: "Map out topics before writing the next batch." }
    ],
    relatedSlugs: ["how-to-connect-threads-to-chatgpt", "how-to-schedule-posts-on-threads", "how-to-create-a-week-of-threads-content"],
    ctaHeading: "Ready to put the first draft on your calendar?",
    ctaBody: "Keep your approved text handy and check how the ThreadsWorks scheduler works before connecting your profile.",
    ctaLabel: "Explore the Threads scheduler",
    ctaPath: "/threads-scheduler"
  }
];

export function getPublicGuideByPath(rawPath: string): PublicGuideArticle | null {
  const clean = (rawPath || "/").split("?")[0].split("#")[0].replace(/\/+$/, "") || "/";
  return PUBLIC_GUIDE_ARTICLES.find((a) => a.path === clean) || null;
}

export function isGuidesHubPath(rawPath: string): boolean {
  const clean = (rawPath || "/").split("?")[0].split("#")[0].replace(/\/+$/, "") || "/";
  return clean === "/guides";
}

export function isPublicGuidePath(rawPath: string): boolean {
  return isGuidesHubPath(rawPath) || getPublicGuideByPath(rawPath) !== null;
}

export function buildGuideStructuredData(
  article: PublicGuideArticle,
  siteOrigin: string = "https://threadsworks.com"
): Record<string, any>[] {
  const canonicalUrl = `${siteOrigin}${article.path}`;
  return [
    {
      "@context": "https://schema.org",
      "@type": "Article",
      "@id": `${canonicalUrl}#article`,
      headline: article.h1,
      name: article.title,
      description: article.description,
      url: canonicalUrl,
      datePublished: article.datePublished,
      dateModified: article.dateModified,
      author: {
        "@type": "Organization",
        name: "ThreadsWorks",
        url: `${siteOrigin}/`
      },
      publisher: {
        "@type": "Organization",
        "@id": `${siteOrigin}/#organization`,
        name: "ContentPaysUs & ThreadsWorks",
        url: `${siteOrigin}/`
      },
      mainEntityOfPage: {
        "@type": "WebPage",
        "@id": canonicalUrl
      }
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: `${siteOrigin}/` },
        { "@type": "ListItem", position: 2, name: "Guides", item: `${siteOrigin}/guides` },
        { "@type": "ListItem", position: 3, name: article.h1, item: canonicalUrl }
      ]
    }
  ];
}

export function buildGuidesHubStructuredData(siteOrigin: string = "https://threadsworks.com"): Record<string, any>[] {
  const canonicalUrl = `${siteOrigin}/guides`;
  return [
    {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      "@id": `${canonicalUrl}#collection`,
      name: GUIDES_HUB_META.title,
      description: GUIDES_HUB_META.description,
      url: canonicalUrl,
      hasPart: PUBLIC_GUIDE_ARTICLES.map((a) => ({
        "@type": "Article",
        headline: a.h1,
        url: `${siteOrigin}${a.path}`
      }))
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: `${siteOrigin}/` },
        { "@type": "ListItem", position: 2, name: "Guides", item: canonicalUrl }
      ]
    }
  ];
}
