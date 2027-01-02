import { boundedJson } from "./githubAuditResearch.ts";
import { branchName, canonicalSelection, repositorySelection } from "./githubRef.ts";
import type { ReadTool, ToolResult } from "./toolRegistry.ts";

const SHA = /^[0-9a-f]{40}$/i;
const branchLimit = 5;
const pullLimit = 20;
type Branch = {name: string; sha: string};
type Pull = {number: number; head?: string; base: string; draft: boolean};

function parseBranch(value: unknown): Branch {
  if (!value || typeof value !== "object") throw Error("Invalid branch metadata.");
  const record = value as {name?: unknown; commit?: {sha?: unknown}};
  if (typeof record.name !== "string" || typeof record.commit?.sha !== "string" || !SHA.test(record.commit.sha))
    throw Error("Invalid branch metadata.");
  return {name: branchName(record.name), sha: record.commit.sha};
}

function parsePulls(value: unknown, repo: string): Pull[] {
  if (!Array.isArray(value) || value.length > pullLimit) throw Error("Unexpected pull request list.");
  return value.map(raw => {
    if (!raw || !Number.isSafeInteger(raw.number) || raw.number <= 0 || raw.state !== "open" ||
        raw.base?.repo?.full_name?.toLowerCase() !== repo.toLowerCase() || typeof raw.base?.ref !== "string" ||
        typeof raw.draft !== "boolean") throw Error("Invalid pull request metadata.");
    const ownHead = raw.head?.repo?.full_name?.toLowerCase() === repo.toLowerCase();
    return {number: raw.number, base: branchName(raw.base.ref), draft: raw.draft,
      head: ownHead ? branchName(raw.head.ref) : undefined};
  });
}

function compareCounts(value: unknown, base: Branch, head: Branch) {
  if (!value || typeof value !== "object") throw Error("Invalid comparison.");
  const v = value as {status?: unknown; ahead_by?: unknown; behind_by?: unknown; base_commit?: {sha?: unknown}; merge_base_commit?: {sha?: unknown}};
  if (v.base_commit?.sha !== base.sha || typeof v.merge_base_commit?.sha !== "string" || !SHA.test(v.merge_base_commit.sha) ||
      typeof v.ahead_by !== "number" || !Number.isSafeInteger(v.ahead_by) || v.ahead_by < 0 ||
      typeof v.behind_by !== "number" || !Number.isSafeInteger(v.behind_by) || v.behind_by < 0)
    throw Error("GitHub returned invalid comparison counts.");
  const ahead = v.ahead_by, behind = v.behind_by;
  const expected = ahead === 0 ? behind === 0 ? "identical" : "behind" : behind === 0 ? "ahead" : "diverged";
  if (v.status !== expected || (base.sha === head.sha && expected !== "identical") ||
      (ahead === 0 && v.merge_base_commit.sha !== head.sha) ||
      (behind === 0 && v.merge_base_commit.sha !== base.sha))
    throw Error("GitHub returned inconsistent comparison history.");
  return {ahead, behind};
}

/**
 * Bounded public branch triage, not a merge or deletion tool. Comparisons
 * use pinned commits rather than mutable ref names; only ancestry is proven.
 */
export function githubMergeReview(send: typeof fetch = fetch): ReadTool {
  return {
    id: "github.public-merge-review", version: 1, access: "read-only",
    description: "Review public GitHub branches for merge and cleanup candidates",
    destination: "api.github.com", sourceOrigins: ["https://github.com"],
    inputSchema: {type: "string", minLength: 1, maxLength: 340,
      description: "Public GitHub owner/repository, optionally @ exact branch"},
    validate: canonicalSelection,
    match(question) {
      const q = question.trim().replace(/^(?:(?:can|could|would) you\s+)?(?:please\s+)?/i, "").replace(/[?!]+$/, "");
      const m = q.match(/^(?:review|check|show|list)\s+(?:(?:public\s+)?(?:github\s+)?)?(?:merge candidates|merge readiness|branch cleanup)\s+(?:for|in|of)\s+(?:repo(?:sitory)?\s+)?(.+)$/i);
      return m ? canonicalSelection(m[1]) : null;
    },
    async execute(input, signal) {
      const {repo, branch: selected} = repositorySelection(input);
      const url = "https://api.github.com/repos/" + repo;
      const options: RequestInit = {headers: {Accept: "application/vnd.github+json"}, credentials: "omit",
        redirect: "error", cache: "no-store", signal};
      const metadata = await boundedJson(await send(url, options), 150_000);
      if (metadata?.private !== false || typeof metadata.full_name !== "string" ||
          metadata.full_name.toLowerCase() !== repo.toLowerCase()) throw Error("Repository is not verified as public.");
      const defaultName = branchName(metadata.default_branch);
      async function getBranch(name: string) {
        const result = parseBranch(await boundedJson(await send(url + "/branches/" + encodeURIComponent(name), options), 150_000));
        if (result.name !== name) throw Error("Branch response does not match the request.");
        return result;
      }
      const base = await getBranch(defaultName);
      let moreBranches = false;
      let candidates: Branch[];
      if (selected) candidates = selected === defaultName ? [] : [await getBranch(selected)];
      else {
        const response = await send(url + "/branches?per_page=" + (branchLimit + 1), options);
        moreBranches = !!response.headers.get("link")?.includes('rel="next"');
        const rows = await boundedJson(response, 150_000);
        if (!Array.isArray(rows) || rows.length > branchLimit + 1) throw Error("Unexpected branch list.");
        const parsed = rows.map(parseBranch).filter(b => b.name !== defaultName);
        moreBranches ||= rows.length === branchLimit + 1 || parsed.length > branchLimit;
        candidates = parsed.slice(0, branchLimit);
      }

      const fields: ToolResult["fields"] = [
        {label: "Default branch", value: defaultName + " · " + base.sha},
        {label: "Scope", value: selected ? "Exact selected branch compared against the default branch." :
          "Up to five non-default branches from the first public GitHub page. " + (moreBranches ? "More branches may exist; request an exact branch separately." : "Only the returned first page was checked.")},
      ];
      const sources: ToolResult["sources"] = [{label: "All branches",url: "https://github.com/" + repo + "/branches"},
        {label: "Open pull requests", url: "https://github.com/" + repo + "/pulls"}];

      let pulls: Pull[] = [], pullListComplete = false;
      try {
        const response = await send(url + "/pulls?state=open&per_page=" + pullLimit, options);
        const further = response.headers.get("link")?.includes('rel="next"');
        pulls = parsePulls(await boundedJson(response, 1_500_000), repo);
        // A full page is conservatively incomplete even if a Link header is hidden by CORS.
        pullListComplete = !further && pulls.length < pullLimit;
        fields.push({label: "Pull requests", value: pulls.length + " open pull requests checked. " +
          (pullListComplete ? "No further page indicated." : "List may be incomplete; inspect GitHub before cleanup.")});
      } catch (error) {
        signal.throwIfAborted();
        fields.push({label: "Pull requests", value: "Open PR list could not be verified. No deletion recommendation."});
      }

      // Each independent comparison may fail; report that branch as unknown,
      // not merged. Pinning the SHA prevents a moving branch from changing the comparison.
      const comparisons = await Promise.all(candidates.map(async candidate => {
        const endpoint = base.sha + "..." + candidate.sha;
        try {
          const data = await boundedJson(await send(url + "/compare/" + endpoint + "?per_page=1", options), 1_500_000);
          const counts = compareCounts(data, base, candidate);
          return {candidate, counts};
        } catch (error) {
          signal.throwIfAborted();
          return {candidate, counts: null};
        }
      }));
      for (const {candidate, counts} of comparisons) {
        const references = pulls.filter(p => p.base === candidate.name || p.head === candidate.name);
        const prStatus = references.length ? " Open PR references: " + references.map(p => "#" + p.number +
          (p.draft ? " (draft)" : "")).join(", ") + "." : pullListComplete ?
          " No open PR reference found in the checked public list." : " Open PR dependencies unverified.";
        const result = !counts ? "Comparison unavailable; keep branch pending review." :
          counts.ahead === 0 ? "Already contained in " + defaultName + " by commit ancestry; possible cleanup candidate." :
          "Has " + counts.ahead + " commit(s) absent from " + defaultName + "; " + counts.behind +
          " default-branch commit(s) absent here. Review changes, acceptance and tests before merge.";
        fields.push({label: candidate.name.slice(0, 100), value: result + prStatus});
        if (counts) sources.push({label: "Pinned compare · " + candidate.name.slice(0, 80),
          url: "https://github.com/" + repo + "/compare/" + base.sha + "..." + candidate.sha});
      }
      if (!candidates.length) fields.push({label: "Result", value: selected === defaultName ?
        "Selected branch is the default branch; no candidate to compare." : "No additional branches were returned on this page."});
      fields.push({label: "Before merging or deleting", value: "Ancestry is not user acceptance, content equivalence, CI success or deployment safety. " +
        "Verify active deployments, open PRs, branch protection, approvals and automation references; preserve backups. This tool makes no mutations."});
      return {title: "Public merge review: " + repo, fields, sources, checkedAt: Date.now()};
    },
  };
}
