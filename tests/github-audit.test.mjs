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
