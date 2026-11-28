import React, { useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  Circle,
  Copy,
  Download,
  FileText,
  ListChecks,
  Loader2,
  Lock,
  Save,
  Sparkles,
  Trash2,
} from "lucide-react";
import type {
  AcademyAppAction,
  AcademyCourse,
  AcademyIntelligenceAccelerator,
  AcademyProgressState,
  AcademySavedAcceleratorOutput,
} from "../../types/academy";
import {
  computeCourseCompletion,
  formatSourcePageRange,
  getCourseLessonsFlat,
} from "../../data/academy";
import { ecosystemFetch, exportStructuredAsset } from "../../services/ecosystemClient";
import { OperatingModelDiagram } from "./OperatingModelDiagram";

interface AcademyLessonPlayerProps {
  course: AcademyCourse;
  activeLessonId: string;
  onSelectLesson: (lessonId: string) => void;
  progress: AcademyProgressState;
  isAuthenticated: boolean;
  saving: boolean;
  saveStatusMessage: string | null;
  onToggleLessonComplete: (lessonId: string) => void;
  onUpdateWorkbookField: (lessonId: string, fieldId: string, value: string | boolean) => void;
  onToggleActionStep: (lessonId: string, stepId: string) => void;
  onSaveProgressNow: () => void;
  onSaveAcceleratorOutput: (
    lessonId: string,
    output: AcademySavedAcceleratorOutput
  ) => void;
  onUpdateSavedAcceleratorOutput: (
    lessonId: string,
    outputId: string,
    updatedContent: string
  ) => void;
  onDeleteSavedAcceleratorOutput: (lessonId: string, outputId: string) => void;
  onOpenCertificate: () => void;
  onOpenAuth?: (mode: "signin" | "signup") => void;
  onTriggerAppAction: (action: AcademyAppAction) => void;
}

export function AcademyLessonPlayer({
  course,
  activeLessonId,
  onSelectLesson,
  progress,
  isAuthenticated,
  saving,
  saveStatusMessage,
  onToggleLessonComplete,
  onUpdateWorkbookField,
  onToggleActionStep,
  onSaveProgressNow,
  onSaveAcceleratorOutput,
  onUpdateSavedAcceleratorOutput,
  onDeleteSavedAcceleratorOutput,
  onOpenCertificate,
  onOpenAuth,
  onTriggerAppAction,
}: AcademyLessonPlayerProps) {
  const flatLessons = useMemo(() => getCourseLessonsFlat(course), [course]);
  const activeIndex = Math.max(
    0,
    flatLessons.findIndex((entry) => entry.lesson.id === activeLessonId)
  );
  const currentEntry = flatLessons[activeIndex] || flatLessons[0];
  const lesson = currentEntry.lesson;
  const prevEntry = activeIndex > 0 ? flatLessons[activeIndex - 1] : null;
  const nextEntry = activeIndex < flatLessons.length - 1 ? flatLessons[activeIndex + 1] : null;

  const completion = useMemo(
    () => computeCourseCompletion(course, progress.completedLessonIds),
    [course, progress.completedLessonIds]
  );

  const isLessonComplete = progress.completedLessonIds.includes(lesson.id);
  const lessonWorkbook = progress.workbookAnswers[lesson.id] || {};
  const lessonCheckedSteps = progress.checkedActionSteps[lesson.id] || [];
  const lessonSavedOutputs = progress.savedAcceleratorOutputs[lesson.id] || [];

  // Intelligence Accelerator run state
  const [runningPromptId, setRunningPromptId] = useState<string | null>(null);
  const [acceleratorError, setAcceleratorError] = useState<Record<string, string>>({});
  const [draftOutputs, setDraftOutputs] = useState<Record<string, string>>({});
  const [copiedPromptId, setCopiedPromptId] = useState<string | null>(null);
  const [mobileTocOpen, setMobileTocOpen] = useState<boolean>(false);

  const handleCopyPrompt = async (prompt: AcademyIntelligenceAccelerator) => {
    try {
      await navigator.clipboard.writeText(prompt.promptText);
      setCopiedPromptId(prompt.id);
      window.setTimeout(() => setCopiedPromptId(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleRunAccelerator = async (prompt: AcademyIntelligenceAccelerator) => {
    if (!isAuthenticated) {
      onOpenAuth?.("signin");
      return;
    }

    setRunningPromptId(prompt.id);
    setAcceleratorError((prev) => ({ ...prev, [prompt.id]: "" }));

    try {
      // Gather relevant saved workbook answers across this course for grounded personalization
      const relevantCourseAnswers: Record<string, Record<string, string | boolean>> = {};
      for (const entry of flatLessons) {
        const ans = progress.workbookAnswers[entry.lesson.id];
        if (ans && Object.keys(ans).length > 0) {
          relevantCourseAnswers[entry.lesson.id] = ans;
        }
      }

      const data = await ecosystemFetch<{
        output: string;
        promptTitle: string;
      }>("/api/ecosystem/academy/accelerator", {
        method: "POST",
        body: {
          courseId: course.id,
          lessonId: lesson.id,
          promptId: prompt.id,
          workbookAnswers: relevantCourseAnswers,
        },
      });

      setDraftOutputs((prev) => ({ ...prev, [prompt.id]: data.output || "" }));
    } catch (err: any) {
      setAcceleratorError((prev) => ({
        ...prev,
        [prompt.id]: err?.message || "Unable to run Intelligence Accelerator right now.",
      }));
    } finally {
      setRunningPromptId(null);
    }
  };

  const handleSaveDraftOutput = (prompt: AcademyIntelligenceAccelerator) => {
    const text = (draftOutputs[prompt.id] || "").trim();
    if (!text) return;
    const now = new Date().toISOString();
    onSaveAcceleratorOutput(lesson.id, {
      id: `acc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      courseId: course.id,
      lessonId: lesson.id,
      promptId: prompt.id,
      title: prompt.title,
      content: text,
      createdAt: now,
      updatedAt: now,
    });
  };

  const handleExportLessonWorkbook = () => {
    const sections: Array<{ label: string; value: string }> = [
      { label: "Course & Lesson", value: `${course.title}\n${lesson.code}: ${lesson.title}\nSource Reference: ${formatSourcePageRange(lesson.sourcePages)}` },
      { label: "Learning Objectives", value: lesson.learningObjectives.map((o) => `- ${o}`).join("\n") },
    ];

    if (lesson.workbookExercises) {
      for (const ex of lesson.workbookExercises) {
        const lines = ex.fields.map((field) => {
          const val = lessonWorkbook[field.id];
          const formatted =
            typeof val === "boolean"
              ? val
                ? "[x] Yes / Completed"
                : "[ ] Not checked"
              : val
              ? String(val)
              : "(Not answered yet)";
          return `**${field.label}**: ${formatted}`;
        });
        sections.push({ label: `Workbook — ${ex.title}`, value: lines.join("\n\n") });
      }
    }

    if (lessonSavedOutputs.length > 0) {
      sections.push({
        label: "Saved Intelligence Accelerator Outputs",
        value: lessonSavedOutputs.map((item) => `### ${item.title}\n\n${item.content}`).join("\n\n---\n\n"),
      });
    }

    exportStructuredAsset("md", `${course.slug}-${lesson.id}-workbook`, sections, {
      appId: "academy",
      provenance: "user_provided_fact",
    });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start text-left">
      {/* Left Curriculum Rail */}
      <aside className="lg:col-span-4 space-y-4 lg:sticky lg:top-20">
        {/* Progress & PDF Card */}
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-amber-800 dark:text-amber-400">
              {course.difficulty} · {course.totalSourcePages} Source Pages
            </span>
            <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
              {completion.percent}%
            </span>
          </div>

          <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-zinc-800 overflow-hidden">
            <div
              className="h-full bg-amber-600 dark:bg-amber-500 transition-all duration-300"
              style={{ width: `${completion.percent}%` }}
            />
          </div>

          <p className="text-xs text-slate-600 dark:text-zinc-400">
            {completion.completedCount} of {completion.totalLessons} lessons completed
            {!isAuthenticated ? " · Sign in free to save progress across devices" : ""}
          </p>

          <div className="flex flex-col gap-2 pt-1">
            {completion.isComplete && (
              <button
                type="button"
                onClick={onOpenCertificate}
                className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white transition-colors cursor-pointer"
              >
                <Award className="h-4 w-4" aria-hidden="true" />
                View Completion Certificate
              </button>
            )}

            <a
              href={course.sourcePdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-zinc-700 text-slate-800 dark:text-zinc-200 hover:border-amber-500 dark:hover:border-amber-400 transition-colors"
            >
              <FileText className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" aria-hidden="true" />
              Open Original Guide PDF ({course.totalSourcePages} pp.)
            </a>
          </div>
        </div>

        {/* Mobile Curriculum Toggle */}
        <button
          type="button"
          onClick={() => setMobileTocOpen((prev) => !prev)}
          className="lg:hidden w-full flex items-center justify-between px-4 py-3 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] text-xs font-bold text-slate-900 dark:text-white cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-amber-700 dark:text-amber-400" />
            Course Curriculum ({completion.totalLessons} Lessons)
          </span>
          <span>{mobileTocOpen ? "Hide" : "Show"}</span>
        </button>

        {/* Modules & Lessons Tree */}
        <nav
          aria-label={`${course.title} curriculum`}
          className={`${
            mobileTocOpen ? "block" : "hidden lg:block"
          } rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-4 max-h-[70vh] overflow-y-auto space-y-5`}
        >
          {course.modules.map((mod) => {
            const modCompleted = mod.lessons.filter((l) =>
              progress.completedLessonIds.includes(l.id)
            ).length;
            return (
              <div key={mod.id} className="space-y-1.5">
                <div className="px-2 flex items-center justify-between gap-2">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-amber-800 dark:text-amber-400">
                    {mod.code} · {formatSourcePageRange(mod.sourcePages)}
                  </p>
                  <span className="font-mono text-[10px] text-slate-500 dark:text-zinc-500">
                    {modCompleted}/{mod.lessons.length}
                  </span>
                </div>
                {mod.phaseName && (
                  <p className="px-2 text-xs font-extrabold text-slate-900 dark:text-zinc-100">
                    {mod.title}
                  </p>
                )}
                <div className="space-y-1">
                  {mod.lessons.map((item) => {
                    const done = progress.completedLessonIds.includes(item.id);
                    const selected = item.id === lesson.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          onSelectLesson(item.id);
                          setMobileTocOpen(false);
                        }}
                        aria-current={selected ? "step" : undefined}
                        className={`w-full text-left rounded-lg px-2.5 py-2 transition-colors cursor-pointer flex items-start gap-2.5 border ${
                          selected
                            ? "border-amber-500/70 dark:border-amber-400/60 bg-amber-50/70 dark:bg-amber-950/25 text-slate-950 dark:text-white"
                            : "border-transparent hover:bg-slate-100/80 dark:hover:bg-zinc-900 text-slate-700 dark:text-zinc-300"
                        }`}
                      >
                        {done ? (
                          <CheckCircle2
                            className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                        ) : (
                          <Circle
                            className={`h-4 w-4 shrink-0 mt-0.5 ${
                              selected
                                ? "text-amber-700 dark:text-amber-400"
                                : "text-slate-400 dark:text-zinc-600"
                            }`}
                            aria-hidden="true"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold leading-snug">{item.title}</p>
                          <p className="mt-0.5 font-mono text-[10px] text-slate-500 dark:text-zinc-500">
                            {formatSourcePageRange(item.sourcePages)} · {item.estimatedMinutes} min
                            {item.intelligenceAccelerators?.length ? " · AI Prompt" : ""}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>
      </aside>

      {/* Main Editorial Lesson Canvas */}
      <article className="lg:col-span-8 space-y-8 min-w-0">
        {/* Lesson Header */}
        <header className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-6 sm:p-8 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="font-mono text-xs font-bold uppercase tracking-[0.12em] text-amber-800 dark:text-amber-400">
              {lesson.code} · Lesson {activeIndex + 1} of {flatLessons.length} ·{" "}
              {formatSourcePageRange(lesson.sourcePages)} · {lesson.estimatedMinutes} min
            </p>
            <button
              type="button"
              onClick={() => onToggleLessonComplete(lesson.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                isLessonComplete
                  ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                  : "border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-800 dark:text-zinc-200 hover:border-emerald-500"
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              {isLessonComplete ? "Completed" : "Mark Lesson Complete"}
            </button>
          </div>

          <div className="space-y-2">
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-950 dark:text-white leading-tight">
              {lesson.title}
            </h2>
            {lesson.subtitle && (
              <p className="text-sm sm:text-base font-medium text-slate-600 dark:text-zinc-400 leading-relaxed">
                {lesson.subtitle}
              </p>
            )}
          </div>

          <p className="text-sm sm:text-[15px] leading-relaxed text-slate-700 dark:text-zinc-300">
            {lesson.introduction}
          </p>

          {/* Learning Objectives */}
          <div className="pt-4 border-t border-slate-200 dark:border-zinc-800 space-y-2.5">
            <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500 dark:text-zinc-400">
              Learning Objectives
            </h3>
            <ul className="space-y-2">
              {lesson.learningObjectives.map((obj, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2.5 text-sm leading-relaxed text-slate-800 dark:text-zinc-200"
                >
                  <Check
                    className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>{obj}</span>
                </li>
              ))}
            </ul>
          </div>
        </header>

        {/* Core Lesson Sections */}
        <section className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-6 sm:p-8 space-y-6">
          <div className="space-y-1">
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-amber-800 dark:text-amber-400">
              Core Lesson
            </p>
            <h3 className="text-xl font-extrabold tracking-tight text-slate-950 dark:text-white">
              Concepts &amp; Execution Strategy
            </h3>
          </div>

          <div className="space-y-6">
            {lesson.coreSections.map((sec, idx) => (
              <div key={idx} className="space-y-3">
                <h4 className="text-base font-bold text-slate-950 dark:text-white">
                  {sec.heading}
                </h4>
                {sec.paragraphs.map((para, pIdx) => (
                  <p
                    key={pIdx}
                    className="text-sm leading-relaxed text-slate-700 dark:text-zinc-300"
                  >
                    {para}
                  </p>
                ))}
                {sec.bullets && sec.bullets.length > 0 && (
                  <ul className="space-y-2 pt-1">
                    {sec.bullets.map((bullet, bIdx) => (
                      <li
                        key={bIdx}
                        className="flex items-start gap-2.5 text-sm leading-relaxed text-slate-700 dark:text-zinc-300"
                      >
                        <span className="font-mono text-amber-700 dark:text-amber-400 font-bold">
                          —
                        </span>
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {sec.callout && (
                  <div className="rounded-xl border border-amber-300/80 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-950/20 px-4 py-3 text-sm font-semibold text-amber-950 dark:text-amber-200">
                    {sec.callout}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Operating Models (Visual Step-Flow Diagrams) */}
        {lesson.operatingModels && lesson.operatingModels.length > 0 && (
          <div className="space-y-4">
            {lesson.operatingModels.map((model) => (
              <OperatingModelDiagram key={model.id} model={model} />
            ))}
          </div>
        )}

        {/* Key Principles & Practical Examples */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-6 space-y-3">
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-amber-800 dark:text-amber-400">
              Key Principles
            </p>
            <ul className="space-y-2.5">
              {lesson.keyPrinciples.map((principle, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2.5 text-xs sm:text-sm leading-relaxed text-slate-700 dark:text-zinc-300"
                >
                  <span className="font-mono text-xs font-bold text-amber-700 dark:text-amber-400 mt-0.5">
                    0{idx + 1}
                  </span>
                  <span>{principle}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-6 space-y-3">
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-indigo-700 dark:text-indigo-400">
              Key Takeaways
            </p>
            <ul className="space-y-2.5">
              {lesson.keyTakeaways.map((takeaway, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2.5 text-xs sm:text-sm leading-relaxed text-slate-700 dark:text-zinc-300"
                >
                  <Check
                    className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>{takeaway}</span>
                </li>
              ))}
            </ul>
            {lesson.capabilityUnlocked && (
              <div className="pt-3 border-t border-slate-200 dark:border-zinc-800">
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-amber-800 dark:text-amber-400">
                  Capability Unlocked
                </p>
                <p className="mt-1 text-sm font-extrabold text-slate-950 dark:text-white">
                  {lesson.capabilityUnlocked}
                </p>
              </div>
            )}
          </div>
        </section>

        {/* Practical Examples */}
        {lesson.practicalExamples && lesson.practicalExamples.length > 0 && (
          <section className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-6 sm:p-8 space-y-5">
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-amber-800 dark:text-amber-400">
              Practical Examples
            </p>
            {lesson.practicalExamples.map((ex, idx) => (
              <div key={idx} className="space-y-3">
                <h4 className="text-base font-bold text-slate-950 dark:text-white">{ex.title}</h4>
                <p className="text-sm leading-relaxed text-slate-700 dark:text-zinc-300 whitespace-pre-line">
                  {ex.content}
                </p>
                {ex.comparison && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
                    {ex.comparison.weak && (
                      <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#09090b] p-4 space-y-1">
                        <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-500">
                          Weak
                        </p>
                        <p className="text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                          {ex.comparison.weak}
                        </p>
                      </div>
                    )}
                    {ex.comparison.better && (
                      <div className="rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50/40 dark:bg-amber-950/15 p-4 space-y-1">
                        <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-400">
                          Better
                        </p>
                        <p className="text-xs leading-relaxed text-slate-800 dark:text-zinc-200">
                          {ex.comparison.better}
                        </p>
                      </div>
                    )}
                    {ex.comparison.strong && (
                      <div className="rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/50 dark:bg-emerald-950/20 p-4 space-y-1">
                        <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-400">
                          Strong
                        </p>
                        <p className="text-xs leading-relaxed text-slate-900 dark:text-zinc-100 whitespace-pre-line">
                          {ex.comparison.strong}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </section>
        )}

        {/* Interactive Workbook Exercises */}
        {lesson.workbookExercises && lesson.workbookExercises.length > 0 && (
          <section
            aria-label="Interactive Workbook"
            className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-6 sm:p-8 space-y-6"
          >
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 dark:border-zinc-800 pb-4">
              <div className="space-y-1">
                <p className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-amber-800 dark:text-amber-400">
                  Interactive Workbook
                </p>
                <h3 className="text-xl font-extrabold tracking-tight text-slate-950 dark:text-white">
                  Build Your Assets &amp; Save Answers
                </h3>
                <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
                  Your workbook entries stay strictly private to your account and never automatically overwrite your Creator Context or Business Profile.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportLessonWorkbook}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-zinc-700 text-slate-800 dark:text-zinc-200 hover:border-amber-500 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Export (.md)
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    if (!isAuthenticated) {
                      onOpenAuth?.("signin");
                      return;
                    }
                    onSaveProgressNow();
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-slate-950 dark:bg-white text-white dark:text-slate-950 cursor-pointer disabled:opacity-50"
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {isAuthenticated ? "Save Workbook" : "Sign In to Save"}
                </button>
              </div>
            </div>

            {!isAuthenticated && (
              <div className="rounded-xl border border-amber-300/70 dark:border-amber-500/30 bg-amber-50/60 dark:bg-amber-950/20 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-amber-950 dark:text-amber-200 flex items-center gap-2">
                  <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  You can try exercises right now. Sign in free to permanently save your workbook answers and progress to your private account.
                </p>
                <button
                  type="button"
                  onClick={() => onOpenAuth?.("signup")}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white cursor-pointer"
                >
                  Sign In / Join Free
                </button>
              </div>
            )}

            <div className="space-y-8">
              {lesson.workbookExercises.map((exercise) => (
                <div key={exercise.id} className="space-y-4">
                  <div className="space-y-1">
                    <h4 className="text-base font-extrabold text-slate-950 dark:text-white">
                      {exercise.title}
                    </h4>
                    {exercise.subtitle && (
                      <p className="text-xs text-slate-600 dark:text-zinc-400">
                        {exercise.subtitle}
                      </p>
                    )}
                    {exercise.instructions && (
                      <p className="text-xs leading-relaxed text-slate-700 dark:text-zinc-300 bg-slate-50 dark:bg-[#09090b] border border-slate-200 dark:border-zinc-800 rounded-lg p-3 mt-2">
                        {exercise.instructions}
                      </p>
                    )}
                    {exercise.ruleNote && (
                      <p className="text-xs font-semibold text-amber-800 dark:text-amber-400">
                        {exercise.ruleNote}
                      </p>
                    )}
                  </div>

                  <div className="space-y-4">
                    {exercise.fields.map((field) => {
                      const val = lessonWorkbook[field.id];
                      const inputId = `${lesson.id}-${field.id}`;

                      if (field.type === "checkbox") {
                        const checked = val === true;
                        return (
                          <label
                            key={field.id}
                            htmlFor={inputId}
                            className="flex items-start gap-3 rounded-xl border border-slate-200 dark:border-zinc-800 bg-[#fafaf9] dark:bg-[#09090b] p-3.5 cursor-pointer hover:border-amber-400/70 transition-colors"
                          >
                            <input
                              id={inputId}
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                onUpdateWorkbookField(lesson.id, field.id, e.target.checked)
                              }
                              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                            />
                            <span className="text-xs sm:text-sm font-medium text-slate-800 dark:text-zinc-200 leading-snug">
                              {field.label}
                            </span>
                          </label>
                        );
                      }

                      if (field.type === "yesno") {
                        const current = typeof val === "string" ? val : "";
                        return (
                          <div
                            key={field.id}
                            className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-[#fafaf9] dark:bg-[#09090b] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <span className="text-xs sm:text-sm font-medium text-slate-800 dark:text-zinc-200">
                              {field.label}
                            </span>
                            <div className="flex items-center gap-2 shrink-0">
                              {(["Yes", "No"] as const).map((option) => (
                                <button
                                  key={option}
                                  type="button"
                                  aria-pressed={current === option}
                                  onClick={() =>
                                    onUpdateWorkbookField(lesson.id, field.id, option)
                                  }
                                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                                    current === option
                                      ? option === "Yes"
                                        ? "bg-emerald-600 border-emerald-600 text-white"
                                        : "bg-amber-600 border-amber-600 text-white"
                                      : "bg-white dark:bg-[#111115] border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-300"
                                  }`}
                                >
                                  {option}
                                </button>
                              ))}
                            </div>
                          </div>
                        );
                      }

                      if (field.type === "textarea") {
                        return (
                          <div key={field.id} className="space-y-1.5">
                            <label
                              htmlFor={inputId}
                              className="block text-xs font-semibold text-slate-800 dark:text-zinc-200"
                            >
                              {field.label}
                            </label>
                            <textarea
                              id={inputId}
                              rows={3}
                              value={typeof val === "string" ? val : ""}
                              onChange={(e) =>
                                onUpdateWorkbookField(lesson.id, field.id, e.target.value)
                              }
                              placeholder={field.placeholder || "Write your answer here..."}
                              className="w-full rounded-xl border border-slate-300 dark:border-zinc-700 bg-[#fafaf9] dark:bg-[#09090b] px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                            />
                          </div>
                        );
                      }

                      return (
                        <div key={field.id} className="space-y-1.5">
                          <label
                            htmlFor={inputId}
                            className="block text-xs font-semibold text-slate-800 dark:text-zinc-200"
                          >
                            {field.label}
                          </label>
                          <input
                            id={inputId}
                            type={field.type === "number" ? "text" : field.type}
                            inputMode={field.type === "number" ? "numeric" : undefined}
                            value={typeof val === "string" ? val : ""}
                            onChange={(e) =>
                              onUpdateWorkbookField(lesson.id, field.id, e.target.value)
                            }
                            placeholder={field.placeholder || ""}
                            className="w-full rounded-xl border border-slate-300 dark:border-zinc-700 bg-[#fafaf9] dark:bg-[#09090b] px-3.5 py-2.5 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {saveStatusMessage && (
              <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                {saveStatusMessage}
              </p>
            )}
          </section>
        )}

        {/* AI Intelligence Accelerators (First Sale™ Prompts) */}
        {lesson.intelligenceAccelerators && lesson.intelligenceAccelerators.length > 0 && (
          <section
            aria-label="Intelligence Accelerators"
            className="rounded-2xl border border-indigo-200 dark:border-indigo-500/30 bg-white dark:bg-[#111115] p-6 sm:p-8 space-y-6"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                <p className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-indigo-700 dark:text-indigo-400">
                  Human Intelligence Accelerator
                </p>
              </div>
              <h3 className="text-xl font-extrabold tracking-tight text-slate-950 dark:text-white">
                Run Official Prompt With Your Creator Context &amp; Workbook
              </h3>
              <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
                Uses your saved Creator Context and workbook answers inside the existing ContentPaysUs AI engine. Review, edit, and save outputs directly to your Academy notes—never overwriting your profile automatically.
              </p>
            </div>

            {lesson.intelligenceAccelerators.map((prompt) => {
              const isRunning = runningPromptId === prompt.id;
              const draftText = draftOutputs[prompt.id] ?? "";
              const errMsg = acceleratorError[prompt.id];
              const savedForPrompt = lessonSavedOutputs.filter((o) => o.promptId === prompt.id);

              return (
                <div
                  key={prompt.id}
                  className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-[#fafaf9] dark:bg-[#09090b] p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-400">
                        Role: {prompt.roleTitle} · {formatSourcePageRange(prompt.sourcePages)}
                      </p>
                      <h4 className="mt-1 text-base font-bold text-slate-950 dark:text-white">
                        {prompt.title}
                      </h4>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyPrompt(prompt)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-zinc-700 bg-white dark:bg-[#111115] text-slate-700 dark:text-zinc-300 hover:text-slate-950 dark:hover:text-white cursor-pointer"
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      {copiedPromptId === prompt.id ? "Prompt Copied" : "Copy Prompt"}
                    </button>
                  </div>

                  <blockquote className="rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-4 text-xs sm:text-sm leading-relaxed text-slate-800 dark:text-zinc-200">
                    {prompt.promptText}
                  </blockquote>

                  <p className="text-xs text-slate-600 dark:text-zinc-400">
                    <span className="font-semibold text-slate-800 dark:text-zinc-200">
                      Expected output:
                    </span>{" "}
                    {prompt.expectedOutputSummary}
                  </p>

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={isRunning}
                      onClick={() => handleRunAccelerator(prompt)}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400 text-white transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {isRunning ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Sparkles className="h-4 w-4" aria-hidden="true" />
                      )}
                      {isAuthenticated
                        ? isRunning
                          ? "Running Accelerator..."
                          : "Run With My Context & Workbook"
                        : "Sign In Free to Run Accelerator"}
                    </button>
                  </div>

                  {errMsg && (
                    <p role="alert" className="text-xs font-semibold text-rose-700 dark:text-rose-400">
                      {errMsg}
                    </p>
                  )}

                  {draftText && (
                    <div className="pt-3 border-t border-slate-200 dark:border-zinc-800 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
                          Generated Draft — Review &amp; Edit Before Saving
                        </p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              exportStructuredAsset(
                                "md",
                                `${course.slug}-${prompt.id}`,
                                [
                                  { label: "Prompt", value: prompt.promptText },
                                  { label: "Generated Output", value: draftText },
                                ],
                                { appId: "academy", provenance: "ai_hypothesis" }
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-300 cursor-pointer"
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            Export
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveDraftOutput(prompt)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                          >
                            <Save className="h-3.5 w-3.5" aria-hidden="true" />
                            Save to Academy Notes
                          </button>
                        </div>
                      </div>
                      <textarea
                        rows={10}
                        value={draftText}
                        onChange={(e) =>
                          setDraftOutputs((prev) => ({ ...prev, [prompt.id]: e.target.value }))
                        }
                        className="w-full rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-[#111115] p-4 text-xs sm:text-sm leading-relaxed text-slate-900 dark:text-zinc-100"
                      />
                    </div>
                  )}

                  {savedForPrompt.length > 0 && (
                    <div className="pt-3 border-t border-slate-200 dark:border-zinc-800 space-y-3">
                      <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                        Saved Outputs ({savedForPrompt.length})
                      </p>
                      {savedForPrompt.map((saved) => (
                        <div
                          key={saved.id}
                          className="rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-3.5 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400">
                              Saved {new Date(saved.updatedAt).toLocaleDateString()}
                            </span>
                            <button
                              type="button"
                              onClick={() => onDeleteSavedAcceleratorOutput(lesson.id, saved.id)}
                              aria-label="Delete saved output"
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                              Remove
                            </button>
                          </div>
                          <textarea
                            rows={6}
                            value={saved.content}
                            onChange={(e) =>
                              onUpdateSavedAcceleratorOutput(lesson.id, saved.id, e.target.value)
                            }
                            className="w-full rounded-lg border border-slate-200 dark:border-zinc-800 bg-[#fafaf9] dark:bg-[#09090b] p-3 text-xs leading-relaxed text-slate-800 dark:text-zinc-200"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        )}

        {/* Action Steps Checklist */}
        <section className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-6 sm:p-8 space-y-4">
          <div className="flex items-center gap-2">
            <ListChecks className="h-4 w-4 text-amber-700 dark:text-amber-400" aria-hidden="true" />
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-amber-800 dark:text-amber-400">
              Action Plan
            </p>
          </div>
          <h3 className="text-lg font-extrabold text-slate-950 dark:text-white">
            Immediate Execution Steps
          </h3>
          <div className="space-y-2">
            {lesson.actionSteps.map((step) => {
              const checked = lessonCheckedSteps.includes(step.id);
              return (
                <label
                  key={step.id}
                  className="flex items-start gap-3 rounded-xl border border-slate-200 dark:border-zinc-800 bg-[#fafaf9] dark:bg-[#09090b] p-3.5 cursor-pointer hover:border-amber-400/70 transition-colors"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onToggleActionStep(lesson.id, step.id)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                  />
                  <span
                    className={`text-sm leading-relaxed ${
                      checked
                        ? "line-through text-slate-500 dark:text-zinc-500"
                        : "text-slate-800 dark:text-zinc-200"
                    }`}
                  >
                    {step.text}
                  </span>
                </label>
              );
            })}
          </div>
        </section>

        {/* Application Integration Actions */}
        {lesson.appActions && lesson.appActions.length > 0 && (
          <section className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-6 space-y-4">
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-indigo-700 dark:text-indigo-400">
              Apply Inside ThreadsWorks &amp; ContentPaysUs
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {lesson.appActions.map((action, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onTriggerAppAction(action)}
                  className="text-left rounded-xl border border-slate-200 dark:border-zinc-800 bg-[#fafaf9] dark:bg-[#09090b] hover:border-indigo-500 dark:hover:border-indigo-400 p-4 flex items-center justify-between gap-3 transition-colors cursor-pointer"
                >
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-slate-950 dark:text-white">
                      {action.label}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
                      {action.description}
                    </p>
                  </div>
                  <ArrowRight className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Lesson Footer Navigation & Disclaimer */}
        <footer className="space-y-6">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2">
            {prevEntry ? (
              <button
                type="button"
                onClick={() => onSelectLesson(prevEntry.lesson.id)}
                className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-xs font-semibold border border-slate-300 dark:border-zinc-700 bg-white dark:bg-[#111115] text-slate-800 dark:text-zinc-200 hover:border-slate-400 cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Previous: {prevEntry.lesson.code}
              </button>
            ) : (
              <div />
            )}

            <div className="flex flex-wrap items-center justify-end gap-3">
              {!isLessonComplete && (
                <button
                  type="button"
                  onClick={() => {
                    onToggleLessonComplete(lesson.id);
                    if (nextEntry) {
                      onSelectLesson(nextEntry.lesson.id);
                    }
                  }}
                  className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  {nextEntry ? "Complete & Continue" : "Complete Final Lesson"}
                </button>
              )}

              {nextEntry && (
                <button
                  type="button"
                  onClick={() => onSelectLesson(nextEntry.lesson.id)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400 text-white cursor-pointer"
                >
                  Next: {nextEntry.lesson.code}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/80 dark:bg-[#0d0d11] p-4 space-y-1.5 text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
            <p className="font-semibold text-slate-800 dark:text-zinc-200">
              Source Attribution &amp; Educational Notice
            </p>
            <p>
              Adapted faithfully from {course.sourcePdfTitle} by {course.author}
              {course.publisher ? ` (${course.publisher})` : ""}.{" "}
              {course.copyrightNotice ? `${course.copyrightNotice}. ` : ""}
              {course.educationalDisclaimer}
            </p>
          </div>
        </footer>
      </article>
    </div>
  );
}
