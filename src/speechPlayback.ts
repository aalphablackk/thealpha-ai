// Bounded browser speech playback. A missing browser event must not strand a
// call in "Speaking". Retry only an unstarted named-voice chunk, never replay
// audio which already started. No network audio or paid provider is added.
type Utterance = Pick<SpeechSynthesisUtterance,"voice"|"lang"|"onstart"|"onend"|"onerror">;
export function createSpeechPlayback(options: {
  chunks: string[];
  create(text:string): Utterance;
  speak(utterance:Utterance):void;
  cancel():void;
  resume?():void;
  voice?:SpeechSynthesisVoice;
  completed():void;
  failed(message:string):void;
  startTimeout?:number;
  finishTimeout?:number;
}) {
  let active=true,index=0,attempt=0,started=false,voice=options.voice;
  let timer: ReturnType<typeof setTimeout>|undefined;
  const clear=()=>clearTimeout(timer);
  function finish(error?:string) {
    if (!active)return;
    active=false;clear();
    if(error){options.cancel();options.failed(error);}
    else options.completed();
  }
  function next() {
    if(!active)return;
    if(index>=options.chunks.length){finish();return;}
    const id=++attempt;
    started=false;
    const u=options.create(options.chunks[index]);
    if(voice){u.voice=voice;u.lang=voice.lang;}
    const valid=()=>active&&attempt===id;
    function fail(reason:string) {
      if(!valid())return;
      clear();
      // Invalidation before cancel prevents an old utterance error callback
      // from ending the replacement voice.
      if(!started&&voice){
        attempt++;voice=undefined;
        options.cancel();
        next();
      } else finish(reason);
    }
    u.onstart=()=>{
      if(!valid())return;
      started=true;clear();
      timer=setTimeout(()=>fail("Speech playback stopped before finishing."),options.finishTimeout??35000);
    };
    u.onend=()=>{
      if(!valid())return;
      clear();index++;next();
    };
    u.onerror=()=>fail("Browser speech playback was unavailable.");
    timer=setTimeout(()=>fail("Browser speech did not begin."),options.startTimeout??6000);
    try{options.resume?.();options.speak(u);}catch{fail("Browser speech could not start.");}
  }
  return {
    start:next,
    cancel(){if(!active)return;active=false;clear();options.cancel();},
  };
}
