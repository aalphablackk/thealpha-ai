import assert from "node:assert/strict";
import { createServer } from "vite";
import { mkdtemp,rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root=fileURLToPath(new URL("../",import.meta.url)),workspace=await mkdtemp(path.join(tmpdir(),"alpha-native-http-"));
const realFetch=globalThis.fetch,RealSocket=globalThis.WebSocket,sdp="v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n";
let server,origin,calls=0,hangups=0;
try{
 process.chdir(workspace);Object.assign(process.env,{OPENAI_PAID_ENABLED:"true",OPENAI_REALTIME_ENABLED:"true",OPENAI_API_KEY:"mock-only-not-a-real-key",OPENAI_MODEL:"gpt-6-luna",OPENAI_MONTHLY_BUDGET_USD:"15"});
 globalThis.fetch=async(url,init)=>{
  if(url==="https://api.openai.com/v1/realtime/calls"){calls++;assert.equal(JSON.parse(init.body.get("session")).model,"gpt-realtime-2.1-mini");return new Response(sdp,{status:201,headers:{Location:"/v1/realtime/calls/rtc_mock_http"}});}
  if(url==="https://api.openai.com/v1/realtime/calls/rtc_mock_http/hangup"){hangups++;return new Response(null,{status:200});}
  throw Error("Unexpected external network request.");
 };
 globalThis.WebSocket=class extends EventTarget{
  constructor(url,options){super();assert.equal(url,"wss://api.openai.com/v1/realtime?call_id=rtc_mock_http");assert.equal(options.headers.Authorization,"Bearer mock-only-not-a-real-key");setTimeout(()=>this.dispatchEvent(new Event("open")),0);}
  close(){this.dispatchEvent(new Event("close"));}
 };
 server=await createServer({root,configFile:path.join(root,"vite.config.mjs"),server:{host:"127.0.0.1",port:0,strictPort:true}});await server.listen();origin="http://127.0.0.1:"+server.httpServer.address().port;
 const get=route=>realFetch(origin+"/__alpha/model/realtime/"+route);
 const post=(route,data,requestOrigin=origin)=>realFetch(origin+"/__alpha/model/realtime/"+route,{method:"POST",headers:{"Content-Type":"application/json",Origin:requestOrigin},body:JSON.stringify(data)});
 assert.equal((await(await get("status")).json()).enabled,true);assert.equal((await post("start",{sdp,paidOptIn:false})).status,400);assert.equal((await post("start",{sdp,paidOptIn:true},"https://other.invalid")).status,403);assert.equal(calls,0);
 const response=await post("start",{sdp,paidOptIn:true});assert.equal(response.status,200);const session=await response.json();assert.equal(session.sdp,sdp);assert.ok(!JSON.stringify(session).includes("mock-only"));assert.ok(!JSON.stringify(session).includes("rtc_mock"));assert.equal(calls,1);
 assert.equal((await post("start",{sdp,paidOptIn:true})).status,409);assert.equal((await post("stop",{id:session.id})).status,200);assert.equal(hangups,1);
 const budget=await(await realFetch(origin+"/__alpha/model/budget")).json();assert.equal(budget.reservedMicro,1000000);assert.equal((await realFetch(origin+"/")).status,200);
 console.log("PASS: local HTTP gateway, origin, consent, shared reservation, sideband authorization, server hangup and app entry; no paid network.");
}finally{if(server)await server.close();globalThis.fetch=realFetch;globalThis.WebSocket=RealSocket;process.chdir(root);await rm(workspace,{recursive:true,force:true});}
