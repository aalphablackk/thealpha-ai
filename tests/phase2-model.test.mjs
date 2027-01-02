import test from "node:test";
import assert from "node:assert/strict";
import { configuredProviders, modelChat, parseModelRequest } from "../worker/modelGateway.ts";
import { readModelStream } from "../src/modelStream.ts";
import { modelHistory } from "../src/modelHistory.ts";
import { route } from "../worker/index.ts";

const encoder=new TextEncoder(), env={GROQ_API_KEY:"test-key",GROQ_MODEL:"sample-groq",GEMINI_API_KEY:"test-key-two",GEMINI_MODEL:"sample-gemini"};
const req = (body, options={}) => new Request("https://example.test/model/chat",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),...options});
const payload={provider:"groq",messages:[{role:"user",content:"Hello"}]};
const sse=(...lines)=>new Response(lines.join("\n\n")+"\n\n",{headers:{"Content-Type":"text/event-stream"}});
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
  const bytes=encoder.encode(delta("🌎 hi")+"\n\ndata: [DONE]\n\n");
  const stream=new ReadableStream({start(c){for(const byte of bytes)c.enqueue(Uint8Array.of(byte));c.close();}});
  assert.equal(await readModelStream(stream,()=>{}),"🌎 hi");
  await assert.rejects(readModelStream(sse(delta("partial")).body,()=>{}),/incomplete/i);
  await assert.rejects(readModelStream(sse(delta("partial"),'data: {"choices":[{"finish_reason":"content_filter"}]}',"data: [DONE]").body,()=>{}),/finish/i);
});
test("aborting a stalled stream cancels it; incomplete text is not returned", async()=>{
  let cancelled=false;
  const control=new AbortController();
  const stream=new ReadableStream({start(c){c.enqueue(encoder.encode(delta("partial")+"\n\n"));},cancel(){cancelled=true;}});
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
  assert.match(query,/SUM\(count\).*<30.*count<\? RETURNING count/);
  assert.equal(params[3],30);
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
const newEnv={
  ...env,CLOUDFLARE_ACCOUNT_ID:"0123456789abcdef0123456789abcdef",CLOUDFLARE_API_TOKEN:"sandbox-token",
  CLOUDFLARE_MODEL:"@cf/openai/gpt-oss-20b",CLOUDFLARE_FREE_PLAN_CONFIRMED:"true",
  OPENROUTER_API_KEY:"sandbox-router-key",OPENROUTER_MODEL:"openrouter/free"
};
test("new free-only adapters require explicit plan attestation, exact allowlisted Cloudflare model and free router slug",()=>{
  assert.deepEqual(configuredProviders(newEnv).map(x=>x.id),["groq","gemini","cloudflare","openrouter"]);
  for(const bad of [
    {CLOUDFLARE_FREE_PLAN_CONFIRMED:"false"},
    {CLOUDFLARE_ACCOUNT_ID:"../evil"},
    {CLOUDFLARE_MODEL:"@cf/zai-org/glm-5.3"},
    {CLOUDFLARE_API_TOKEN:""},
  ]) assert.ok(!configuredProviders({...newEnv,...bad}).some(x=>x.id==="cloudflare"));
  for(const model of ["openrouter/auto","openai/gpt-5","openrouter/free:paid","https://bad.com"]) {
    assert.ok(!configuredProviders({...newEnv,OPENROUTER_MODEL:model}).some(x=>x.id==="openrouter"));
  }
  assert.ok(configuredProviders({...newEnv,OPENROUTER_MODEL:"example/example:free"}).some(x=>x.id==="openrouter"));
});
test("free adapters reject unsafe config before quota and network",async()=>{
  for(const [provider,change] of [["cloudflare",{CLOUDFLARE_FREE_PLAN_CONFIRMED:"false"}],["openrouter",{OPENROUTER_MODEL:"paid/model"}]]) {
    const denied=await modelChat(req({...payload,provider}),{...newEnv,...change},async()=>assert.fail("quota"),async()=>assert.fail("network"));
    assert.equal(denied.status,503);
    assert.equal((await denied.json()).retryable,false);
  }
});
test("free-only provider requests use fixed official endpoints, server keys and zero price ceilings",async()=>{
  for(const provider of ["cloudflare","openrouter"]) {
    const response=await modelChat(req({...payload,provider}),newEnv,async()=>true,async(url,init)=>{
      assert.equal(url,provider==="cloudflare"?"https://api.cloudflare.com/client/v4/accounts/0123456789abcdef0123456789abcdef/ai/v1/chat/completions":"https://openrouter.ai/api/v1/chat/completions");
      assert.equal(init.headers.Authorization,provider==="cloudflare"?"Bearer sandbox-token":"Bearer sandbox-router-key");
      assert.equal(init.redirect,"error");
      const body=JSON.parse(init.body);
      assert.equal(body.model,provider==="cloudflare"?"@cf/openai/gpt-oss-20b":"openrouter/free");
      assert.equal(body.max_tokens,4096);
      assert.equal(body.stream,true);
      if(provider==="openrouter")assert.deepEqual(body.provider,{max_price:{prompt:0,completion:0,request:0,image:0},require_parameters:true});
      return sse(delta("Free answer"), 'data: {"choices":[{"finish_reason":"stop"}]}', "data: [DONE]");
    });
    assert.equal(response.status,200);
    assert.equal(await readModelStream(response.body,()=>{}),"Free answer");
  }
});
test("automatic fallback uses each approved configured provider once in stable order",async()=>{
  const {requestWithFallback,ProviderRequestError}=await import("../src/providerFallback.ts");
  const ids=["groq","gemini","cloudflare","openrouter"], attempted=[], notified=[];
  const result=await requestWithFallback({
    automatic:true,enabled:true,primary:"groq",configured:[...ids].reverse().map(id=>({id})),
    consented:new Set(ids),signal:new AbortController().signal,
    ask:async(id,onText)=>{attempted.push(id);if(id!=="openrouter")throw new ProviderRequestError("temporary",true);onText("Answer");return "Answer";},
    onText:text=>assert.equal(text,"Answer"),onFallback:(previous,next)=>notified.push([previous,next])
  });
  assert.deepEqual(attempted,ids);
  assert.deepEqual(notified,[["groq","gemini"],["gemini","cloudflare"],["cloudflare","openrouter"]]);
  assert.deepEqual(result,{answer:"Answer",provider:"openrouter",usedFallback:true});
});
test("fallback never contacts unconsented providers, stops on partial output, manual choice, budget/auth errors or cancellation",async()=>{
  const {requestWithFallback,ProviderRequestError}=await import("../src/providerFallback.ts");
  const ids=["groq","gemini","cloudflare","openrouter"], attempts=[], controller=new AbortController();
  const base={automatic:true,enabled:true,primary:"groq",configured:ids.map(id=>({id})),
    consented:new Set(["groq","cloudflare"]),signal:controller.signal,onText:()=>{},onFallback:()=>{},
    ask:async(id)=>{attempts.push(id);if(id==="groq")throw new ProviderRequestError("temporary",true);return "ok"}
  };
  assert.equal((await requestWithFallback(base)).provider,"cloudflare");
  assert.deepEqual(attempts,["groq","cloudflare"]);
  for(const change of [
    {automatic:false},{enabled:false},{consented:new Set(["groq"])},
    {ask:async(id,onText)=>{attempts.push(id);onText("partial");throw new ProviderRequestError("temporary",true)}},
    {ask:async(id)=>{attempts.push(id);throw new ProviderRequestError("budget",false)}},
    {ask:async(id)=>{attempts.push(id);controller.abort();throw new ProviderRequestError("temporary",true)}},
  ]) {
    attempts.length=0;await assert.rejects(requestWithFallback({...base,...change}));
    assert.deepEqual(attempts,["groq"]);
  }
  await assert.rejects(requestWithFallback({...base,consented:new Set(),signal:new AbortController().signal,ask:()=>assert.fail()}),/consent/);
});

test("SSE accepts one >64KB network chunk containing many bounded events, without losing text",async()=>{
  const frames=Array.from({length:400},()=> "data: "+JSON.stringify({choices:[{delta:{content:"x",reasoning:"r".repeat(200)}}]})+"\n\n");
  const raw=frames.join("")+'data: {"choices":[{"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n';
  assert.ok(encoder.encode(raw).length>64000);
  assert.equal(await readModelStream(new Response(raw).body,()=>{}),"x".repeat(400));
});
test("SSE accepts multiline data and CRLF, bare CR, split UTF8 and boundary fragments",async()=>{
  const raw=': heartbeat\r\n\r\ndata: {"choices":\r\ndata: [{"delta":{"content":"🌎 hi "}}]}\r\n\r\ndata: {"choices":[{"delta":{"content":"there"}}]}\r\rdata: [DONE]\r\r';
  const bytes=encoder.encode(raw);
  const stream=new ReadableStream({start(c){for(const byte of bytes)c.enqueue(Uint8Array.of(byte));c.close();}});
  assert.equal(await readModelStream(stream,()=>{}),"🌎 hi there");
});
test("SSE rejects invalid JSON, oversized single event or residual, while preserving preceding complete event",async()=>{
  for(const tail of [
    'data: {broken}\n\n',
    'data: '+ 'x'.repeat(64001)+'\n\n',
    'data: '+'x'.repeat(33000)+'\ndata: '+'y'.repeat(33000)+'\n\n',
    'x'.repeat(64001)
  ]) {
    let last="";
    await assert.rejects(readModelStream(new Response(delta("before")+"\n\n"+tail).body,value=>last=value),/Invalid provider stream/);
    assert.equal(last,"before");
  }
});
test("continuation sends bounded trailing text and exact overlap is removed without losing leading spaces",async()=>{
  const {continuationMessages,mergeContinuation}=await import("../src/continuation.ts");
  const prefix="The original answer starts here. df = pd.read_csv('";
  const continuation="df = pd.read_csv('file.csv')\nprint(df.head())";
  assert.equal(mergeContinuation(prefix,continuation),"The original answer starts here. df = pd.read_csv('file.csv')\nprint(df.head())");
  assert.equal(mergeContinuation("one sentence"," and another"),"one sentence and another");
  assert.equal(mergeContinuation("one sentence","one sentence"),"one sentence");
  const messages=continuationMessages("How can I build ML?", "x".repeat(10000)+"ending");
  assert.equal(messages.length,3);
  assert.equal(messages[1].content.length,3200);
  assert.ok(messages[1].content.endsWith("ending"));
  assert.equal(parseModelRequest({provider:"gemini",messages}).messages.length,3);
  assert.throws(()=>continuationMessages("hello","gsk_secretverylongcredential"),/credentials/);
  assert.throws(()=>mergeContinuation("x".repeat(23999),"abc"),/maximum length/);
  assert.throws(()=>mergeContinuation("Unique introduction for a technical answer. "+"x".repeat(3400),"Unique introduction for a technical answer."),/restarted/);
});
test("smart detailed automatic routing can fail back to approved Groq before output",async()=>{
  const {requestWithFallback,ProviderRequestError}=await import("../src/providerFallback.ts");
  const seen=[];
  const result=await requestWithFallback({
    primary:"gemini",automatic:true,detailed:true,enabled:true,
    configured:[{id:"groq"},{id:"gemini"},{id:"cloudflare"}],consented:new Set(["groq","gemini","cloudflare"]),signal:new AbortController().signal,
    ask:async id=>{seen.push(id);if(id==="gemini")throw new ProviderRequestError("temporary",true);return "ok"},
    onText:()=>{},onFallback:()=>{}
  });
  assert.deepEqual(seen,["gemini","groq"]);
  assert.equal(result.provider,"groq");
});

test("voice reply style is narrowly validated and makes spoken prompt concise without weakening permissions",async()=>{
  assert.throws(()=>parseModelRequest({...payload,replyStyle:"arbitrary system prompt"}),/Invalid reply style/);
  let quota=0;
  const response=await modelChat(req({...payload,replyStyle:"voice"}),env,async()=>{quota++;return true},async(url,init)=>{
    const body=JSON.parse(init.body);
    assert.match(body.messages[0].content,/Speak conversationally/);
    assert.match(body.messages[0].content,/cannot independently browse/);
    assert.deepEqual(body.messages.slice(1),payload.messages);
    assert.equal(body.max_completion_tokens,4096);
    return sse(delta("A voice-friendly answer"),"data: [DONE]");
  });
  assert.equal(response.status,200);assert.equal(quota,1);
  assert.equal(await readModelStream(response.body,()=>{}),"A voice-friendly answer");
});
