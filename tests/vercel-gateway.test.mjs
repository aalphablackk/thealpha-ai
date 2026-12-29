import test from "node:test";
import assert from "node:assert/strict";
import {vercelGateway} from "../server/vercelGateway.mjs";
import {route} from "../worker/index.ts";
import {serviceOrigin,serviceUrl,VERCEL_PROXY} from "../src/serviceEndpoint.ts";
import {automationOrigin,automationClient} from "../src/automation/client.ts";
import {localFileIntent} from "../src/localFiles.ts";

const APP = "https://alpha.vercel.app", WORKER = "https://alpha.owner.workers.dev";
const FBASE = "https://thealpha--ai.web.app", token = "Bearer abc.def.ghi";
const env={ALPHA_WORKER_URL:WORKER,ALPHA_WORKER_APP_ORIGIN:FBASE,ALPHA_VERCEL_ORIGIN:APP};
function req(path, method="GET", body, overrides={}) {
  const {origin=APP,auth=token,host=APP,headers={},...rest}=overrides;
  return new Request(host + "/api/alpha?route="+encodeURIComponent(path),{
    method,body: body===undefined ? undefined : typeof body==="string" ? body : JSON.stringify(body),
    headers:{...(origin ? {Origin:origin}:{}),...(auth?{Authorization:auth}:{}),
      ...(body!==undefined?{"Content-Type":"application/json"}:{}),...headers},...rest
  });
}
const payload={provider:"groq",messages:[{role:"user",content:"hello"}]};
test("browser service endpoint accepts only fixed same-origin proxy or exact HTTPS origin",async()=>{
  assert.equal(serviceOrigin(undefined,true),VERCEL_PROXY);
  assert.equal(serviceOrigin("https://evil.example/foo"),"");
  assert.equal(serviceOrigin("https://user@evil.example"),"");
  assert.equal(serviceOrigin(WORKER),WORKER);
  assert.equal(serviceUrl(VERCEL_PROXY,"/model/chat"),"/api/alpha?route=%2Fmodel%2Fchat");
  assert.equal(automationOrigin(undefined,true),VERCEL_PROXY);
  const client=automationClient(VERCEL_PROXY,async()=>token.slice(7),async(url,init)=>{
    assert.equal(url,"/api/alpha?route=%2Fautomation%2Ftasks");
    assert.equal(init.headers.Authorization,token);
    return Response.json([]);
  });
  assert.deepEqual(await client.list(),[]);
});
test("proxy denies wrong origin, host, methods, missing auth, traversal and oversized inputs before upstream",async()=>{
  const never=()=>assert.fail("upstream called");
  for(const [request,status] of [
    [req("/model/providers","GET",undefined,{origin:"https://evil.example"}),403],
    [req("/model/providers","GET",undefined,{origin:null}),403],
    [req("/model/providers","GET",undefined,{host:"https://evil.vercel.app"}),403],
    [req("/model/chat","POST",payload,{origin:null}),403],
    [req("/model/providers","GET",undefined,{auth:null}),401],
    [req("/model/providers","GET",undefined,{auth:"Bearer not-jwt"}),401],
    [req("/model/quota","POST",{}),404],
    [req("https://evil.example"),404],
    [req("/../model/providers"),404],
    [req("/automation/tasks/../me","DELETE"),404],
    [req("/model/chat","GET"),404],
    [req("/model/chat","POST","x".repeat(28001)),400],
    [req("/me","PUT",{} ,{headers:{"Content-Type":"text/plain"}}),400],
  ]) assert.equal((await vercelGateway(request,env,never)).status,status);
  assert.equal((await vercelGateway(req("/model/providers"),{...env,ALPHA_WORKER_URL:"https://localhost"},never)).status,503);
});
test("proxy forwards the exact bearer, configured Worker origin and approved body; strips response cookies",async()=>{
  const response=await vercelGateway(req("/model/chat","POST",payload),env,async(url,init)=>{
    assert.equal(url,WORKER+"/model/chat");
    assert.deepEqual(init.headers,{Origin:FBASE,Authorization:token,"Content-Type":"application/json"});
    assert.equal(init.redirect,"error"); assert.deepEqual(JSON.parse(init.body),payload);
    return new Response("data: [DONE]\n\n",{headers:{"Content-Type":"text/event-stream","Set-Cookie":"secret","Location":"https://evil.example"}});
  });
  assert.equal(response.status,200);
  assert.equal(response.headers.get("Content-Type"),"text/event-stream");
  assert.equal(response.headers.get("Set-Cookie"),null);assert.equal(response.headers.get("Location"),null);
  assert.equal(response.headers.get("Cache-Control"),"no-store");
  assert.equal(await response.text(),"data: [DONE]\n\n");
});
test("direct free environment gateway requires verified owner and shared D1 quota; forwards only free credentials",async()=>{
  const config={...env,ALPHA_VERCEL_FREE_PROVIDERS:"true",GROQ_API_KEY:"server-only",GROQ_MODEL:"test-model",OPENAI_PAID_ENABLED:"true",OPENAI_API_KEY:"never-use",OPENAI_MODEL:"gpt-6-luna"};
  let calls=[];
  const fetcher=async(url,init)=>{
    calls.push(url);
    if(url===WORKER+"/model/providers"){assert.equal(init.headers.Authorization,token);return Response.json([]);}
    if(url===WORKER+"/model/quota"){assert.equal(init.headers.Authorization,token);assert.equal(init.method,"POST");return Response.json({claimed:true});}
    assert.equal(url,"https://api.groq.com/openai/v1/chat/completions");
    assert.equal(init.headers.Authorization,"Bearer server-only");
    assert.ok(!init.body.includes("server-only"));
    return new Response("data: [DONE]\n\n",{headers:{"Content-Type":"text/event-stream"}});
  };
  let result=await vercelGateway(req("/model/providers"),config,fetcher);
  assert.deepEqual(await result.json(),[{id:"groq",name:"Groq",model:"test-model"}]);
  calls=[];
  result=await vercelGateway(req("/model/chat","POST",payload),config,fetcher);
  assert.equal(result.status,200);
  assert.deepEqual(calls,[WORKER+"/model/providers",WORKER+"/model/quota","https://api.groq.com/openai/v1/chat/completions"]);
  for(const status of [401,403]){
    const denied=await vercelGateway(req("/model/chat","POST",payload),config,async(url)=>{assert.equal(url,WORKER+"/model/providers");return Response.json({error:"denied"},{status});});
    assert.equal(denied.status,status);
  }
  for(const [status,expected] of [[429,429],[503,503]]){
    let attempts=0;
    const denied=await vercelGateway(req("/model/chat","POST",payload),config,async(url)=>{
      attempts++;if(attempts===1)return Response.json([]);
      assert.equal(url,WORKER+"/model/quota");return Response.json({claimed:false},{status});
    });
    assert.equal(denied.status,expected);assert.equal(attempts,2);
  }
  const paid=await vercelGateway(req("/model/chat","POST",{...payload,provider:"openai",paidOptIn:true}),config,async(url)=>{
    assert.equal(url,WORKER+"/model/providers");return Response.json([]);
  });
  assert.equal(paid.status,400);
});
test("Worker quota route authenticates and shares the persistent 30/day gate atomically",async()=>{
  let count=0;
  const workerEnv={APP_ORIGIN:FBASE,FIREBASE_PROJECT_ID:"alpha",MODEL_OWNER_UID:"owner",DB:{
    prepare(sql){assert.match(sql,/SUM\(count\).*<30.*count<\? RETURNING count/);return {bind(uid,day,sharedDay,limit){
      assert.equal(day,sharedDay);assert.equal(limit,30);
      assert.equal(uid,"owner");assert.match(day,/^\d{4}-\d{2}-\d{2}$/);
      return {first:async()=>++count<=30?{count}:null};}};}
  }};
  const request=()=>new Request(WORKER+"/model/quota",{method:"POST",headers:{Origin:FBASE,"Content-Type":"application/json"},body:"{}"});
  assert.equal((await route(request(),workerEnv,async()=>"non-owner")).status,403);
  assert.equal(count,0);
  for(let n=0;n<30;n++) assert.equal((await route(request(),workerEnv,async()=>"owner")).status,200);
  assert.equal((await route(request(),workerEnv,async()=>"owner")).status,429);
});
test("natural file commands are explicit and never infer broader machine access",()=>{
  assert.deepEqual(localFileIntent("Could you list my local files"),{kind:"list"});
  assert.deepEqual(localFileIntent("Search my local folder for README"),{kind:"find",value:"README"});
  assert.deepEqual(localFileIntent("Please read src/main.py from my local folder"),{kind:"read",value:"src/main.py"});
  assert.deepEqual(localFileIntent("Can you access my computer?"),{kind:"help"});
  assert.equal(localFileIntent("Read a story about my computer"),null);
});

test("actual local HTTP transport exercises same-origin API and stream response",async()=>{
  const {createServer}=await import("node:http");
  const {Readable}=await import("node:stream");
  const handler=await import("../api/alpha.mjs");
  assert.equal(typeof handler.default.fetch,"function");
  const server=createServer(async (incoming,outgoing)=>{
    try {
      const request=new Request(APP+incoming.url,{
        method:incoming.method,headers:incoming.headers,
        ...(incoming.method==="POST"?{body:Readable.toWeb(incoming),duplex:"half"}:{})
      });
      const response=await vercelGateway(request,env,async(url,init)=>{
        assert.equal(url,WORKER+"/model/chat");
        assert.equal(init.headers.Authorization,token);
        return new Response("data: [DONE]\n\n",{headers:{"Content-Type":"text/event-stream"}});
      });
      outgoing.writeHead(response.status,Object.fromEntries(response.headers));
      if(response.body) Readable.fromWeb(response.body).pipe(outgoing);
      else outgoing.end();
    } catch(error){outgoing.writeHead(500).end(String(error));}
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  try {
    const url="http://127.0.0.1:"+server.address().port+"/api/alpha?route=%2Fmodel%2Fchat";
    const response=await fetch(url,{method:"POST",headers:{Origin:APP,Authorization:token,"Content-Type":"application/json"},body:JSON.stringify(payload)});
    assert.equal(response.status,200);
    assert.equal(await response.text(),"data: [DONE]\n\n");
    const denied=await fetch(url,{method:"POST",headers:{Origin:"https://other.example",Authorization:token,"Content-Type":"application/json"},body:JSON.stringify(payload)});
    assert.equal(denied.status,403);
  } finally {await new Promise(resolve=>server.close(resolve));}
});

test("hybrid free routing retains native Worker provider and prefers configured Vercel provider", async()=>{
  const config={...env,ALPHA_VERCEL_FREE_PROVIDERS:"true",GROQ_API_KEY:"synthetic",GROQ_MODEL:"model"};
  const seen=[];
  const fetcher=async(url,init)=>{
    seen.push(url);
    if(url===WORKER+"/model/providers")return Response.json([
      {id:"cloudflare",name:"Cloudflare Workers AI",model:"native"},
      {id:"groq",name:"Groq",model:"worker"},
      {id:"openai",name:"Paid",model:"paid",paid:true},
      {id:"private-unknown",name:"Invalid",model:"x"},
    ]);
    if(url===WORKER+"/model/chat"){
      assert.equal(JSON.parse(init.body).provider,"cloudflare");
      return new Response("data: [DONE]\n\n",{headers:{"Content-Type":"text/event-stream"}});
    }
    assert.fail("unexpected or double quota call: "+url);
  };
  const list = await vercelGateway(req("/model/providers"),config,fetcher);
  assert.deepEqual(await list.json(),[
    {id:"cloudflare",name:"Cloudflare Workers AI",model:"native"},
    {id:"groq",name:"Groq",model:"model"},
  ]);
  seen.length=0;
  const reply=await vercelGateway(req("/model/chat","POST",{...payload,provider:"cloudflare"}),config,fetcher);
  assert.equal(reply.status,200);
  assert.deepEqual(seen,[WORKER+"/model/providers",WORKER+"/model/chat"]);
  seen.length=0;
  const denied=await vercelGateway(req("/model/chat","POST",{...payload,provider:"openai"}),config,fetcher);
  assert.equal(denied.status,400);
  assert.deepEqual(seen,[WORKER+"/model/providers"]);
});

test("owner-only diagnostic shows environment presence without disclosing credentials or model names", async()=>{
  const config={...env, ALPHA_VERCEL_FREE_PROVIDERS:"false",GROQ_API_KEY:"synthetic_secret",GROQ_MODEL:"private-model",GEMINI_API_KEY:"synthetic-key"};
  let calls=0;
  const send=async(url)=>{calls++;assert.equal(url,WORKER+"/model/diagnostics");return Response.json([{id:"openrouter",name:"Router",model:"worker-model"}]);};
  assert.equal((await vercelGateway(req("/model/diagnostics","GET",undefined,{auth:null}),config,send)).status,401);
  assert.equal(calls,0);
  const blocked=await vercelGateway(req("/model/diagnostics"),config,async()=>Response.json({error:"denied"},{status:403}));
  assert.equal(blocked.status,403);
  const response=await vercelGateway(req("/model/diagnostics"),config,send);
  const text=await response.text();
  assert.equal(response.status,200);
  assert.equal(calls,1);
  assert.ok(!text.includes("synthetic") && !text.includes("private-model") && !text.includes("worker-model"));
  assert.deepEqual(JSON.parse(text),{directEnabled:false,diagnostics:[
    {id:"groq",keyPresent:true,modelPresent:true,validPair:true,workerConfigured:false},
    {id:"gemini",keyPresent:true,modelPresent:false,validPair:false,workerConfigured:false},
    {id:"openrouter",keyPresent:false,modelPresent:false,validPair:false,workerConfigured:true},
  ]});
});
