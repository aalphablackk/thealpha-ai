// Keep the local development ledger durable across Vite restarts. Exclusive
// lock + atomic rename; concurrent processes cannot overspend the same budget.
// Corrupt files or crash-left locks fail closed. No prompts or API keys stored.
import { mkdir, readFile, writeFile, rename, rm } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { emptySnapshot } from "../worker/openaiBudget.ts";
const fields = ["reportedMicro","reservedMicro","inputTokens","outputTokens","requests","settled"];
export function localPaidBudget(directory) {
  const file = path.join(directory, ".alpha-paid-budget.json"), lock = file + ".lock";
  async function transaction(fn, write = true) {
    await mkdir(lock, {mode:0o700}); // EEXIST intentionally blocks a competing process.
    let temp;
    try {
      let state = {};
      try { state = JSON.parse(await readFile(file, "utf8")); }
      catch (error) { if (error.code !== "ENOENT") throw error; }
      if (!state || typeof state !== "object" || Array.isArray(state) ||
        Object.entries(state).some(([key,row]) => !/^\d{4}-\d\d$/.test(key) || !row ||
          !fields.every(f=>Number.isSafeInteger(row[f]) && row[f]>=0))) throw Error("Invalid budget ledger.");
      const result = fn(state);
      if (write) {
        temp = file + "." + randomUUID() + ".tmp";
        await writeFile(temp,JSON.stringify(state),{mode:0o600,flag:"wx"});
        await rename(temp,file);
      }
      return result;
    } finally {
      if (temp) await rm(temp,{force:true}).catch(()=>{});
      await rm(lock,{recursive:true,force:true});
    }
  }
  return {
    async reserve(month, estimate, limit) {
      if (estimate <= 0 || estimate > limit) return null;
      const accepted = await transaction(state => {
        const row = state[month] ??= emptySnapshot(month,limit);
        if (row.reportedMicro + row.reservedMicro + estimate > limit) return false;
        row.reservedMicro += estimate; row.requests++;
        return true;
      });
      if (!accepted) return null;
      let settled = false;
      return { async settle(usage) {
        if (settled) return;
        settled = true;
        await transaction(state => {
          const row = state[month];
          if (!row || row.reservedMicro < estimate) throw Error("Missing budget reservation.");
          row.reservedMicro -= estimate; row.reportedMicro += usage.micro;
          row.inputTokens += usage.input; row.outputTokens += usage.output; row.settled++;
        });
      }};
    },
    snapshot(month, limitMicro) {
      return transaction(state => ({...(state[month] ?? emptySnapshot(month,limitMicro)),month,limitMicro}),false);
    }
  };
}
