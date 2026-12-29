import { hasKey } from "./model.ts";
import type { ReadTool, ToolResult } from "./toolRegistry.ts";

export function validateTopic(input: string) {
  const topic = input.trim();
  if (
    !topic ||
    topic.length > 160 ||
    hasKey(topic) ||
    /https?:|@|[\r\n]/i.test(topic)
  )
    throw Error(
      "Enter a short, non-sensitive public topic, without credentials, links or contact details.",
    );
  return topic;
}

/** Public encyclopedia search, not open-web search or a verified primary source. */
export function referenceResearch(send: typeof fetch = fetch): ReadTool {
  return {
    id: "reference.wikipedia",
    version: 1,
    access: "read-only",
    description: "Find public Wikipedia reference articles",
    destination: "en.wikipedia.org",
    sourceOrigins: ["https://en.wikipedia.org"],
    validate: validateTopic,
    inputSchema: {
      type: "string",
      minLength: 1,
      maxLength: 160,
      description: "Non-sensitive public reference topic",
    },
    match(question) {
      const m = question
        .trim()
        .match(
          /^(?:search|research|look up|find) (?:wikipedia (?:for )?(.+)|(.+) on wikipedia)[?.!]*$/i,
        );
      return m ? (m[1] || m[2]).replace(/[?.!]+$/, "").trim() : null;
    },
    async execute(input, signal) {
      const topic = validateTopic(input);
      const url = new URL("https://en.wikipedia.org/w/api.php");
      url.search = new URLSearchParams({
        action: "query",
        list: "search",
        srsearch: topic,
        srlimit: "5",
        srnamespace: "0",
        srprop: "snippet",
        format: "json",
        origin: "*",
      }).toString();
      const response = await send(url.toString(), {
        credentials: "omit",
        redirect: "error",
        cache: "no-store",
        signal,
      });
      if (!response.ok)
        throw Error(
          response.status === 429 || response.status === 403
            ? "Public reference search is temporarily limited. Try later."
            : "Reference search unavailable.",
        );
      const data = await response.json();
      if (data?.error || !Array.isArray(data?.query?.search))
        throw Error("Invalid public reference search result.");
      const search: unknown[] = data.query.search;
      const articles = search
        .slice(0, 5)
        .filter((p: unknown): p is { pageid: number; title: string; snippet?: string } => {
          if (!p || typeof p !== "object") return false;
          const a = p as { pageid: number; title: string; snippet?: string };
          return (
            Number.isSafeInteger(a.pageid) &&
            a.pageid > 0 &&
            typeof a.title === "string" &&
            a.title.trim().length > 0
          );
        });
      const result: ToolResult = {
        title: "Public reference search",
        checkedAt: Date.now(),
        fields: [
          { label: "Topic", value: topic },
          {
            label: "Scope",
            value: articles.length
              ? "Wikipedia article matches; verify claims with primary sources."
              : "No matching Wikipedia articles were returned.",
          },
          ...articles.map(article => ({
            label: article.title.slice(0, 100),
            value: typeof article.snippet === "string"
              ? article.snippet.replace(/<[^>]*>/g, "").replace(/&(?:amp|lt|gt|quot|nbsp|#39);/g, entity =>
                  ({ "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&nbsp;": " ", "&#39;": "'" })[entity] ?? entity
                ).replace(/\s+/g, " ").trim().slice(0, 500) || "Open the article for details."
              : "Open the article for details.",
          })),
        ],
        sources: articles.length
          ? articles.map((a) => ({
              label: a.title.slice(0, 100),
              url: "https://en.wikipedia.org/?curid=" + a.pageid,
            }))
          : [
              {
                label: "Wikipedia search source",
                url:
                  "https://en.wikipedia.org/w/index.php?" +
                  new URLSearchParams({ search: topic }),
              },
            ],
      };
      return result;
    },
  };
}
