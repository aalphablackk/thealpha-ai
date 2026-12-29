import { repoPath } from "./github.ts";

/** Restrict the branch selector to supported Git ref names; never accept a URL,
 * shell fragment, traversal, a query string, or an arbitrary API path. */
export function branchName(input: string) {
  const name = input.trim();
  if (!/^[A-Za-z0-9_-][A-Za-z0-9_./-]{0,119}$/.test(name) ||
      name.includes("..") || name.endsWith(".") ||
      name.split("/").some(part => !part || part.startsWith(".") || part.endsWith(".lock")))
    throw Error("Enter an exact branch name, such as main or feature/checkout.");
  return name;
}

export function repositorySelection(input: string) {
  const match = input.trim().match(/^(.+?)(?:\s+@\s+|\s+on branch\s+)(.+)$/i);
  return match ? { repo: repoPath(match[1]), branch: branchName(match[2]) } : { repo: repoPath(input), branch: undefined };
}

export function canonicalSelection(input: string) {
  const {repo, branch} = repositorySelection(input);
  return branch ? repo + " @ " + branch : repo;
}
