import test from "node:test";
import assert from "node:assert/strict";
import {githubProfileResearch, githubLogin} from "../src/githubProfileResearch.ts";
import {githubResearch} from "../src/githubResearch.ts";
import {githubReadmeResearch} from "../src/githubReadmeResearch.ts";
import {createToolRegistry,formatResearch} from "../src/toolRegistry.ts";
import {readFileSync} from "node:fs";

test("the exact owner's natural-language question and profile URL route locally",()=>{
  const tool=githubProfileResearch();
  assert.throws(()=>tool.match("can you check my github?"),/send me your public GitHub profile/i);
  assert.equal(tool.match("https://github.com/aalphablackk"),"aalphablackk");
  assert.equal(tool.match("check my github https://github.com/aalphablackk"),"aalphablackk");
  assert.equal(tool.match("show me github profile octocat"),"octocat");
  assert.equal(tool.match("check github repo owner/repo"),null);
  assert.equal(tool.match("read GitHub README owner/repo"),null);
  const registry=createToolRegistry([githubReadmeResearch(),tool,githubResearch()]);
  assert.equal(registry.match("https://github.com/aalphablackk").id,"github.public-profile");
  assert.equal(registry.match("https://github.com/aalphablackk/thealpha-ai").id,"github.public-repo");
  assert.throws(()=>githubLogin("https://evil.test/octocat"));
  assert.throws(()=>githubLogin("https://github.com/octocat?secret=123"));
});
test("profile lookup is consent-gated and returns bounded real source fields without auth", async()=>{
  const urls=[];
  const tool=githubProfileResearch(async(url,opts)=>{
    urls.push(url);
    assert.equal(opts.credentials,"omit");
    assert.equal(opts.redirect,"error");
    assert.equal(opts.headers.Authorization,undefined);
    if(url.endsWith("/octocat"))return Response.json({login:"octocat",name:"Example",bio:"Public bio",public_repos:4});
    return Response.json([
      {private:false,name:"one",owner:{login:"octocat"},full_name:"octocat/one",description:"Sample",language:"Python",stargazers_count:1},
      {private:true,name:"secret",owner:{login:"octocat"},full_name:"octocat/secret",description:"Private data"},
      {private:false,name:"foreign",owner:{login:"someone"},full_name:"someone/foreign"},
    ]);
  });
  const registry=createToolRegistry([tool]);
  await assert.rejects(registry.run(tool.id,"octocat"),/not approved/i);
  assert.equal(urls.length,0);
  registry.approve(tool.id);
  const result=await registry.run(tool.id,"octocat");
  assert.equal(urls.length,2);
  assert.ok(result.fields.some(x=>x.label==="one"));
  assert.ok(!formatResearch(result).includes("Private data"));
  assert.equal(result.sources.length,2);
  assert.equal(result.sources[1].url,"https://github.com/octocat/one");
});
test("partial failures do not imply repositories were reviewed", async()=>{
  let calls=0;
  const tool=githubProfileResearch(async()=>++calls===1?Response.json({login:"octocat",public_repos:5}):new Response("",{status:429}));
  const result=await tool.execute("octocat",new AbortController().signal);
  assert.match(formatResearch(result),/recent repositories could not be retrieved/i);
  assert.equal(result.sources.length,1);
  await assert.rejects(githubProfileResearch(async()=>Response.json({login:"different",public_repos:0})).execute("octocat",new AbortController().signal),/unexpected/i);
});
test("chat layout reduces decoration and keeps actions available on the start screen",()=>{
  const ui=readFileSync("src/Assistant.tsx","utf8");
  const css=readFileSync("src/style.css","utf8");
  assert.match(ui,/!chatHome && !call && !activities && !settings && \(\s*<button\s*className=\{"orb /);
  assert.match(ui,/!hasTranscript && !settings && !activities && !call\)\) && <div className="quick"/);
  assert.match(css,/\.chat-home \.conversation \{height:auto; flex:1 1 auto; align-self:stretch/);
  assert.match(css,/\.conversation \.ask \{flex:none; min-height:54px/);
});
