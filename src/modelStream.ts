// SSE chunks may split UTF-8 characters, JSON, or line boundaries.
export async function readModelStream(stream: ReadableStream<Uint8Array>, onText: (text: string)=>void, signal?: AbortSignal) {
  const reader = stream.getReader(), decoder = new TextDecoder();
  let pending = "", text = "", complete = false, finished = false;
  const process = (line: string) => {
    if (!line.startsWith("data:")) return;
    const content = line.slice(5).trim();
    if (content === "[DONE]") { complete = true; return; }
    if (!content) return;
    const entry = JSON.parse(content);
    if (entry.error) throw Error("Provider interrupted the reply.");
    const choice = entry.choices?.[0];
    const chunk = choice?.delta?.content;
    if (typeof chunk === "string") {
      text += chunk;
      if (text.length > 24000) throw Error("Reply exceeded the permitted length.");
      onText(text);
    }
    if (choice?.finish_reason === "length")
      throw Error("The provider reached its output limit. This answer is incomplete; retry or ask for a shorter section.");
    if (choice?.finish_reason === "stop") finished = true;
    else if (choice?.finish_reason) throw Error("Provider could not finish the reply.");
  };
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    while (!complete) {
      if (signal?.aborted) throw Error("Reply cancelled.");
      const { done, value } = await reader.read();
      if (done) { pending += decoder.decode(); if (pending.trim()) process(pending); break; }
      pending += decoder.decode(value, { stream: true });
      if (pending.length > 64000) throw Error("Invalid provider stream.");
      const lines = pending.split("\n");
      pending = lines.pop() ?? "";
      for (const line of lines) { if (complete) break; process(line.trim()); }
    }
    if (signal?.aborted) throw Error("Reply cancelled.");
    if ((!complete && !finished) || !text.trim()) throw Error("Reply incomplete. Try again.");
    return text.trim();
  } finally {
    signal?.removeEventListener("abort", cancel);
    await reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
}
