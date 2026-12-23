import { repoPath } from "./github.ts";
import type { ReadTool, ToolResult } from "./toolRegistry.ts";

export function githubResearch(send: typeof fetch = fetch): ReadTool {
  return {
    id: "github.public-repo",
    version: 1,
    access: "read-only",
    description: "Read public GitHub repository metadata",
    destination: "api.github.com",
    sourceOrigins: ["https://github.com"],
    validate: repoPath,
    inputSchema: {
      type: "string",
      minLength: 1,
      maxLength: 200,
      description: "Public GitHub owner/repository",
    },
    match(question) {
      const q = question
        .trim()
        .replace(/^(?:can you |could you |would you )?(?:please )?/i, "");
      const match = q.match(
        /^(?:(?:check|inspect|research|look up|look at|tell me about|show me|summari[sz]e) (?:(?:the|my) )?(?:public )?(?:github )?(?:repository |repo )?)?((?:https:\/\/github\.com\/)?[\w-]+\/[\w.-]+)\/?[?!]*$/i,
      );
      // An explicit GitHub URL or repository command, not arbitrary code/path text.
      if (
        !match ||
        (!q.includes("github.com/") &&
          !/\b(?:github|repo|repository)\b/i.test(q))
      )
        return null;
      try {
        return repoPath(match[1]);
      } catch {
        return null;
      }
    },
    async execute(input, signal) {
      const path = repoPath(input);
      const response = await send("https://api.github.com/repos/" + path, {
        headers: { Accept: "application/vnd.github+json" },
        credentials: "omit",
        redirect: "error",
        signal,
        cache: "no-store",
      });
      if (!response.ok)
        throw Error(
          response.status === 404
            ? "Public repository not found."
            : response.status === 403 || response.status === 429
              ? "GitHub's public request limit was reached. Try later."
              : "GitHub repository lookup unavailable.",
        );
      const data = await response.json();
      if (
        !data ||
        data.private !== false ||
        typeof data.full_name !== "string" ||
        data.full_name.toLowerCase() !== path.toLowerCase() ||
        typeof data.default_branch !== "string" ||
        !Number.isSafeInteger(data.open_issues_count) ||
        data.open_issues_count < 0 ||
        !Number.isSafeInteger(data.stargazers_count) ||
        data.stargazers_count < 0
      )
        throw Error("GitHub returned unexpected repository metadata.");
      const result: ToolResult = {
        title: data.full_name,
        fields: [
          {
            label: "Description",
            value:
              typeof data.description === "string"
                ? data.description.slice(0, 500)
                : "Not provided",
          },
          {
            label: "Language",
            value:
              typeof data.language === "string"
                ? data.language.slice(0, 80)
                : "Not specified",
          },
          { label: "Default branch", value: data.default_branch.slice(0, 100) },
          {
            label: "Open issues including pull requests",
            value: String(data.open_issues_count),
          },
          { label: "Stars", value: String(data.stargazers_count) },
        ],
        sources: [
          { label: "Public repository", url: "https://github.com/" + path },
        ],
        checkedAt: Date.now(),
      };
      return result;
    },
  };
}
