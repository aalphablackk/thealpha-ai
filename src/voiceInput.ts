/** A foreground speech input track, with browser-provided audio processing. */
export function supportsRecognitionTrack(userAgent:string) {
  // The API does not expose reliable overload feature detection. Prefer the
  // documented desktop Chromium support (Chrome 135+), and fail conservatively
  // on mobile/other browsers instead of assuming an ignored argument worked.
  if (/Android|Mobile|iPhone|iPad|CriOS/i.test(userAgent)) return false;
  const version=userAgent.match(/(?:Chrome|Chromium|Edg)\/(\d+)/i);
  return !!version && Number(version[1])>=135;
}
export type ProcessedInput = {track:MediaStreamTrack; description:string; release():void};
export function describeInput(settings:MediaTrackSettings) {
  const confirmed=[
    settings.noiseSuppression===true ? "noise suppression" : "",
    settings.echoCancellation===true ? "echo cancellation" : "",
    settings.autoGainControl===true ? "gain control" : "",
  ].filter(Boolean);
  return (settings.noiseSuppression===true ? "Noise suppression confirmed on input track." : "Noise suppression not confirmed on input track.")
    + (confirmed.length ? " Track reports "+confirmed.join(", ")+". Actual effectiveness depends on the device." : " Browser did not confirm processing options.");
}

export async function acquireProcessedInput(signal:AbortSignal, onLevel:(rms:number)=>void):Promise<ProcessedInput|null> {
  if (signal.aborted) return null;
  const stream=await navigator.mediaDevices.getUserMedia({
    audio:{noiseSuppression:true,echoCancellation:true,autoGainControl:true},video:false,
  });
  let released=false, timer:ReturnType<typeof setInterval>|undefined;
  let audio:AudioContext|undefined, source:MediaStreamAudioSourceNode|undefined, analyser:AnalyserNode|undefined;
  function release() {
    if(released)return;
    released=true;
    if(timer!==undefined)clearInterval(timer);
    source?.disconnect?.();analyser?.disconnect?.();
    stream.getTracks().forEach(track=>track.stop());
    if(audio && audio.state!=="closed")void audio.close().catch(()=>{});
    signal.removeEventListener("abort",release);
  }
  const track=stream.getAudioTracks()[0];
  if(signal.aborted){release();return null;}
  if(!track || track.kind!=="audio" || track.readyState!=="live"){release();throw Error("No live microphone audio track.");}
  signal.addEventListener("abort",release,{once:true});
  // Meter the same capture locally. No audio.destination, recording or upload.
  // A blocked AudioContext never prevents recognition from starting.
  try {
    if(typeof AudioContext!=="undefined") {
      audio=new AudioContext();
      source=audio.createMediaStreamSource(stream);
      analyser=audio.createAnalyser();analyser.fftSize=512;source.connect(analyser);
      const values=new Float32Array(analyser.fftSize);
      if(audio.state==="suspended")void audio.resume().catch(()=>{});
      timer=setInterval(()=>{
        if(released||signal.aborted||!analyser||audio?.state!=="running")return;
        analyser.getFloatTimeDomainData(values);
        onLevel(Math.sqrt(values.reduce((sum,v)=>sum+v*v,0)/values.length));
      },200);
    }
  } catch { /* Meter is optional; recognition still gets the constrained track. */ }
  let description:string;
  try {description=describeInput(track.getSettings());}
  catch {description="Processing requested; browser did not report input settings.";}
  return {track,description,release};
}

export function voiceInputError(code?:string) {
  switch(code) {
    case "no-speech": return "No speech recognized. Move closer to the microphone, reduce fan noise, try a headset, or test the microphone in Windows Sound settings. Start again or type instead.";
    case "not-allowed": case "NotAllowedError": return "Microphone permission denied. Allow access in browser and Windows microphone settings, then try again.";
    case "audio-capture": case "NotFoundError": case "NotReadableError": return "No usable microphone input. Check Windows Sound input and that another app isn't blocking it; try a headset, or disable the noise-reduced microphone in Alpha settings and retry.";
    case "timeout": return "Speech was heard but the browser did not finalize the result. Retry with a headset, or type your question instead.";
    case "turn-limit": return "The listening turn reached two minutes without finishing. Start another call and use shorter spoken turns.";
    case "network": return "The browser speech service reported a network problem. Try again or type instead.";
    case "language-not-supported": case "service-not-allowed": return "The browser speech service cannot use this language or recognition mode. Check browser permissions and local packs; try the manual call or type.";
    default: return "Speech recognition stopped without a complete result. Check microphone permissions and input level, reduce background noise, then try again or type.";
  }
}
