import type { ChatTurn } from "./chatHistory";

export const MAX_CALL_TURNS = 6;

export function isEndCallIntent(value: string) {
  const q = value.toLowerCase().replace(/’/g, "'").trim();
  // An imperative or intentional first-person request, not a discussion of calls.
  return /^(?:(?:please[, ]+|(?:can|could|would) you (?:please )?|i (?:want|need|would like) (?:you )?to )?(?:(?:cut|end|stop|disconnect) (?:the |this |our )?call|hang up(?: (?:the |this |our )?call)?)|i (?:don't|do not) want to talk to you (?:again|anymore))(?=$|[\s.,!?;:])/.test(
    q,
  );
}

export type ShareIntent =
  | { kind: "last" }
  | { kind: "current"; question: string };
/** Only explicit imperatives requesting chat output are treated as sharing. */
export function callShareIntent(value: string): ShareIntent | null {
  const q = value.trim();
  const prefix =
    /^(?:(?:please[, ]+|(?:can|could|would) you (?:please )?)?)(?:send|show|put|write)(?: me)?(?: (?:that|this|it|your (?:last )?(?:answer|response)|the (?:last )?(?:answer|response)|that answer))? (?:in|into|to) (?:the )?chat\b/i;
  const match = q.match(prefix);
  if (match) {
    const tail = q
      .slice(match[0].length)
      .replace(/^[\s:,.!?;-]+/, "")
      .replace(/[.!?]+$/, "")
      .trim();
    const refersBack =
      /\b(?:that|this|it|last|answer|response)\b/i.test(match[0]) &&
      !/^\s*:/i.test(q.slice(match[0].length));
    return refersBack ||
      !tail ||
      /^(?:please|thanks|thank you|for me|now)[.!?]*$/i.test(tail)
      ? { kind: "last" }
      : { kind: "current", question: tail };
  }
  const suffix = q.match(
    /(?:[,;]\s*|\s+and\s+)(?:also\s+)?(?:send|show|put|write)(?: me)?(?: (?:that|this|it|the answer|your response))? (?:in|into|to) (?:the )?chat(?: please)?[.!?]*$/i,
  );
  if (suffix?.index !== undefined) {
    const question = q.slice(0, suffix.index).trim();
    if (question) return { kind: "current", question };
  }
  return null;
}

export function retainCallTurn(
  turns: ChatTurn[],
  question: string,
  answer: string,
  id: string,
  createdAt: number,
): ChatTurn[] {
  return [
    ...turns,
    { id, q: question.slice(0, 3200), a: answer.slice(0, 24000), createdAt },
  ].slice(-MAX_CALL_TURNS);
}
