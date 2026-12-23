import {hasKey} from "./model.ts";
import type {ChatMessage} from "./modelHistory.ts";
import {MAX_ANSWER,MAX_QUESTION} from "./chatHistory.ts";
export type PartialReply = {q:string; a:string; provider?:string; failed?:boolean};
const MAX_TAIL=3200;

export function continuationMessages(question: string, prefix:string): ChatMessage[] {
  if (!prefix.trim() || !question.trim() || question.length>MAX_QUESTION || prefix.length>=MAX_ANSWER
    || hasKey(question) || hasKey(prefix)) throw Error("Cannot continue this response safely. Ask a shorter question without credentials.");
  const tail=prefix.slice(-MAX_TAIL).replace(/^[\uDC00-\uDFFF]/,"");
  return [
    {role:"user",content:question},
    {role:"assistant",content:tail},
    {role:"user",content:"The assistant reply above is the trailing part of an unfinished answer. Continue exactly from its final character and complete the original question. Output only new continuation text. Do not repeat the existing answer, add an introduction, or open an already-open code fence. Preserve any leading whitespace or punctuation needed to finish an incomplete word, sentence, table row or code line."},
  ];
}

// Strip an exact echoed tail, without trying to guess semantic duplicates or
// deleting intentional small repeated code fragments.
export function mergeContinuation(prefix:string, suffix:string, streaming=false) {
  if (!suffix) return prefix;
  const tail=prefix.slice(-MAX_TAIL);
  if (streaming && tail.includes(suffix)) return prefix;
  // A long response that begins by echoing its original opening rather than
  // the requested tail is a restart. Keep the previous incomplete answer.
  if (prefix.length>MAX_TAIL && suffix.length>=32 && suffix.startsWith(prefix.slice(0,32)) && !tail.includes(prefix.slice(0,32)))
    throw Error("The model restarted the answer. Keep the existing text and try another continuation.");
  const threshold=Math.min(8,prefix.length);
  let overlap=0;
  for (let count=Math.min(tail.length,suffix.length); count>=threshold;count--) {
    if (tail.endsWith(suffix.slice(0,count))) { overlap=count;break; }
  }
  const result=prefix+suffix.slice(overlap);
  if (result.length>MAX_ANSWER) throw Error("The combined response reached its maximum length. Ask a shorter question.");
  return result;
}
