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
      const q = question.trim()
        .replace(/^(?:(?:can|could|would) you\s+)?(?:please\s+)?/i, "")
        .replace(/\s+please[?.!]*$/i, "")
        .replace(/[?!]+$/, "").trim();
      const direct = /^https:\/\/github\.com\/[\w-]+\/[\w.-]+\/?$/i.test(q);
      const command = /^(?:check|inspect|research|look up|look at|tell me about|show me|summari[sz]e|read|review|open|find)\s+(?:(?:the|my|this|a)\s+)?(?:public\s+)?(?:github\s+)?(?:repository|repo)\b/i.test(q)
        || /^(?:github\s+(?:repository|repo)\b)/i.test(q)
        || /^(?:check|inspect|research|look up|look at|tell me about|show me|summari[sz]e|read|review|open|find)\s+(?:this\s+)?https:\/\/github\.com\//i.test(q);
      if (!direct && !command) return null;
      const match = q.match(/(?:^|\s)((?:https:\/\/github\.com\/)?[\w-]+\/[\w.-]+)\/?\.?$/i);
      // Explicit requests missing an owner/repo still receive a local prompt,
      // never a speculative cloud answer about a repository we didn't read.
      if (!match) throw Error("Please include the public GitHub owner/repository or repository URL, for example aalphablackk/thealpha-ai.");
      return repoPath(match[1].replace(/\.$/, ""));
    },
    async execute(input, signal) {
      const path = repoPath(input);
      let response: Response;
      try {
        response = await send("https://api.github.com/repos/" + path, {
          headers: { Accept: "application/vnd.github+json" },
          credentials: "omit",
          redirect: "error",
          signal,
          cache: "no-store",
        });
      } catch (error) {
        if (signal.aborted) throw error;
        throw Error("The browser could not reach GitHub's public API. Check your internet connection or open https://github.com/" + path + " directly.");
      }
      if (!response.ok)
        throw Error(
          response.status === 404
            ? "Repository not found or not public. Private repositories aren't supported yet."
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
