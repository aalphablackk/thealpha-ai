import test from "node:test";
import assert from "node:assert/strict";
import { configuredProviders, modelChat } from "../worker/modelGateway.ts";
import { route } from "../worker/index.ts";
import { readModelStream } from "../src/modelStream.ts";

const model = "@cf/openai/gpt-oss-20b";
const payload = {provider:"cloudflare", messages:[{role:"user", content:"Hello"}]};
const origin = "https://alpha.example";
const request = () => new Request("https://worker.example/model/chat",{
  method:"POST",headers:{"Content-Type":"application/json",Origin:origin},body:JSON.stringify(payload),
});
const reply = () => new Response('data: {"choices":[{"delta":{"content":"Hello"}}]}\n\ndata: {"choices":[{"finish_reason":"stop","delta":{}}]}\n\ndata: [DONE]\n\n').body;
const native = (run) => ({CLOUDFLARE_MODEL:model,CLOUDFLARE_FREE_PLAN_CONFIRMED:"true",AI:{run}});

test("native Workers AI requires free plan attestation, approved model, and binding, not a REST key",() => {
  const env = native(async()=>reply());
  assert.deepEqual(configuredProviders(env),[{id:"cloudflare",name:"Cloudflare Workers AI",model}]);
  assert.deepEqual(configuredProviders({...env,CLOUDFLARE_FREE_PLAN_CONFIRMED:"false"}),[]);
  assert.deepEqual(configuredProviders({...env,CLOUDFLARE_MODEL:"unapproved-model"}),[]);
  assert.deepEqual(configuredProviders({...env,AI:undefined}),[]);
});

test("native route uses the binding, not external fetch, and streams an answer",async()=>{
  let count=0;
  const env=native(async(id,params)=>{
    count++;
    assert.equal(id,model);
    assert.equal(params.stream,true);
    assert.equal(params.max_tokens,4096);
    assert.equal(params.messages[0].role,"system");
    assert.deepEqual(params.messages.slice(1),payload.messages);
    return reply();
  });
  const result=await modelChat(request(),env,async()=>true,async()=>assert.fail("must not fetch REST"));
  assert.equal(result.status,200);
  assert.equal(await readModelStream(result.body,()=>{}),"Hello");
  assert.equal(count,1);
});

test("native binding cannot bypass daily quota or fail into paid APIs",async()=>{
  let called=0;
  const env=native(async()=>{called++;throw Error("private upstream error");});
  const never=async()=>assert.fail("must not fetch REST");
  assert.equal((await modelChat(request(),env,async()=>false,never)).status,429);
  assert.equal(called,0);
  const response=await modelChat(request(),env,async()=>true,never);
  assert.equal(response.status,503);
  assert.doesNotMatch(await response.text(),/private upstream error/);
  assert.equal(called,1);
  const bad=await modelChat(request(),native(async()=>({response:"unexpected"})),async()=>true,never);
  assert.equal(bad.status,502);
});

test("owner-only production route exposes the native provider and rejects other accounts",async()=>{
  const env={...native(async()=>reply()),APP_ORIGIN:origin,FIREBASE_PROJECT_ID:"alpha",MODEL_OWNER_UID:"owner",DB:{}};
  const r=()=>new Request("https://worker.example/model/providers",{headers:{Origin:origin}});
  assert.equal((await route(r(),env,async()=>"other")).status,403);
  const allowed=await route(r(),env,async()=>"owner");
  assert.equal(allowed.status,200);
  assert.equal((await allowed.json())[0].id,"cloudflare");
});
