// Separate native audio call: receive only SDP and local ID, never a key.
export type RealtimeStatus = {enabled:boolean;model:string;maxSeconds:number;reserveMicro:number;blocked:boolean;active:{expires:number;observedMicro:number;responses:number}|null;latest:{seconds:number;observedMicro:number;responses:number}|null};
export type VoiceState = "connecting" | "listening" | "thinking" | "speaking" | "muted" | "ended";
export const speakerState = (type:string,current:VoiceState):VoiceState => {
  if(type==="input_audio_buffer.speech_started"||type==="output_audio_buffer.cleared"||type==="output_audio_buffer.stopped")return "listening";
  if(type==="input_audio_buffer.speech_stopped"||type==="response.created")return "thinking";
  if(type==="output_audio_buffer.started"||type==="response.output_audio.delta")return "speaking";
  return current;
};
async function gateway<T>(path:string,data?:object):Promise<T>{
  const response=await fetch("/__alpha/model/realtime/"+path,data?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)}:{});
  if(!response.ok){
    const detail=await response.json().catch(()=>({}));
    throw Error(typeof detail.error==="string"?detail.error:"Native voice unavailable.");
  }
  return response.json() as Promise<T>;
}
export const nativeVoiceStatus=()=>gateway<RealtimeStatus>("status");
export const recoverNativeVoice=()=>gateway<{ended:boolean}>("recover",{confirm:true});
export function createNativeCall(onState:(state:VoiceState)=>void,onError:(message:string)=>void,onExpiry:(date:number)=>void){
  let peer:RTCPeerConnection|null=null,mic:MediaStream|null=null,audio:HTMLAudioElement|null=null;
  let id="",closed=false,timer:ReturnType<typeof setTimeout>|undefined,setupTimer:ReturnType<typeof setTimeout>|undefined,channel:RTCDataChannel|null=null;
  let state:VoiceState="connecting",muted=false,notified=false;
  function update(next:VoiceState){state=next;if(!closed)onState(muted?"muted":next);}
  function clearMedia(){
    if(timer)clearTimeout(timer);if(setupTimer)clearTimeout(setupTimer);
    mic?.getTracks().forEach(t=>t.stop());channel?.close();peer?.close();
    if(audio){audio.pause();audio.srcObject=null;audio.remove();}
  }
  async function close(){
    if(closed)return;closed=true;clearMedia();onState("ended");
    if(id){
      try{await gateway("stop",{id});}catch(e){onError((e as Error).message+" Microphone stopped locally. The server watchdog will attempt hangup.");}
    }
  }
  function fail(message:string){if(closed||notified)return;notified=true;onError(message);void close();}
  async function start(){
    setupTimer=setTimeout(()=>fail("Microphone or connection setup timed out."),25000);
    try{
      update("connecting");
      if(!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection)throw Error("Browser WebRTC microphone calls unavailable.");
      mic=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
      if(closed){mic.getTracks().forEach(t=>t.stop());return;}
      peer=new RTCPeerConnection();
      audio=document.createElement("audio");audio.autoplay=true;audio.setAttribute("aria-hidden","true");audio.style.display="none";document.body.append(audio);
      peer.ontrack=event=>{
        if(!closed&&audio){audio.srcObject=event.streams[0]??new MediaStream([event.track]);void audio.play().catch(()=>fail("Audio playback was blocked. Try again with headphones."));}
      };
      peer.onconnectionstatechange=()=>{if(peer&&["failed","closed","disconnected"].includes(peer.connectionState))fail("Native call disconnected.");};
      for(const track of mic.getAudioTracks())peer.addTrack(track,mic);
      channel=peer.createDataChannel("oai-events");
      channel.onopen=()=>{if(setupTimer)clearTimeout(setupTimer);update("listening");};
      channel.onclose=()=>fail("Voice event connection closed.");channel.onerror=()=>fail("Voice event connection failed.");
      channel.onmessage=event=>{
        if(closed||typeof event.data!=="string"||event.data.length>32768)return;
        try{const value=JSON.parse(event.data);
          if(value.type==="error")return fail("OpenAI reported a voice error. Check API access and billing.");
          if(typeof value.type==="string")update(speakerState(value.type,state));
        }catch{/* malformed event */}
      };
      const offer=await peer.createOffer();await peer.setLocalDescription(offer);
      if(closed)return;
      const response=await gateway<{id:string;sdp:string;expires:number}>("start",{sdp:offer.sdp,paidOptIn:true});
      id=response.id;
      if(closed){void gateway("stop",{id}).catch(()=>{});return;}
      if(!id||typeof response.sdp!=="string"||!Number.isFinite(response.expires)||response.expires<=Date.now())throw Error("Invalid or expired session.");
      const remaining=Math.min(120000,response.expires-Date.now());onExpiry(Date.now()+remaining);
      timer=setTimeout(()=>{onError("Two-minute native call limit reached.");void close();},remaining);
      await peer.setRemoteDescription({type:"answer",sdp:response.sdp});
    }catch(e){fail((e as Error).message||"Native voice could not start.");}
  }
  return {start,close,mute(value:boolean){muted=value;mic?.getAudioTracks().forEach(t=>t.enabled=!value);update(state);}};
}
