/**
 * Deterministic Local Utilities for ThreadsWorks Free Public Tools
 *
 * Zero AI API cost for character counting, formatting, thread splitting,
 * content calendar planning, and guest draft preservation across sign-up.
 */

export const THREADS_MAX_CHARS = 500;
export const GUEST_PRESERVED_DRAFTS_KEY = "tw_guest_preserved_drafts_v1";

export interface CharacterAnalysis {
  charCount: number;
  remaining: number;
  isOverLimit: boolean;
  wordCount: number;
  lineCount: number;
  estimatedParts: number;
}

export function analyzeThreadsCharacters(text: string): CharacterAnalysis {
  const raw = String(text || "");
  const charCount = raw.length;
  const remaining = THREADS_MAX_CHARS - charCount;
  const trimmed = raw.trim();
  const wordCount = trimmed ? trimmed.split(/\s+/).length : 0;
  const lineCount = trimmed ? raw.split(/\r?\n/).length : 0;
  const estimatedParts = charCount === 0 ? 1 : Math.ceil(charCount / 460);

  return {
    charCount,
    remaining,
    isOverLimit: charCount > THREADS_MAX_CHARS,
    wordCount,
    lineCount,
    estimatedParts
  };
}

/**
 * Formats dense text into clean, mobile-friendly Meta Threads line breaks
 * without altering the author's words or meaning.
 */
export function formatThreadsPost(text: string): string {
  const cleaned = String(text || "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .trim();
  if (!cleaned) return "";

  // If user already wrote multi-paragraph text, normalize spacing cleanly
  if (cleaned.includes("\n\n")) {
    return cleaned
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean)
      .join("\n\n");
  }

  // Split single dense paragraph into readable 1–2 sentence blocks
  const sentences = cleaned
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (sentences.length <= 2) {
    return sentences.join("\n\n");
  }

  const blocks: string[] = [];
  blocks.push(sentences[0]); // Strong standalone opening line
  for (let i = 1; i < sentences.length; i += 2) {
    const pair = sentences.slice(i, i + 2).join(" ");
    blocks.push(pair);
  }
  return blocks.join("\n\n");
}

/**
 * Splits long text into numbered Meta Threads parts strictly within maxChars
 * (reserving space for " (1/N)" numbering so every part stays <= 500 chars).
 */
export function splitIntoThreadsParts(text: string, maxChars = 480): string[] {
  const safeMax = Math.max(120, Math.min(THREADS_MAX_CHARS, maxChars));
  const cleaned = String(text || "").replace(/\r\n/g, "\n").trim();
  if (!cleaned) return [];
  if (cleaned.length <= safeMax) return [cleaned];

  const chunkLimit = safeMax - 12; // Reserve room for " (10/10)" suffix
  const paragraphs = cleaned.split(/\n+/).map((p) => p.trim()).filter(Boolean);
  const rawParts: string[] = [];
  let current = "";

  const pushSentence = (unit: string) => {
    if (unit.length <= chunkLimit) {
      if (!current) {
        current = unit;
      } else if ((current + "\n\n" + unit).length <= chunkLimit) {
        current = `${current}\n\n${unit}`;
      } else {
        rawParts.push(current);
        current = unit;
      }
      return;
    }

    // Hard wrap very long single sentences on word boundaries
    const words = unit.split(/\s+/);
    for (const word of words) {
      if (!current) {
        current = word.slice(0, chunkLimit);
      } else if ((current + " " + word).length <= chunkLimit) {
        current = `${current} ${word}`;
      } else {
        rawParts.push(current);
        current = word.slice(0, chunkLimit);
      }
    }
  };

  for (const para of paragraphs) {
    if (para.length <= chunkLimit) {
      pushSentence(para);
    } else {
      const sentences = para.split(/(?<=[.!?])\s+/).filter(Boolean);
      for (const s of sentences) {
        pushSentence(s);
      }
    }
  }
  if (current) rawParts.push(current);

  if (rawParts.length <= 1) return rawParts;
  const total = rawParts.length;
  return rawParts.map((part, idx) => `${part}\n\n(${idx + 1}/${total})`);
}

export interface PlannedCalendarSlot {
  dayLabel: string;
  weekNumber: number;
  pillar: string;
  format: string;
  goal: "Attention" | "Trust" | "Sales";
  promptIdea: string;
}

const PLANNER_ROTATION: Array<{
  pillar: string;
  format: string;
  goal: "Attention" | "Trust" | "Sales";
  template: (niche: string, audience: string) => string;
}> = [
  {
    pillar: "Clarity & Insight",
    format: "Practical Tip",
    goal: "Trust",
    template: (niche, audience) =>
      `Share one specific ${niche} step that saves ${audience} time this week, and ask which step they find trickiest.`
  },
  {
    pillar: "Perspective",
    format: "Myth vs. Reality",
    goal: "Attention",
    template: (niche, audience) =>
      `Challenge a common ${niche} myth that keeps ${audience} stuck, then explain the simpler reality in 3 short lines.`
  },
  {
    pillar: "Conversation",
    format: "Either / Or Question",
    goal: "Attention",
    template: (niche, audience) =>
      `Ask ${audience} a concrete two-choice question about their biggest ${niche} bottleneck right now.`
  },
  {
    pillar: "Proof & Lesson",
    format: "Mistake & Fix",
    goal: "Trust",
    template: (niche) =>
      `Describe one real ${niche} mistake, what caused it, and the exact decision rule you use now.`
  },
  {
    pillar: "Framework",
    format: "3-Step Mini-Framework",
    goal: "Trust",
    template: (niche, audience) =>
      `Break one repeatable ${niche} workflow for ${audience} into 3 numbered steps they can try today.`
  },
  {
    pillar: "Story & Connection",
    format: "Behind-the-Scenes Decision",
    goal: "Attention",
    template: (niche) =>
      `Share a real decision you made recently in ${niche} and ask how others would have handled it.`
  },
  {
    pillar: "Solution & Offer",
    format: "Helpful Invitation",
    goal: "Sales",
    template: (niche, audience) =>
      `Teach one key principle in ${niche}, explain who it helps most among ${audience}, and invite interested readers to reply or try your resource.`
  }
];

export function buildThreadsContentPlan(input: {
  niche: string;
  audience?: string;
  postsPerWeek?: number;
  weeks?: number;
}): PlannedCalendarSlot[] {
  const niche = String(input.niche || "your niche").trim() || "your niche";
  const audience = String(input.audience || "your audience").trim() || "your audience";
  const postsPerWeek = Math.max(3, Math.min(7, Math.round(input.postsPerWeek || 5)));
  const weeks = Math.max(1, Math.min(4, Math.round(input.weeks || 1)));
  const dayNames = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

  const slots: PlannedCalendarSlot[] = [];
  let rotationIndex = 0;

  for (let w = 1; w <= weeks; w++) {
    for (let d = 0; d < postsPerWeek; d++) {
      const rule = PLANNER_ROTATION[rotationIndex % PLANNER_ROTATION.length];
      slots.push({
        dayLabel: `Week ${w} · ${dayNames[d]}`,
        weekNumber: w,
        pillar: rule.pillar,
        format: rule.format,
        goal: rule.goal,
        promptIdea: rule.template(niche, audience)
      });
      rotationIndex++;
    }
  }

  return slots;
}

export interface GuestPreservedDraft {
  id: string;
  mode: string;
  topic: string;
  content: string;
  savedAt: string;
}

export function saveGuestPreservedDrafts(drafts: GuestPreservedDraft[]): void {
  if (typeof window === "undefined") return;
  try {
    const existing = loadGuestPreservedDrafts();
    const merged = [...drafts, ...existing].slice(0, 20);
    localStorage.setItem(GUEST_PRESERVED_DRAFTS_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage quota errors in private browsing
  }
}

export function loadGuestPreservedDrafts(): GuestPreservedDraft[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(GUEST_PRESERVED_DRAFTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function clearGuestPreservedDrafts(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(GUEST_PRESERVED_DRAFTS_KEY);
  } catch {
    // Ignore
  }
}
