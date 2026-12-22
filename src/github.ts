import { blank } from "./model.ts";
export function repoPath(input: string) {
  const match = input
    .trim()
    .match(/^(?:https:\/\/github\.com\/)?([\w-]+)\/([\w.-]+)\/?$/i);
  if (!match || /^\.*$/.test(match[2].replace(/\.git$/, "")))
    throw Error("Enter owner/repository or a public GitHub repository URL.");
  return match[1] + "/" + match[2].replace(/\.git$/, "");
}
export async function fetchProject(input: string, send: typeof fetch = fetch) {
  const path = repoPath(input);
  const response = await send("https://api.github.com/repos/" + path, {
    headers: { Accept: "application/vnd.github+json" },
    credentials: "omit",
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok)
    throw Error(
      response.status === 404
        ? "Public repository not found."
        : response.status === 403 || response.status === 429
          ? "GitHub request limit reached. Save the link manually or try later."
          : "Could not read this repository.",
    );
  const data = await response.json();
  return {
    ...blank(2),
    title: path.split("/")[1],
    group: path.split("/")[1],
    link: "https://github.com/" + path,
    notes: [
      data.description,
      "Primary language: " + (data.language || "Unspecified"),
      "Open issues including pull requests: " + data.open_issues_count,
      "Default branch: " + data.default_branch,
    ]
      .filter(Boolean)
      .join("\n"),
  };
}
