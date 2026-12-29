import { validateTopic } from "./referenceResearch.ts";
import type { ReadTool } from "./toolRegistry.ts";

type Work = {
  DOI?: unknown;
  title?: unknown;
  author?: unknown;
  "container-title"?: unknown;
  published?: unknown;
  type?: unknown;
};

function firstText(list: unknown, limit: number) {
  if (!Array.isArray(list) || typeof list[0] !== "string") return "";
  return list[0].replace(/\s+/g, " ").trim().slice(0, limit);
}
function authorsOf(value: unknown) {
  if (!Array.isArray(value)) return "";
  return value.slice(0, 3).map((author: unknown) => {
    if (!author || typeof author !== "object") return "";
    const { given, family } = author as Record<string, unknown>;
    return [given, family].filter((n): n is string => typeof n === "string")
      .join(" ").replace(/\s+/g, " ").trim().slice(0, 80);
  }).filter(Boolean).join(", ") + (value.length > 3 ? " et al." : "");
}
function publicationYear(value: unknown): number | undefined {
  if (!value || typeof value !== "object") return undefined;
  const parts = (value as Record<string, unknown>)["date-parts"];
  if (!Array.isArray(parts) || !Array.isArray(parts[0])) return undefined;
  const year = parts[0][0];
  return Number.isSafeInteger(year) && year > 0 && year < 10000 ? year : undefined;
}

/** Crossref bibliographic metadata, not full-text or verified research conclusions. */
export function paperResearch(send: typeof fetch = fetch): ReadTool {
  return {
    id: "reference.crossref",
    version: 1,
    access: "read-only",
    description: "Find public scholarly-work metadata in Crossref",
    destination: "api.crossref.org",
    sourceOrigins: ["https://doi.org", "https://api.crossref.org"],
    validate: validateTopic,
    inputSchema: {
      type: "string",
      minLength: 1,
      maxLength: 160,
      description: "Non-sensitive public research topic",
    },
    match(question) {
      const q = question.trim().replace(/[?!]+$/, "").trim();
      const m = q.match(
        /^(?:(?:can|could|would) you\s+)?(?:please\s+)?(?:find|search(?: for)?|show me|look up)\s+(?:(?:academic|scholarly|research)\s+)?(?:papers|articles|publications)\s+(?:on|about|for)\s+(.+)$/i,
      ) || q.match(/^(?:search|look up) crossref(?:\s+for)?\s+(.+)$/i);
      return m ? m[1].replace(/\s+please$/i, "").replace(/\.$/, "").trim() : null;
    },
    async execute(input, signal) {
      const topic = validateTopic(input);
      const url = new URL("https://api.crossref.org/works");
      url.search = new URLSearchParams({
        "query.bibliographic": topic,
        rows: "5",
        select: "DOI,title,author,container-title,published,type",
      }).toString();
      let response: Response;
      try {
        response = await send(url.toString(), { credentials: "omit", redirect: "error", cache: "no-store", signal });
      } catch (error) {
        if (signal.aborted) throw error;
        throw Error("The browser couldn't reach Crossref's public API.");
      }
      if (!response.ok)
        throw Error(response.status === 429 || response.status === 403
          ? "Crossref's public request limit was reached. Try later."
          : "Scholarly metadata search unavailable.");
      const data = await response.json();
      if (data?.status !== "ok" || !Array.isArray(data.message?.items))
        throw Error("Invalid scholarly metadata search result.");

      const fields: { label: string; value: string }[] = [];
      const sources: { label: string; url: string }[] = [];
      const seen = new Set<string>();
      for (const record of data.message.items.slice(0, 5) as unknown[]) {
        if (!record || typeof record !== "object") continue;
        const work = record as Work;
        const doi = work.DOI;
        const title = firstText(work.title, 180);
        // DOI path is built from constrained components; not a returned URL.
        if (typeof doi !== "string" || doi.length > 240 ||
          !/^10\.\d{4,9}\/[a-z0-9._;()/:+-]+$/i.test(doi) ||
          doi.split("/").some(part => part === "." || part === "..") ||
          seen.has(doi.toLowerCase()) || !title) continue;
        seen.add(doi.toLowerCase());
        const year = publicationYear(work.published);
        const authors = authorsOf(work.author);
        const venue = firstText(work["container-title"], 140);
        const type = typeof work.type === "string" ? work.type.slice(0, 60) : "";
        fields.push({
          label: "Match " + (fields.length + 1),
          value: [title, authors, year, venue, type].filter(Boolean).join(" · "),
        });
        sources.push({
          label: title.slice(0, 100),
          url: "https://doi.org/" + doi.split("/").map(encodeURIComponent).join("/"),
        });
      }
      return {
        title: "Scholarly metadata search",
        checkedAt: Date.now(),
        fields: [
          { label: "Topic", value: topic },
          { label: "Scope", value: fields.length
            ? "Crossref metadata matches. Verify the full text, relevance, publication status and claims before citing."
            : "No usable DOI records were returned. Try a more specific topic." },
          ...fields,
        ],
        sources: sources.length ? sources : [{ label: "Crossref search response", url: url.toString() }],
      };
    },
  };
}
