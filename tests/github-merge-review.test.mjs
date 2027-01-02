import test from "node:test";
import assert from "node:assert/strict";
import {githubMergeReview} from "../src/githubMergeReview.ts";
import {createToolRegistry, formatResearch} from "../src/toolRegistry.ts";
import {emptyGitHubContext, rememberGithubResult, resolveGithubFollowup} from "../src/githubContext.ts";

const repo="aalphablackk/example", api="https://api.github.com/repos/"+repo;
const base="a".repeat(40), contained="b".repeat(40), ahead="c".repeat(40), divergent="d".repeat(40), common="e".repeat(40);
const branch=(name,sha)=>({name,commit:{sha}});
const meta={private:false,full_name:repo,default_branch:"main"};
const compare=(status,a,b,merge)=>({status,ahead_by:a,behind_by:b,base_commit:{sha:base},merge_base_commit:{sha:merge},files:[{patch:"DO NOT EXPOSE"}]});
const pull=(number,head,target="main",draft=false)=>({number,state:"open",draft,head:{ref:head,repo:{full_name:repo}},base:{ref:target,repo:{full_name:repo}}});
function fixture({privateRepo=false,badComparison=false,failedPulls=false}={}){
  const calls=[];
  const send=async(url,opts)=>{
    assert.equal(opts.credentials,"omit");
    assert.equal(opts.redirect,"error");
    assert.equal(opts.cache,"no-store");
    calls.push(url);
    if(url===api)return Response.json({...meta,private:privateRepo});
    if(url===api+"/branches/main")return Response.json(branch("main",base));
    if(url===api+"/branches/old%2Fdone")return Response.json(branch("old/done",contained));
    if(url===api+"/branches?per_page=6")return Response.json([branch("main",base),branch("old/done",contained),
      branch("feature/new",ahead),branch("feature/diverged",divergent)],{headers:{link:'<https://api.github.com/x?page=2>; rel="next"'}});
    if(url===api+"/pulls?state=open&per_page=20")return failedPulls ? new Response("",{status:403}) : Response.json([pull(9,"old/done"),pull(11,"feature/new","feature/diverged",true)]);
    if(url===api+"/compare/"+base+"..."+contained+"?per_page=1")return Response.json(compare("behind",badComparison?1:0,2,contained));
    if(url===api+"/compare/"+base+"..."+ahead+"?per_page=1")return Response.json(compare("ahead",3,0,base));
    if(url===api+"/compare/"+base+"..."+divergent+"?per_page=1")return Response.json(compare("diverged",2,4,common));
    throw Error("Unexpected URL.");
  };
  return {tool:githubMergeReview(send),calls};
}

test("merge review is separate consent-gated read-only tool, with pinned ancestry and PR references",async()=>{
  const {tool,calls}=fixture();
  const registry=createToolRegistry([tool]);
  const match=registry.match("Review merge candidates for "+repo);
  assert.equal(match.input,repo);
  await assert.rejects(registry.run(match.id,match.input),/not approved/);
  assert.equal(calls.length,0);
  registry.approve(match.id);
  const result=await registry.run(match.id,match.input);
  assert.equal(calls.length,7);
  assert.match(result.fields.find(f=>f.label==="old/done").value,/Already contained.*possible cleanup candidate.*#9/);
  assert.match(result.fields.find(f=>f.label==="feature/new").value,/3 commit\(s\).*#11 \(draft\)/);
  assert.match(result.fields.find(f=>f.label==="feature/diverged").value,/2 commit\(s\).*4 default-branch.*#11/);
  assert.match(result.fields.find(f=>f.label==="Scope").value,/More branches may exist/);
  assert.match(formatResearch(result),/not user acceptance/);
  assert.doesNotMatch(formatResearch(result),/DO NOT EXPOSE/);
  assert.equal(result.sources.filter(s=>s.url.includes("/compare/")).length,3);
});

test("exact branch lookup uses the selected ref and retains explicit dependency uncertainty",async()=>{
  const {tool,calls}=fixture({failedPulls:true});
  const result=await tool.execute(repo+" @ old/done",new AbortController().signal);
  assert.equal(calls.length,5);
  assert.ok(calls.includes(api+"/branches/old%2Fdone"));
  assert.ok(!calls.some(url=>url.includes("branches?")));
  assert.match(result.fields.find(f=>f.label==="old/done").value,/Open PR dependencies unverified/);
});

test("inconsistent evidence is not labeled merged; private repository stops at metadata",async()=>{
  const {tool}=fixture({badComparison:true});
  const result=await tool.execute(repo,new AbortController().signal);
  assert.match(result.fields.find(f=>f.label==="old/done").value,/Comparison unavailable/);
  assert.equal(result.sources.filter(s=>s.url.includes(contained)).length,0);
  const privateFixture=fixture({privateRepo:true});
  await assert.rejects(privateFixture.tool.execute(repo,new AbortController().signal),/not verified as public/);
  assert.deepEqual(privateFixture.calls,[api]);
});

test("context resolves natural merge requests without guessing a repository",()=>{
  const context = rememberGithubResult(emptyGitHubContext(),"github.public-repo",repo,{title:"repo",fields:[],sources:[],checkedAt:1});
  assert.equal(resolveGithubFollowup("What can we merge?",context),"Review merge candidates for "+repo);
  assert.equal(resolveGithubFollowup("Compare branch old/done against the default branch",context),"Review merge candidates for "+repo+" @ old/done");
  assert.throws(()=>resolveGithubFollowup("Show merge candidates",emptyGitHubContext()),/Which public repository/);
  assert.throws(()=>resolveGithubFollowup("compare branch ../main",context),/exact branch name/);
  assert.equal(resolveGithubFollowup("compare my notes",context),null);
  assert.equal(githubMergeReview().match("Review merge candidates for "+repo+" @ old/done"),repo+" @ old/done");
  assert.throws(()=>githubMergeReview().validate(repo+" @ ../main"),/exact branch name/);
});
