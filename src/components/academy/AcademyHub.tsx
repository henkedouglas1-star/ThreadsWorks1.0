import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Check,
  ExternalLink,
  FileText,
  GraduationCap,
  Sparkles,
} from "lucide-react";
import type {
  AcademyAppAction,
  AcademyCourse,
  AcademyProgressState,
  AcademySavedAcceleratorOutput,
} from "../../types/academy";
import {
  ACADEMY_COURSES,
  EMPTY_ACADEMY_PROGRESS,
  computeCourseCompletion,
  getAcademyCourseBySlug,
  getCourseLessonsFlat,
} from "../../data/academy";
import { ecosystemFetch } from "../../services/ecosystemClient";
import PageShareButton from "../PageShareButton";
import { AcademyLessonPlayer } from "./AcademyLessonPlayer";
import { CourseCertificateModal } from "./CourseCertificateModal";

interface AcademyHubProps {
  /** Optional initial course slug (e.g., from /academy/first-1000-followers or /academy/first-sale) */
  courseSlug?: string | null;
  /** True when rendered inside the authenticated workspace tab (keeps internal state instead of public route jumps) */
  embeddedInWorkspace?: boolean;
  isAuthenticated: boolean;
  learnerDisplayName?: string;
  onNavigate?: (route: string) => void;
  onOpenAuth?: (mode: "signin" | "signup") => void;
  onLaunchApp?: (appId: string) => void;
  onNavigateWorkspaceTab?: (tab: string) => void;
}

function generateCertificateId(courseSlug: string): string {
  const prefix = courseSlug === "first-sale" ? "CPU-FS" : "CPU-1K";
  const suffix = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `${prefix}-${new Date().getFullYear()}-${suffix}`;
}

export function AcademyHub({
  courseSlug = null,
  embeddedInWorkspace = false,
  isAuthenticated,
  learnerDisplayName = "",
  onNavigate,
  onOpenAuth,
  onLaunchApp,
  onNavigateWorkspaceTab,
}: AcademyHubProps) {
  const [internalCourseSlug, setInternalCourseSlug] = useState<string | null>(courseSlug);
  const [progress, setProgress] = useState<AcademyProgressState>(EMPTY_ACADEMY_PROGRESS);
  const [activeLessonByCourse, setActiveLessonByCourse] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [saveStatusMessage, setSaveStatusMessage] = useState<string | null>(null);
  const [certificateCourse, setCertificateCourse] = useState<AcademyCourse | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const progressRef = useRef<AcademyProgressState>(EMPTY_ACADEMY_PROGRESS);

  useEffect(() => {
    setInternalCourseSlug(courseSlug);
  }, [courseSlug]);

  useEffect(() => {
    progressRef.current = progress;
  }, [progress]);

  // Load authenticated user's private Academy progress from Firestore via server endpoint
  useEffect(() => {
    if (!isAuthenticated) {
      setProgress(EMPTY_ACADEMY_PROGRESS);
      return;
    }

    let cancelled = false;
    ecosystemFetch<Partial<AcademyProgressState>>("/api/ecosystem/academy/progress")
      .then((data) => {
        if (cancelled) return;
        const hydrated: AcademyProgressState = {
          enrolledCourses:
            data.enrolledCourses && typeof data.enrolledCourses === "object"
              ? data.enrolledCourses
              : {},
          completedLessonIds: Array.isArray(data.completedLessonIds)
            ? data.completedLessonIds
            : [],
          workbookAnswers:
            data.workbookAnswers && typeof data.workbookAnswers === "object"
              ? data.workbookAnswers
              : {},
          checkedActionSteps:
            data.checkedActionSteps && typeof data.checkedActionSteps === "object"
              ? data.checkedActionSteps
              : {},
          savedAcceleratorOutputs:
            data.savedAcceleratorOutputs && typeof data.savedAcceleratorOutputs === "object"
              ? data.savedAcceleratorOutputs
              : {},
          assignmentNotes:
            data.assignmentNotes && typeof data.assignmentNotes === "object"
              ? data.assignmentNotes
              : {},
          updatedAt: data.updatedAt || null,
        };
        setProgress(hydrated);

        // Restore last visited lesson per course
        const restoredLessons: Record<string, string> = {};
        for (const course of ACADEMY_COURSES) {
          const lastId = hydrated.enrolledCourses[course.id]?.lastVisitedLessonId;
          if (lastId) {
            restoredLessons[course.id] = lastId;
          }
        }
        setActiveLessonByCourse((prev) => ({ ...restoredLessons, ...prev }));
      })
      .catch(() => {
        // Non-blocking: keep clean local state if network hiccups
      });

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  const persistProgress = useCallback(
    async (nextState: AcademyProgressState, silent = false) => {
      if (!isAuthenticated) {
        if (!silent) {
          setSaveStatusMessage("Sign in free to save your progress and workbook answers to your account.");
        }
        return;
      }
      setSaving(true);
      try {
        await ecosystemFetch("/api/ecosystem/academy/progress", {
          method: "PUT",
          body: {
            enrolledCourses: nextState.enrolledCourses,
            completedLessonIds: nextState.completedLessonIds,
            workbookAnswers: nextState.workbookAnswers,
            checkedActionSteps: nextState.checkedActionSteps,
            savedAcceleratorOutputs: nextState.savedAcceleratorOutputs,
            assignmentNotes: nextState.assignmentNotes,
          },
        });
        if (!silent) {
          setSaveStatusMessage("Progress and workbook saved to your private account.");
        }
      } catch (err: any) {
        if (!silent) {
          setSaveStatusMessage(err?.message || "Unable to save progress right now.");
        }
      } finally {
        setSaving(false);
      }
    },
    [isAuthenticated]
  );

  const scheduleAutoSave = useCallback(
    (nextState: AcademyProgressState) => {
      if (!isAuthenticated) return;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        persistProgress(nextState, true);
      }, 900);
    },
    [isAuthenticated, persistProgress]
  );

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  const selectedCourse = useMemo(
    () => (internalCourseSlug ? getAcademyCourseBySlug(internalCourseSlug) || null : null),
    [internalCourseSlug]
  );

  const openCourse = (course: AcademyCourse) => {
    const flat = getCourseLessonsFlat(course);
    const existingEnrollment = progress.enrolledCourses[course.id];
    const targetLessonId =
      existingEnrollment?.lastVisitedLessonId ||
      activeLessonByCourse[course.id] ||
      flat[0]?.lesson.id;

    if (targetLessonId) {
      setActiveLessonByCourse((prev) => ({ ...prev, [course.id]: targetLessonId }));
    }

    if (isAuthenticated && !existingEnrollment) {
      const now = new Date().toISOString();
      const next: AcademyProgressState = {
        ...progress,
        enrolledCourses: {
          ...progress.enrolledCourses,
          [course.id]: {
            enrolledAt: now,
            courseVersion: course.courseVersion,
            lastVisitedLessonId: targetLessonId || null,
            completedAt: null,
            certificateId: null,
            learnerName: learnerDisplayName || undefined,
          },
        },
      };
      setProgress(next);
      persistProgress(next, true);
    }

    if (embeddedInWorkspace || !onNavigate) {
      setInternalCourseSlug(course.slug);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      onNavigate(course.publicPath);
    }
  };

  const handleBackToHub = () => {
    if (embeddedInWorkspace || !onNavigate) {
      setInternalCourseSlug(null);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      onNavigate("/academy");
    }
  };

  const handleSelectLesson = (course: AcademyCourse, lessonId: string) => {
    setActiveLessonByCourse((prev) => ({ ...prev, [course.id]: lessonId }));
    setSaveStatusMessage(null);
    window.scrollTo({ top: 0, behavior: "smooth" });

    if (isAuthenticated) {
      const now = new Date().toISOString();
      const existing = progress.enrolledCourses[course.id];
      const next: AcademyProgressState = {
        ...progress,
        enrolledCourses: {
          ...progress.enrolledCourses,
          [course.id]: {
            enrolledAt: existing?.enrolledAt || now,
            courseVersion: course.courseVersion,
            lastVisitedLessonId: lessonId,
            completedAt: existing?.completedAt || null,
            certificateId: existing?.certificateId || null,
            learnerName: existing?.learnerName || learnerDisplayName || undefined,
          },
        },
      };
      setProgress(next);
      scheduleAutoSave(next);
    }
  };

  const handleToggleLessonComplete = (course: AcademyCourse, lessonId: string) => {
    const exists = progress.completedLessonIds.includes(lessonId);
    const nextCompleted = exists
      ? progress.completedLessonIds.filter((id) => id !== lessonId)
      : [...progress.completedLessonIds, lessonId];

    const completionAfter = computeCourseCompletion(course, nextCompleted);
    const now = new Date().toISOString();
    const existing = progress.enrolledCourses[course.id];

    const next: AcademyProgressState = {
      ...progress,
      completedLessonIds: nextCompleted,
      enrolledCourses: {
        ...progress.enrolledCourses,
        [course.id]: {
          enrolledAt: existing?.enrolledAt || now,
          courseVersion: course.courseVersion,
          lastVisitedLessonId: lessonId,
          completedAt: completionAfter.isComplete
            ? existing?.completedAt || now
            : existing?.completedAt || null,
          certificateId: completionAfter.isComplete
            ? existing?.certificateId || generateCertificateId(course.slug)
            : existing?.certificateId || null,
          learnerName: existing?.learnerName || learnerDisplayName || undefined,
        },
      },
    };
    setProgress(next);
    persistProgress(next, false);
  };

  const handleUpdateWorkbookField = (
    lessonId: string,
    fieldId: string,
    value: string | boolean
  ) => {
    const next: AcademyProgressState = {
      ...progressRef.current,
      workbookAnswers: {
        ...progressRef.current.workbookAnswers,
        [lessonId]: {
          ...(progressRef.current.workbookAnswers[lessonId] || {}),
          [fieldId]: value,
        },
      },
    };
    setProgress(next);
    scheduleAutoSave(next);
  };

  const handleToggleActionStep = (lessonId: string, stepId: string) => {
    const current = progressRef.current.checkedActionSteps[lessonId] || [];
    const nextList = current.includes(stepId)
      ? current.filter((id) => id !== stepId)
      : [...current, stepId];
    const next: AcademyProgressState = {
      ...progressRef.current,
      checkedActionSteps: {
        ...progressRef.current.checkedActionSteps,
        [lessonId]: nextList,
      },
    };
    setProgress(next);
    scheduleAutoSave(next);
  };

  const handleSaveAcceleratorOutput = (
    lessonId: string,
    output: AcademySavedAcceleratorOutput
  ) => {
    const existing = progressRef.current.savedAcceleratorOutputs[lessonId] || [];
    const next: AcademyProgressState = {
      ...progressRef.current,
      savedAcceleratorOutputs: {
        ...progressRef.current.savedAcceleratorOutputs,
        [lessonId]: [output, ...existing].slice(0, 12),
      },
    };
    setProgress(next);
    persistProgress(next, false);
  };

  const handleUpdateSavedAcceleratorOutput = (
    lessonId: string,
    outputId: string,
    updatedContent: string
  ) => {
    const existing = progressRef.current.savedAcceleratorOutputs[lessonId] || [];
    const nextList = existing.map((item) =>
      item.id === outputId
        ? { ...item, content: updatedContent, updatedAt: new Date().toISOString() }
        : item
    );
    const next: AcademyProgressState = {
      ...progressRef.current,
      savedAcceleratorOutputs: {
        ...progressRef.current.savedAcceleratorOutputs,
        [lessonId]: nextList,
      },
    };
    setProgress(next);
    scheduleAutoSave(next);
  };

  const handleDeleteSavedAcceleratorOutput = (lessonId: string, outputId: string) => {
    const existing = progressRef.current.savedAcceleratorOutputs[lessonId] || [];
    const next: AcademyProgressState = {
      ...progressRef.current,
      savedAcceleratorOutputs: {
        ...progressRef.current.savedAcceleratorOutputs,
        [lessonId]: existing.filter((item) => item.id !== outputId),
      },
    };
    setProgress(next);
    persistProgress(next, false);
  };

  const handleSaveCertificateLearnerName = (course: AcademyCourse, name: string) => {
    const now = new Date().toISOString();
    const existing = progressRef.current.enrolledCourses[course.id];
    const next: AcademyProgressState = {
      ...progressRef.current,
      enrolledCourses: {
        ...progressRef.current.enrolledCourses,
        [course.id]: {
          enrolledAt: existing?.enrolledAt || now,
          courseVersion: course.courseVersion,
          lastVisitedLessonId: existing?.lastVisitedLessonId || null,
          completedAt: existing?.completedAt || now,
          certificateId: existing?.certificateId || generateCertificateId(course.slug),
          learnerName: name,
        },
      },
    };
    setProgress(next);
    persistProgress(next, true);
  };

  const handleTriggerAppAction = (action: AcademyAppAction) => {
    if (action.targetType === "route") {
      if (action.target.startsWith("/academy/")) {
        const slug = action.target.replace("/academy/", "").trim();
        const targetCourse = getAcademyCourseBySlug(slug);
        if (targetCourse) {
          openCourse(targetCourse);
          return;
        }
      }
      if (onNavigate) {
        onNavigate(action.target);
      }
      return;
    }

    if (action.targetType === "app") {
      if (onLaunchApp) {
        onLaunchApp(action.target);
        return;
      }
      if (onNavigate) {
        onNavigate(isAuthenticated ? "/workspace" : `/applications/${action.target}`);
      }
      return;
    }

    // workspace-tab target
    if (action.target === "projects") {
      if (onNavigateWorkspaceTab) {
        onNavigateWorkspaceTab("projects");
        return;
      }
      onNavigate?.(isAuthenticated ? "/workspace" : "/?auth=signup");
      return;
    }

    if (onNavigateWorkspaceTab) {
      onNavigateWorkspaceTab(action.target);
      return;
    }

    const tabRouteMap: Record<string, string> = {
      engine: "/create",
      profile: "/profile",
      library: "/saved-content",
      calendar: "/calendar",
      analytics: "/analytics",
    };
    const dest = tabRouteMap[action.target] || "/workspace";
    if (onNavigate) {
      onNavigate(isAuthenticated ? dest : `/?auth=signup&next=${encodeURIComponent(dest)}`);
    } else {
      onOpenAuth?.("signup");
    }
  };

  // =========================================================================
  // COURSE DETAIL & INTERACTIVE PLAYER VIEW
  // =========================================================================
  if (selectedCourse) {
    const flatLessons = getCourseLessonsFlat(selectedCourse);
    const activeLessonId =
      activeLessonByCourse[selectedCourse.id] ||
      progress.enrolledCourses[selectedCourse.id]?.lastVisitedLessonId ||
      flatLessons[0].lesson.id;
    const enrollment = progress.enrolledCourses[selectedCourse.id];
    const completion = computeCourseCompletion(selectedCourse, progress.completedLessonIds);

    return (
      <div className="space-y-8 text-left">
        {/* Top Course Breadcrumb & Overview Banner */}
        <section className="rounded-2xl border border-amber-300/70 dark:border-amber-500/30 bg-white dark:bg-[#111115] p-6 sm:p-8 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleBackToHub}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-white cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              All Academy Courses
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <PageShareButton
                url={selectedCourse.publicPath}
                title={selectedCourse.title}
                description={selectedCourse.description}
                label="Share Course"
              />
              <a
                href={selectedCourse.sourcePdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-zinc-700 text-slate-800 dark:text-zinc-200 hover:border-amber-500 transition-colors"
              >
                <FileText className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" aria-hidden="true" />
                Source PDF ({selectedCourse.totalSourcePages} pp.)
              </a>
            </div>
          </div>

          <div className="space-y-2.5 max-w-4xl">
            <p className="font-mono text-xs font-bold uppercase tracking-[0.12em] text-amber-800 dark:text-amber-400">
              {selectedCourse.difficulty} Course · {selectedCourse.modules.length}{" "}
              {selectedCourse.id === "first-sale" ? "Phases" : "Modules"} · {flatLessons.length}{" "}
              Lessons · {selectedCourse.estimatedHours}
            </p>
            <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-slate-950 dark:text-white leading-[1.1]">
              {selectedCourse.title}
            </h1>
            <p className="text-sm sm:text-base font-semibold text-slate-700 dark:text-zinc-300">
              {selectedCourse.subtitle}
            </p>
            <p className="text-sm text-slate-600 dark:text-zinc-400 leading-relaxed">
              {selectedCourse.description}
            </p>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Author: <span className="font-semibold text-slate-800 dark:text-zinc-200">{selectedCourse.author}</span>
              {selectedCourse.publisher ? ` · ${selectedCourse.publisher}` : ""}
              {selectedCourse.externalResources && selectedCourse.externalResources.length > 0 && (
                <>
                  {" · "}
                  {selectedCourse.externalResources.map((res, i) => (
                    <React.Fragment key={res.url}>
                      {i > 0 ? " · " : ""}
                      <a
                        href={res.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-amber-800 dark:text-amber-400 hover:underline inline-flex items-center gap-0.5"
                      >
                        {res.label}
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    </React.Fragment>
                  ))}
                </>
              )}
            </p>
          </div>
        </section>

        {/* Interactive Lesson Player */}
        <AcademyLessonPlayer
          course={selectedCourse}
          activeLessonId={activeLessonId}
          onSelectLesson={(lessonId) => handleSelectLesson(selectedCourse, lessonId)}
          progress={progress}
          isAuthenticated={isAuthenticated}
          saving={saving}
          saveStatusMessage={saveStatusMessage}
          onToggleLessonComplete={(lessonId) => handleToggleLessonComplete(selectedCourse, lessonId)}
          onUpdateWorkbookField={handleUpdateWorkbookField}
          onToggleActionStep={handleToggleActionStep}
          onSaveProgressNow={() => persistProgress(progressRef.current, false)}
          onSaveAcceleratorOutput={handleSaveAcceleratorOutput}
          onUpdateSavedAcceleratorOutput={handleUpdateSavedAcceleratorOutput}
          onDeleteSavedAcceleratorOutput={handleDeleteSavedAcceleratorOutput}
          onOpenCertificate={() => setCertificateCourse(selectedCourse)}
          onOpenAuth={onOpenAuth}
          onTriggerAppAction={handleTriggerAppAction}
        />

        {/* Certificate Modal */}
        <CourseCertificateModal
          isOpen={Boolean(certificateCourse && completion.isComplete)}
          onClose={() => setCertificateCourse(null)}
          course={selectedCourse}
          completedAt={enrollment?.completedAt || new Date().toISOString()}
          certificateId={enrollment?.certificateId || generateCertificateId(selectedCourse.slug)}
          initialLearnerName={enrollment?.learnerName || learnerDisplayName || "ContentPaysUs Member"}
          onSaveLearnerName={(name) => handleSaveCertificateLearnerName(selectedCourse, name)}
        />
      </div>
    );
  }

  // =========================================================================
  // ACADEMY HOMEPAGE / COURSE CATALOG VIEW
  // =========================================================================
  return (
    <div className="space-y-10 text-left">
      {/* Academy Course Grid */}
      <section aria-label="Official ContentPaysUs Academy Courses" className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <GraduationCap className="h-4 w-4 text-amber-700 dark:text-amber-400" aria-hidden="true" />
              <p className="font-mono text-xs font-bold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
                Official Structured Courses · Free
              </p>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-950 dark:text-white">
              Two Complete Creator Operating Courses
            </h2>
            <p className="text-sm text-slate-600 dark:text-zinc-400 max-w-2xl leading-relaxed">
              Start with Beginner audience building or move straight into the Advanced five-phase First Sale™ operating system—complete with interactive workbooks, visual operating models, AI Intelligence Accelerators, and downloadable source PDFs.
            </p>
          </div>
          <p className="font-mono text-xs text-slate-500 dark:text-zinc-400 shrink-0">
            136 Source Pages · 33 Interactive Lessons
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {ACADEMY_COURSES.map((course, idx) => {
            const lessons = getCourseLessonsFlat(course);
            const completion = computeCourseCompletion(course, progress.completedLessonIds);
            const enrollment = progress.enrolledCourses[course.id];
            const hasStarted = Boolean(enrollment || completion.completedCount > 0);
            const acceleratorCount = lessons.reduce(
              (sum, entry) => sum + (entry.lesson.intelligenceAccelerators?.length || 0),
              0
            );

            return (
              <article
                key={course.id}
                className="rounded-2xl border border-slate-200 dark:border-zinc-800 hover:border-amber-400/80 dark:hover:border-amber-500/50 bg-white dark:bg-[#111115] p-6 sm:p-8 flex flex-col justify-between gap-6 transition-colors"
              >
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-amber-800 dark:text-amber-400">
                      Course {idx + 1} · {course.difficulty} ·{" "}
                      {course.modules.length}{" "}
                      {course.id === "first-sale" ? "Phases" : "Modules"} · {lessons.length} Lessons
                    </p>
                    <PageShareButton
                      url={course.publicPath}
                      title={course.title}
                      description={course.description}
                      label="Share"
                    />
                  </div>

                  <div className="space-y-2">
                    <h3 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-950 dark:text-white leading-snug">
                      {course.title}
                    </h3>
                    <p className="text-xs sm:text-sm font-semibold text-indigo-700 dark:text-indigo-400">
                      {course.subtitle}
                    </p>
                    <p className="text-sm text-slate-600 dark:text-zinc-400 leading-relaxed">
                      {course.description}
                    </p>
                  </div>

                  {/* Course Specs Line (Zero-Pill Clean Inline Metadata) */}
                  <div className="text-xs font-mono text-slate-600 dark:text-zinc-400 border-y border-slate-200 dark:border-zinc-800 py-2.5 flex flex-wrap gap-x-3 gap-y-1">
                    <span>{course.totalSourcePages} pages mapped</span>
                    <span>·</span>
                    <span>{course.estimatedHours}</span>
                    {acceleratorCount > 0 && (
                      <>
                        <span>·</span>
                        <span className="text-indigo-700 dark:text-indigo-400 font-semibold inline-flex items-center gap-1">
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                          {acceleratorCount} AI Accelerators
                        </span>
                      </>
                    )}
                    <span>·</span>
                    <span>By {course.author}</span>
                  </div>

                  {/* Learning Objectives */}
                  <div className="space-y-2">
                    <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                      What You Will Master
                    </p>
                    <ul className="space-y-2">
                      {course.learningObjectives.slice(0, 4).map((obj, oIdx) => (
                        <li
                          key={oIdx}
                          className="flex items-start gap-2 text-xs leading-relaxed text-slate-700 dark:text-zinc-300"
                        >
                          <Check
                            className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                          <span>{obj}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Progress Meter */}
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-zinc-300">
                      <span>Completion Progress</span>
                      <span className="font-mono">
                        {completion.completedCount}/{completion.totalLessons} ({completion.percent}%)
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-zinc-800 overflow-hidden">
                      <div
                        className="h-full bg-amber-600 dark:bg-amber-500 transition-all duration-300"
                        style={{ width: `${completion.percent}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Card Actions */}
                <div className="pt-4 border-t border-slate-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => openCourse(course)}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg text-xs sm:text-sm font-semibold bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400 text-white transition-colors cursor-pointer"
                  >
                    {completion.isComplete
                      ? "Review Course"
                      : hasStarted
                      ? "Continue Learning"
                      : "Start Course"}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>

                  <div className="flex flex-wrap items-center gap-2">
                    {completion.isComplete && (
                      <button
                        type="button"
                        onClick={() => {
                          openCourse(course);
                          setCertificateCourse(course);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white cursor-pointer"
                      >
                        <Award className="h-3.5 w-3.5" aria-hidden="true" />
                        Certificate
                      </button>
                    )}

                    <a
                      href={course.sourcePdfUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-300 hover:border-amber-500 transition-colors"
                    >
                      <FileText className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" aria-hidden="true" />
                      Original PDF
                    </a>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Future Community Track Separation Notice */}
      <section className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-amber-700 dark:text-amber-400" aria-hidden="true" />
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
              Scalable Curriculum Architecture · Free Access
            </span>
          </div>
          <h3 className="text-sm font-bold text-slate-950 dark:text-white">
            Built to Grow With Your Creator Business
          </h3>
          <p className="text-xs text-slate-600 dark:text-zinc-400 max-w-2xl leading-relaxed">
            Every workbook answer, checklist, and saved Intelligence Accelerator output stays privately synced to your account. Educational courses do not guarantee specific audience or financial results—consistent execution makes the system work.
          </p>
        </div>
      </section>
    </div>
  );
}
