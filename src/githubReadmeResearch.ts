import { repoPath } from "./github.ts";
import type { ReadTool } from "./toolRegistry.ts";

const maxReadmeBytes = 128 * 1024;
const maxExcerpt = 900;

/** Read one public README, not arbitrary files or executable instructions. */
export function githubReadmeResearch(send: typeof fetch = fetch): ReadTool {
  return {
    id: "github.public-readme",
    version: 1,
    access: "read-only",
    description: "Read a public GitHub repository README",
    destination: "api.github.com",
    sourceOrigins: ["https://github.com"],
    validate: repoPath,
    inputSchema: {
      type: "string",
      minLength: 1,
      maxLength: 200,
      description: "Public GitHub owner/repository for a README",
    },
    match(question) {
      const q = question.trim().replace(/[?!]+$/, "").trim();
      const command = q.match(
        /^(?:(?:can|could|would) you\s+)?(?:please\s+)?(?:read|show(?: me)?|check|inspect|look at|open)\s+(?:(?:the|my|this)\s+)?(?:public\s+)?(?:github\s+)?readme\b(?:\s+(?:for|of|from))?\s*(.*)$/i,
      );
      if (!command) return null;
      const path = command[1].replace(/\s+please$/i, "").replace(/\.$/, "");
      if (!path)
        throw Error("Include a public owner/repository, for example Read GitHub README aalphablackk/thealpha-ai.");
      return repoPath(path);
    },
    async execute(input, signal) {
      const path = repoPath(input);
      let response: Response;
      try {
        response = await send("https://api.github.com/repos/" + path + "/readme", {
          headers: { Accept: "application/vnd.github+json" },
          credentials: "omit",
          redirect: "error",
          cache: "no-store",
          signal,
        });
      } catch (error) {
        if (signal.aborted) throw error;
        throw Error("The browser couldn't reach GitHub's public README API.");
      }
      if (!response.ok)
        throw Error(response.status === 404
          ? "Public repository or README not found. Private repositories are not supported."
          : response.status === 403 || response.status === 429
            ? "GitHub's public request limit was reached. Try later."
            : "GitHub README lookup unavailable.");
      const file = await response.json();
      if (
        !file || file.type !== "file" || file.encoding !== "base64" ||
        typeof file.name !== "string" || !/^readme(?:\.[\w.-]+)?$/i.test(file.name) ||
        !Number.isSafeInteger(file.size) || file.size < 0 ||
        typeof file.content !== "string"
      ) throw Error("GitHub returned unexpected README data.");
      if (file.size > maxReadmeBytes || file.content.length > maxReadmeBytes * 2)
        throw Error("The README exceeds Alpha's public preview limit. Open the repository to read it.");
      let readme: string;
      try {
        const binary = atob(file.content.replace(/\s/g, ""));
        if (binary.length !== file.size) throw Error("size mismatch");
        readme = new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(binary, c => c.charCodeAt(0)));
      } catch {
        throw Error("The README couldn't be decoded as valid UTF-8 text.");
      }

      const readable = readme.replace(/\s+/g, " ").trim();
      return {
        title: ("Public README · " + path).slice(0, 200),
        fields: [
          { label: "Scope", value: "Source excerpt from the default-branch README. Repository claims and setup instructions have not been tested." },
          { label: "File", value: file.name.slice(0, 100) },
          { label: "Excerpt", value: readable ? readable.slice(0, maxExcerpt) + (readable.length > maxExcerpt ? " …" : "") : "Empty README." },
        ],
        sources: [{ label: "README on GitHub", url: "https://github.com/" + path + "#readme" }],
        checkedAt: Date.now(),
      };
    },
  };
}
