# ThreadsWorks — Production SEO Audit & Repair Report

**Audit Date:** 2026-12-29
**Branch:** `fix/production-seo-repair` (from `origin/main` @ `5115594`)
**Live Production Revision Audited:** `threadsworks-prod-52381214375` (`us-west1`, commit `284f852268f06d8488f91c0c0b854881422549f3`)

> **Important Notice:** No live production deployment or search-engine indexing is claimed in this report. Local build, SSR, headless Chrome CSR, and regression tests verify the repairs on `fix/production-seo-repair`; live production (`https://threadsworks.com`) remains on revision `284f8522` (8 commits behind `main`) until this PR is merged and deployed through the Cloud Run release workflow.

---

## 1. Executive Summary of Findings & Repairs

1. **Root Cause of Live `noindex` on PR #193 & #195 Pages:** Live production (`threadsworks.com/api/health`) is running revision `threadsworks-prod-52381214375` (`284f8522`), which predates PRs #191, #193, #194, and #195. Consequently, the 4 newly added public URLs (`/30-days-of-threads-posts`, `/compare/threadsworks-vs-windsor-ai`, `/guides/how-to-connect-threads-to-chatgpt`, `/guides/how-to-schedule-threads-posts-with-chatgpt`) currently fall through to `dist/app.html` on live production and return `<meta name="robots" content="noindex, nofollow" />` with `<title>ThreadsWorks Workspace</title>` and no canonical URL.
2. **Stale Committed `public/sitemap.xml`:** `public/sitemap.xml` in `main` still contained 37 URLs dated `2026-12-24`, missing the 4 new URLs from PRs #193 and #195. Regenerated and synchronized to all 41 static public URLs.
3. **Sitemap Non-Indexable Protection (`server.ts` & `src/marketing/marketingRoutes.ts`):** Added `a.indexable !== false` filtering on dynamic `/sitemap.xml` blog queries and defensive `isPathIndexableForSitemap()` filtering + deduplication in `buildSitemapXml()` so disallowed, redirecting, or non-indexable URLs can never enter `sitemap.xml`.
4. **Private / Auth / Admin `X-Robots-Tag` & `robots.txt` Hardening:** Added `X-Robots-Tag: noindex, nofollow` HTTP response headers on the private SPA shell fallback (`app.html`), dev-mode private shell, and 404 responses (`/blog/:missing`, `/toolkit/:missing`) in `server.ts`, while keeping all public indexable routes free of `X-Robots-Tag: noindex`. Expanded `DISALLOWED_APP_PATHS` in `robots.txt` to explicitly disallow `/admin`, `/login`, `/signup`, `/auth`, `/app-hub`, `/connect`, `/campaign-generator`, `/content-requests`, `/social-video-maker`, `/creator-photo-studio`, `/thumbnail-studio`, and `/creator-toolkit`.
5. **Client-Side Rendering (CSR) Verification:** Verified in headless Chrome (`google-chrome --headless=new --dump-dom`) against the built `dist/` output that public marketing, guide, and academy pages (including all PR #191, #193, #194, and #195 routes) retain `index, follow`, self-referencing canonical URLs, and 1 `<h1>` after React hydration, while private/auth routes (`/workspace`, `/dashboard`, `/settings`, `/create?auth=signin`) preserve `noindex, nofollow`.

---

## 2. Crawler Accessibility Verification (`Googlebot`, `Bingbot`, `OAI-SearchBot`)

- `robots.txt` declares `User-agent: *` with `Allow: /`, explicit `Disallow:` rules for private/auth/admin paths only, and `Sitemap: https://threadsworks.com/sitemap.xml`.
- No `User-agent` block restricts `Googlebot`, `Bingbot`, or `OAI-SearchBot`.
- Live probe confirmed HTTP `200`, `robots.txt` allowed, `index, follow`, and zero `X-Robots-Tag` blocking for all three bots on `/`, `/pricing`, and `/threads-scheduler` (and confirmed the 4 undeployed PR #193/#195 URLs currently return `noindex, nofollow` on live `284f8522` until deployed).

---

## 3. URL-by-URL Verification Matrix (All 52 Public URLs)

| # | Path | In Local Sitemap (41) | In Live Sitemap (48) | Live HTTP (`284f8522`) | Live Meta Robots | Live Self-Canonical | Live H1 | Live JSON-LD | Local Build (`fix/production-seo-repair`) | Status |
| --- | --- | :---: | :---: | :---: | --- | :---: | :---: | :---: | --- | --- |
| 1 | `/productworks` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 3 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 2 | `/` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 3 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 3 | `/how-to-start` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 4 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 4 | `/applications` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 2 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 5 | `/learn` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 2 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 6 | `/about` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 3 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 7 | `/ai-threads-post-generator` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 3 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 8 | `/threads-hook-generator` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 3 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 9 | `/threads-scheduler` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 3 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 10 | `/content-ideas` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 3 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 11 | `/pricing` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 4 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 12 | `/data-deletion` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 2 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 13 | `/privacy` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 2 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 14 | `/terms` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 2 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 15 | `/create` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 4 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 16 | `/tools` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 3 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 17 | `/tools/threads-character-counter` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 3 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 18 | `/tools/threads-post-formatter` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 3 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 19 | `/tools/threads-thread-splitter` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 3 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 20 | `/tools/threads-bio-generator` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 3 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 21 | `/tools/threads-reply-generator` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 3 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 22 | `/threads-content-planner` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 3 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 23 | `/30-days-of-threads-posts` | Yes | No (undeployed) | 200 | `noindex, nofollow` | No | 0 | 0 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live FAIL (`284f8522` undeployed) / Local PASS (SSR + CSR) |
| 24 | `/compare/threadsworks-vs-windsor-ai` | Yes | No (undeployed) | 200 | `noindex, nofollow` | No | 0 | 0 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live FAIL (`284f8522` undeployed) / Local PASS (SSR + CSR) |
| 25 | `/compare/threadsworks-vs-buffer` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 3 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 26 | `/guides` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 2 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 27 | `/guides/how-to-schedule-posts-on-threads` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 2 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 28 | `/guides/how-to-create-a-week-of-threads-content` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 2 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 29 | `/guides/how-to-write-better-threads-posts-with-ai` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 2 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 30 | `/guides/how-to-automate-threads-content-creation` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 2 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 31 | `/guides/how-to-plan-a-month-of-threads-content` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 2 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 32 | `/guides/how-to-write-threads-posts-in-your-own-voice` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 2 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 33 | `/guides/how-to-promote-digital-products-on-threads` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 2 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 34 | `/guides/how-to-use-threads-for-a-small-business` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 2 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 35 | `/guides/how-to-analyze-your-threads-performance` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 2 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 36 | `/guides/how-to-stay-consistent-on-threads-working-full-time` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 2 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 37 | `/guides/how-to-connect-threads-to-chatgpt` | Yes | No (undeployed) | 200 | `noindex, nofollow` | No | 0 | 0 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live FAIL (`284f8522` undeployed) / Local PASS (SSR + CSR) |
| 38 | `/guides/how-to-schedule-threads-posts-with-chatgpt` | Yes | No (undeployed) | 200 | `noindex, nofollow` | No | 0 | 0 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live FAIL (`284f8522` undeployed) / Local PASS (SSR + CSR) |
| 39 | `/academy` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 2 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 40 | `/academy/first-1000-followers` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 2 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 41 | `/academy/first-sale` | Yes | Yes | 200 | `index, follow` | Yes | 1 | 2 | PASS (`index, follow`, self-canonical, 1 H1, valid JSON-LD) | Live PASS / Local PASS |
| 42 | `/blog` | Dynamic | Yes | 200 | `index, follow` | Yes | 1 | 2 | Dynamic Firestore `/blog` (SSR verified) | Live PASS / Local PASS |
| 43 | `/blog/best-ai-content-creation-platforms` | Dynamic | Yes | 200 | `index, follow` | Yes | 1 | 3 | Dynamic Firestore `/blog` (SSR verified) | Live PASS / Local PASS |
| 44 | `/blog/best-social-media-scheduling-software` | Dynamic | Yes | 200 | `index, follow` | Yes | 1 | 3 | Dynamic Firestore `/blog` (SSR verified) | Live PASS / Local PASS |
| 45 | `/blog/ai-tools-help-creators-post-consistently` | Dynamic | Yes | 200 | `index, follow` | Yes | 1 | 3 | Dynamic Firestore `/blog` (SSR verified) | Live PASS / Local PASS |
| 46 | `/blog/how-can-i-generate-a-week-of-social-media-content` | Dynamic | Yes | 200 | `index, follow` | Yes | 1 | 3 | Dynamic Firestore `/blog` (SSR verified) | Live PASS / Local PASS |
| 47 | `/blog/affordable-buffer-alternatives` | Dynamic | Yes | 200 | `index, follow` | Yes | 1 | 3 | Dynamic Firestore `/blog` (SSR verified) | Live PASS / Local PASS |
| 48 | `/blog/best-content-calendar-for-threads` | Dynamic | Yes | 200 | `index, follow` | Yes | 1 | 3 | Dynamic Firestore `/blog` (SSR verified) | Live PASS / Local PASS |
| 49 | `/blog/how-to-schedule-threads-posts-automatically` | Dynamic | Yes | 200 | `index, follow` | Yes | 1 | 3 | Dynamic Firestore `/blog` (SSR verified) | Live PASS / Local PASS |
| 50 | `/blog/what-is-the-best-threads-scheduler` | Dynamic | Yes | 200 | `index, follow` | Yes | 1 | 3 | Dynamic Firestore `/blog` (SSR verified) | Live PASS / Local PASS |
| 51 | `/blog/best-ai-tool-for-threads` | Dynamic | Yes | 200 | `index, follow` | Yes | 1 | 3 | Dynamic Firestore `/blog` (SSR verified) | Live PASS / Local PASS |
| 52 | `/blog/what-to-post-on-threads-7-examples` | Dynamic | Yes | 200 | `index, follow` | Yes | 1 | 3 | Dynamic Firestore `/blog` (SSR verified) | Live PASS / Local PASS |

---

## 4. Legacy 301 Redirects Verification (Live Production)

| Legacy Path | Live HTTP | Location Target | In Sitemap | Status |
| --- | :---: | --- | :---: | --- |
| `/home` | 301 | `/` | No | PASS |
| `/content-engine` | 301 | `/create` | No | PASS |
| `/ai-threads-writer` | 301 | `/create` | No | PASS |
| `/idea-creation` | 301 | `/content-ideas` | No | PASS |

---

## 5. Private, Authentication & Administrative Routes (Preserved `noindex, nofollow`)

| Path | HTML `<meta name="robots">` | HTTP `X-Robots-Tag` (After Repair) | `robots.txt` Disallow | In Sitemap |
| --- | --- | --- | :---: | :---: |
| `/workspace` | `noindex, nofollow` | `noindex, nofollow` | Yes | No |
| `/dashboard` | `noindex, nofollow` | `noindex, nofollow` | Yes | No |
| `/dashboard/content` | `noindex, nofollow` | `noindex, nofollow` | Yes | No |
| `/admin` | `noindex, nofollow` | `noindex, nofollow` | Yes | No |
| `/login` | `noindex, nofollow` | `noindex, nofollow` | Yes | No |
| `/signup` | `noindex, nofollow` | `noindex, nofollow` | Yes | No |
| `/auth` | `noindex, nofollow` | `noindex, nofollow` | Yes | No |
| `/settings` | `noindex, nofollow` | `noindex, nofollow` | Yes | No |
| `/calendar` | `noindex, nofollow` | `noindex, nofollow` | Yes | No |
| `/analytics` | `noindex, nofollow` | `noindex, nofollow` | Yes | No |
| `/article-generator` | `noindex, nofollow` | `noindex, nofollow` | Yes | No |
| `/apps` | `noindex, nofollow` | `noindex, nofollow` | Yes | No |
| `/create?auth=signin` | `noindex, nofollow` (CSR) | N/A (query variant of `/create`) | N/A | No |

---

## 6. Post-Deployment Verification Command

After merging this PR and promoting the build to Cloud Run production (`us-west1`), run:

```bash
python3 scripts/check_discovery.py
```

Expected result after deployment: `0 of 64 responses flagged` (52 sitemap URLs including all 4 PR #193/#195 routes + 12 bot checks across `OAI-SearchBot`, `Googlebot`, `bingbot`, and `PerplexityBot`).
