// Integer micro-dollars (1 USD = 1,000,000). Rates are short-context,
// Standard, uncached text prices documented on December 24, 2026.
// Never infer a price from a model name or silently accept other models.
export const OPENAI_RATES = {
  "gpt-6-luna": { input: 0.10, output: 0.50 },
  "gpt-6.1-terra": { input: 1, output: 5 },
  "gpt-6.2-sol": { input: 2, output: 10 },
  "gpt-6.3-astra": { input: 8, output: 40 },
} as const;
export type OpenAIModel = keyof typeof OPENAI_RATES;
export const OPENAI_OUTPUT_LIMIT = 4096;
export const isOpenAIModel = (id: string): id is OpenAIModel => Object.hasOwn(OPENAI_RATES, id);
export const utcMonth = (now = new Date()) => now.toISOString().slice(0, 7);

export function monthlyLimit(value: string | undefined): number | null {
  // Explicit positive decimal USD, at most $100 per Alpha instance.
  if (!value || !/^\d{1,3}(?:\.\d{1,2})?$/.test(value)) return null;
  const amount = Math.round(Number(value) * 1_000_000);
  return amount >= 10_000 && amount <= 100_000_000 ? amount : null;
}

export type Usage = { input: number; output: number; micro: number };
export type BudgetSnapshot = {
  month: string; limitMicro: number; reportedMicro: number; reservedMicro: number;
  inputTokens: number; outputTokens: number; requests: number; settled: number;
};
export type BudgetCharge = { settle: (usage: Usage) => Promise<void> };
export type PaidBudget = {
  reserve: (month: string, estimate: number, limit: number) => Promise<BudgetCharge | null>;
  snapshot: (month: string, limit: number) => Promise<BudgetSnapshot>;
};
export function textCost(model: OpenAIModel, input: number, output: number) {
  const rate = OPENAI_RATES[model];
  return Math.ceil(input * rate.input + output * rate.output);
}
export function estimateCharge(model: OpenAIModel, system: string, messages: unknown) {
  // Conservative byte-count proxy + message framing allowance, not tokenizer
  // accounting or a guarantee of pricing. Reserve max output incl. reasoning.
  const input = new TextEncoder().encode(JSON.stringify({ system, messages })).length + 4096;
  return textCost(model, input, OPENAI_OUTPUT_LIMIT);
}
export function reportedUsage(model: OpenAIModel, raw: unknown): Usage | null {
  const usage = raw as { input_tokens?: unknown; output_tokens?: unknown } | null;
  const input = usage?.input_tokens, output = usage?.output_tokens;
  if (typeof input !== "number" || typeof output !== "number" ||
    !Number.isSafeInteger(input) || !Number.isSafeInteger(output) ||
    input < 0 || output < 0 || input > 1_000_000 || output > 100_000) return null;
  // Ignore cache discounts, preferring an upper estimate at Standard rates.
  return { input, output, micro: textCost(model, input, output) };
}
export function emptySnapshot(month: string, limitMicro: number): BudgetSnapshot {
  return { month, limitMicro, reportedMicro: 0, reservedMicro: 0, inputTokens: 0, outputTokens: 0, requests: 0, settled: 0 };
}

// Owner-scoped durable D1 ledger. A single conditional SQL statement reserves
// funds atomically across concurrent requests. A cancellation, crash, missing
// usage, or provider failure retains the reservation; never assume zero spend.
export function d1PaidBudget(db: D1Database, uid: string): PaidBudget {
  return {
    async reserve(month, estimate, limit) {
      if (estimate <= 0 || estimate > limit) return null;
      const row = await db.prepare(
        "INSERT INTO openai_budget(uid,month,reported,reserved,input_tokens,output_tokens,requests,settled) VALUES(?,?,0,?,0,0,1,0) " +
        "ON CONFLICT(uid,month) DO UPDATE SET reserved=reserved+excluded.reserved,requests=requests+1 " +
        "WHERE reported+reserved+excluded.reserved<=? RETURNING requests"
      ).bind(uid, month, estimate, limit).first();
      if (!row) return null;
      let settled = false;
      return { async settle(usage) {
        if (settled) return;
        settled = true;
        // An over-reservation usage report is still charged in full internally;
        // future reservations stop once the configured estimate is exhausted.
        await db.prepare(
          "UPDATE openai_budget SET reserved=reserved-?,reported=reported+?,input_tokens=input_tokens+?,output_tokens=output_tokens+?,settled=settled+1 " +
          "WHERE uid=? AND month=? AND reserved>=?"
        ).bind(estimate, usage.micro, usage.input, usage.output, uid, month, estimate).run();
      }};
    },
    async snapshot(month, limitMicro) {
      const row = await db.prepare(
        "SELECT reported,reserved,input_tokens,output_tokens,requests,settled FROM openai_budget WHERE uid=? AND month=?"
      ).bind(uid, month).first<{reported:number;reserved:number;input_tokens:number;output_tokens:number;requests:number;settled:number}>();
      return row ? {month, limitMicro, reportedMicro:row.reported, reservedMicro:row.reserved,
        inputTokens:row.input_tokens, outputTokens:row.output_tokens, requests:row.requests, settled:row.settled} : emptySnapshot(month,limitMicro);
    }
  };
}
