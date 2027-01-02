import { modelHistory, type ChatMessage } from "./modelHistory.ts";
import type { ChatTurn } from "./chatHistory.ts";

// Cloud context is ephemeral, and can contain only completed public cloud turns.
// Never pass stored chat, workspace records, private memory, or private call transcripts here.
// An explicitly approved public call uses its own separate, cleared instance.
export function createPublicConversation() {
  let turns: ChatTurn[] = [];
  return {
    payload(question: string, inCall: boolean): ChatMessage[] {
      return modelHistory(inCall ? [] : turns, question);
    },
    record(question: string, answer: string, inCall: boolean) {
      if (!inCall)
        turns = [
          ...turns,
          {
            id: crypto.randomUUID(),
            q: question,
            a: answer,
            createdAt: Date.now(),
          },
        ].slice(-6);
    },
    lastQuestion(){return turns.at(-1)?.q??"";},
    clear() {
      turns = [];
    },
  };
}
