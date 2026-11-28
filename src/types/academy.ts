export type AcademyDifficulty = "Beginner" | "Intermediate" | "Advanced";

export interface AcademyOperatingModelStep {
  label: string;
  detail?: string;
  meta?: string;
}

export interface AcademyOperatingModel {
  id: string;
  title: string;
  subtitle?: string;
  layout?: "flow" | "ladder" | "weekly";
  steps: AcademyOperatingModelStep[];
}

export interface AcademyCoreSection {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
  callout?: string;
}

export interface AcademyPracticalExample {
  title: string;
  content: string;
  comparison?: {
    weak?: string;
    better?: string;
    strong?: string;
  };
}

export type AcademyWorkbookFieldType =
  | "text"
  | "textarea"
  | "checkbox"
  | "yesno"
  | "number"
  | "date";

export interface AcademyWorkbookField {
  id: string;
  label: string;
  type: AcademyWorkbookFieldType;
  placeholder?: string;
  helperText?: string;
}

export interface AcademyWorkbookExercise {
  id: string;
  title: string;
  subtitle?: string;
  instructions?: string;
  ruleNote?: string;
  fields: AcademyWorkbookField[];
}

export interface AcademyIntelligenceAccelerator {
  id: string;
  number: number;
  title: string;
  roleTitle: string;
  promptText: string;
  expectedOutputSummary: string;
  sourcePages: number[];
}

export interface AcademyAppAction {
  label: string;
  description: string;
  targetType: "workspace-tab" | "app" | "route";
  target: string;
}

export interface AcademyActionStep {
  id: string;
  text: string;
}

export interface AcademyLesson {
  id: string;
  code: string;
  title: string;
  subtitle?: string;
  sourcePages: number[];
  estimatedMinutes: number;
  introduction: string;
  learningObjectives: string[];
  coreSections: AcademyCoreSection[];
  keyPrinciples: string[];
  practicalExamples?: AcademyPracticalExample[];
  operatingModels?: AcademyOperatingModel[];
  workbookExercises?: AcademyWorkbookExercise[];
  intelligenceAccelerators?: AcademyIntelligenceAccelerator[];
  actionSteps: AcademyActionStep[];
  keyTakeaways: string[];
  capabilityUnlocked?: string;
  appActions?: AcademyAppAction[];
}

export interface AcademyModule {
  id: string;
  number: number;
  code: string;
  title: string;
  subtitle?: string;
  phaseName?: string;
  sourcePages: number[];
  lessons: AcademyLesson[];
}

export interface AcademyCourse {
  id: string;
  slug: string;
  publicPath: string;
  title: string;
  subtitle: string;
  description: string;
  difficulty: AcademyDifficulty;
  courseVersion: string;
  author: string;
  publisher?: string;
  copyrightNotice?: string;
  educationalDisclaimer: string;
  sourcePdfTitle: string;
  sourcePdfUrl: string;
  totalSourcePages: number;
  estimatedHours: string;
  learningObjectives: string[];
  externalResources?: Array<{ label: string; url: string }>;
  seoTitle: string;
  seoDescription: string;
  modules: AcademyModule[];
}

export interface AcademyCourseEnrollment {
  enrolledAt: string;
  courseVersion: string;
  lastVisitedLessonId: string | null;
  completedAt: string | null;
  certificateId: string | null;
  learnerName?: string;
}

export interface AcademySavedAcceleratorOutput {
  id: string;
  courseId: string;
  lessonId: string;
  promptId: string;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface AcademyProgressState {
  enrolledCourses: Record<string, AcademyCourseEnrollment>;
  completedLessonIds: string[];
  workbookAnswers: Record<string, Record<string, string | boolean>>;
  checkedActionSteps: Record<string, string[]>;
  savedAcceleratorOutputs: Record<string, AcademySavedAcceleratorOutput[]>;
  assignmentNotes: Record<string, string>;
  updatedAt: string | null;
}

export interface AcademyPageCoverageReport {
  courseId: string;
  totalSourcePages: number;
  coveredPages: number[];
  missingPages: number[];
  outOfRangePages: number[];
  isComplete: boolean;
}
