import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  ACADEMY_COURSES,
  COURSE_FIRST_1000_FOLLOWERS,
  COURSE_FIRST_SALE,
  computeCourseCompletion,
  findAcceleratorPrompt,
  getCourseLessonsFlat,
  validateCoursePageCoverage,
} from "../src/data/academy";
import {
  ACADEMY_PUBLIC_ROUTES,
  buildAcademyStructuredData,
  getAcademyPublicRoute,
} from "../src/marketing/academyRoutes";
import { buildSitemapXml } from "../src/marketing/marketingRoutes";
import { renderAcademyRouteHtml } from "../server/seoPrerender";
import { isContentPaysUsInfoPath, isContentPaysUsPublicPath } from "../src/lib/authContract";

const BASE_TEMPLATE = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>Placeholder</title>
    <meta name="description" content="Placeholder" />
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>`;

test("Academy courses achieve 100% source-page coverage across all 136 pages (57 + 79)", () => {
  assert.equal(ACADEMY_COURSES.length, 2);

  const report1 = validateCoursePageCoverage(COURSE_FIRST_1000_FOLLOWERS);
  assert.equal(report1.totalSourcePages, 57);
  assert.deepEqual(report1.missingPages, [], "Course 1 must map every page 1..57");
  assert.deepEqual(report1.outOfRangePages, []);
  assert.equal(report1.coveredPages.length, 57);
  assert.equal(report1.isComplete, true);

  const report2 = validateCoursePageCoverage(COURSE_FIRST_SALE);
  assert.equal(report2.totalSourcePages, 79);
  assert.deepEqual(report2.missingPages, [], "Course 2 must map every page 1..79");
  assert.deepEqual(report2.outOfRangePages, []);
  assert.equal(report2.coveredPages.length, 79);
  assert.equal(report2.isComplete, true);

  assert.equal(report1.coveredPages.length + report2.coveredPages.length, 136);
});

test("Both original source PDF files exist in public/ and match course sourcePdfUrl", () => {
  for (const course of ACADEMY_COURSES) {
    assert.ok(course.sourcePdfUrl.startsWith("/assets/aistudio/"));
    const diskPath = path.resolve(process.cwd(), "public", course.sourcePdfUrl.replace(/^\//, ""));
    assert.ok(fs.existsSync(diskPath), `Missing PDF asset on disk: ${diskPath}`);
    const stat = fs.statSync(diskPath);
    assert.ok(stat.size > 10_000, `PDF asset looks unexpectedly small: ${diskPath}`);
  }
});

test("Course 1 contains Foreword plus all 10 chapters with complete structured lessons and workbooks", () => {
  assert.equal(COURSE_FIRST_1000_FOLLOWERS.difficulty, "Beginner");
  assert.equal(COURSE_FIRST_1000_FOLLOWERS.modules.length, 11);
  const lessons = getCourseLessonsFlat(COURSE_FIRST_1000_FOLLOWERS);
  assert.equal(lessons.length, 11);

  for (const { lesson } of lessons) {
    assert.ok(lesson.introduction.length > 30);
    assert.ok(lesson.learningObjectives.length >= 3);
    assert.ok(lesson.coreSections.length >= 2);
    assert.ok(lesson.keyPrinciples.length >= 3);
    assert.ok(lesson.actionSteps.length >= 3);
    assert.ok(lesson.keyTakeaways.length >= 3);
    assert.ok(
      lesson.workbookExercises && lesson.workbookExercises.length >= 1,
      `Lesson ${lesson.id} should include interactive workbook exercises`
    );
  }
});

test("Course 2 contains all 5 Phases, 22 operations, 19 Intelligence Accelerators, and required disclaimers", () => {
  assert.equal(COURSE_FIRST_SALE.difficulty, "Advanced");
  assert.equal(COURSE_FIRST_SALE.modules.length, 5);
  assert.deepEqual(
    COURSE_FIRST_SALE.modules.map((m) => m.phaseName),
    ["Foundation", "Build", "Attract", "Convert", "Operate"]
  );
  assert.match(COURSE_FIRST_SALE.author, /Doug Key/);
  assert.match(COURSE_FIRST_SALE.publisher || "", /Human Intelligence Network/);
  assert.match(COURSE_FIRST_SALE.educationalDisclaimer, /educational purposes only/i);
  assert.match(COURSE_FIRST_SALE.educationalDisclaimer, /No income or business results are guaranteed/i);

  const lessons = getCourseLessonsFlat(COURSE_FIRST_SALE);
  assert.equal(lessons.length, 22);

  const accelerators: string[] = [];
  for (const { lesson } of lessons) {
    assert.ok(lesson.operatingModels && lesson.operatingModels.length >= 1, `Missing operating model in ${lesson.id}`);
    assert.ok(lesson.actionSteps.length >= 3);
    for (const acc of lesson.intelligenceAccelerators || []) {
      accelerators.push(acc.id);
      const found = findAcceleratorPrompt(COURSE_FIRST_SALE.id, lesson.id, acc.id);
      assert.ok(found, `findAcceleratorPrompt must resolve ${acc.id}`);
      assert.ok(acc.promptText.length > 60);
    }
  }

  assert.equal(accelerators.length, 19, "Course 2 must include all 19 Intelligence Accelerator prompts");
  assert.equal(new Set(accelerators).size, 19, "All 19 Intelligence Accelerator IDs must be unique");
});

test("Public Academy URLs are accessible, have unique SEO/JSON-LD, appear in sitemap, and leak zero private user data", () => {
  const expectedPaths = ["/academy", "/academy/first-1000-followers", "/academy/first-sale"];
  assert.deepEqual(
    ACADEMY_PUBLIC_ROUTES.map((r) => r.path),
    expectedPaths
  );

  const sitemap = buildSitemapXml("2026-11-28");
  const titles = new Set<string>();
  const descriptions = new Set<string>();

  for (const routePath of expectedPaths) {
    assert.equal(isContentPaysUsInfoPath(routePath), true);
    assert.equal(isContentPaysUsPublicPath(routePath), true);
    assert.ok(sitemap.includes(`<loc>https://threadsworks.com${routePath}</loc>`));

    const meta = getAcademyPublicRoute(routePath);
    assert.ok(meta, `Academy route meta must exist for ${routePath}`);
    assert.ok(!titles.has(meta.title), `Duplicate Academy title on ${routePath}`);
    titles.add(meta.title);
    assert.ok(!descriptions.has(meta.description), `Duplicate Academy description on ${routePath}`);
    descriptions.add(meta.description);

    const html = renderAcademyRouteHtml(BASE_TEMPLATE, meta);
    assert.match(html, /<meta name="robots" content="index, follow" \/>/);
    assert.ok(html.includes(`<link rel="canonical" href="${meta.canonicalUrl}" />`));
    assert.ok(html.includes('property="og:title"'));
    assert.ok(html.includes('name="twitter:card"'));

    // Structured data validation
    const schemas = buildAcademyStructuredData(meta);
    assert.ok(schemas.length >= 2);
    assert.equal(schemas[0]["@type"], "EducationalOrganization");
    if (meta.course) {
      assert.equal(schemas[1]["@type"], "Course");
      assert.equal((schemas[1] as any).aggregateRating, undefined);
      assert.equal((schemas[1] as any).review, undefined);
    }

    // Ensure private workbook/progress keys never leak into public rendered HTML
    assert.ok(!html.includes("workbookAnswers"));
    assert.ok(!html.includes("savedAcceleratorOutputs"));
  }
});

test("Course completion calculation tracks percentage and full completion accurately", () => {
  const lessons = getCourseLessonsFlat(COURSE_FIRST_1000_FOLLOWERS);
  const half = lessons.slice(0, 5).map((l) => l.lesson.id);
  const partial = computeCourseCompletion(COURSE_FIRST_1000_FOLLOWERS, half);
  assert.equal(partial.completedCount, 5);
  assert.equal(partial.totalLessons, 11);
  assert.equal(partial.percent, 45);
  assert.equal(partial.isComplete, false);

  const all = lessons.map((l) => l.lesson.id);
  const full = computeCourseCompletion(COURSE_FIRST_1000_FOLLOWERS, all);
  assert.equal(full.percent, 100);
  assert.equal(full.isComplete, true);
});
