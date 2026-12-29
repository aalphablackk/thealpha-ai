import type { ReadTool, ToolResult } from "./toolRegistry.ts";

/** Public profile and a bounded set of recent public repositories. No token,
 * private account access, website control, or untrusted actions. */
export function githubLogin(value: string) {
  const match=value.trim().match(/^(?:https:\/\/github\.com\/|@)?([a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?)\/?$/i);
  if (!match || match[1].includes("--")) throw Error("Include a public GitHub username or profile URL.");
  return match[1];
}
const verb="(?:check|inspect|research|look up|look at|tell me about|show me|review|read|open|find)";
export function githubProfileResearch(send: typeof fetch=fetch): ReadTool {
  return {
    id:"github.public-profile",version:1,access:"read-only",
    description:"Check a public GitHub profile and recent repositories",destination:"api.github.com",
    sourceOrigins:["https://github.com"],
    inputSchema:{type:"string",minLength:1,maxLength:100,description:"Public GitHub username or profile URL"},
    validate:githubLogin,
    match(question){
      const q=question.trim().replace(/^(?:(?:can|could|would) you\s+)?(?:please\s+)?/i,"")
        .replace(/\s+please[?.!]*$/i,"").replace(/[?!]+$/,"").trim();
      if (/^https:\/\/github\.com\/[a-z0-9-]+\/?$/i.test(q)) return githubLogin(q);
      const link=q.match(new RegExp("^"+verb+"\\s+(?:(?:my|this|the)\\s+)?(?:github(?: profile| account| page)?\\s+)?(https:\\/\\/github\\.com\\/[a-z0-9-]+\\/?)$", "i"));
      if(link) return githubLogin(link[1]);
      const profile=q.match(new RegExp("^(?:"+verb+"\\s+)?(?:(?:my|the|this)\\s+)?(?:public\\s+)?github(?:\\s+(?:profile|account|page))?(?:\\s+(?:for|of|called))?\\s+(@?[a-z0-9-]+)$","i"));
      if(profile && !/^(repo|repository|repos|repositories|readme|profile|account|page)$/i.test(profile[1])) return githubLogin(profile[1]);
      if(new RegExp("^"+verb+"\\s+(?:(?:my|the|this)\\s+)?github(?:\\s+(?:profile|account|page))?[.]?$","i").test(q))
        throw Error("Yes. Send me your public GitHub profile link or username (for example https://github.com/octocat). I can check the profile and recent public repositories.");
      return null;
    },
    async execute(input,signal){
      const login=githubLogin(input);
      const options:RequestInit={headers:{Accept:"application/vnd.github+json"},credentials:"omit",redirect:"error",signal,cache:"no-store"};
      const url="https://api.github.com/users/"+encodeURIComponent(login);
      const response=await send(url,options);
      if(!response.ok) throw Error(response.status===404?"Public GitHub profile not found.":response.status===403||response.status===429?"GitHub's public request limit was reached. Try later.":"GitHub profile lookup unavailable.");
      const data=await response.json();
      if(!data||typeof data.login!=="string"||data.login.toLowerCase()!==login.toLowerCase()||
         !Number.isSafeInteger(data.public_repos)||data.public_repos<0)
        throw Error("GitHub returned unexpected public profile data.");
      const clean=(v:unknown,n:number)=>typeof v==="string"?v.replace(/\s+/g," ").trim().slice(0,n):"";
      const result:ToolResult={
        title:clean(data.name,100)||data.login,
        fields:[
          {label:"Username",value:data.login},
          {label:"Bio",value:clean(data.bio,500)||"No public bio"},
          {label:"Public repositories",value:String(data.public_repos)},
          {label:"Scope",value:"Public profile and up to six recently updated public repositories. Private repositories and full code audits are not included."},
        ],
        sources:[{label:"GitHub profile",url:"https://github.com/"+login}],checkedAt:Date.now()
      };
      try {
        signal.throwIfAborted();
        const repos=await send(url+"/repos?type=owner&sort=updated&direction=desc&per_page=6",options);
        if(!repos.ok) throw Error("Repository list unavailable");
        const list=await repos.json();
        if(!Array.isArray(list)) throw Error("Unexpected list");
        for(const r of list.slice(0,6)){
          if(!r||r.private!==false||typeof r.name!=="string"||!(/^[\w.-]{1,100}$/.test(r.name))||
             /^\.*$/.test(r.name)||typeof r.owner?.login!=="string"||r.owner.login.toLowerCase()!==login.toLowerCase()||
             r.full_name?.toLowerCase()!==(login+"/"+r.name).toLowerCase())continue;
          result.fields.push({label:r.name,value:[clean(r.description,500)||"No description",
            clean(r.language,80),Number.isSafeInteger(r.stargazers_count)&&r.stargazers_count>=0?r.stargazers_count+" stars":""
          ].filter(Boolean).join(" · ")});
          result.sources.push({label:r.name,url:"https://github.com/"+login+"/"+r.name});
        }
        if(result.sources.length===1) result.fields.push({label:"Repositories",value:"No recent public owned repository results were returned."});
      }catch(e){
        if(signal.aborted) throw e;
        result.fields.push({label:"Repositories",value:"Profile verified, but recent repositories could not be retrieved."});
      }
      return result;
    }
  };
}
