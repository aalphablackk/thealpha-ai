import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { configuredProviders, modelChat, parseModelRequest, openAIBudgetStatus } from "../worker/modelGateway.ts";
import { d1PaidBudget, monthlyLimit, reportedUsage, estimateCharge, utcMonth } from "../worker/openaiBudget.ts";
import { localPaidBudget } from "../server/localPaidBudget.mjs";
import { readModelStream } from "../src/modelStream.ts";
import { resolveProvider, fallbackProviders } from "../src/providerPreference.ts";
import { ProviderRequestError, requestWithFallback } from "../src/providerFallback.ts";
import { route } from "../worker/index.ts";

const env = { OPENAI_PAID_ENABLED:"true", OPENAI_MODEL:"gpt-6-luna", OPENAI_API_KEY:"fixture-only", OPENAI_MONTHLY_BUDGET_USD:"15" };
const body = {provider:"openai",messages:[{role:"user",content:"Explain loops."}],paidOptIn:true};
const req = (data=body)=>new Request("https://worker.example/model/chat", {method:"POST",headers:{"Content-Type":"application/json",Origin:"https://alpha.example"},body:JSON.stringify(data)});
const frame = event=>"data: "+JSON.stringify(event)+"\r\n\r\n";
const delta = value=>({type:"response.output_text.delta",delta:value});
const done = (type="response.completed", changes={})=>({type,response:{
  status:type==="response.completed"?"completed":"incomplete",model:env.OPENAI_MODEL,service_tier:"default",usage:{input_tokens:200,output_tokens:100}, ...changes
}});
const stream = (...events) => new Response(events.map(frame).join(""),{headers:{"Content-Type":"text/event-stream"}});
const never = async()=>assert.fail("No upstream call allowed.");
function dbSetup() {
  const db=new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../worker/schema.sql", import.meta.url),"utf8"));
  const DB={ prepare(sql) { const stmt=db.prepare(sql); return {bind(...params) { return {first:async()=>stmt.get(...params)??null,run:async()=>stmt.run(...params)}; }}; }};
  return {db,DB,ledger:d1PaidBudget(DB,"owner")};
}

test("paid OpenAI is absent unless explicitly enabled with approved model, key and bounded budget",()=>{
  assert.equal(configuredProviders(env).find(p=>p.id==="openai").paid,true);
  for(const change of [
    {OPENAI_PAID_ENABLED:"false"},{OPENAI_PAID_ENABLED:undefined},{OPENAI_API_KEY:""},{OPENAI_MODEL:"unpriced-model"},
    {OPENAI_MODEL:"gpt-live-1.2"},{OPENAI_MONTHLY_BUDGET_USD:""},{OPENAI_MONTHLY_BUDGET_USD:"101"},{OPENAI_MONTHLY_BUDGET_USD:"NaN"}
  ]) assert.equal(configuredProviders({...env,...change}).some(p=>p.id==="openai"),false);
  for(const input of [null,"0","1e3","Infinity","-2","0.001","100.01"]) assert.equal(monthlyLimit(input),null);
  assert.equal(monthlyLimit("15.25"),15_250_000);
});

test("free auto routing and fallback cannot accidentally spend OpenAI credit",async()=>{
  const configured=[{id:"openai",paid:true},{id:"gemini"},{id:"groq"}];
  assert.equal(resolveProvider("auto",configured),"groq");
  assert.equal(resolveProvider("auto",configured,true),"gemini");
  assert.equal(resolveProvider("auto",configured.slice(0,1)),"");
  assert.equal(resolveProvider("openai",configured),"openai");
  assert.deepEqual(fallbackProviders("groq",configured),["gemini"]);
  const calls=[];
  await assert.rejects(requestWithFallback({
    automatic:true,enabled:true,primary:"groq",configured,consented:new Set(configured.map(p=>p.id)),
    signal:new AbortController().signal,ask:async id=>{calls.push(id);throw new ProviderRequestError("test",true);},
    onText:()=>{},onFallback:()=>{}
  }));
  assert.deepEqual(calls,["groq","gemini"]);
});

test("paid request requires explicit boolean and excludes key-shaped inputs before quota",async()=>{
  for(const bad of [{...body,paidOptIn:undefined},{...body,paidOptIn:"true"},
    {...body,messages:[{role:"user",content:"sk-proj-fixture_only_123456789"}]},
    {...body,messages:[{role:"user",content:"sk-svcacct-fixture_only_123456789"}]}]){
    assert.throws(()=>parseModelRequest(bad));
    assert.equal((await modelChat(req(bad),env,never,never)).status,400);
  }
  assert.equal((await modelChat(req(),{...env,OPENAI_PAID_ENABLED:"false"},never,never)).status,503);
  assert.equal((await modelChat(req(),env,async()=>true,never)).status,503);
});

test("Responses text adapter uses only fixed endpoint, standard tier, bounded text and no storage or tools",async()=>{
  const {db,ledger}=dbSetup();
  try {
    const answer=await modelChat(req(),env,async()=>true,async(url,init)=>{
      assert.equal(url,"https://api.openai.com/v1/responses");
      assert.equal(init.redirect,"error");
      assert.equal(init.headers.Authorization,"Bearer fixture-only");
      const payload=JSON.parse(init.body);
      assert.equal(payload.model,env.OPENAI_MODEL);
      assert.deepEqual(payload.input,body.messages);
      assert.equal(payload.store,false);
      assert.equal(payload.stream,true);
      assert.equal(payload.service_tier,"default");
      assert.equal(payload.max_output_tokens,4096);
      assert.deepEqual(payload.tools,[]);
      assert.match(payload.instructions,/cannot independently browse/);
      // Chunk-level Unicode and CRLF fragmentation.
      const bytes=new TextEncoder().encode([delta("Hello 🌍"),{type:"response.reasoning_text.delta",delta:"PRIVATE REASONING"},done()].map(frame).join(""));
      return new Response(new ReadableStream({start(c){for(const b of bytes)c.enqueue(Uint8Array.of(b));c.close();}}),{headers:{"Content-Type":"text/event-stream"}});
    },ledger);
    assert.equal(answer.status,200);
    assert.equal(await readModelStream(answer.body,()=>{}),"Hello 🌍");
    const status=await openAIBudgetStatus(env,ledger);
    assert.equal(status.reportedMicro,70);
    assert.equal(status.reservedMicro,0);
    assert.equal(status.inputTokens,200);
    assert.equal(status.outputTokens,100);
    assert.equal(status.settled,1);
    assert.ok(!JSON.stringify(status).includes("fixture-only"));
  } finally {db.close();}
});

test("incomplete, interrupted and failed Responses streams never claim complete; missing usage stays reserved",async()=>{
  const {db,ledger}=dbSetup();
  try {
    let visible="";
    const incomplete=await modelChat(req(),env,async()=>true,async()=>stream(delta("part "),done("response.incomplete",{incomplete_details:{reason:"max_output_tokens"}})),ledger);
    await assert.rejects(readModelStream(incomplete.body,value=>visible=value),/output limit/);
    assert.equal(visible,"part ");
    assert.equal((await openAIBudgetStatus(env,ledger)).settled,1);
    const stalled=await modelChat(req(),env,async()=>true,async()=>stream(delta("part"),{type:"response.output_text.done"}),ledger);
    await assert.rejects(readModelStream(stalled.body,()=>{}),/incomplete/);
    const previous=await openAIBudgetStatus(env,ledger);
    assert.ok(previous.reservedMicro>0);
    const failed=await modelChat(req(),env,async()=>true,async()=>new Response("PRIVATE FIXTURE",{status:429}),ledger);
    assert.equal(failed.status,429);
    assert.equal((await failed.json()).retryable,false);
    const after=await openAIBudgetStatus(env,ledger);
    assert.ok(after.reservedMicro>previous.reservedMicro);
    assert.equal(after.settled,1);
  } finally {db.close();}
});

test("D1 reservation is atomic, per owner and UTC month, with honest accounting of actual over-estimate",async()=>{
  const {db,DB,ledger}=dbSetup();
  try {
    const month="2026-12", cap=100;
    const [a,b]=await Promise.all([ledger.reserve(month,60,cap),ledger.reserve(month,60,cap)]);
    assert.equal(Number(!!a)+Number(!!b),1);
    const c=a??b;
    assert.equal((await ledger.snapshot(month,cap)).reservedMicro,60);
    await c.settle({micro:110,input:1,output:2});
    await c.settle({micro:110,input:1,output:2}); // idempotent closure
    assert.equal((await ledger.snapshot(month,cap)).reportedMicro,110);
    assert.equal((await ledger.snapshot(month,cap)).reservedMicro,0);
    assert.equal(await ledger.reserve(month,1,cap),null);
    assert.ok(await ledger.reserve("2027-01",10,cap));
    assert.ok(await d1PaidBudget(DB,"different").reserve(month,10,cap));
    assert.equal(utcMonth(new Date("2027-01-01T00:00:00.000Z")),"2027-01");
    assert.equal(reportedUsage("gpt-6-luna",{input_tokens:-1,output_tokens:12}),null);
    assert.ok(estimateCharge("gpt-6-luna","test",body.messages)>70);
  } finally {db.close();}
});

test("Worker entrypoint budget endpoint is owner-only; authenticated requests enforce D1 before upstream",async()=>{
  const {db,DB,ledger}=dbSetup(), originalFetch=globalThis.fetch;
  const workerEnv={...env,DB,APP_ORIGIN:"https://alpha.example",FIREBASE_PROJECT_ID:"fixture",MODEL_OWNER_UID:"owner"};
  try {
    let calls=0;
    globalThis.fetch=async(url)=>{calls++;assert.equal(url,"https://api.openai.com/v1/responses");return stream(delta("Answer"),done());};
    const get = (origin=workerEnv.APP_ORIGIN)=>new Request("https://worker.example/model/budget",{headers:{Origin:origin}});
    assert.equal((await route(get("https://evil.example"),workerEnv,never)).status,403);
    assert.equal((await route(get(),workerEnv,async()=>"other")).status,403);
    assert.equal((await route(get(),workerEnv,async()=>{throw Error();})).status,401);
    assert.equal((await route(get(),workerEnv,async()=>"owner")).status,200);
    const good=await route(req(),workerEnv,async()=>"owner");
    assert.equal(await readModelStream(good.body,()=>{}),"Answer");
    assert.equal(calls,1);
    const status=await (await route(get(),workerEnv,async()=>"owner")).json();
    assert.equal(status.reportedMicro,70);
    await ledger.reserve(utcMonth(),14_999_930,15_000_000);
    assert.equal((await route(req(),workerEnv,async()=>"owner")).status,429);
    assert.equal(calls,1);
  } finally {globalThis.fetch=originalFetch;db.close();}
});

test("local ledger persists on restart and missing/corrupt/locked states cannot reset reservations silently",async()=>{
  const dir=await mkdtemp(path.join(tmpdir(),"alpha-paid-test-"));
  try {
    const ledger=localPaidBudget(dir), month="2026-12", cap=100;
    const a=await ledger.reserve(month,80,cap);
    assert.ok(a);
    const restarted=localPaidBudget(dir);
    assert.equal(await restarted.reserve(month,21,cap),null);
    await a.settle({micro:20,input:2,output:3});
    assert.equal((await restarted.snapshot(month,cap)).reportedMicro,20);
    assert.ok(await restarted.reserve(month,75,cap));
    assert.equal(await restarted.reserve(month,6,cap),null);
    await mkdir(path.join(dir,".alpha-paid-budget.json.lock"));
    await assert.rejects(restarted.reserve(month,1,cap));
    await rm(path.join(dir,".alpha-paid-budget.json.lock"),{recursive:true});
    await writeFile(path.join(dir,".alpha-paid-budget.json"),"bad");
    await assert.rejects(restarted.reserve(month,1,cap));
  } finally {await rm(dir,{recursive:true,force:true});}
});
