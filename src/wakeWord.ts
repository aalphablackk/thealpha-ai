import type { Recognition } from "./voiceTurn";
export type WakeLanguage = "en-GB" | "en-US";
export type RecognitionConstructor = {
  new (): Recognition;
  available?: (options: { langs: string[]; processLocally: boolean; quality?: "command" }) => Promise<string>;
  install?: (options: { langs: string[]; processLocally?: boolean; quality?: "command" }) => Promise<boolean>;
};
export const isWakePhrase = (text: string) =>
  /^(hi|hey)\s+(the\s*)?alpha(\s*ai)?$/.test(text.toLowerCase().replace(/[^a-z\s]/g," ").replace(/\s+/g," ").trim());

export class WakeSetupError extends Error {
  readonly installLanguage?: WakeLanguage;
  constructor(message: string, installLanguage?: WakeLanguage) {
    super(message);
    this.installLanguage = installLanguage;
  }
}
const languageLabel = (lang: WakeLanguage) => lang === "en-GB" ? "English (UK)" : "English (US)";
function unsupported() {
  return new WakeSetupError("This browser does not support on-device wake recognition. Use Start voice call instead.");
}

/** Check installed packs individually at short-command quality, not dictation. Prefer UK English, but accept US English. */
export async function findWakeLanguage(R: RecognitionConstructor, signal: AbortSignal): Promise<WakeLanguage | undefined> {
  if (!R.available) throw unsupported();
  let downloadable: WakeLanguage | undefined;
  let downloading: WakeLanguage | undefined;
  for (const lang of ["en-GB", "en-US"] as const) {
    if (signal.aborted) return;
    const status = await R.available({langs: [lang], processLocally: true, quality: "command"});
    if (signal.aborted) return;
    if (status === "available") return lang;
    if (status === "downloadable") downloadable ??= lang;
    if (status === "downloading") downloading ??= lang;
  }
  if (downloading) throw new WakeSetupError(languageLabel(downloading) + " local language pack is downloading. Try Enable wake phrase when it finishes.");
  if (downloadable && R.install) throw new WakeSetupError(languageLabel(downloadable) + " local language pack is needed. Install it explicitly; download size depends on the browser.", downloadable);
  if (downloadable) throw new WakeSetupError(languageLabel(downloadable) + " local language pack is needed, but this browser cannot install it from Alpha. Use Start voice call or install it through the browser.");
  throw new WakeSetupError("Your browser reports no downloadable or installed UK/US English local command pack. Update your browser (Chrome 139+ supports the experimental API), check microphone permissions, then try Enable wake phrase again. A compatible pack is not guaranteed. Start voice call still works; Alpha never sends standby microphone audio to a remote speech service.");
}

/** Installer is deliberately separate from the wake listener; never auto-download. */
export async function installWakePack(R: RecognitionConstructor, lang: WakeLanguage): Promise<void> {
  if (!R.available || !R.install) throw unsupported();
  const status = await R.available({langs:[lang], processLocally:true, quality:"command"});
  if (status === "available") return;
  if (status !== "downloadable") throw new WakeSetupError(status === "downloading" ? "The language pack is already downloading. Check again when it finishes." : "The selected language pack is no longer downloadable.");
  if (!await R.install({langs:[lang],processLocally:true,quality:"command"})) throw new WakeSetupError("The browser could not install the local language pack. Check your connection and browser permissions.");
  if (await R.available({langs:[lang],processLocally:true,quality:"command"}) !== "available") throw new WakeSetupError("Language pack installation is not ready yet. Check again later.");
}
export function wakeErrorMessage(code?: string) {
  switch (code) {
    case "not-allowed": return "Microphone or local speech permission denied. Allow it in your browser, then enable wake detection again.";
    case "service-not-allowed": return "The browser denied local speech service access or could not use its language pack. Check permissions and installed packs.";
    case "audio-capture": return "No usable microphone was found. Check your selected input device and permissions.";
    case "language-not-supported": return "The browser could not use the installed local language pack. Check language support and try again.";
    case "no-speech": return "Wake listening ended without detecting speech. Enable it again when ready.";
    case "network": return "The browser could not start local recognition. No remote wake fallback was used.";
    default: return "Local wake recognition stopped unexpectedly. Check your browser permissions and try again.";
  }
}

/** Foreground-only wake listener. No fallback to browser/cloud speech. */
export async function startWakeListener(R: RecognitionConstructor, signal: AbortSignal,
  onWake: (lang: WakeLanguage)=>void, onEnded:(reason:string)=>void, onStarted?: (lang: WakeLanguage)=>void) {
  if (!R.available) throw unsupported();
  const r = new R();
  if (!("processLocally" in r)) throw unsupported();
  const lang = await findWakeLanguage(R, signal);
  if (signal.aborted || !lang) return;
  let active = true;
  const cancel = () => finish("cancel");
  function finish(reason: "wake" | "cancel" | "ended", message?: string) {
    if (!active) return;
    active = false;
    signal.removeEventListener("abort",cancel);
    try { r.abort(); } catch { /* already ended */ }
    if (reason === "wake") onWake(lang!);
    else if (reason === "ended") onEnded(message || "The browser ended local wake listening. Enable it again when ready.");
  }
  signal.addEventListener("abort",cancel,{once:true});
  r.processLocally = true;
  r.lang = lang;
  r.continuous = true;
  r.interimResults = false;
  r.onstart = () => { if (active) onStarted?.(lang); };
  r.onresult = ({results}) => {
    if (!active) return;
    const last = Array.from(results).at(-1);
    if (last?.isFinal && isWakePhrase(last[0]?.transcript || "")) finish("wake");
  };
  r.onend = () => finish("ended");
  r.onerror = (event) => finish("ended", wakeErrorMessage(event?.error));
  try { r.start(); } catch (error) {
    finish("ended", (error as Error).name === "NotAllowedError" ? wakeErrorMessage("not-allowed") : wakeErrorMessage());
  }
}
