# ThreadsWorks — Software Directory & Partnership Distribution Assets

> **Usage Note:** Preparation-only reusable assets for legitimate software directories, creator tool roundups, and partnership listings (e.g., Product Hunt, G2, Capterra, AlternativeTo, SaaSHub, creator newsletters). No external accounts, listings, or submissions have been created automatically.

---

## 1. Product Identity & Taglines

- **Product Name:** ThreadsWorks
- **Parent Ecosystem:** ContentPaysUs
- **Primary Website:** `https://threadsworks.com`
- **Primary Free Tool Landing URL:** `https://threadsworks.com/create`
- **Category:** Social Media Content Creation, AI Writing, Meta Threads Scheduling & Analytics
- **One-Line Tagline (60 chars):** AI post generator, content planner, and scheduler for Meta Threads.
- **Short Description (155 chars):** Turn one idea into personalized Meta Threads posts, organize drafts in a Content Library, and schedule automatically via official Meta OAuth. Free to start.

---

## 2. Long Product Description (~150 words)

ThreadsWorks is an AI-powered content creation, organization, scheduling, and analytics workspace built specifically for Meta Threads creators, coaches, solo founders, and small businesses.

Instead of generic social media templates, ThreadsWorks helps creators turn rough ideas into varied, mobile-formatted Threads posts and multi-part threads calibrated to their voice, audience, and offer. Creators can generate single posts or batches, sharpen opening hooks under 140 characters, save drafts to a private Content Library, and publish automatically on schedule via Meta's official Threads API—even when their browser is closed.

ThreadsWorks is free to start (including 150 free AI generations per month, up to 5 scheduled Threads posts per day, and a public suite of 10 free browser tools at `threadsworks.com/tools`). ThreadsWorks Pro is $7/month ($59/year) for unlimited AI generation and expanded scheduling workflows. ThreadsWorks is the flagship application of the ContentPaysUs creator business ecosystem.

---

## 3. Founder Description

**Douglas Cecil Henke (Doug Key)** — Sole proprietor and founder of ThreadsWorks and ContentPaysUs (`https://www.threads.com/@contentpaysyou`). Builder focused on practical AI-powered creator business tools organized around one measurable mission: *1,000 creators, 1,000 first sales.*

---

## 4. Verified Feature List (Production-Grounded)

- **Free Public Tools (No Signup Required):** Post Generator (`/create`), Hook Generator (`/threads-hook-generator`), Bio Generator (`/tools/threads-bio-generator`), Reply Generator (`/tools/threads-reply-generator`), Content Ideas Generator (`/content-ideas`), Content Planner (`/threads-content-planner`), Character Counter (`/tools/threads-character-counter`), Post Formatter (`/tools/threads-post-formatter`), Thread Splitter (`/tools/threads-thread-splitter`).
- **AI Threads Writer:** Single-post and batch drafting with Attention, Trust, and Sales goals, rotating writing angles, and Creator Profile voice memory.
- **Hook Locking:** Generate and lock opening lines under 140 characters at Part 1 of a post or thread.
- **Content Library & Visual Calendar:** Save, edit, organize, and schedule single posts or multi-part threads in your local time zone.
- **Official Meta Threads OAuth Publishing:** Automated server-side scheduling via Meta's official Threads Graph API (`threads_basic`, `threads_content_publish`, `threads_manage_insights`).
- **Real Threads Analytics:** Sync post-level views, likes, replies, reposts, and quotes directly from Meta Threads Insights.

---

## 5. Verified Pricing Summary (from `server/billingRegistry.ts`)

| Plan | Price | Verified Key Allowances |
| --- | --- | --- |
| **Free** | $0 / month | 150 free AI generations/month, up to 5 scheduled Threads posts/day, Content Library, free public tools |
| **ThreadsWorks Pro** | $7 / month ($59 / year) | Unlimited AI post generation, expanded scheduling, analytics, and Threads publishing workflows |
| **ContentPaysClub** | $29 / month | Weekly practical creator business courses and monetization systems |
| **ContentPaysBundle** | $100 / month | Unified access to ContentPaysClub and eligible ContentPaysUs applications |

---

## 6. Target Audience & Primary Use Cases

- **Solo Creators & Writers:** Batch a full week of Threads posts in 30 minutes without losing their natural voice.
- **Coaches & Digital Product Builders:** Turn audience questions into educational Threads posts that start real buyer conversations.
- **Small Business Owners & Full-Time Workers:** Stay consistent on Meta Threads in ~90 minutes per week with automated official scheduling.

---

## 7. Brand Assets Inventory & Screenshot Requirements

### Verified Existing Assets (`public/`)
- Logo SVG: `https://threadsworks.com/threadsworks-logo.svg`
- Open Graph / Social Card (1200×630): `https://threadsworks.com/og-image.png`

### Recommended Screenshots to Capture After Production Deploy
1. **Hero + Live Free Post Generator (`/create`):** 1440×900 desktop & 390×844 mobile showing input, generated drafts, and 1-click copy.
2. **Free Tools Directory (`/tools`):** 1440×900 showing all 10 working utilities.
3. **Authenticated Writer + Calendar (`/create` + `/calendar`):** 1440×900 showing Creator Profile, batch drafts, and scheduled calendar slots (use founder/demo account with zero private customer data).
4. **Pricing Comparison (`/pricing`):** 1440×900 showing Free vs. $7/month Pro clearly.

---

## 8. Recommended Landing URLs & UTM Attribution Convention

Always tag external directory/partner links using consistent lowercase UTM parameters (automatically captured by `src/utils/analytics.ts` without PII):

```text
https://threadsworks.com/create?utm_source=<directory>&utm_medium=referral&utm_campaign=directory_listing&utm_content=post_generator
https://threadsworks.com/tools?utm_source=<directory>&utm_medium=referral&utm_campaign=directory_listing&utm_content=free_tools
https://threadsworks.com/threads-scheduler?utm_source=<directory>&utm_medium=referral&utm_campaign=directory_listing&utm_content=scheduler
https://threadsworks.com/compare/threadsworks-vs-buffer?utm_source=<directory>&utm_medium=referral&utm_campaign=comparison&utm_content=buffer_alt
```
