import {
  ACADEMY_COURSES,
  getAcademyCourseByPath,
  getCourseLessonsFlat,
} from "../data/academy";
import type { AcademyCourse } from "../types/academy";
import { DEFAULT_LOGO_URL, SITE_ORIGIN } from "./marketingRoutes";

export interface AcademyPublicRouteMeta {
  path: string;
  outputFile: string;
  title: string;
  description: string;
  canonicalUrl: string;
  course: AcademyCourse | null;
}

const ACADEMY_HUB_META: AcademyPublicRouteMeta = {
  path: "/academy",
  outputFile: "academy.html",
  title: "ContentPaysUs Academy — Free Creator Growth & First Sale Courses",
  description:
    "Free interactive creator courses at ContentPaysUs Academy: How to Get Your First 1,000 Followers (Beginner) and Advanced: How to Make Your First Sale (First Sale™).",
  canonicalUrl: `${SITE_ORIGIN}/academy`,
  course: null,
};

export const ACADEMY_PUBLIC_ROUTES: AcademyPublicRouteMeta[] = [
  ACADEMY_HUB_META,
  ...ACADEMY_COURSES.map((course) => ({
    path: course.publicPath,
    outputFile: `${course.publicPath.replace(/^\//, "")}.html`,
    title: course.seoTitle,
    description: course.seoDescription,
    canonicalUrl: `${SITE_ORIGIN}${course.publicPath}`,
    course,
  })),
];

export function getAcademyPublicRoute(rawPath: string): AcademyPublicRouteMeta | null {
  const clean = (rawPath || "/").split("?")[0].split("#")[0].replace(/\/+$/, "").toLowerCase();
  if (clean === "/academy") return ACADEMY_HUB_META;
  const course = getAcademyCourseByPath(clean);
  if (!course) return null;
  return ACADEMY_PUBLIC_ROUTES.find((r) => r.path.toLowerCase() === course.publicPath.toLowerCase()) || null;
}

export function buildAcademyStructuredData(meta: AcademyPublicRouteMeta): Record<string, unknown>[] {
  const provider = {
    "@context": "https://schema.org",
    "@type": "EducationalOrganization",
    "@id": `${SITE_ORIGIN}/academy#provider`,
    name: "ContentPaysUs Academy",
    url: `${SITE_ORIGIN}/academy`,
    logo: DEFAULT_LOGO_URL,
    parentOrganization: {
      "@type": "Organization",
      name: "ContentPaysUs & ThreadsWorks",
      url: `${SITE_ORIGIN}/`,
    },
  };

  if (!meta.course) {
    const courseList = {
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: "ContentPaysUs Academy Courses",
      description: meta.description,
      url: meta.canonicalUrl,
      itemListElement: ACADEMY_COURSES.map((course, idx) => ({
        "@type": "ListItem",
        position: idx + 1,
        url: `${SITE_ORIGIN}${course.publicPath}`,
        name: course.title,
      })),
    };
    return [provider, courseList];
  }

  const course = meta.course;
  const lessons = getCourseLessonsFlat(course);
  const courseSchema: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Course",
    "@id": `${meta.canonicalUrl}#course`,
    name: course.title,
    alternateName: course.subtitle,
    description: course.description,
    url: meta.canonicalUrl,
    educationalLevel: course.difficulty,
    isAccessibleForFree: true,
    inLanguage: "en",
    teaches: course.learningObjectives,
    author: {
      "@type": "Person",
      name: course.author,
    },
    provider: {
      "@id": `${SITE_ORIGIN}/academy#provider`,
    },
    hasCourseInstance: {
      "@type": "CourseInstance",
      courseMode: "online",
      courseWorkload: course.estimatedHours,
    },
    syllabusSections: course.modules.map((mod) => ({
      "@type": "Syllabus",
      name: `${mod.code}: ${mod.title}`,
      description: mod.subtitle || mod.title,
    })),
    numberOfLessons: lessons.length,
  };

  return [provider, courseSchema];
}
