// One browser speech-recognition turn. Real-time duplex conversation is Phase 2.
export const SILENCE_MS = 1400;
export type SpeechResult = ArrayLike<{ transcript: string }> & { isFinal: boolean };
export type Recognition = {
  start(): void;
  stop(): void;
  abort(): void;
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<SpeechResult> }) => void) | null;
  onspeechstart: (() => void) | null;
  onspeechend: (() => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
};
export function createVoiceTurn(
  recognition: Recognition,
  callbacks: {
    draft(text: string): void;
    submit(text: string): void;
    ended(): void;
    error(): void;
  },
  silenceMs = SILENCE_MS,
) {
  let active = true, stopping = false, finalText = "", preview = "";
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const clear = () => clearTimeout(timeout);
  function finish(send: boolean) {
    if (!active) return;
    active = false;
    clear();
    callbacks.ended();
    // Don't send an incomplete or failed recognition. Preserve the draft for review.
    if (send && finalText && finalText === preview) callbacks.submit(finalText);
  }
  function pause() {
    clear();
    if (!active || stopping || !preview) return;
    timeout = setTimeout(() => {
      if (!active || stopping) return;
      stopping = true;
      try { recognition.stop(); } catch { finish(false); callbacks.error(); }
    }, silenceMs);
  }
  recognition.lang = "en-GB";
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.onresult = ({ results }) => {
    if (!active) return;
    const parts = Array.from(results);
    const join = (values: SpeechResult[]) => values.map(r => r[0]?.transcript ?? "").join(" ").trim().slice(0, 3200);
    finalText = join(parts.filter(r => r.isFinal));
    preview = join(parts);
    callbacks.draft(preview);
    pause();
  };
  recognition.onspeechstart = clear;
  recognition.onspeechend = pause;
  recognition.onend = () => finish(true);
  recognition.onerror = () => {
    if (!active) return;
    finish(false);
    callbacks.error();
  };
  return {
    start() {
      try { recognition.start(); } catch { finish(false); callbacks.error(); }
    },
    cancel() {
      if (!active) return;
      finish(false);
      try { recognition.abort(); } catch { /* Already stopped by the browser. */ }
    },
  };
}
