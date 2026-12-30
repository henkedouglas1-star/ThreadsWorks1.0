import type { SeoArticle } from "../src/types/articleStudio";

const topics = {
  writing: "best-ai-tool-for-threads",
  scheduler: "what-is-the-best-threads-scheduler",
  setup: "how-to-schedule-threads-posts-automatically",
  calendar: "best-content-calendar-for-threads",
  cost: "affordable-buffer-alternatives",
  week: "how-can-i-generate-a-week-of-social-media-content",
  habit: "ai-tools-help-creators-post-consistently",
  software: "best-social-media-scheduling-software",
  platforms: "best-ai-content-creation-platforms",
  examples: "what-to-post-on-threads-7-examples"
};

type Topic = keyof typeof topics;
const nextReads: Record<Topic, Topic[]> = {
  writing: ["week", "scheduler", "platforms"],
  scheduler: ["setup", "calendar", "cost"],
  setup: ["calendar", "scheduler", "habit"],
  calendar: ["week", "setup", "software"],
  cost: ["scheduler", "software", "setup"],
  week: ["examples", "calendar", "habit"],
  habit: ["week", "writing", "calendar"],
  software: ["cost", "scheduler", "platforms"],
  platforms: ["writing", "software", "habit"],
  examples: ["week", "writing", "calendar"]
};

type Candidate = Pick<SeoArticle, "id" | "slug" | "category" | "status" | "publishedAt" | "relatedArticleIds">;

export function selectRelatedArticles<T extends Candidate>(article: T, all: T[]): T[] {
  const others = all.filter(a => a.status === "published" && a.id !== article.id && a.slug !== article.slug);
  const chosen: T[] = [];
  function add(item?: T) {
    if (item && chosen.length < 3 && !chosen.some(a => a.id === item.id || a.slug === item.slug)) {
      chosen.push(item);
    }
  }
  // Respect an editor's explicit selection, including short lists.
  if (article.relatedArticleIds?.length) {
    for (const id of article.relatedArticleIds) add(others.find(a => a.id === id));
    return chosen;
  }
  const topic = (Object.keys(topics) as Topic[]).find(key => topics[key] === article.slug);
  if (topic) {
    for (const key of nextReads[topic]) add(others.find(a => a.slug === topics[key]));
  }
  others.filter(a => a.category === article.category)
    .sort((a, b) => (b.publishedAt || "").localeCompare(a.publishedAt || "") || a.slug.localeCompare(b.slug))
    .forEach(add);
  return chosen;
}
