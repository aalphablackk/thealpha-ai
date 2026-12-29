// Generate a machine-specific Wrangler config for the Cloudflare Builds runner.
// Usage: node worker/prepare-cloud-deploy.mjs WORKER_NAME FIREBASE_PROJECT_ID D1_ID [--workers-ai-free]
// No credentials or personal identifiers are included in the generated file.
// Configure runtime owner UIDs and provider keys separately in Cloudflare Secrets.
import { readFileSync, writeFileSync } from "node:fs";

const [name, projectId, databaseId, ...extra] = process.argv.slice(2);
const namePattern = /^[a-z][a-z0-9-]{1,61}[a-z0-9]$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const enableFreeWorkersAI = extra.length === 1 && extra[0] === "--workers-ai-free";
if ((extra.length && !enableFreeWorkersAI) || !namePattern.test(name || "") || !namePattern.test(projectId || "") ||
    !uuidPattern.test(databaseId || "") || databaseId === "00000000-0000-0000-0000-000000000000") {
  throw new Error("Provide a Worker name, Firebase project ID, and valid D1 database ID.");
}

const template = new URL("./wrangler.example.json", import.meta.url);
const destination = new URL("./wrangler.json", import.meta.url);
const config = JSON.parse(readFileSync(template, "utf8"));
if (config.d1_databases.length !== 1 || config.d1_databases[0].binding !== "DB") {
  throw new Error("Unexpected D1 binding configuration.");
}

config.name = name;
config.vars.FIREBASE_PROJECT_ID = projectId;
config.vars.APP_ORIGIN = `https://${projectId}.web.app`;
for (const key of ["MODEL_OWNER_UID", "AUTOMATION_OWNER_UID", "GROQ_MODEL", "GEMINI_MODEL"]) {
  delete config.vars[key];
}
config.vars.OPENAI_PAID_ENABLED = "false";
config.vars.CLOUDFLARE_FREE_PLAN_CONFIRMED = enableFreeWorkersAI ? "true" : "false";
// Only pass --workers-ai-free after verifying this account is on Workers Free.
if (enableFreeWorkersAI) config.ai = { binding: "AI" };
config.d1_databases[0].database_id = databaseId;
config.keep_vars = true;
config.workers_dev = true;
config.preview_urls = false;

// Never overwrite an existing owner-created local config.
writeFileSync(destination, JSON.stringify(config, null, 2) + "\n", { flag: "wx" });
console.log("Prepared Cloudflare Worker configuration (no secrets).");
