// One browser speech-recognition turn. Repeated call turns reuse this bounded controller.
export const SILENCE_MS = 1400;
export type SpeechResult = ArrayLike<{ transcript: string }> & { isFinal: boolean };
export type VoiceOutcome = "submitted" | "cancelled" | "empty" | "incomplete" | "error";
export type Recognition = {
  processLocally?: boolean;
  start(): void;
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
    error(): void;
  },
  silenceMs = SILENCE_MS,
  language = "en-GB",
) {
  let active = true, stopping = false, finalText = "", preview = "";
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const clear = () => clearTimeout(timeout);
  function finish(reason: "ended" | "cancelled" | "error") {
    if (!active) return;
    active = false;
    clear();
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
      try { recognition.stop(); } catch { finish("error"); callbacks.error(); }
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
    preview = join(parts);
    callbacks.draft(preview);
    pause();
  };
  recognition.onspeechstart = clear;
  recognition.onspeechend = pause;
  recognition.onend = () => finish("ended");
  recognition.onerror = () => {
    if (!active) return;
    finish("error");
    callbacks.error();
  };
  return {
    start() {
      try { recognition.start(); } catch { finish("error"); callbacks.error(); }
    },
    cancel() {
      if (!active) return;
      finish("cancelled");
      try { recognition.abort(); } catch { /* Already stopped by the browser. */ }
    },
  };
}
