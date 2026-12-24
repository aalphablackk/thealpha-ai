// Local-only native WebRTC broker. A server-owned reservation and watchdog
// precede returning SDP. Never expose an OpenAI key or mint a browser key.
import { mkdir, writeFile, readFile, rm, stat } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { monthlyLimit, utcMonth } from "../worker/openaiBudget.ts";

export const MODEL = "gpt-realtime-2.1-mini";
export const CALL_MS = 120_000;
export const RESERVE_MICRO = 1_000_000;
const URL = "https://api.openai.com/v1/realtime/calls";
const validId = value => typeof value==="string" && /^rtc_[A-Za-z0-9_-]{1,180}$/.test(value);
const json = (data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
const session = {
  type:"realtime", model:MODEL, output_modalities:["audio"], max_output_tokens:512,
  instructions:"You are Alpha, a helpful conversational assistant. Speak naturally, briefly and clearly. Listen to interruptions. You cannot access private memory, browse, modify tasks or act outside this call. No tools are available. Refer users to normal chat for saved work. Do not request credentials.",
  tools:[], tool_choice:"none",
  audio:{input:{noise_reduction:{type:"far_field"},transcription:null,turn_detection:{type:"semantic_vad",eagerness:"medium",create_response:true,interrupt_response:true}},output:{voice:"marin"}}
};
export function createRealtimeBroker(config,budget,root,{fetcher=(...args)=>fetch(...args),now=Date.now,schedule=setTimeout,cancel=clearTimeout,connectSideband=(id,key)=>new WebSocket("wss://api.openai.com/v1/realtime?call_id="+encodeURIComponent(id),{headers:{Authorization:"Bearer "+key}})}={}) {
  const marker=path.join(root,".alpha-realtime-active"), record=path.join(marker,"call.json");
  const limit=monthlyLimit(config.OPENAI_MONTHLY_BUDGET_USD);
  const enabled=config.OPENAI_PAID_ENABLED==="true" && config.OPENAI_REALTIME_ENABLED==="true" && !!config.OPENAI_API_KEY && limit!==null;
  let active=null,timer=null,closing=null,monitor=null,latest=null,lastEndedId=null;
  const headers={Authorization:"Bearer "+config.OPENAI_API_KEY};

  async function markerMissing(){
    try{await stat(marker);return false;}catch(e){return e.code==="ENOENT";}
  }
  async function hangup(id){
    if(!validId(id))return false;
    for(let attempt=0;attempt<3;attempt++){
      try{
        const response=await fetcher(URL+"/"+id+"/hangup",{method:"POST",headers,redirect:"error",signal:AbortSignal.timeout(5000)});
        if(response.ok||response.status===404)return true;
      }catch{/* retry termination, never creation */}
    }
    return false;
  }
  async function finish(){
    if(!active)return true;
    if(closing)return closing;
    cancel(timer);
    const call=active;
    closing=(async()=>{
      const success=await hangup(call.remote);
      if(success){
        monitor?.close();monitor=null;
        lastEndedId=call.id;
        latest={seconds:Math.max(0,Math.ceil((now()-call.started)/1000)),observedMicro:call.observedMicro,responses:call.responses};
        await rm(marker,{recursive:true,force:true});active=null;
      }
      return success;
    })();
    try{return await closing;}finally{closing=null;}
  }
  async function recover(){
    if(active)return finish();
    try{
      const saved=JSON.parse(await readFile(record,"utf8"));
      if(!validId(saved.remote)||!config.OPENAI_API_KEY||!Number.isInteger(saved.pid))return false;
      // Another live process may still own this call. Fail closed.
      try{process.kill(saved.pid,0);return false;}catch(error){if(error.code!=="ESRCH")return false;}
      if(!await hangup(saved.remote))return false;
      await rm(marker,{recursive:true,force:true});return true;
    }catch(error){return error.code==="ENOENT"&&await markerMissing();}
  }
  async function observe(remote,call){
    const socket=connectSideband(remote,config.OPENAI_API_KEY);monitor=socket;
    const seen=new Set();
    const stop=()=>{if(active===call&&!closing)void finish().catch(()=>{});};
    socket.addEventListener("message",event=>{
      if(active!==call||closing)return;
      try{
        if(typeof event.data!=="string"||event.data.length>1_000_000)return stop();
        const value=JSON.parse(event.data);
        if(value.type==="error")return stop();
        if(value.type!=="response.done")return;
        const response=value.response,usage=response?.usage;
        if(typeof response?.id!=="string"||response.id.length>200)return stop();
        if(seen.has(response.id))return;
        seen.add(response.id);call.responses++;
        if(!Number.isSafeInteger(usage?.input_tokens)||!Number.isSafeInteger(usage?.output_tokens)||
          usage.input_tokens<0||usage.output_tokens<0)return stop();
        // Price every observed token at the higher audio rates, not client data.
        call.observedMicro+=10*usage.input_tokens+20*usage.output_tokens;
        if(!Number.isSafeInteger(call.observedMicro)||call.observedMicro>=500000||call.responses>=12)stop();
      }catch{stop();}
    });
    socket.addEventListener("close",stop);socket.addEventListener("error",stop);
    await new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(Error("Usage monitor connection timed out.")),5000);
      const fail=()=>{clearTimeout(timeout);reject(Error("Usage monitor connection failed."));};
      socket.addEventListener("open",()=>{clearTimeout(timeout);resolve();},{once:true});
      socket.addEventListener("error",fail,{once:true});socket.addEventListener("close",fail,{once:true});
    });
  }
  async function start(data,signal){
    if(!enabled)return json({error:"Native voice is disabled."},503);
    if(!data||data.paidOptIn!==true||typeof data.sdp!=="string"||data.sdp.length>32768||!data.sdp.startsWith("v=0")||
       !/^m=audio /m.test(data.sdp)||/^m=video /m.test(data.sdp))return json({error:"Explicit consent and an audio-only WebRTC offer required."},400);
    if(active||closing)return json({error:"End the existing paid call first."},409);
    try{await mkdir(marker,{mode:0o700});}catch{return json({error:"Active or uncertain call exists. Recover before trying again."},409);}
    let charge;
    try{charge=await budget.reserve(utcMonth(new Date(now())),RESERVE_MICRO,limit);}
    catch{await rm(marker,{recursive:true,force:true});return json({error:"Budget unavailable; no call created."},503);}
    if(!charge){await rm(marker,{recursive:true,force:true});return json({error:"Insufficient estimated monthly budget for a $1 native call reservation."},429);}
    // Browser abort must not abandon a known remote call. The upstream create
    // has a bounded timeout; ambiguity intentionally retains the marker.
    const id=randomUUID(),started=now(),expires=started+CALL_MS;
    try{
      const body=new FormData();body.set("sdp",data.sdp);body.set("session",JSON.stringify(session));
      const response=await fetcher(URL,{method:"POST",headers,body,redirect:"error",signal:AbortSignal.timeout(15000)});
      if(!response.ok){
        if(response.status>=400&&response.status<500)await rm(marker,{recursive:true,force:true});
        return json({error:"Native voice provider declined the call; reservation retained."},502);
      }
      const remote=response.headers.get("Location")?.match(/\/calls\/(rtc_[A-Za-z0-9_-]{1,180})$/)?.[1];
      if(!validId(remote))return json({error:"Provider call ID missing. Creation blocked until manually verified."},502);
      active={id,remote,expires,pid:process.pid,started,observedMicro:0,responses:0};
      timer=schedule(()=>{void finish().catch(()=>{});},Math.max(0,expires-now()));
      try{await writeFile(record,JSON.stringify(active),{mode:0o600,flag:"wx"});}
      catch{await finish();return json({error:"Call tracking failed; hangup attempted."},502);}
      await observe(remote,active);
      const sdp=await response.text();
      if(signal?.aborted||sdp.length>32768||!sdp.startsWith("v=0")||now()>=expires||!active||closing){
        await finish();return json({error:"Voice setup ended early."},502);
      }
      return json({id,sdp,expires});
    }catch{
      if(active)await finish().catch(()=>{});
      return json({error:"Voice connection uncertain; reservation retained and new calls blocked where termination is unconfirmed."},502);
    }
  }
  async function route(method,subpath,data,signal){
    if(method==="GET"&&subpath==="/status")return json({enabled,model:MODEL,maxSeconds:CALL_MS/1000,reserveMicro:RESERVE_MICRO,blocked:!await markerMissing(),active:active?{expires:active.expires,observedMicro:active.observedMicro,responses:active.responses}:null,latest});
    if(method==="POST"&&subpath==="/start")return start(data,signal);
    if(method==="POST"&&subpath==="/stop"){
      if(!active&&data?.id===lastEndedId&&lastEndedId)return json({ended:true});
      if(!active||data?.id!==active.id)return json({error:"Call is not active or does not match."},409);
      return await finish()?json({ended:true}):json({error:"Server hangup unconfirmed. Try recovery; check your API dashboard."},502);
    }
    if(method==="POST"&&subpath==="/recover"){
      if(data?.confirm!==true)return json({error:"Confirm recovery first."},400);
      return await recover()?json({ended:true}):json({error:"Recovery cannot confirm hangup. Check OpenAI directly before clearing the marker."},409);
    }
    return json({error:"Unknown voice route."},404);
  }
  return {route,close:finish};
}
