import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRealtimeBroker,CALL_MS,MODEL,RESERVE_MICRO } from "../server/realtimeVoice.mjs";
import { localPaidBudget } from "../server/localPaidBudget.mjs";
import { speakerState } from "../src/realtimeVoice.ts";
const env={OPENAI_PAID_ENABLED:"true",OPENAI_REALTIME_ENABLED:"true",OPENAI_API_KEY:"not-a-real-key",OPENAI_MONTHLY_BUDGET_USD:"15"};
const offer={paidOptIn:true,sdp:"v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n"};
const sdp=offer.sdp;
class Socket extends EventTarget{
  constructor(){super();setTimeout(()=>this.dispatchEvent(new Event("open")),0);}
  close(){this.dispatchEvent(new Event("close"));}
  emit(value){this.dispatchEvent(new MessageEvent("message",{data:JSON.stringify(value)}));}
}
async function fixture(fn,config={},override={}){
  const root=await mkdtemp(path.join(tmpdir(),"alpha-realtime-")),ledger=localPaidBudget(root),calls=[],callbacks=[];
  let socket;
  const fetcher=async(url,init)=>{
    calls.push({url,init});
    if(url.endsWith("/hangup")){
      if(override.hangupDelayMs)await new Promise(resolve=>setTimeout(resolve,override.hangupDelayMs));
      return new Response(null,{status:200});
    }
    return new Response(sdp,{status:201,headers:{Location:"/v1/realtime/calls/rtc_mock_123"}});
  };
  const options={fetcher,schedule:(fn,ms)=>{callbacks.push({fn,ms});return callbacks.length;},cancel:()=>{},connectSideband:()=>socket=new Socket(),...override};
  const broker=createRealtimeBroker({...env,...config},ledger,root,options);
  try{await fn({root,ledger,calls,callbacks,broker,socket:()=>socket,options});}finally{await broker.close().catch(()=>{});await rm(root,{recursive:true,force:true});}
}
const start=(broker,data=offer)=>broker.route("POST","/start",data);
const wait=()=>new Promise(resolve=>setTimeout(resolve,25));
async function waitForEnded(broker, timeoutMs=5000){
  const deadline=Date.now()+timeoutMs;
  let state;
  do{
    state=await(await broker.route("GET","/status")).json();
    if(state.active===null && state.blocked===false)return state;
    await wait();
  }while(Date.now()<deadline);
  assert.fail("Native call did not finish and clear its reservation marker within the test deadline: "+JSON.stringify(state));
}

test("native disabled unless separately enabled, budget configured and key exists; no mint route",async()=>{
 for(const config of [{OPENAI_REALTIME_ENABLED:"false"},{OPENAI_PAID_ENABLED:"false"},{OPENAI_API_KEY:""},{OPENAI_MONTHLY_BUDGET_USD:""}]){
  await fixture(async({broker,calls})=>{assert.equal((await start(broker)).status,503);assert.equal(calls.length,0);assert.equal((await broker.route("POST","/mint",{})).status,404);},config);
 }
});
test("explicit consent, audio-only SDP, bounded length and budget fail before provider",async()=>{
 await fixture(async({broker,calls})=>{
  for(const data of [{...offer,paidOptIn:false},{...offer,sdp:sdp+"m=video 9"},{paidOptIn:true,sdp:"bad"},{...offer,sdp:sdp+"x".repeat(33000)}])assert.equal((await start(broker,data)).status,400);
  assert.equal(calls.length,0);
 });
 await fixture(async({broker,calls})=>{assert.equal((await start(broker)).status,429);assert.equal(calls.length,0);},{OPENAI_MONTHLY_BUDGET_USD:"0.50"});
});
test("fixed model, server-owned SDP, semantic barge-in, single active call and watchdog",async()=>{
 await fixture(async({broker,calls,callbacks,ledger})=>{
  const response=await start(broker);assert.equal(response.status,200);
  const data=await response.json();assert.equal(data.sdp,sdp);assert.ok(!JSON.stringify(data).includes("not-a-real-key"));assert.ok(!JSON.stringify(data).includes("rtc_mock"));
  assert.equal(calls[0].url,"https://api.openai.com/v1/realtime/calls");assert.equal(calls[0].init.headers.Authorization,"Bearer not-a-real-key");
  const session=JSON.parse(calls[0].init.body.get("session"));
  assert.equal(session.model,MODEL);assert.deepEqual(session.output_modalities,["audio"]);assert.equal(session.audio.input.turn_detection.interrupt_response,true);assert.equal(session.audio.input.turn_detection.type,"semantic_vad");assert.equal(session.audio.input.transcription,null);assert.deepEqual(session.tools,[]);
  assert.equal(calls[0].init.body.get("sdp"),sdp);assert.equal(callbacks.length,1);assert.ok(callbacks[0].ms<=CALL_MS);
  assert.equal((await start(broker)).status,409);assert.equal((await broker.route("POST","/stop",{id:"wrong"})).status,409);
  callbacks[0].fn();await wait();assert.ok(calls.at(-1).url.endsWith("/rtc_mock_123/hangup"));
  assert.equal((await broker.route("POST","/stop",{id:data.id})).status,200);
  assert.equal((await ledger.snapshot(new Date().toISOString().slice(0,7),15_000_000)).reservedMicro,RESERVE_MICRO);
 });
});
test("trusted sideband usage stops costly calls and deduplicates response IDs",async()=>{
 await fixture(async({broker,socket,calls})=>{
  assert.equal((await start(broker)).status,200);
  const e={type:"response.done",response:{id:"same",usage:{input_tokens:1000,output_tokens:1000}}};socket().emit(e);socket().emit(e);
  let state=await(await broker.route("GET","/status")).json();assert.equal(state.active.responses,1);assert.equal(state.active.observedMicro,30000);
  socket().emit({type:"response.done",response:{id:"next",usage:{input_tokens:50000,output_tokens:0}}});
  // The cutoff must initiate hangup immediately, even while asynchronous
  // filesystem cleanup is still completing (Windows may take >25 ms).
  assert.ok(calls.at(-1).url.endsWith("/hangup"));
  assert.equal((await start(broker)).status,409);
  state=await waitForEnded(broker);
  assert.equal(state.active,null);assert.equal(state.blocked,false);
  assert.equal(state.latest.responses,2);assert.equal(state.latest.observedMicro,530000);
 },{}, {hangupDelayMs:100});
});
test("monitor failure or browser abort does not expose SDP; hangup attempted",async()=>{
 await fixture(async({broker,calls})=>{const controller=new AbortController();controller.abort();assert.equal((await broker.route("POST","/start",offer,controller.signal)).status,502);assert.ok(calls.at(-1).url.endsWith("/hangup"));});
 await fixture(async({broker,calls})=>{assert.equal((await start(broker)).status,502);assert.ok(calls.at(-1).url.endsWith("/hangup"));},{},{connectSideband:()=>{throw Error("offline");}});
});
test("uncertain creation blocks later calls and recovery refuses unknown ID",async()=>{
 await fixture(async({broker})=>{assert.equal((await start(broker)).status,502);assert.equal((await start(broker)).status,409);assert.equal((await broker.route("POST","/recover",{confirm:true})).status,409);},{},{fetcher:async()=>new Response("error",{status:500})});
});
test("parallel checkout process cannot create another call",async()=>{
 await fixture(async({broker,root,ledger,options})=>{
  const other=createRealtimeBroker(env,ledger,root,options);const responses=await Promise.all([start(broker),start(other)]);assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);await other.close();
 });
});
test("known stale call recovery needs confirmation and only uses server-side ID",async()=>{
 await fixture(async({broker,root,calls})=>{
  const marker=path.join(root,".alpha-realtime-active");await mkdir(marker);await writeFile(path.join(marker,"call.json"),JSON.stringify({remote:"rtc_mock_123",pid:2147483647}));
  assert.equal((await broker.route("POST","/recover",{})).status,400);assert.equal((await broker.route("POST","/recover",{confirm:true,id:"rtc_other"})).status,200);assert.ok(calls.at(-1).url.endsWith("/rtc_mock_123/hangup"));
 });
});
test("native activity yields to interruptions",()=>{
 assert.equal(speakerState("input_audio_buffer.speech_started","speaking"),"listening");assert.equal(speakerState("input_audio_buffer.speech_stopped","listening"),"thinking");assert.equal(speakerState("output_audio_buffer.started","thinking"),"speaking");assert.equal(speakerState("output_audio_buffer.cleared","speaking"),"listening");
});
test("Node WebSocket authenticates loopback handshake with server-only header",async()=>{
 const http=await import("node:http");const server=http.createServer();await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 let socket;
 try{
  const seen=new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error("Handshake not observed.")),2000);
   server.once("upgrade",(req,connection)=>{clearTimeout(timer);resolve(req.headers.authorization);connection.on("error",()=>{});connection.end("HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n");});
  });
  socket=new WebSocket("ws://127.0.0.1:"+server.address().port,{headers:{Authorization:"Bearer fixture-only"}});socket.addEventListener("error",()=>{});
  assert.equal(await seen,"Bearer fixture-only");await new Promise(resolve=>setTimeout(resolve,50));
 }finally{socket?.close();await new Promise(resolve=>server.close(resolve));}
});
