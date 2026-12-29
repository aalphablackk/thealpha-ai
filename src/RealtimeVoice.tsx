import { useEffect,useRef,useState } from "react";
import { Headphones,Mic,MicOff,PhoneOff } from "lucide-react";
import { createNativeCall,nativeVoiceStatus,recoverNativeVoice,type VoiceState,type RealtimeStatus } from "./realtimeVoice.ts";

export function RealtimeVoice({eligible,onOpen}:{eligible:boolean;onOpen:()=>void}){
  const [status,setStatus]=useState<RealtimeStatus|null>(null);
  const [open,setOpen]=useState(false),[state,setState]=useState<VoiceState>("ended");
  const [message,setMessage]=useState(""),[muted,setMuted]=useState(false),[expires,setExpires]=useState(0);
  const dialog=useRef<HTMLDialogElement>(null),call=useRef<ReturnType<typeof createNativeCall>|null>(null);
  async function refresh(){try{setStatus(await nativeVoiceStatus());}catch{setStatus(null);}}
  useEffect(()=>{if(import.meta.env.DEV)void refresh();},[]);
  useEffect(()=>{if(!open)return;dialog.current?.showModal();const timer=setInterval(()=>void refresh(),2000);return()=>{clearInterval(timer);dialog.current?.close();};},[open]);
  async function stop(){if(call.current){await call.current.close();call.current=null;}setMuted(false);void refresh();}
  function dismiss(){void stop();setOpen(false);}
  useEffect(()=>{
    const hidden=()=>{if(document.hidden)void stop();},pagehide=()=>{void stop();};
    document.addEventListener("visibilitychange",hidden);window.addEventListener("pagehide",pagehide);
    return()=>{document.removeEventListener("visibilitychange",hidden);window.removeEventListener("pagehide",pagehide);void call.current?.close();};
  },[]);
  async function start(){
    if(call.current||!status?.enabled||status.blocked||document.hidden)return;
    setMessage("");setMuted(false);setState("connecting");
    call.current=createNativeCall(setState,setMessage,setExpires);await call.current.start();
  }
  if(!open&&!status?.enabled&&!status?.blocked)return null;
  const active=state!=="ended";
  return <>
    <button type="button" className="icon-control" title="Experimental paid native voice" aria-label="Experimental paid native voice" disabled={!eligible||open}
      onClick={()=>{onOpen();setMessage("");setOpen(true);void refresh();}}><Headphones aria-hidden="true"/></button>
    {open&&<dialog className="realtime-dialog" ref={dialog} onCancel={event=>{event.preventDefault();dismiss();}}>
      <h2>Native OpenAI voice · experimental</h2>
      <p role="status">{active?state==="connecting"?"Connecting microphone…":state==="listening"?"Listening":state==="thinking"?"Thinking":state==="speaking"?"Alpha is speaking; speak to interrupt":"Microphone muted":"Ready / call ended"}</p>
      {active&&<div className={"realtime-orb "+(state==="speaking"||state==="listening"?"active":"")} aria-hidden="true"/>}
      <p>Speech goes directly to OpenAI during the call. Keep it non-sensitive. No saved chat, memory or workspace actions are included. Calls are limited to two minutes and reserve $1 of Alpha's estimated monthly budget. Reservation is retained; actual billing may differ.</p>
      {active&&expires>0&&<small>Closes by {new Date(expires).toLocaleTimeString()} if connected. Use headphones to avoid echo.</small>}
      {status?.active&&active&&<small>Observed usage estimate: ${(status.active.observedMicro/1e6).toFixed(4)} · {status.active.responses} responses. Session also stops at 12 responses or $0.50 observed usage.</small>}
      {!active&&status?.latest&&<small>Last confirmed call: {status.latest.seconds}s · ${(status.latest.observedMicro/1e6).toFixed(4)} observed estimate; full reservation retained.</small>}
      {message&&<p className="notice" role="alert">{message}</p>}
      {active?<div className="row">
        <button type="button" aria-label={muted?"Unmute microphone":"Mute microphone"} aria-pressed={muted} onClick={()=>{call.current?.mute(!muted);setMuted(!muted);}}>{muted?<MicOff/>:<Mic/>}</button>
        <button type="button" onClick={()=>void stop()}><PhoneOff/> End native call</button>
      </div>:<>
        {status?.blocked?<button type="button" onClick={async()=>{try{await recoverNativeVoice();setMessage("Server hangup confirmed.");await refresh();}catch(e){setMessage((e as Error).message);}}}>Recover previous call</button>:
         <button type="button" disabled={!status?.enabled} onClick={()=>{void stop().then(start);}}>Start paid 2-minute native call</button>}
        <button type="button" onClick={dismiss}>Close</button>
      </>}
    </dialog>}
  </>;
}
