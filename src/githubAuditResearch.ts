import { canonicalSelection, repositorySelection, branchName } from "./githubRef.ts";
import type { ReadTool, ToolResult } from "./toolRegistry.ts";

type TreeEntry = { path: string; type: string; sha: string; size?: number };
const base = "https://api.github.com/repos/";
const maxTree = 1_500_000;
const maxFile = 48 * 1024;
const maxReviewFiles = 6;
const shaPattern = /^[0-9a-f]{40}$/i;

export async function boundedJson(response: Response, cap: number) {
  if (!response.ok) throw Error(response.status===404?"Public repository or file not found.":response.status===403||response.status===429?"GitHub public API access is limited right now.":"GitHub could not complete this lookup.");
  if(Number(response.headers.get("content-length"))>cap || !response.body) throw Error("GitHub response exceeds the review limit.");
  const reader=response.body.getReader();
  const decoder=new TextDecoder("utf-8",{fatal:true});
  let total=0,text="";
  try {
    while(true) {
      const {done,value}=await reader.read();
      if(done)break;
      total+=value.byteLength;
      if(total>cap)throw Error("GitHub response exceeds the review limit.");
      text+=decoder.decode(value,{stream:true});
    }
    return JSON.parse(text+decoder.decode());
  }finally{
    await reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
}

function safeTree(value: unknown): TreeEntry[] {
  if(!Array.isArray(value)) throw Error("GitHub did not return a repository tree.");
  return value.filter((item):item is TreeEntry=>{
    if(!item||typeof item!=="object")return false;
    const e=item as TreeEntry;
    return typeof e.path==="string"&&e.path.length<=260&&!e.path.split("/").some(p=>!p||p===".."||p===".")&&
      !/[\u0000-\u001f\\]/.test(e.path)&&["tree","blob"].includes(e.type)&&shaPattern.test(e.sha)&&
      (e.type!=="blob"||Number.isSafeInteger(e.size)&&Number(e.size)>=0);
  });
}

const priorities = [
  /^package\.json$/i,/^README(?:\.md|\.rst|\.txt)?$/i,
  /^firebase\.json$/i,/^firestore\.rules$/i,/^storage\.rules$/i,
  /^pyproject\.toml$/i,/^requirements\.txt$/i,/^\.github\/workflows\/[\w.-]+\.ya?ml$/i,
  /^(?:frontend|backend|app|server)\/(?:package\.json|pyproject\.toml|requirements\.txt)$/i,
];
function chooseFiles(tree:TreeEntry[]){
  const candidates=tree.filter(e=>e.type==="blob"&&Number(e.size)<=maxFile);
  const result:TreeEntry[]=[];
  for(const pattern of priorities){
    const found=candidates.find(e=>pattern.test(e.path)&&!result.some(r=>r.path===e.path));
    if(found)result.push(found);
    if(result.length>=maxReviewFiles - 1)break;
  }
  // Reserve one read for an actual entrypoint, not only configuration.
  const entrypoints = [
    /^(?:src\/(?:App|main|index)\.(?:tsx?|jsx?)|(?:public\/)?js\/(?:app|main|index|shop|script)\.js|scripts\/(?:app|main|cart|script)\.js|(?:public\/)?index\.html|app\.py|main\.py)$/i,
    /^(?:public\/)?js\/(?:cart|bag|store|order|inventory|validation)\.js$/i,
    /^(?:public\/)?js\/(?:accounts|admin|profile)\.js$/i,
  ];
  for (const pattern of entrypoints) {
    if(result.length>=maxReviewFiles) break;
    const entry = candidates.find(e=>pattern.test(e.path) && !result.some(f=>f.path===e.path));
    if(entry) result.push(entry);
  }
  return result;
}

function textFile(raw:unknown, file:TreeEntry){
  if(!raw||typeof raw!=="object")throw Error("Invalid file metadata.");
  const d=raw as Record<string,unknown>;
  if(d.type!=="file"||d.path!==file.path||d.sha!==file.sha||d.encoding!=="base64"||typeof d.content!=="string"||
     !Number.isSafeInteger(d.size)||Number(d.size)>maxFile||d.content.length>maxFile*2)throw Error("File exceeds review scope or was not returned as expected.");
  const bytes=Uint8Array.from(atob(d.content.replace(/\s+/g,"")),c=>c.charCodeAt(0));
  if(bytes.length!==d.size)throw Error("Invalid file size.");
  return new TextDecoder("utf-8",{fatal:true}).decode(bytes);
}

function analyzeFile(path:string,text:string){
  if(/package\.json$/i.test(path)){
    try{
      const data=JSON.parse(text);
      const scripts=data.scripts && typeof data.scripts==="object"?Object.keys(data.scripts).filter(k=>/^[a-z0-9:_-]{1,40}$/i.test(k)):[];
      return "Scripts declared: "+(scripts.slice(0,14).join(", ")||"none")+". "+(!scripts.includes("test")?"Add a reproducible test command for this package.":"Test command exists; run it locally or in CI to verify.");
    }catch{return "Package manifest is not valid JSON; check syntax before running package scripts.";}
  }
  if(/readme/i.test(path)){
    const headings=(text.match(/^#{1,3}\s+.+$/gm)||[]).length;
    return "Readme contains "+headings+" Markdown headings. "+(/install|getting started|setup|run locally/i.test(text)?"Setup guidance is present.":"Add or clarify local setup, expected outputs, and verification instructions.");
  }
  if(/\.rules$/i.test(path)){
    const open=/allow\s+(?:read|write|read\s*,\s*write|write\s*,\s*read)\s*:\s*if\s+true\s*;/i.test(text);
    return open?"Potential unrestricted access: a literal allow rule uses if true. Examine its match scope and deploy only after review.":"Rules file read; no simple literal unconditional allow rule detected. This is not proof of security; test ownership and denial paths in emulator.";
  }
  if(/firebase\.json$/i.test(path)){
    try{const d=JSON.parse(text);return "Configured Firebase sections: "+Object.keys(d).filter(k=>/^[a-zA-Z0-9_-]{1,35}$/.test(k)).slice(0,12).join(", ")+". Verify rules and deployment targets.";}
    catch{return "Firebase config could not be parsed as JSON.";}
  }
  if(/requirements\.txt$/i.test(path)){
    const lines=text.split(/\r?\n/).filter(s=>s.trim()&&!s.trim().startsWith("#"));
    const pinned=lines.filter(s=>/==|===/.test(s)).length;
    return lines.length+" dependency lines; "+pinned+" exactly pinned. Review the lock strategy and reproduce install in CI.";
  }
  if(/\.github\/workflows\//.test(path))return "Workflow definition inspected. Confirm it actually runs and passes on the reviewed commit; file presence alone is not proof.";
  if(/\.(?:js|jsx|ts|tsx|html|py)$/i.test(path)){
    const signals = [];
    if(/\b(?:innerHTML|dangerouslySetInnerHTML)\b/.test(text))
      signals.push("HTML injection APIs appear: verify any untrusted user input is escaped or sanitized.");
    if(/\beval\s*\(/.test(text))
      signals.push("An eval-like call appears: inspect its input and avoid evaluating untrusted strings.");
    if(/\blocalStorage\b/.test(text))
      signals.push("Browser storage is used: ensure secrets and authorization decisions are not stored there.");
    if(/(?:api[_-]?key|secret|password)\s*[:=]\s*["'][A-Za-z0-9_-]{20,}["']/i.test(text))
      signals.push("A credential-shaped assignment was detected: review and rotate any real exposed credential. Values withheld.");
    return "Entrypoint read. "+(signals.length?signals.join(" "):"No simple risk patterns detected in this file; inspect logic and tests before drawing security conclusions.");
  }
  return "Public configuration read. Validate in the relevant local build and test workflow.";
}

export function githubAuditResearch(send:typeof fetch=fetch):ReadTool{
  return {
    id:"github.public-audit",version:1,access:"read-only",
    description:"Review a public GitHub repository structure and selected project files",
    destination:"api.github.com",sourceOrigins:["https://github.com"],
    inputSchema:{type:"string",minLength:1,maxLength:340,description:"Public GitHub owner/repository, optionally on an exact branch"},
    validate:canonicalSelection,
    match(question){
      const q=question.trim().replace(/^(?:(?:can|could|would) you\s+)?(?:please\s+)?/i,"").replace(/[?!]+$/,"");
      const m=q.match(/^(?:audit|review|inspect|analy[sz]e|check (?:the )?(?:whole|entire|full))\s+(?:public\s+)?(?:github\s+)?(?:repo|repository)\s+(.+)$/i);
      return m?canonicalSelection(m[1]):null;
    },
    async execute(input,signal){
      const {repo:path,branch:requestedBranch}=repositorySelection(input);
      const options:RequestInit={headers:{Accept:"application/vnd.github+json"},credentials:"omit",redirect:"error",cache:"no-store",signal};
      const url=base+path;
      const meta=await boundedJson(await send(url,options),150_000);
      if(meta?.private!==false||typeof meta.full_name!=="string"||meta.full_name.toLowerCase()!==path.toLowerCase()||
         typeof meta.default_branch!=="string"||!meta.default_branch||meta.default_branch.length>150)throw Error("Unexpected public repository metadata.");
      const selectedBranch=branchName(requestedBranch ?? meta.default_branch);
      const branch=await boundedJson(await send(url+"/branches/"+encodeURIComponent(selectedBranch),options),100_000);
      if (typeof branch.name === "string" && branch.name !== selectedBranch) throw Error("Branch response does not match the request.");
      const ref=branch?.commit?.sha,treeSha=branch?.commit?.commit?.tree?.sha;
      if(!shaPattern.test(ref)||!shaPattern.test(treeSha))throw Error("GitHub did not return a valid commit and tree.");
      const rawTree=await boundedJson(await send(url+"/git/trees/"+treeSha+"?recursive=1",options),maxTree);
      if(rawTree?.sha!==treeSha)throw Error("Repository tree did not match the requested commit.");
      const tree=safeTree(rawTree.tree);
      const blobs=tree.filter(e=>e.type==="blob");
      const tests=blobs.filter(e=>/(?:^|\/)(?:tests?|__tests__)(?:\/|$)|\.(?:test|spec)\.[\w]+$|(?:^|\/)test_[\w.-]+\.py$/i.test(e.path));
      const workflows=blobs.filter(e=>/^\.github\/workflows\/[\w.-]+\.ya?ml$/i.test(e.path));
      const roots=[...new Set(tree.map(e=>e.path.split("/")[0]))].filter(s=>!s.startsWith(".")).slice(0,16);
      const fields:ToolResult["fields"]=[
        {label:"Scope",value:(rawTree.truncated?"GitHub returned a truncated tree. ":"")+"Read-only structural review: listed repository paths and up to six selected safe configuration, README and entrypoint files at one public commit. I did not execute code, run tests, read credentials, access private repositories, or audit every source line."},
        {label:"Commit",value:ref+" · "+selectedBranch},
        {label:"Structure",value:blobs.length+" visible file paths; top-level: "+(roots.join(", ")||"none")},
        {label:"Test files and CI",value:tests.length+" matching test paths and "+workflows.length+" workflow files located. "+(tests.length?"Run the suite and verify its coverage.":"No conventional test paths found; check whether tests use another layout.")},
      ];
      const sources:ToolResult["sources"]=[{label:"Repository",url:"https://github.com/"+path},{label:"Reviewed commit",url:"https://github.com/"+path+"/tree/"+ref}];
      const skipped:string[]=[];
      for(const f of chooseFiles(tree)) {
        signal.throwIfAborted();
        try {
          const file=await boundedJson(await send(url+"/contents/"+f.path.split("/").map(encodeURIComponent).join("/")+"?ref="+ref,options),128_000);
          const text=textFile(file,f);
          fields.push({label:f.path.slice(0,100),value:analyzeFile(f.path,text).slice(0,1000)});
          sources.push({label:f.path.slice(0,100),url:"https://github.com/"+path+"/blob/"+ref+"/"+f.path.split("/").map(encodeURIComponent).join("/")});
        }catch(error){
          if(signal.aborted)throw error;
          skipped.push(f.path);
        }
      }
      if(skipped.length)fields.push({label:"Unverified files",value:skipped.join(", ").slice(0,1000)+" could not be read; no conclusion drawn about them."});
      if(!fields.some(f=>/README/i.test(f.label)))fields.push({label:"Documentation",value:"No supported README was inspected. Check setup and architecture documentation before onboarding."});
      if (!tests.length && roots.every(root=>/^(?:readme|docs?|license|changelog)/i.test(root))) fields.push({label:"Branch coverage",value:"This branch appears documentation-heavy. Ask to show branches, then review the implementation branch before judging the whole project."});
      fields.push({label:"Recommendation",value:workflows.length?"Inspect the latest actual CI result, run a clean install/build locally, and test the most important user flow. Do not merge solely based on file structure.":tests.length?"Connect the existing tests to a repeatable command and CI workflow, then verify an actual run before release.":"Prioritize a repeatable test/build script, CI workflow and a clean local setup before release."});
      return {title:"Public repository review: "+path,fields,sources,checkedAt:Date.now()};
    }
  };
}
