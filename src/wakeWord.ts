import type { Recognition } from "./voiceTurn";
export type RecognitionConstructor = {
  new (): Recognition;
  available?: (options: {langs:string[]; processLocally:boolean}) => Promise<string>;
};
export const isWakePhrase = (text: string) =>
  /^(hi|hey)\s+(the\s*)?alpha(\s*ai)?$/.test(text.toLowerCase().replace(/[^a-z\s]/g," ").replace(/\s+/g," ").trim());

/** Experimental foreground-only wake listener. No fallback to browser/cloud speech. */
export async function startWakeListener(R: RecognitionConstructor, signal: AbortSignal, onWake:()=>void, onEnded:(reason:string)=>void) {
  if (!R.available) throw Error("On-device wake detection is unavailable in this browser.");
  const r = new R();
  if (!("processLocally" in r)) throw Error("On-device wake detection is unavailable in this browser.");
  if (await R.available({langs:["en-GB"],processLocally:true}) !== "available")
    throw Error("Install the browser's English (UK) on-device language pack first. Wake mode never uses remote recognition.");
  if (signal.aborted) return;
  let active = true;
  const cancel = () => finish("cancel");
  function finish(reason: "wake" | "cancel" | "ended" | "error") {
    if (!active) return;
    active = false;
    signal.removeEventListener("abort",cancel);
    try { r.abort(); } catch { /* already ended */ }
    if (reason === "wake") onWake();
    else if (reason === "ended" || reason === "error") onEnded(reason);
  }
  signal.addEventListener("abort",cancel,{once:true});
  r.processLocally = true;
  r.lang = "en-GB";
  r.continuous = true;
  r.interimResults = false;
  r.onresult = ({results}) => {
    if (!active) return;
    const list = Array.from(results);
    const last = list.at(-1);
    if (last?.isFinal && isWakePhrase(last[0]?.transcript || "")) finish("wake");
  };
  r.onend = () => finish("ended");
  r.onerror = () => finish("error");
  try { r.start(); } catch { finish("error"); }
}
