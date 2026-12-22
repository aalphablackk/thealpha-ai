import { hasKey } from "./model.ts";
import type { ChatTurn } from "./chatHistory.ts";
export type ChatMessage = { role: "user" | "assistant"; content: string };
// Latest complete question/answer pairs only. Bound both characters and encoded bytes.
export function modelHistory(turns: ChatTurn[], question: string): ChatMessage[] {
  const result: ChatMessage[] = [{ role: "user", content: question }];
  for (const turn of turns.slice(-6).reverse()) {
    if (hasKey(turn.q) || hasKey(turn.a)) continue;
    const pair: ChatMessage[] = [{role:"user",content:turn.q.slice(0,3200)},{role:"assistant",content:turn.a.slice(0,3200)}];
    const next = [...pair, ...result];
    if (next.reduce((n,m)=>n+m.content.length,0)>18000 || new TextEncoder().encode(JSON.stringify({provider:"gemini",messages:next})).length>27000) break;
    result.unshift(...pair);
  }
  return result;
}
