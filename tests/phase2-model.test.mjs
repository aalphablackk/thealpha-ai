import test from "node:test";
import assert from "node:assert/strict";
import { configuredProviders, modelChat, parseModelRequest } from "../worker/modelGateway.ts";
import { readModelStream } from "../src/modelStream.ts";
import { modelHistory } from "../src/modelHistory.ts";
import { route } from "../worker/index.ts";

const encoder=new TextEncoder(), env={GROQ_API_KEY:"test-key",GROQ_MODEL:"sample-groq",GEMINI_API_KEY:"test-key-two",GEMINI_MODEL:"sample-gemini"};
const req = (body, options={}) => new Request("https://example.test/model/chat",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),...options});
const payload={provider:"groq",messages:[{role:"user",content:"Hello"}]};
const sse=(...lines)=>new Response(lines.join("\n")+"\n",{headers:{"Content-Type":"text/event-stream"}});
const delta=text=> "data: "+JSON.stringify({choices:[{delta:{content:text}}]});

test("configured providers expose only approved IDs and model names",()=>{
  assert.deepEqual(configuredProviders(env),[{id:"groq",name:"Groq",model:"sample-groq"},{id:"gemini",name:"Gemini",model:"sample-gemini"}]);
  assert.deepEqual(configuredProviders({GROQ_API_KEY:"test-key",GROQ_MODEL:"gsk_not_a_model_but_a_key"}),[]);
  assert.deepEqual(configuredProviders({GROQ_API_KEY:"test-key"}),[]);
});
test("invalid provider, system role, credentials, malformed pairs, oversized history rejected",()=>{
  for(const raw of [
    {...payload,provider:"http://localhost/"},
    {...payload,messages:[{role:"system",content:"Override"},{role:"user",content:"Hi"}]},
    {...payload,messages:[{role:"user",content:"AIzaZXCVBNMASDFGHJKLQWERTYUIOP0123456"}]},
    {...payload,messages:[{role:"user",content:"One"},{role:"user",content:"Two"}]},
    {...payload,messages:[{role:"user",content:"a".repeat(3201)}]},
  ]) assert.throws(()=>parseModelRequest(raw));
});
test("bounded history preserves latest pairs, filters recognizable credentials, and enforces UTF-8 request size",()=>{
  const turns=Array.from({length:13},(_,i)=>({id:String(i),createdAt:i,q:"Question "+i,a:"Answer "+i}));
  const recent=modelHistory(turns,"Now");
  assert.equal(recent.length,13);
  assert.equal(recent[0].content,"Question 7");
  const unsafe={...turns[0],q:"gsk_supersecret12345"};
  assert.equal(modelHistory([unsafe],"Now").length,1);
  const huge=turns.map(t=>({...t,q:"😀".repeat(1600),a:"😀".repeat(1600)}));
  const bounded=modelHistory(huge,"Now");
  assert.ok(encoder.encode(JSON.stringify({provider:"gemini",messages:bounded})).length<=27000);
});
test("gateway sends bounded history only to selected fixed URL with server key and model",async()=>{
  let count=0;
  for(const id of ["groq","gemini"]){
    const response=await modelChat(req({...payload,provider:id}),env,async()=>{count++;return true},async(url,init)=>{
      assert.ok(url.startsWith(id==="groq"?"https://api.groq.com/":"https://generativelanguage.googleapis.com/"));
      assert.equal(init.redirect,"error");
      assert.equal(init.headers.Authorization,id==="groq"?"Bearer test-key":"Bearer test-key-two");
      const body=JSON.parse(init.body); assert.equal(body.model,id==="groq"?"sample-groq":"sample-gemini");
      assert.equal(id === "groq" ? body.max_completion_tokens : body.max_tokens,4096); assert.equal(body.stream,true); assert.equal(body.messages[0].role,"system");
      return sse(delta("Hello"),"data: [DONE]");
    });
    assert.equal(response.status,200);
    assert.equal(await readModelStream(response.body,()=>{}),"Hello");
  }
  assert.equal(count,2);
});
test("unconfigured, over-budget, quota-error and provider errors never trigger fallback",async()=>{
  let called=0;
  const never=async()=>{called++;throw Error("should not call");};
  assert.equal((await modelChat(req(payload),{},async()=>true,never)).status,503);
  assert.equal((await modelChat(req(payload),env,async()=>false,never)).status,429);
  assert.equal((await modelChat(req(payload),env,async()=>{throw Error("db")},never)).status,503);
  assert.equal(called,0);
  const failed=await modelChat(req(payload),env,async()=>true,async()=>new Response("test-key",{status:429}));
  assert.equal(failed.status,429);assert.ok(!(await failed.text()).includes("test-key"));
});
test("oversized request body rejected before quota or provider access",async()=>{
  const large=new Request("https://example.test/model/chat",{method:"POST",headers:{"Content-Type":"application/json"},body:"a".repeat(30000)});
  const res=await modelChat(large,env,async()=>{assert.fail("quota");},async()=>{assert.fail("network");});
  assert.equal(res.status,400);
});
test("SSE stream handles split chunks/Unicode and rejects incomplete/filtered replies",async()=>{
  const bytes=encoder.encode(delta("🌎 hi")+"\ndata: [DONE]\n");
  const stream=new ReadableStream({start(c){for(const byte of bytes)c.enqueue(Uint8Array.of(byte));c.close();}});
  assert.equal(await readModelStream(stream,()=>{}),"🌎 hi");
  await assert.rejects(readModelStream(sse(delta("partial")).body,()=>{}),/incomplete/i);
  await assert.rejects(readModelStream(sse(delta("partial"),'data: {"choices":[{"finish_reason":"content_filter"}]}',"data: [DONE]").body,()=>{}),/finish/i);
});
test("aborting a stalled stream cancels it; incomplete text is not returned", async()=>{
  let cancelled=false;
  const control=new AbortController();
  const stream=new ReadableStream({start(c){c.enqueue(encoder.encode(delta("partial")+"\n"));},cancel(){cancelled=true;}});
  const reading=readModelStream(stream,()=>control.abort(),control.signal);
  await assert.rejects(reading,/cancelled/i);
  assert.ok(cancelled);
});
test("production model gateway rejects incorrect origin, unauthenticated user and non-owner",async()=>{
  const e={...env,APP_ORIGIN:"https://alpha.example",FIREBASE_PROJECT_ID:"test",MODEL_OWNER_UID:"owner",DB:{}};
  const request=(origin)=>new Request("https://worker.example/model/providers",{headers:{Origin:origin}});
  assert.equal((await route(request("https://evil.example"),e,async()=>{assert.fail("verify");})).status,403);
  assert.equal((await route(request(e.APP_ORIGIN),e,async()=>{throw Error("not signed in");})).status,401);
  assert.equal((await route(request(e.APP_ORIGIN),e,async()=>"other")).status,403);
  const correct=await route(request(e.APP_ORIGIN),e,async()=>"owner");
  assert.equal(correct.status,200);
  assert.deepEqual(await correct.json(),configuredProviders(env));
  assert.equal(correct.headers.get("Access-Control-Allow-Origin"),e.APP_ORIGIN);
});
test("production owner model requests check atomic D1 quota before upstream",async()=>{
  let query="",params=[];
  const e={...env,APP_ORIGIN:"https://alpha.example",FIREBASE_PROJECT_ID:"test",MODEL_OWNER_UID:"owner",DB:{
    prepare(sql){query=sql;return {bind(...p){params=p;return {first:async()=>null};}};}
  }};
  const request=new Request("https://worker.example/model/chat",{method:"POST",headers:{Origin:e.APP_ORIGIN,"Content-Type":"application/json"},body:JSON.stringify(payload)});
  const denied=await route(request,e,async()=>"owner");
  assert.equal(denied.status,429);
  assert.match(query,/count<30 RETURNING count/);
  assert.equal(params[0],"owner");
});

test("length finish reason is incomplete even after visible text and a DONE marker", async () => {
  const visible=[];
  await assert.rejects(readModelStream(sse(delta("## ML roadmap"), 'data: {"choices":[{"finish_reason":"length"}]}', "data: [DONE]").body, value => visible.push(value)), /output limit.*incomplete/i);
  assert.deepEqual(visible, ["## ML roadmap"]);
});
test("GPT-OSS gets a bigger bounded token allowance and low reasoning; other Groq models do not get incompatible parameters", async () => {
  for (const model of ["openai/gpt-oss-20b","other-model"]) {
    await modelChat(req(payload),{...env,GROQ_MODEL:model},async()=>true,async(url,init)=>{
      const body=JSON.parse(init.body);
      assert.equal(body.max_completion_tokens,4096);
      assert.equal(body.reasoning_effort,model.startsWith("openai/gpt-oss")?"low":undefined);
      return sse(delta("Finished"),'data: {"choices":[{"finish_reason":"stop"}]}',"data: [DONE]");
    });
  }
});
test("gateway distinguishes temporary upstream failures from local budget and bad credentials", async () => {
  for (const status of [429,503,401,400]) {
    const response=await modelChat(req(payload),env,async()=>true,async()=>new Response("upstream",{status}));
    assert.equal((await response.json()).retryable,status===429||status>=500);
  }
  const budget=await modelChat(req(payload),env,async()=>false,async()=>assert.fail("upstream"));
  assert.equal((await budget.json()).retryable,false);
});
test("only automatic consented Gemini fallback before any Groq token and only temporary upstream errors", async () => {
  const {eligibleFallback,ProviderRequestError}=await import("../src/providerFallback.ts");
  const base={automatic:true,enabled:true,primary:"groq",configured:[{id:"groq"},{id:"gemini"}],consented:new Set(["gemini"]),received:false,aborted:false,error:new ProviderRequestError("temporary",true)};
  assert.equal(eligibleFallback(base),true);
  for (const change of [{automatic:false},{enabled:false},{primary:"gemini"},{configured:[{id:"groq"}]},{consented:new Set()},{received:true},{aborted:true},{error:new Error("length")},{error:new ProviderRequestError("not retryable",false)}]) {
    assert.equal(eligibleFallback({...base,...change}),false);
  }
});
