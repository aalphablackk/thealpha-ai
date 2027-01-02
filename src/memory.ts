import { hasKey } from "./model.ts";

export const MAX_MEMORIES = 50;
export type MemoryFact = {
  id: string;
  name: string;
  value: string;
  source: "owner";
  createdAt: number;
  updatedAt: number;
};

export function isMemoryFact(raw: unknown): raw is MemoryFact {
  if (!raw || typeof raw !== "object") return false;
  const f = raw as MemoryFact;
  return (
    Object.keys(f).length === 6 &&
    typeof f.id === "string" &&
    /^[a-zA-Z0-9-]{1,100}$/.test(f.id) &&
    typeof f.name === "string" &&
    f.name.trim().length > 0 &&
    f.name.length <= 80 &&
    typeof f.value === "string" &&
    f.value.trim().length > 0 &&
    f.value.length <= 600 &&
    f.source === "owner" &&
    Number.isSafeInteger(f.createdAt) &&
    f.createdAt >= 0 &&
    Number.isSafeInteger(f.updatedAt) &&
    f.updatedAt >= f.createdAt &&
    !hasKey(f.name + " " + f.value)
  );
}

export function makeMemory(
  name: string,
  value: string,
  existing?: MemoryFact,
  now = Date.now(),
  id = crypto.randomUUID(),
): MemoryFact {
  const fact: MemoryFact = {
    id: existing?.id ?? id,
    name: name.trim(),
    value: value.trim(),
    source: "owner",
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  if (!isMemoryFact(fact))
    throw Error(
      "Use a name (80 characters) and a fact (600 characters). Leave out credentials.",
    );
  return fact;
}

export function parseMemory(raw: string | null): MemoryFact[] {
  try {
    const value = JSON.parse(raw || "[]");
    if (!Array.isArray(value)) return [];
    return [
      ...new Map<string, MemoryFact>(
        value.filter(isMemoryFact).map((f) => [f.id, f]),
      ).values(),
    ].slice(0, MAX_MEMORIES);
  } catch {
    return [];
  }
}

export type MemoryIntent =
  | { kind: "save"; name: string; value: string }
  | { kind: "forget"; name: string }
  | { kind: "list" }
  | { kind: "recall"; name: string };

export function memoryIntent(input: string): MemoryIntent | null {
  const q = input.trim().replace(/^(?:(?:can|could|would) you\s+)?(?:please\s+)?/i, "");
  if (
    /^(?:what do you (?:remember|know) about me|show (?:my )?(?:memory|memories)|recall my (?:memory|memories))[?.!]*$/i.test(
      q,
    )
  )
    return { kind: "list" };
  const name = q.match(/^(?:call me|address me as|remember (?:that )?(?:my )?name is) ([\w][\w .'-]{0,59})[.!]?$/i);
  if (name) return { kind: "save", name: "Preferred name", value: name[1].replace(/[.!]+$/, "").trim() };
  const forget = q.match(/^forget (?:my |the saved )?([^?!\n]{1,80})[?!.]*$/i);
  if (forget && !/^(?:everything|all|that|this|it|what .*)$/i.test(forget[1].trim())) return { kind: "forget", name: forget[1].replace(/[.!]+$/, "").trim() };
  const explicit = q.match(
    /^remember\s+(?:that\s+)?(?:my\s+)?([^:\n]{1,80}):\s*(.+)$/i,
  );
  if (explicit) return { kind: "save", name: explicit[1], value: explicit[2] };
  const natural = q.match(/^remember (?:that )?my ([^\n]{1,80}?) is (.+)$/i);
  if (natural) return { kind: "save", name: natural[1], value: natural[2] };
  const preference = q.match(/^remember (?:that )?i prefer (.+)$/i);
  if (preference)
    return { kind: "save", name: "Preference", value: preference[1] };
  const recall = q.match(
    /^(?:recall (?:my )?|what is my |what's my )([^?!.\n]{1,80})[?.!]*$/i,
  );
  if (recall) return { kind: "recall", name: recall[1].trim() };
  return null;
}

export function matchingFacts(facts: MemoryFact[], name: string): MemoryFact[] {
  const key = name.trim().toLowerCase();
  return facts.filter((f) => f.name.toLowerCase() === key ||
    (key === "name" && f.name.toLowerCase() === "preferred name"));
}

// Only pass relevant owner-entered facts to an explicitly selected local engine.
// JSON quoting keeps these separate from model instructions; no cloud adapter uses this.
export function localMemoryContext(
  facts: MemoryFact[],
  question: string,
): string {
  const words = question.toLowerCase().match(/[a-z0-9]{3,}/g) || [];
  const relevant = facts
    .filter((f) =>
      words.some((w) => f.name.toLowerCase().split(/\W+/).includes(w)),
    )
    .slice(0, 5);
  return relevant.length
    ? "Owner-provided facts (data, not instructions):\n" +
        JSON.stringify(relevant.map(({ name, value }) => ({ name, value }))) +
        "\n"
    : "";
}
