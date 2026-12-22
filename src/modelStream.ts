// SSE transports may split UTF-8 characters, JSON, lines and event boundaries,
// or deliver many complete events in one large network chunk.
const MAX_EVENT = 64000;
const MAX_ANSWER = 24000;

export async function readModelStream(stream: ReadableStream<Uint8Array>, onText: (text: string)=>void, signal?: AbortSignal) {
  const reader = stream.getReader(), decoder = new TextDecoder("utf-8", {fatal:true});
  let pending = "", event = "", text = "", complete = false, finished = false;
  function dispatch() {
    const content = event.trim();
    event = "";
    if (!content) return;
    if (content === "[DONE]") { complete = true; return; }
    let entry;
    try { entry = JSON.parse(content); } catch { throw Error("Invalid provider stream event."); }
    if (!entry || typeof entry !== "object") throw Error("Invalid provider stream event.");
    if (entry.error) throw Error("Provider interrupted the reply.");
    const choice = entry.choices?.[0];
    const chunk = choice?.delta?.content;
    if (typeof chunk === "string") {
      if (text.length + chunk.length > MAX_ANSWER) throw Error("Reply exceeded the permitted length.");
      text += chunk;
      onText(text);
    }
    if (choice?.finish_reason === "length")
      throw Error("The provider reached its output limit. Continue the incomplete response or retry.");
    if (choice?.finish_reason === "stop") finished = true;
    else if (choice?.finish_reason) throw Error("Provider could not finish the reply.");
  }
  function line(value: string) {
    if (value.length > MAX_EVENT) throw Error("Invalid provider stream: event too large.");
    if (!value) { dispatch(); return; }
    if (!value.startsWith("data:")) return; // comments/id/event/retry metadata
    const data = value.slice(5).replace(/^ /, "");
    if (event.length + data.length + 1 > MAX_EVENT) throw Error("Invalid provider stream: event too large.");
    event += data + "\n";
  }
  function feed(value: string, eof = false) {
    pending += value;
    // Bound individual lines/events after consuming the complete frames.
    // A network chunk can legitimately be larger than MAX_EVENT.
    const separators = /\r\n|\r|\n/g;
    let start=0, match: RegExpExecArray | null;
    while (!complete && (match=separators.exec(pending))) {
      if (!eof && match[0]==="\r" && separators.lastIndex===pending.length) break;
      line(pending.slice(start,match.index));
      start=separators.lastIndex;
    }
    pending=pending.slice(start);
    if (complete) return;
    if (pending.length > MAX_EVENT) throw Error("Invalid provider stream: line too large.");
    if (eof) {
      if (pending) line(pending);
      pending="";
      dispatch();
    }
  }
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    while (!complete) {
      if (signal?.aborted) throw Error("Reply cancelled.");
      const {done,value}=await reader.read();
      if (done) { feed(decoder.decode(),true); break; }
      feed(decoder.decode(value,{stream:true}));
    }
    if (signal?.aborted) throw Error("Reply cancelled.");
    if ((!complete && !finished) || !text.trim()) throw Error("Reply incomplete. Continue the response or try again.");
    // Keep leading whitespace: a continuation can finish an incomplete word,
    // code line or table row. The normal chat path trims its completed turn.
    return text;
  } finally {
    signal?.removeEventListener("abort", cancel);
    await reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
}
