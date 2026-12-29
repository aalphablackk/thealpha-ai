import { done, hasKey, validate, type Item } from "./model.ts";

export const MAX_BACKUP_RECORDS = 200;
export const MAX_BACKUP_BYTES = 2 * 1024 * 1024;
const FORMAT = "alpha-workspace-records";
const keys = [
  "id", "area", "kind", "title", "date", "start", "finish", "notes", "priority",
  "status", "link", "group", "actual", "target", "plan", "updated", "completed",
] as const;
const stringKeys = [
  "id", "kind", "title", "date", "start", "finish", "notes", "priority",
  "status", "link", "group", "plan", "completed",
] as const;

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function exact(value: Record<string, unknown>, fields: readonly string[]) {
  return Object.keys(value).length === fields.length &&
    fields.every(field => Object.prototype.hasOwnProperty.call(value, field));
}
function validDay(value: string) {
  if (!/^\d{4}-\d\d-\d\d$/.test(value)) return false;
  const d = new Date(value + "T00:00:00Z");
  return Number.isFinite(+d) && d.toISOString().slice(0, 10) === value;
}
function containsCredential(value: Item) {
  const text = JSON.stringify(value);
  if (hasKey(text) || /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----|\b(?:AKIA|ASIA)[A-Z0-9]{16}\b|\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/i.test(text))
    return true;
  // Decode URL parameter names before testing so encoding cannot hide a signed URL.
  if (value.link) {
    try {
      const url = new URL(value.link);
      const sensitive = (key: string) => /^(?:token|key|api[_-]?key|password|secret|auth|authorization|access[_-]?token|refresh[_-]?token|client[_-]?secret|session|signature|code|x-amz-.+|x-goog-.+)$/i.test(key);
      if ([...url.searchParams.keys(), ...new URLSearchParams(url.hash.slice(1)).keys()].some(sensitive)) return true;
    } catch { return true; }
  }
  // Do not include common credential-bearing query parameters or headers from records.
  return (["title", "notes", "plan", "group", "link"] as const).some(key =>
    /\b(?:authorization\s*:\s*bearer\s+\S+|(?:token|access_token|api[_-]?key|password|secret|client_secret|refresh_token)\s*[=:]\s*["']?[^\s,"']{6,})/i.test(value[key]));
}
function record(value: unknown): Item {
  if (!object(value) || !exact(value, keys) ||
      !stringKeys.every(key => typeof value[key] === "string") ||
      !Number.isInteger(value.area) || Number(value.area) < 0 || Number(value.area) > 5 ||
      typeof value.actual !== "number" || !Number.isFinite(value.actual) ||
      typeof value.target !== "number" || !Number.isFinite(value.target) ||
      !Number.isSafeInteger(value.updated) || Number(value.updated) < 0)
    throw Error("Invalid record fields.");
  const item = value as Item;
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(item.id) || !validDay(item.date) ||
      (item.completed && !validDay(item.completed)) || (!done(item) && item.completed) ||
      containsCredential(item) || validate(item))
    throw Error("Invalid or credential-bearing workspace record.");
  // Return only the validated allowlisted fields, not arbitrary attached metadata.
  return Object.fromEntries(keys.map(key => [key, item[key]])) as Item;
}
function records(value: unknown, maxRecords = MAX_BACKUP_RECORDS): Item[] {
  if (!Array.isArray(value) || value.length > maxRecords)
    throw Error("A workspace record collection can contain at most " + maxRecords + " records.");
  const seen = new Set<string>();
  return value.map((entry, index) => {
    try {
      const item = record(entry);
      if (seen.has(item.id)) throw Error("Duplicate ID.");
      seen.add(item.id);
      return item;
    } catch { throw Error("Record " + (index + 1) + " is invalid, duplicated or contains a recognized credential. Nothing was processed."); }
  });
}
function sizeGuard(text: string) {
  if (new TextEncoder().encode(text).length > MAX_BACKUP_BYTES)
    throw Error("Backup exceeds the 2 MiB size limit.");
}

export function createWorkspaceBackup(items: Item[], now = new Date()): string {
  const file = JSON.stringify({ format: FORMAT, version: 1, createdAt: now.toISOString(), records: records(items) }, null, 2);
  sizeGuard(file);
  return file;
}
export function parseWorkspaceBackup(text: string): Item[] {
  sizeGuard(text);
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw Error("This is not a valid JSON backup."); }
  if (Array.isArray(value)) return records(value); // legacy raw-array backup
  if (!object(value) || !exact(value, ["format", "version", "createdAt", "records"]) ||
      value.format !== FORMAT || value.version !== 1 || typeof value.createdAt !== "string" ||
      !Number.isFinite(Date.parse(value.createdAt)))
    throw Error("Unsupported workspace backup format or version.");
  return records(value.records);
}

/** The existing demo may already have more than one backup's worth of records. */
export function parseStoredWorkspaceRecords(text: string): Item[] {
  if (new TextEncoder().encode(text).length > 5 * 1024 * 1024)
    throw Error("The current demo records are too large to safely combine.");
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw Error("The current demo records could not be read. Nothing was copied."); }
  return records(value, 2000);
}

function contentKey(item: Item) {
  return JSON.stringify(keys.filter(key => key !== "id" && key !== "updated").map(key => item[key]));
}
export function planWorkspaceRestore(incoming: Item[], existing: Item[]) {
  const content = new Set(existing.map(contentKey));
  const additions: Item[] = [];
  for (const item of records(incoming)) {
    const key = contentKey(item);
    if (content.has(key)) continue;
    content.add(key);
    additions.push(item);
  }
  return { additions, skipped: incoming.length - additions.length };
}
export function freshWorkspaceCopies(
  incoming: Item[], existing: Item[], newId = () => crypto.randomUUID(), now = Date.now(),
) {
  if (!Number.isSafeInteger(now) || now < 0) throw Error("Invalid copy timestamp.");
  const used = new Set([...existing, ...incoming].map(item => item.id));
  return planWorkspaceRestore(incoming, existing).additions.map(item => {
    let id = newId();
    for (let attempt = 0; used.has(id) && attempt < 3; attempt++) id = newId();
    if (used.has(id) || !/^[A-Za-z0-9_-]{1,100}$/.test(id))
      throw Error("Could not assign a fresh record ID. No records were copied.");
    used.add(id);
    return { ...item, id, updated: now };
  });
}

/** Called inside a transaction. Read all destinations before staging any writes. */
export async function stageFreshWorkspaceCopies(
  copies: Item[],
  sameOwner: () => boolean,
  exists: (id: string) => Promise<boolean>,
  stage: (item: Item) => void,
) {
  const valid = records(copies);
  const requireOwner = () => {
    if (!sameOwner()) throw Error("The active account changed. Nothing was copied.");
  };
  requireOwner();
  const collisions = await Promise.all(valid.map(item => exists(item.id)));
  requireOwner();
  if (collisions.some(Boolean))
    throw Error("A record ID is already in use. Nothing was copied; preview again.");
  valid.forEach(stage);
}
