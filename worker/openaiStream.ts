import { type BudgetCharge, type OpenAIModel, reportedUsage } from "./openaiBudget.ts";

// Translate the Responses lifecycle to Alpha's existing bounded chat SSE
// protocol. Only visible text and generic terminal events leave the gateway;
// raw upstream errors, reasoning, response IDs and usage details stay server-side.
export function openAIStream(source: ReadableStream<Uint8Array>, model: OpenAIModel, charge: BudgetCharge) {
  const decoder = new TextDecoder("utf-8", {fatal:true,ignoreBOM:false}), encoder = new TextEncoder();
  let pending = "", data = "", terminal = false;
  const MAX_EVENT = 512_000;

  async function feed(value: string, controller: TransformStreamDefaultController<Uint8Array>, eof = false) {
    pending += value;
    const send = (event: unknown) => controller.enqueue(encoder.encode("data: " + (event === "[DONE]" ? event : JSON.stringify(event)) + "\n\n"));
    const dispatch = async () => {
      if (!data.trim() || terminal) { data = ""; return; }
      const raw = data.trim(); data = "";
      const event = JSON.parse(raw);
      if (!event || typeof event !== "object" || typeof event.type !== "string") throw Error("Invalid response event.");
      if (event.type === "response.output_text.delta") {
        if (typeof event.delta !== "string") throw Error("Invalid response text.");
        send({choices:[{delta:{content:event.delta}}]});
      } else if (event.type === "response.completed" || event.type === "response.incomplete" || event.type === "response.failed" || event.type === "error") {
        terminal = true;
        const response = event.response;
        const usage = reportedUsage(model, response?.usage);
        // Settling only documented Standard-rate usage; unexpected price tier
        // or model retains the conservative estimate for later reconciliation.
        if (usage && (response?.service_tier === "default" || response?.service_tier === "standard") &&
          (response?.model === model || (typeof response?.model === "string" && response.model.startsWith(model + "-")))) {
          try { await charge.settle(usage); } catch { /* outstanding estimate remains */ }
        }
        if (event.type === "response.completed" && response?.status === "completed") {
          send({choices:[{finish_reason:"stop"}]}); send("[DONE]");
        } else if (event.type === "response.incomplete" && response?.incomplete_details?.reason === "max_output_tokens") {
          send({choices:[{finish_reason:"length"}]});
        } else {
          send({error:"Provider interrupted the reply."});
        }
      }
    };
    const line = async (value: string) => {
      if (value.length > MAX_EVENT) throw Error("Oversized response event.");
      if (!value) { await dispatch(); return; }
      if (!value.startsWith("data:")) return;
      data += value.slice(5).replace(/^ /,"") + "\n";
      if (data.length > MAX_EVENT) throw Error("Oversized response event.");
    };
    const separators = /\r\n|\r|\n/g;
    let start = 0, match: RegExpExecArray | null;
    while (!terminal && (match = separators.exec(pending))) {
      if (!eof && match[0] === "\r" && separators.lastIndex === pending.length) break;
      await line(pending.slice(start,match.index));
      start = separators.lastIndex;
    }
    pending = terminal ? "" : pending.slice(start);
    if (pending.length > MAX_EVENT) throw Error("Oversized response line.");
    if (eof && !terminal) {
      if (pending) await line(pending);
      await dispatch();
      pending = "";
    }
  }
  return source.pipeThrough(new TransformStream<Uint8Array,Uint8Array>({
    async transform(chunk, controller) {
      if (terminal) return;
      try { await feed(decoder.decode(chunk,{stream:true}), controller); }
      catch { terminal = true; controller.enqueue(encoder.encode('data: {"error":"Invalid provider stream."}\n\n')); }
    },
    async flush(controller) {
      if (terminal) return;
      try { await feed(decoder.decode(), controller, true); } catch { /* no completion marker */ }
    }
  }));
}
