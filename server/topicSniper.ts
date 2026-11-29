export const TOPIC_INTENTS = ["direct_demand", "solution_seeking", "recommendation", "pain_point", "switching"] as const;
export type TopicSearch = { query: string; intent: typeof TOPIC_INTENTS[number]; reason: string };
export function parseTopicSearches(raw: string): TopicSearch[] {
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error("Invalid searches");
  const seen = new Set<string>();
  const results: TopicSearch[] = [];
  for (const entry of parsed) {
    if (!entry || typeof entry.query !== "string" || typeof entry.reason !== "string" || !TOPIC_INTENTS.some(i => i === entry.intent)) continue;
    const query = entry.query.trim().replace(/\s+/g, " ");
    const reason = entry.reason.trim();
    if (!query || query.length > 100 || !reason || reason.length > 240 || seen.has(query.toLowerCase()) || /https?:\/\//i.test(query)) continue;
    seen.add(query.toLowerCase());
    results.push({query, intent: entry.intent, reason});
    if (results.length === 10) break;
  }
  if (results.length !== 10) throw new Error("Expected ten distinct searches");
  return results;
}
