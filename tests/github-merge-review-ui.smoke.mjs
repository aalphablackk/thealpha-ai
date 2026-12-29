// Optional: ALPHA_PLAYWRIGHT_MODULE=/path/to/playwright npm run build
// Then ALPHA_PLAYWRIGHT_MODULE=/path/to/playwright node tests/github-merge-review-ui.smoke.mjs
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {join} from "node:path";
import {createRequire} from "node:module";
const {chromium}=createRequire(import.meta.url)(process.env.ALPHA_PLAYWRIGHT_MODULE||"playwright");
const app="https://alpha.example", repo="aalphablackk/example", api="https://api.github.com/repos/"+repo;
const base="a".repeat(40), done="b".repeat(40);
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||"/usr/bin/chromium",args:["--no-sandbox","--disable-dev-shm-usage","--disable-gpu","--single-process"]});
  const page=await browser.newPage({viewport:{width:390,height:844}});
  const calls=[];
  await page.route("**/*",async control=>{
    const req=control.request(), u=new URL(req.url());
    if(u.origin===app){
      assert.notEqual(u.pathname,"/api/alpha","Unsigned demo must not request hosted model APIs");
      const path=u.pathname==="/"?"index.html":u.pathname.slice(1);
      const type=path.endsWith(".js")?"application/javascript":path.endsWith(".css")?"text/css":path.endsWith(".svg")?"image/svg+xml":"text/html";
      try{return await control.fulfill({contentType:type,body:await readFile(join("dist",path))});}
      catch{return control.fulfill({status:404,body:"Not found"});}
    }
    if(u.origin!=="https://api.github.com")return control.abort();
    calls.push(req.url());
    assert.equal(req.method(),"GET");
    assert.equal(await req.headerValue("authorization"),null,"Public lookup has no authentication");
    const data=req.url()===api?{private:false,full_name:repo,default_branch:"main"}:
      req.url()===api+"/branches/main"?{name:"main",commit:{sha:base}}:
      req.url()===api+"/branches/old%2Fdone"?{name:"old/done",commit:{sha:done}}:
      req.url()===api+"/branches?per_page=6"?[{name:"main",commit:{sha:base}},{name:"old/done",commit:{sha:done}}]:
      req.url()===api+"/pulls?state=open&per_page=20"?[]:
      req.url()===api+"/compare/"+base+"..."+done+"?per_page=1"?{status:"behind",ahead_by:0,behind_by:2,
        base_commit:{sha:base},merge_base_commit:{sha:done}}:null;
    assert.ok(data,"Unexpected GitHub request");
    return control.fulfill({contentType:"application/json",headers:{"Access-Control-Allow-Origin":"*"},body:JSON.stringify(data)});
  });
  await page.goto(app);
  await page.getByRole("button",{name:"Explore local demo"}).click();
  const composer=page.getByPlaceholder("Ask Alpha…");
  const send=async text=>{await composer.fill(text);await page.getByRole("button",{name:"Send",exact:true}).click();};
  const question="Review merge candidates for "+repo;
  await send(question);
  await page.getByRole("button",{name:"Allow lookup"}).waitFor();
  await page.getByRole("button",{name:"Cancel",exact:true}).click();
  await page.getByText(/Lookup not sent/).waitFor();
  assert.equal(calls.length,0);
  await send(question);
  await page.getByRole("button",{name:"Allow lookup"}).click();
  await page.getByText(/Already contained in main by commit ancestry/).waitFor();
  const link=page.getByRole("link",{name:"Pinned compare · old/done"});
  assert.equal(await link.getAttribute("href"),"https://github.com/"+repo+"/compare/"+base+"..."+done);
  assert.equal(calls.length,5);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,"No mobile horizontal overflow");
  await send("What can we merge?");
  await page.waitForFunction(()=>document.querySelectorAll(".markdown-reply").length>=3 &&
    [...document.querySelectorAll(".markdown-reply")].filter(el=>el.textContent.includes("Already contained in main")).length>=2);
  assert.equal(calls.length,10);
  await send("Compare branch old/done against the default branch");
  await page.waitForFunction(()=>[...document.querySelectorAll(".markdown-reply")].filter(el=>el.textContent.includes("Already contained in main")).length>=3);
  assert.equal(calls.length,15);
  assert.ok(calls.includes(api+"/branches/old%2Fdone"));

  // The existing Settings UI shows the new tool permission and revokes it.
  await page.getByRole("button",{name:"AI model settings"}).click();
  const options=await page.getByLabel("Cloud provider").locator("option").allTextContents();
  assert.deepEqual(options,["Automatic (free providers only)","None (local only)"]);
  assert.equal(await page.getByRole("tab",{name:"Invitations"}).count(),0);
  await page.getByRole("tab",{name:"Connected tools"}).click();
  const toolRow=page.locator(".settings-tool-row").filter({hasText:"Review public GitHub branches for merge and cleanup candidates"});
  await toolRow.getByText("Allowed this session",{exact:false}).waitFor();
  await toolRow.getByRole("button",{name:"Revoke"}).click();
  await toolRow.getByText("Ask before use",{exact:false}).waitFor();
  await page.getByRole("button",{name:"Back to chat"}).click();
  await send("What can we merge?");
  await page.getByRole("button",{name:"Allow lookup"}).waitFor();
  await page.getByRole("button",{name:"Cancel",exact:true}).click();
  await page.waitForFunction(()=>[...document.querySelectorAll(".markdown-reply")].filter(el=>el.textContent.includes("Lookup not sent")).length>=2);
  assert.equal(calls.length,15);

  await page.getByRole("button",{name:"AI model settings"}).click();
  await page.getByRole("tab",{name:"Privacy"}).click();
  await page.getByLabel("Private mode (on-device model only)").check();
  await page.getByRole("button",{name:"Back to chat"}).click();
  await send(question);
  await page.getByText(/This request stays on your device/).waitFor();
  assert.equal(calls.length,15);
  await page.setViewportSize({width:1440,height:900});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,"No desktop horizontal overflow");
  console.log("PASS production Chromium: mobile demo chat, lookup denial sends nothing, consent, sourced branch review, natural follow-up, exact branch selection, Settings permission/revocation, private mode blocking public research and unsigned provider access. Mock GitHub responses, no model calls or remote mutations.");
}finally{await browser?.close();}
