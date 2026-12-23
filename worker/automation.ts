import {
  HOUR, MINUTE, MAX_TASKS, parseTaskInput, publicRepo, validId,
  type DurableTask, type TaskInput, type TaskKind, type TaskStatus, type TaskResult,
} from "../src/automation/tasks.ts";

type Row = {
  uid: string;
  id: string;
  kind: TaskKind;
  label: string;
  repo: string | null;
  interval_hours: number | null;
  due_at: number;
  next_at: number;
  status: TaskStatus;
  revision: string;
  claim: string | null;
  lease_until: number | null;
  last_attempt_at: number | null;
  last_result: string | null;
  error: string | null;
};

type Json = (value: unknown, status?: number) => Response;

function view(row: Row, now: number): DurableTask {
  return {
    id: row.id, kind: row.kind, label: row.label, repo: row.repo,
    intervalHours: row.interval_hours, dueAt: row.due_at, nextAt: row.next_at,
    status: row.status, lastAttemptAt: row.last_attempt_at,
    lastResult: row.last_result ? JSON.parse(row.last_result) : null,
    error: row.error,
    checking: row.status === "scheduled" && !!row.claim && (row.lease_until ?? 0) > now,
  };
}

async function find(db: D1Database, uid: string, id: string) {
  return db.prepare("SELECT * FROM automation_tasks WHERE uid=? AND id=?")
    .bind(uid, id).first<Row>();
}

async function list(db: D1Database, uid: string, now: number) {
  const { results } = await db.prepare(
    "SELECT * FROM automation_tasks WHERE uid=? ORDER BY due_at,id LIMIT ?",
  ).bind(uid, MAX_TASKS).all<Row>();
  return results.map(row => view(row, now));
}

async function readJson(req: Request) {
  if (!req.headers.get("Content-Type")?.startsWith("application/json") ||
      Number(req.headers.get("Content-Length")) > 2048) throw Error("Invalid request.");
  const reader = req.body?.getReader();
  if (!reader) throw Error("Missing request body.");
  const decoder = new TextDecoder();
  let body = "", bytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > 2048) { await reader.cancel(); throw Error("Request too large."); }
    body += decoder.decode(value, { stream: true });
  }
  return JSON.parse(body + decoder.decode());
}

function sameInput(row: Row, input: TaskInput) {
  return row.kind === input.kind && (input.kind === "reminder"
    ? row.label === input.label && row.due_at === input.dueAt
    : row.repo === input.repo && row.interval_hours === input.intervalHours);
}

/** Every entry point is gated by the origin and verified UID in worker/index.ts. */
export async function automationRoute(
  req: Request, db: D1Database, uid: string, owner: string | undefined,
  json: Json, now = Date.now(),
) {
  if (!owner || uid !== owner)
    return json({ error: "Durable automation is not enabled for this account." }, 403);
  const path = new URL(req.url).pathname;
  if (path === "/automation/tasks") {
    if (req.method === "GET") return json(await list(db, uid, now));
    if (req.method !== "POST") return json({ error: "Unsupported operation." }, 405);
    let input: TaskInput;
    try { input = parseTaskInput(await readJson(req), now); }
    catch { return json({ error: "Invalid durable task. Check its type, label and schedule." }, 400); }

    const existing = await find(db, uid, input.id);
    if (existing) return sameInput(existing, input)
      ? json(view(existing, now))
      : json({ error: "Task ID already used for another request." }, 409);
    if (input.kind === "reminder" && input.dueAt < now + MINUTE)
      return json({ error: "Choose a reminder at least one minute in the future." }, 400);
    const dueAt = input.kind === "reminder" ? input.dueAt : now + MINUTE;
    const label = input.kind === "reminder" ? input.label : "Watch " + input.repo;
    // Admission is one SQL statement: two concurrent creates cannot exceed the cap.
    await db.prepare(
      "INSERT INTO automation_tasks(uid,id,kind,label,repo,interval_hours,due_at,next_at,status,revision) " +
      "SELECT ?,?,?,?,?,?,?,?,'scheduled',? WHERE (SELECT COUNT(*) FROM automation_tasks WHERE uid=?) < ? " +
      "ON CONFLICT(uid,id) DO NOTHING",
    ).bind(uid, input.id, input.kind, label,
      input.kind === "github-watch" ? input.repo : null,
      input.kind === "github-watch" ? input.intervalHours : null,
      dueAt, dueAt, crypto.randomUUID(), uid, MAX_TASKS).run();
    const created = await find(db, uid, input.id);
    if (!created) return json({ error: "Task limit reached. Remove an old task before adding another." }, 409);
    return sameInput(created, input) ? json(view(created, now), 201)
      : json({ error: "Task ID already used for another request." }, 409);
  }

  const id = path.match(/^\/automation\/tasks\/([^/]+)$/)?.[1];
  if (!validId(id)) return json({ error: "Unknown automation task." }, 404);
  if (req.method === "DELETE") {
    await db.prepare("DELETE FROM automation_tasks WHERE uid=? AND id=?").bind(uid, id).run();
    return json({ removed: true });
  }
  if (req.method !== "PUT") return json({ error: "Unsupported operation." }, 405);
  let action: string;
  try {
    const body = await readJson(req);
    if (!body || Object.keys(body).length !== 1 ||
        !["pause", "resume", "cancel"].includes(body.action)) throw Error();
    action = body.action;
  } catch { return json({ error: "Invalid task action." }, 400); }
  const row = await find(db, uid, id);
  if (!row) return json({ error: "Unknown automation task." }, 404);
  const target = action === "pause" ? "paused" : action === "resume" ? "scheduled" : "cancelled";
  if (row.status === target) return json(view(row, now)); // safe retry
  if (row.status === "completed" || row.status === "cancelled" ||
      (action === "resume" && row.status !== "paused") ||
      (action === "pause" && row.status !== "scheduled"))
    return json({ error: "Task cannot make that transition." }, 409);
  const next = action === "resume" ? Math.max(row.next_at, now) : row.next_at;
  const updated = await db.prepare(
    "UPDATE automation_tasks SET status=?,next_at=?,revision=?,claim=NULL,lease_until=NULL " +
    "WHERE uid=? AND id=? AND revision=? AND status=? RETURNING *",
  ).bind(target, next, crypto.randomUUID(), uid, id, row.revision, row.status).first<Row>();
  return updated ? json(view(updated, now)) : json({ error: "Task changed. Refresh and retry." }, 409);
}

export async function fetchRepoMetadata(repo: string, now: number, send = fetch): Promise<TaskResult> {
  const path = publicRepo(repo);
  const response = await send("https://api.github.com/repos/" + path, {
    method: "GET", redirect: "error",
    // Worker fetch has no browser cookie jar; no identity or auth headers are forwarded.
    headers: { Accept: "application/vnd.github+json", "User-Agent": "Alpha-AI-read-only-watch", "Cache-Control": "no-cache" },
    signal: AbortSignal.timeout(10000),
  });
  if (response.status === 403 || response.status === 429) throw Error("rate");
  if (response.status === 404) throw Error("not-public");
  if (!response.ok) throw Error("unavailable");
  const data = await response.json() as Record<string, unknown>;
  if (data?.private !== false ||
      typeof data.full_name !== "string" || data.full_name.toLowerCase() !== path.toLowerCase() ||
      typeof data.stargazers_count !== "number" || !Number.isSafeInteger(data.stargazers_count) || data.stargazers_count < 0 ||
      typeof data.open_issues_count !== "number" || !Number.isSafeInteger(data.open_issues_count) || data.open_issues_count < 0)
    throw Error("invalid");
  const pushedAt = typeof data.pushed_at === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(data.pushed_at)
    && Number.isFinite(Date.parse(data.pushed_at)) ? data.pushed_at : null;
  // Never store repository descriptions, embedded links, or other source-supplied instructions.
  return { type: "github-watch", at: now, repo: path, stars: data.stargazers_count, openIssues: data.open_issues_count, pushedAt };
}

export async function runAutomationDue(
  db: D1Database, now: number, owner: string | undefined,
  check = fetchRepoMetadata,
) {
  if (!owner) return;
  // Bounded independent of browser use. No historical catch-up burst.
  const due = await db.prepare(
    "SELECT * FROM automation_tasks WHERE uid=? AND status='scheduled' AND next_at<=? " +
    "AND (lease_until IS NULL OR lease_until<=?) ORDER BY next_at,id LIMIT 2",
  ).bind(owner, now, now).all<Row>();
  for (const row of due.results) {
    const claim = crypto.randomUUID();
    const acquired = await db.prepare(
      "UPDATE automation_tasks SET claim=?,lease_until=?,last_attempt_at=? WHERE uid=? AND id=? " +
      "AND revision=? AND status='scheduled' AND next_at=? AND (lease_until IS NULL OR lease_until<=?) RETURNING *",
    ).bind(claim, now + 5 * MINUTE, now, owner, row.id, row.revision, row.next_at, now).first<Row>();
    if (!acquired) continue;
    const repeating = row.kind === "github-watch";
    let result: TaskResult | null = null;
    let error: string | null = null;
    try {
      result = repeating ? await check(publicRepo(row.repo), now) : { type: "reminder", at: now };
    } catch (failure) {
      const code = failure instanceof Error ? failure.message : "";
      error = code === "rate" ? "GitHub temporarily limited anonymous requests."
        : code === "not-public" ? "Repository not found or not public."
        : "The public repository could not be checked.";
    }
    // Regular cadence after either success or failure; no automatic retry storm.
    const next = repeating ? now + (row.interval_hours === 6 ? 6 : 24) * HOUR : row.next_at;
    const status = repeating ? "scheduled" : "completed";
    // Cancellation, pause, removal or a newer claim all invalidate this completion.
    await db.prepare(
      "UPDATE automation_tasks SET claim=NULL,lease_until=NULL,status=?,next_at=?," +
      "last_result=COALESCE(?,last_result),error=? WHERE uid=? AND id=? AND revision=? AND claim=? AND status='scheduled'",
    ).bind(status, next, result ? JSON.stringify(result) : null, error,
      owner, row.id, row.revision, claim).run();
  }
}
