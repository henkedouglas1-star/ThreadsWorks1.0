export type PortablePost = { title: string; parts: string[] };
export function parseCSV(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], field = "", quoted = false;
  const input = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (quoted) {
      if (c === '"' && input[i+1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && !field) quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && input[i+1] === "\n") i++;
      row.push(field); if (row.some(v => v.trim())) rows.push(row); row = []; field = "";
    } else field += c;
  }
  if (quoted) throw new Error("Unclosed CSV quote.");
  row.push(field); if (row.some(v => v.trim())) rows.push(row);
  return rows;
}
export function parseContent(input: string, format: "csv" | "json" | "paste"): PortablePost[] {
  if (input.length > 1000000) throw new Error("File is too large (1 MB text limit).");
  let raw: unknown[];
  if (format === "json") {
    const parsed = JSON.parse(input.replace(/^\uFEFF/, ""));
    raw = Array.isArray(parsed) ? parsed : parsed?.posts;
    if (!Array.isArray(raw)) throw new Error("JSON must contain a posts array.");
  } else if (format === "csv") {
    const [header, ...rows] = parseCSV(input);
    if (!header) throw new Error("Empty CSV.");
    const keys = header.map(v => v.trim().toLowerCase());
    const content = keys.indexOf("content"), parts = keys.indexOf("parts"), title = keys.indexOf("title");
    if (content < 0 && parts < 0) throw new Error("CSV requires a content or parts column.");
    raw = rows.map(row => ({title: row[title], parts: parts >= 0 && row[parts] ? JSON.parse(row[parts]) : [row[content]]}));
  } else {
    raw = input.split(/^\s*(?:---+|###\s+\d+\..*)\s*$/m).filter(v => v.trim()).map(v => ({parts:[v.trim()]}));
  }
  if (!raw.length || raw.length > 100) throw new Error("Import between 1 and 100 posts.");
  return raw.map((item, i) => {
    if (!item || typeof item !== "object") throw new Error("Invalid post " + (i+1));
    const p = item as {title?: unknown; parts?: unknown; content?: unknown};
    const parts = p.parts ?? [p.content];
    if (!Array.isArray(parts) || parts.length < 1 || parts.length > 10 || parts.some(v => typeof v !== "string" || !v.trim() || Array.from(v.trim()).length > 500)) throw new Error("Post " + (i+1) + " must have 1–10 nonempty parts of at most 500 characters.");
    return { title: typeof p.title === "string" ? p.title.trim().slice(0,200) : "Imported post " + (i+1), parts: parts.map(v => v.trim()) };
  });
}
export const contentKey = (parts: string[]) => JSON.stringify(parts.map(p => p.trim().replace(/\r\n/g,"\n")));
export function exportContent(posts: PortablePost[], format: "csv" | "json"): string {
  if (format === "json") return JSON.stringify({version:1,posts},null,2);
  const quote = (s: string) => '"' + s.replace(/"/g,'""') + '"';
  // JSON string encoding of title and parts is not required for title, but guard spreadsheet formulas.
  return ["title,parts", ...posts.map(p => [quote(/^[\s]*[=+\-@\t\r]/.test(p.title) ? "'" + p.title : p.title),quote(JSON.stringify(p.parts))].join(","))].join("\r\n");
}
