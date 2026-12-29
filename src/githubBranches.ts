import { repoPath } from "./github.ts";
import { boundedJson } from "./githubAuditResearch.ts";
import { branchName } from "./githubRef.ts";
import type { ReadTool, ToolResult } from "./toolRegistry.ts";

const shaPattern = /^[0-9a-f]{40}$/i;
const pageSize = 12;

/** List one bounded page. The selected branch must still be verified separately
 * when it is reviewed; a branch can move between these two requests. */
export function githubBranches(send: typeof fetch = fetch): ReadTool {
  return {
    id:"github.public-branches", version:1, access:"read-only",
    description:"List public GitHub repository branches",
    destination:"api.github.com", sourceOrigins:["https://github.com"],
    inputSchema:{type:"string",minLength:1,maxLength:200,description:"Public GitHub owner/repository"},
    validate:repoPath,
    match(question) {
      const q = question.trim().replace(/[?!]+$/, "");
      const match = q.match(/^(?:list|show|check)\s+(?:public\s+)?(?:github\s+)?branches\s+(?:for\s+|of\s+|in\s+)?(?:repo(?:sitory)?\s+)?(.+)$/i);
      return match ? repoPath(match[1]) : null;
    },
    async execute(input, signal) {
      const repo = repoPath(input);
      const url = "https://api.github.com/repos/" + repo;
      const options: RequestInit = {headers:{Accept:"application/vnd.github+json"},credentials:"omit",redirect:"error",cache:"no-store",signal};
      const metadata = await boundedJson(await send(url, options), 150_000);
      if (metadata?.private !== false || metadata.full_name?.toLowerCase() !== repo.toLowerCase())
        throw Error("Repository is not verified as public.");
      const defaultBranch = branchName(metadata.default_branch);
      const response = await send(url + "/branches?per_page=" + pageSize, options);
      const more = response.headers.get("link")?.includes('rel="next"');
      const branches = await boundedJson(response, 120_000);
      if (!Array.isArray(branches) || branches.length > pageSize) throw Error("Unexpected branch list.");
      const fields: ToolResult["fields"] = [
        {label:"Default branch",value:defaultBranch},
        {label:"Scope",value:"Listed up to 12 public branches. " + (more ? "More branches may be available on GitHub. " : "") + "Choose a branch to inspect its code at a pinned commit."},
      ];
      const sources: ToolResult["sources"] = [{label:"All branches on GitHub",url:"https://github.com/"+repo+"/branches"}];
      for (const item of branches) {
        let name: string;
        try { name = branchName(item?.name); } catch { continue; }
        const sha = item?.commit?.sha;
        if (typeof sha !== "string" || !shaPattern.test(sha)) continue;
        fields.push({label:name.slice(0,100),value:sha+(name===defaultBranch?" · default":"")});
        if (sources.length < 10) sources.push({label:"Commit · "+name.slice(0,88),url:"https://github.com/"+repo+"/tree/"+sha});
      }
      fields.push({label:"Next step",value:"Ask “review branch NAME” or “audit public repo "+repo+" on branch NAME” with the exact branch name."});
      return {title:"Public branches: "+repo,fields,sources,checkedAt:Date.now()};
    },
  };
}
