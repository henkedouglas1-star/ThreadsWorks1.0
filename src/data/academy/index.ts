import type {
  AcademyCourse,
  AcademyIntelligenceAccelerator,
  AcademyLesson,
  AcademyModule,
  AcademyPageCoverageReport,
  AcademyProgressState,
} from "../../types/academy";
import { COURSE_FIRST_1000_FOLLOWERS } from "./courseFirst1000Followers";
import { COURSE_FIRST_SALE } from "./courseFirstSale";

export const ACADEMY_COURSES: AcademyCourse[] = [
  COURSE_FIRST_1000_FOLLOWERS,
  COURSE_FIRST_SALE,
];

export const EMPTY_ACADEMY_PROGRESS: AcademyProgressState = {
  enrolledCourses: {},
  completedLessonIds: [],
  workbookAnswers: {},
  checkedActionSteps: {},
  savedAcceleratorOutputs: {},
  assignmentNotes: {},
  updatedAt: null,
};

export interface FlatLessonEntry {
  course: AcademyCourse;
  module: AcademyModule;
  lesson: AcademyLesson;
  flatIndex: number;
  totalLessons: number;
}

export function getAcademyCourseBySlug(slug: string): AcademyCourse | undefined {
  const normalized = slug.trim().toLowerCase();
  return ACADEMY_COURSES.find((c) => c.slug === normalized || c.id === normalized);
}

export function getAcademyCourseById(id: string): AcademyCourse | undefined {
  return ACADEMY_COURSES.find((c) => c.id === id);
}

export function getAcademyCourseByPath(pathname: string): AcademyCourse | undefined {
  const clean = pathname.replace(/\/+$/, "").toLowerCase();
  return ACADEMY_COURSES.find((c) => c.publicPath.toLowerCase() === clean);
}

export function getCourseLessonsFlat(course: AcademyCourse): FlatLessonEntry[] {
  const raw: Array<{ module: AcademyModule; lesson: AcademyLesson }> = [];
  for (const mod of course.modules) {
    for (const lesson of mod.lessons) {
      raw.push({ module: mod, lesson });
    }
  }
  return raw.map((item, idx) => ({
    course,
    module: item.module,
    lesson: item.lesson,
    flatIndex: idx,
    totalLessons: raw.length,
  }));
}

export function findAcceleratorPrompt(
  courseId: string,
  lessonId: string,
  promptId: string
): {
  course: AcademyCourse;
  module: AcademyModule;
  lesson: AcademyLesson;
  prompt: AcademyIntelligenceAccelerator;
} | null {
  const course = getAcademyCourseById(courseId);
  if (!course) return null;
  for (const mod of course.modules) {
    for (const lesson of mod.lessons) {
      if (lesson.id !== lessonId) continue;
      const prompt = lesson.intelligenceAccelerators?.find((p) => p.id === promptId);
      if (prompt) {
        return { course, module: mod, lesson, prompt };
      }
    }
  }
  return null;
}

export function computeCourseCompletion(
  course: AcademyCourse,
  completedLessonIds: string[]
): {
  completedCount: number;
  totalLessons: number;
  percent: number;
  isComplete: boolean;
} {
  const lessons = getCourseLessonsFlat(course);
  const completedSet = new Set(completedLessonIds);
  const completedCount = lessons.filter((entry) => completedSet.has(entry.lesson.id)).length;
  const totalLessons = lessons.length;
  const percent = totalLessons === 0 ? 0 : Math.round((completedCount / totalLessons) * 100);
  return {
    completedCount,
    totalLessons,
    percent,
    isComplete: totalLessons > 0 && completedCount === totalLessons,
  };
}

export function formatSourcePageRange(pages: number[]): string {
  if (!pages.length) return "";
  const sorted = [...new Set(pages)].sort((a, b) => a - b);
  if (sorted.length === 1) return `p. ${sorted[0]}`;
  return `pp. ${sorted[0]}–${sorted[sorted.length - 1]}`;
}

export function validateCoursePageCoverage(course: AcademyCourse): AcademyPageCoverageReport {
  const covered = new Set<number>();
  const outOfRange = new Set<number>();

  for (const mod of course.modules) {
    for (const lesson of mod.lessons) {
      for (const page of lesson.sourcePages) {
        if (page >= 1 && page <= course.totalSourcePages) {
          covered.add(page);
        } else {
          outOfRange.add(page);
        }
      }
    }
  }

  const missingPages: number[] = [];
  for (let p = 1; p <= course.totalSourcePages; p++) {
    if (!covered.has(p)) {
      missingPages.push(p);
    }
  }

  return {
    courseId: course.id,
    totalSourcePages: course.totalSourcePages,
    coveredPages: Array.from(covered).sort((a, b) => a - b),
    missingPages,
    outOfRangePages: Array.from(outOfRange).sort((a, b) => a - b),
    isComplete: missingPages.length === 0 && outOfRange.size === 0,
  };
}

export { COURSE_FIRST_1000_FOLLOWERS, COURSE_FIRST_SALE };
