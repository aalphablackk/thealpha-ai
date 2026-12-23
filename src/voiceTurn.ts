// One browser speech-recognition turn. Repeated call turns reuse this bounded controller.
export const SILENCE_MS = 1400;
export const NO_SPEECH_MS = 15000;
export type SpeechResult = ArrayLike<{ transcript: string }> & { isFinal: boolean };
export type VoiceOutcome = "submitted" | "cancelled" | "empty" | "incomplete" | "error";
export type Recognition = {
  processLocally?: boolean;
  start(audioTrack?:MediaStreamTrack): void;
  stop(): void;
  abort(): void;
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<SpeechResult> }) => void) | null;
  onspeechstart: (() => void) | null;
  onspeechend: (() => void) | null;
  onstart?: (() => void) | null;
  onerror: ((event?: {error?: string}) => void) | null;
  onend: (() => void) | null;
};
export function createVoiceTurn(
  recognition: Recognition,
  callbacks: {
    draft(text: string): void;
    submit(text: string): void;
    ended(outcome: VoiceOutcome): void;
    error(code?:string): void;
    started?():void;
  },
  silenceMs = SILENCE_MS,
  language = "en-GB",
  noSpeechMs = NO_SPEECH_MS,
  stopWaitMs = 3000,
  maxListenMs = 120000,
) {
  let active = true, stopping = false, finalText = "", preview = "";
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let noSpeech: ReturnType<typeof setTimeout> | undefined;
  let stopWait: ReturnType<typeof setTimeout> | undefined;
  let maxListen: ReturnType<typeof setTimeout> | undefined;
  const clear = () => clearTimeout(timeout);
  function awaitSpeech() {
    clearTimeout(noSpeech);
    if (!active || preview) return;
    noSpeech=setTimeout(()=>{
      if(!active || preview)return;
      finish("ended");
      try {recognition.abort();}catch{/* already stopped */}
    },noSpeechMs);
  }
  function finish(reason: "ended" | "cancelled" | "error") {
    if (!active) return;
    active = false;
    clear();
    clearTimeout(noSpeech);
    clearTimeout(stopWait);
    clearTimeout(maxListen);
    const outcome: VoiceOutcome = reason === "ended"
      ? finalText && finalText === preview ? "submitted" : preview ? "incomplete" : "empty"
      : reason;
    callbacks.ended(outcome);
    // Don't send an incomplete or failed recognition. Preserve the draft for review.
    if (outcome === "submitted") callbacks.submit(finalText);
  }
  function pause() {
    clear();
    if (!active || stopping || !preview) return;
    timeout = setTimeout(() => {
      if (!active || stopping) return;
      stopping = true;
      try {
        recognition.stop();
        if(active)stopWait=setTimeout(()=>{
          if(!active)return;
          finish("error");
          try{recognition.abort();}catch{/* already stopped */}
          callbacks.error("timeout");
        },stopWaitMs);
      } catch { finish("error"); callbacks.error(); }
    }, silenceMs);
  }
  recognition.lang = language;
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.onresult = ({ results }) => {
    if (!active) return;
    const parts = Array.from(results);
    const join = (values: SpeechResult[]) => values.map(r => r[0]?.transcript ?? "").join(" ").trim().slice(0, 3200);
    finalText = join(parts.filter(r => r.isFinal));
    const hadPreview=!!preview;
    preview = join(parts);
    if(preview)clearTimeout(noSpeech);
    else if(hadPreview)awaitSpeech();
    callbacks.draft(preview);
    pause();
  };
  recognition.onspeechstart = clear;
  recognition.onspeechend = pause;
  recognition.onstart = () => {if(active){awaitSpeech();callbacks.started?.();}};
  recognition.onend = () => finish("ended");
  recognition.onerror = (event) => {
    if (!active) return;
    finish("error");
    callbacks.error(event?.error);
  };
  return {
    start(track?:MediaStreamTrack, onTrackFallback?:()=>void) {
      awaitSpeech();
      maxListen=setTimeout(()=>{
        if(!active)return;
        finish("error");
        try{recognition.abort();}catch{/* already stopped */}
        callbacks.error("turn-limit");
      },maxListenMs);
      try {
        if(track) recognition.start(track);
        else recognition.start();
      } catch(error) {
        const name=(error as Error).name;
        // Only known overload incompatibility permits a default-input retry.
        // Permission denial must be respected, not retried.
        if(track && (name==="TypeError"||name==="NotSupportedError")) {
          try {onTrackFallback?.();recognition.start();return;} catch(fallbackError) {finish("error");callbacks.error((fallbackError as Error).name);return;}
        }
        finish("error");callbacks.error(name);
      }
    },
    cancel() {
      if (!active) return;
      finish("cancelled");
      try { recognition.abort(); } catch { /* Already stopped by the browser. */ }
    },
  };
}
