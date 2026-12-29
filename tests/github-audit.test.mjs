import test from "node:test";
import assert from "node:assert/strict";
import {emptyGitHubContext, rememberGithubResult, resolveGithubFollowup} from "../src/githubContext.ts";
import {githubAuditResearch} from "../src/githubAuditResearch.ts";
import {createToolRegistry,formatResearch} from "../src/toolRegistry.ts";

const input="aalphablackk/luxury-wig", profile="aalphablackk", ref="a".repeat(40), treeSha="b".repeat(40), fileSha="c".repeat(40);
const evidence={title:"Verified profile",fields:[],sources:[{label:"Profile",url:"https://github.com/"+profile},{label:"Luxury-wig",url:"https://github.com/"+input}],checkedAt:Date.now()};

test("exact user transcript resolves named repo after public profile; next whole-repo question reuses verified target",()=>{
  const context=rememberGithubResult(emptyGitHubContext(),"github.public-profile",profile,evidence);
  assert.equal(resolveGithubFollowup("check the luxury wig and tell me what you think",context),"Audit public repo "+input);
  assert.equal(resolveGithubFollowup("check that whole repo",rememberGithubResult(context,"github.public-repo",input,evidence)),"Audit public repo "+input);
  assert.equal(resolveGithubFollowup("check that whole repo",emptyGitHubContext(),["https://github.com/"+input]),"Audit public repo "+input);
  assert.throws(()=>resolveGithubFollowup("check that whole repo",emptyGitHubContext(),["https://github.com/another/old","https://github.com/"+profile]),/which public GitHub/i);
  assert.equal(resolveGithubFollowup("check my car",context),null);
  assert.equal(resolveGithubFollowup("check my github",context),null);
  assert.equal(resolveGithubFollowup("check the luxury wig",emptyGitHubContext()),null);
});

test("audit is separate read-only consent and pinned to verified public commit; file contents never execute or expose secrets",async()=>{
  const paths={
    "README.md":"# Shop\n\nGetting started\n\nInstall locally.",
    "package.json":JSON.stringify({scripts:{test:"vitest",build:"vite build"}}),
    "firebase.json":JSON.stringify({firestore:{rules:"firestore.rules"}}),
    "firestore.rules":"allow read, write: if true;",
    ".github/workflows/ci.yml":"name: CI",
    "src/App.tsx":'const secret = "abcdefghijklmnopqrstuvwxyz"; element.innerHTML = input;',
    ".env":"BADSECRET"
  };
  const tree=Object.entries(paths).map(([path,text])=>({path,type:"blob",sha:fileSha,size:Buffer.byteLength(text)}));
  tree.push({path:"tests/cart.test.js",type:"blob",sha:fileSha,size:4});
  const urls=[];
  const repo="https://api.github.com/repos/"+input;
  const tool=githubAuditResearch(async(url,options)=>{
    urls.push(url);
    assert.equal(options.credentials,"omit");assert.equal(options.redirect,"error");
    if(url===repo)return Response.json({full_name:input,private:false,default_branch:"main"});
    if(url===repo+"/branches/main")return Response.json({commit:{sha:ref,commit:{tree:{sha:treeSha}}}});
    if(url===repo+"/git/trees/"+treeSha+"?recursive=1")return Response.json({sha:treeSha,truncated:false,tree});
    const raw=url.split("/contents/")[1];assert.ok(raw);
    const [p,r]=raw.split("?ref=");assert.equal(r,ref);
    const path=decodeURIComponent(p);assert.notEqual(path,".env");
    const text=paths[path];assert.equal(typeof text,"string");
    return Response.json({type:"file",path,sha:fileSha,size:Buffer.byteLength(text),encoding:"base64",content:Buffer.from(text).toString("base64")});
  });
  const registry=createToolRegistry([tool]);
  assert.equal(registry.match("Audit public repo "+input).id,"github.public-audit");
  await assert.rejects(registry.run(tool.id,input),/not approved/);
  assert.equal(urls.length,0);
  registry.approve(tool.id);
  const result=await registry.run(tool.id,input);
  assert.equal(urls.length,9); // metadata, branch, tree and six selected files
  assert.ok(result.sources.every(x=>x.url.startsWith("https://github.com/"+input)));
  assert.ok(result.fields.some(x=>x.value.includes("Potential unrestricted access")));
  const formatted=formatResearch(result);
  assert.match(formatted,/HTML injection APIs appear/);
  assert.doesNotMatch(formatted,/abcdefghijklmnopqrstuvwxyz|BADSECRET/);
  assert.match(formatted,/did not execute code/);
});

test("failed and private repo requests cannot produce a verified review",async()=>{
  const tool=githubAuditResearch(async()=>Response.json({full_name:input,private:true,default_branch:"main"}));
  await assert.rejects(tool.execute(input,new AbortController().signal),/unexpected public repository/i);
});

test("branches are resolved from verified repository context and exact selection is retained", () => {
  const context = rememberGithubResult(emptyGitHubContext(),"github.public-repo",input,evidence);
  assert.equal(resolveGithubFollowup("show branches",context),"List public GitHub branches for "+input);
  assert.equal(resolveGithubFollowup("review branch preview/cart",context),"Audit public repo "+input+" @ preview/cart");
  const branchContext = rememberGithubResult(context,"github.public-audit",input+" @ preview/cart",evidence);
  assert.equal(resolveGithubFollowup("check that whole repo",branchContext),"Audit public repo "+input+" @ preview/cart");
  assert.throws(()=>resolveGithubFollowup("review branch ../main",context),/exact branch name/);
  assert.throws(()=>resolveGithubFollowup("show branches",emptyGitHubContext()),/which public repository/i);
});

test("branch audit pins the selected branch and never silently substitutes main", async () => {
  const calls = [];
  const repo = "https://api.github.com/repos/"+input;
  const tool = githubAuditResearch(async(url, options) => {
    calls.push(url);
    assert.equal(options.credentials,"omit");
    if(url === repo) return Response.json({full_name:input,private:false,default_branch:"main"});
    if(url === repo+"/branches/preview%2Fcart") return Response.json({name:"preview/cart",commit:{sha:ref,commit:{tree:{sha:treeSha}}}});
    if(url === repo+"/git/trees/"+treeSha+"?recursive=1") return Response.json({sha:treeSha,tree:[]});
    throw new Error("Unexpected request: "+url);
  });
  const registry = createToolRegistry([tool]);
  const match = registry.match("Audit public repo "+input+" on branch preview/cart");
  assert.equal(match.input,input+" @ preview/cart");
  registry.approve(tool.id);
  const result = await registry.run(tool.id,match.input);
  assert.equal(result.fields.find(f=>f.label==="Commit").value,ref+" · preview/cart");
  assert.equal(calls.length,3);
  for(const branch of ["../main","a?x=y","a#b","https://example.com","foo/.git",".main","a/"])
    assert.throws(()=>tool.validate(input+" @ "+branch),/exact branch name/);
});

test("branch listing is bounded, consent-gated and rejects private repositories", async () => {
  const {githubBranches} = await import("../src/githubBranches.ts");
  const calls = [];
  const repo = "https://api.github.com/repos/"+input;
  const tool = githubBranches(async(url,options)=>{
    calls.push(url);
    assert.equal(options.credentials,"omit");
    if(url===repo) return Response.json({full_name:input,private:false,default_branch:"main"});
    assert.equal(url,repo+"/branches?per_page=12");
    return Response.json([
      {name:"main",commit:{sha:ref}},
      {name:"feature/checkout",commit:{sha:treeSha}},
      {name:"../unsafe",commit:{sha:fileSha}},
      {name:"feature/invalid",commit:{sha:"not-a-sha"}}
    ],{headers:{link:'<https://api.github.com/example?page=2>; rel="next"'}});
  });
  const registry = createToolRegistry([tool]);
  const match=registry.match("List public GitHub branches for "+input);
  assert.equal(match.id,"github.public-branches");
  await assert.rejects(registry.run(tool.id,input),/not approved/);
  assert.equal(calls.length,0);
  registry.approve(tool.id);
  const result=await registry.run(tool.id,input);
  assert.equal(calls.length,2);
  assert.ok(result.fields.some(f=>f.label==="feature/checkout"));
  assert.ok(result.fields.some(f=>f.value.includes("More branches")));
  assert.doesNotMatch(formatResearch(result),/unsafe|feature\/invalid/);
  const privateTool=githubBranches(async()=>Response.json({full_name:input,private:true}));
  await assert.rejects(privateTool.execute(input,new AbortController().signal),/not verified as public/);
});
