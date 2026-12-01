export const freebieCategories = ["Guide", "Workbook", "Template", "Course", "Other"] as const;
export const freebieFormats = ["pdf", "zip", "txt", "md"] as const;
export const maxFreebieBytes = 10 * 1024 * 1024;

export interface MarketplaceProfile {
  id: string;
  name: string;
  website: string;
  socials: string[];
}
export interface Freebie {
  id: string;
  title: string;
  description: string;
  category: string;
  format: string;
  bytes: number;
  creator: MarketplaceProfile;
}
export function webLink(input: unknown): string {
  if (typeof input !== "string" || input.length > 1000) throw new Error("Enter a valid website or social link.");
  const value = input.trim();
  if (!value) return "";
  let url: URL;
  try { url = new URL(value); } catch { throw new Error("Use a full link starting with https://."); }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw new Error("Use a public HTTP or HTTPS link.");
  return url.href;
}
export function matchesFreebie(item: Freebie, search: string, category: string, format: string) {
  const words = search.trim().toLowerCase().split(/\s+/);
  const searchable = [item.title, item.description, item.creator.name].join(" ").toLowerCase();
  return (!category || item.category === category) && (!format || item.format === format) && words.every(word => searchable.includes(word));
}
