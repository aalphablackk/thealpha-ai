// Optional Chromium smoke: node tests/invitations-ui.smoke.mjs
import assert from "node:assert/strict";
import { mkdtemp,readFile,rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join,resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { build } from "vite";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)(process.env.ALPHA_PLAYWRIGHT_MODULE || "playwright");
import { route } from "../worker/index.ts";
import { vercelGateway } from "../server/vercelGateway.mjs";

const dir=await mkdtemp(join(tmpdir(),"alpha-invites-ui-"));
const sql=new DatabaseSync(":memory:");
sql.exec(await readFile(new URL("../worker/schema.sql",import.meta.url),"utf8"));
const DB={prepare(query){const stmt=sql.prepare(query);return {run:async()=>stmt.run(),all:async()=>({results:stmt.all()}),bind(...args){return {first:async()=>stmt.get(...args)??null};}};}};
const app="https://alpha.example",worker="https://alpha.test.workers.dev";
let browser;
try{
  await build({configFile:false,define:{"process.env.NODE_ENV":JSON.stringify("production"),"import.meta.env.VITE_VERCEL_PROXY":JSON.stringify("true")},
    build:{outDir:dir,emptyOutDir:true,lib:{entry:resolve("tests/invitations-ui.entry.tsx"),name:"InvitationsUI",formats:["iife"],fileName:()=>"smoke.js",cssFileName:"smoke"}}});
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||"/usr/bin/chromium",args:["--no-sandbox"]});
  const page=await browser.newPage({viewport:{width:390,height:844}});
  let uid="owner";
  await page.route(app+"/**",async control=>{
    const req=control.request();const target=new URL(req.url());
    if(target.pathname==="/api/alpha"){
      const response=await vercelGateway(new Request(req.url(),{method:req.method(),headers:await req.allHeaders(),...(req.postData()?{body:req.postData()}: {})}),
        {ALPHA_WORKER_URL:worker,ALPHA_WORKER_APP_ORIGIN:app,ALPHA_VERCEL_ORIGIN:app,ALPHA_VERCEL_FREE_PROVIDERS:"true"},
        (url,init)=>route(new Request(url,init),{DB,MODEL_OWNER_UID:"owner",FIREBASE_PROJECT_ID:"test",APP_ORIGIN:app},async()=>uid));
      return control.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
    }
    if(target.pathname==="/smoke.js")return control.fulfill({contentType:"application/javascript",body:await readFile(join(dir,"smoke.js"))});
    if(target.pathname==="/smoke.css")return control.fulfill({contentType:"text/css",body:await readFile(join(dir,"smoke.css"))});
    return control.fulfill({contentType:"text/html",body:'<!doctype html><html><head><link rel="stylesheet" href="/smoke.css"></head><body><main id="root"></main><script src="/smoke.js"></script></body></html>'});
  });
  await page.goto(app);
  await page.getByRole("tab",{name:"Invitations"}).click();
  await page.getByPlaceholder("e.g. My second account").fill("Second account");
  await page.getByRole("button",{name:"Create invitation link"}).click();
  const link=page.getByLabel("Invitation link");
  await link.waitFor();assert.match(await link.inputValue(),/^https:\/\/alpha.example\/#invite=[a-f0-9]{64}$/);
  await page.getByText("Waiting for redemption",{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,"No mobile horizontal overflow");
  await page.getByRole("button",{name:"Revoke",exact:true}).click();
  await page.getByRole("button",{name:"Confirm revoke"}).click();
  await page.getByText("Revoked",{exact:true}).waitFor();
  uid="unapproved";await page.reload();
  await page.getByText("Provider settings",{exact:true}).waitFor();
  assert.equal(await page.getByRole("tab",{name:"Invitations"}).count(),0);
  console.log("PASS Chromium: mobile Settings owner invitation creation, link presentation, confirmation/revocation and non-owner absence. Synthetic authentication; no real provider calls.");
}finally{await browser?.close();sql.close();await rm(dir,{recursive:true,force:true});}
