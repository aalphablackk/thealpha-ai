import { repoPath } from "./github.ts";
import { branchName, repositorySelection } from "./githubRef.ts";
import { githubLogin } from "./githubProfileResearch.ts";
import type { ToolResult } from "./toolRegistry.ts";

/** Context is kept locally, never forwarded to a cloud model as history.
 * Only exact user-provided GitHub links and successfully checked public sources
 * are used to resolve references. Never parse assistant prose as authority. */
export type GitHubContext = { owner?: string; repos: string[]; lastRepo?: string; lastBranch?: string };
export const emptyGitHubContext = (): GitHubContext => ({ repos: [] });

function profilePath(value: string) {
  try { return /^https:\/\/github\.com\/[a-z0-9-]+\/?$/i.test(value.trim()) ? githubLogin(value) : null; }
  catch { return null; }
}
function repositoryLink(value: string) {
  try { return /^https:\/\/github\.com\/[a-z0-9-]+\/[\w.-]+\/?$/i.test(value.trim()) ? repoPath(value) : null; }
  catch { return null; }
}
function addRepo(context: GitHubContext, repo: string) {
  const repos = [...new Set([repo, ...context.repos])].slice(0, 30);
  return { ...context, owner: repo.split("/")[0], lastRepo: repo, lastBranch: undefined, repos };
}
export function rememberGithubResult(context: GitHubContext, tool: string, input: string, evidence: ToolResult): GitHubContext {
  if (tool === "github.public-profile") {
    const owner = githubLogin(input);
    const repos = evidence.sources.map(source => repositoryLink(source.url))
      .filter((repo): repo is string => !!repo && repo.split("/")[0].toLowerCase() === owner.toLowerCase());
    return { owner, repos, lastRepo: undefined };
  }
  if (tool === "github.public-audit" || tool === "github.public-merge-review") {
    const {repo,branch} = repositorySelection(input);
    return {...addRepo(context,repo),lastBranch:branch};
  }
  if (["github.public-repo","github.public-readme","github.public-branches"].includes(tool))
    return addRepo(context, repoPath(input));
  return context;
}

function savedContext(context: GitHubContext, questions: readonly string[]) {
  if (context.lastRepo) return context;
  // History is only fallback for actual user-authored exact links. Stop
  // at the newest profile, rather than reaching into an earlier project.
  for (const question of [...questions].reverse().slice(0, 20)) {
    const repo = repositoryLink(question);
    if (repo) return addRepo(context, repo);
    const owner = profilePath(question);
    if (owner) return context.owner ? context : {...context,owner};
  }
  return context;
}

export function resolveGithubFollowup(question: string, context: GitHubContext, recentQuestions: readonly string[] = []): string | null {
  const q=question.trim().replace(/^(?:(?:can|could|would) you\s+)?(?:please\s+)?/i,"").replace(/[?.!]+$/,"").trim();
  const {owner,repos,lastRepo,lastBranch}=savedContext(context,recentQuestions);
  if (/^(?:list|show|check)\s+(?:(?:the|all)\s+)?branches(?:\s+(?:for|in|of)\s+(?:this|that|the)\s+(?:repo|repository))?$/i.test(q)) {
    if(!lastRepo) throw Error("Which public repository? Send the GitHub URL.");
    return "List public GitHub branches for " + lastRepo;
  }
  if (/^(?:review|check|show|list)\s+(?:the\s+)?(?:merge candidates|merge readiness|branch cleanup)(?:\s+(?:for|in|of)\s+(?:this|that|the)\s+(?:repo|repository))?$/i.test(q) ||
      /^(?:what|which branches)\s+(?:can|could|should)\s+(?:we|I)\s+merge$/i.test(q)) {
    if (!lastRepo) throw Error("Which public repository? Send the GitHub URL.");
    return "Review merge candidates for " + lastRepo;
  }
  const compareRequest = q.match(/^compare\s+(?:the\s+)?branch\s+(.+?)(?:\s+(?:to|against)\s+(?:the\s+)?default branch)?$/i);
  if (compareRequest) {
    if (!lastRepo) throw Error("Which public repository? Send its GitHub URL first.");
    return "Review merge candidates for " + lastRepo + " @ " + branchName(compareRequest[1]);
  }
  const branchRequest=q.match(/^(?:review|audit|check|inspect)\s+(?:the\s+)?branch\s+(.+)$/i);
  if(branchRequest) {
    if(!lastRepo) throw Error("Which public repository? Send the GitHub URL first.");
    return "Audit public repo " + lastRepo + " @ " + branchName(branchRequest[1]);
  }
  if (/^(?:check|review|inspect|audit|analy[sz]e|look at|read)\s+(?:that|this|the|my)\s+(?:(?:whole|entire|full)\s+)?(?:repo|repository|project)(?:\s+(?:and\s+)?(?:tell me what you think|give me feedback))?$/i.test(q) ||
      /^(?:review|audit|check)\s+(?:the\s+)?(?:whole|entire|full)\s+(?:repo|repository)$/i.test(q)) {
    if (!lastRepo) throw Error("Which public GitHub repository should I review? Send its URL so I don't guess.");
    return "Audit public repo " + lastRepo + (lastBranch ? " @ "+lastBranch : "");
  }
  const named=q.match(/^(?:check|review|inspect|audit|analy[sz]e|look at)\s+(?:(?:the|my)\s+)?([a-z0-9][a-z0-9 _.-]{0,79})(?:\s+and\s+(?:tell me what you think|give me feedback|what do you think))?$/i);
  if (!named) return null;
  const name=named[1].replace(/\s+and\s+(?:tell me what you think|give me feedback|what do you think)$/i,"").trim();
  const normalize=(value:string)=>value.toLowerCase().replace(/[ _]+/g,"-");
  const matches=repos.filter(repo=>normalize(repo.split("/")[1])===normalize(name));
  if (matches.length===1) return "Audit public repo "+matches[0];
  if (matches.length>1) throw Error("More than one recent repository matches. Send the exact GitHub repository link.");
  // Do not turn ordinary unrelated prose into a guessed repository name.
  // A recent profile but no matching repo is not evidence of ownership.
  if(owner && /\b(?:repo|repository)\b/i.test(q)) return null;
  return null;
}
