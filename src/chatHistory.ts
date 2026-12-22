/** A bounded view of conversation turns. Persistent account records are isolated by UID. */
export const MAX_VISIBLE_TURNS = 30;
export const MAX_QUESTION = 3200;
export const MAX_ANSWER = 24000;
export const DEMO_CHAT_KEY = "alpha.demo.chat.v1";

export type ChatTurn = {
  id: string;
  q: string;
  a: string;
  createdAt: number;
};

export function isChatTurn(value: unknown): value is ChatTurn {
  if (!value || typeof value !== "object") return false;
  const v = value as Partial<ChatTurn>;
  return (
    typeof v.id === "string" && v.id.length > 0 && v.id.length <= 100 &&
    typeof v.q === "string" && v.q.length > 0 && v.q.length <= MAX_QUESTION &&
    typeof v.a === "string" && v.a.length > 0 && v.a.length <= MAX_ANSWER &&
    Number.isSafeInteger(v.createdAt) && (v.createdAt ?? -1) >= 0
  );
}

export function recentTurns(...groups: ChatTurn[][]): ChatTurn[] {
  const byId = new Map<string, ChatTurn>();
  for (const group of groups)
    for (const turn of group) if (isChatTurn(turn)) byId.set(turn.id, turn);
  return [...byId.values()]
    .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
    .slice(-MAX_VISIBLE_TURNS);
}

export function parseDemoHistory(raw: string | null): ChatTurn[] {
  try {
    const data: unknown = JSON.parse(raw || "[]");
    return Array.isArray(data) ? recentTurns(data.filter(isChatTurn)) : [];
  } catch {
    return [];
  }
}
