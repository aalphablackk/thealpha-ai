// Invitation secrets are returned once. D1 stores only their SHA-256 digest.
export type ModelRole = "owner" | "guest" | "none";
const TOKEN = /^[a-f0-9]{64}$/;
export const INVITE_ID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const DAY = 24 * 60 * 60 * 1000;
const MAX_ACTIVE = 10;

type Reply = (value: unknown, status?: number) => Response;
type Invite = {
  id: string; label: string; created_at: number; expires_at: number;
  redeemed_uid: string | null; redeemed_at: number | null; revoked_at: number | null;
};

function hex(bytes: Uint8Array) {
  return Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
}
async function hash(token: string) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))));
}
export async function modelRole(db: D1Database, uid: string, owner?: string): Promise<ModelRole> {
  if (!owner) return "none";
  if (uid === owner) return "owner";
  try {
    // A missing migration must never grant access.
    const row = await db.prepare(
      "SELECT id FROM model_invites WHERE redeemed_uid=? AND revoked_at IS NULL LIMIT 1"
    ).bind(uid).first();
    return row ? "guest" : "none";
  } catch { return "none"; }
}
async function input(request: Request) {
  if (!request.headers.get("Content-Type")?.startsWith("application/json")) throw Error("Invalid request");
  const { readBounded } = await import("./modelGateway.ts");
  const raw = await readBounded(request, 1024);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw Error("Invalid request");
  return raw as Record<string, unknown>;
}
// The first explicit administrator create action can initialize the additive
// schema on the existing D1 binding. No guest request or GET performs DDL.
async function ensureInviteSchema(db: D1Database) {
  const statements=[
    "CREATE TABLE IF NOT EXISTS model_invites (id TEXT PRIMARY KEY,token_hash TEXT NOT NULL UNIQUE,label TEXT NOT NULL,created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,redeemed_uid TEXT,redeemed_at INTEGER,revoked_at INTEGER)",
    "CREATE INDEX IF NOT EXISTS model_invites_access ON model_invites(redeemed_uid,revoked_at)",
    "CREATE INDEX IF NOT EXISTS model_quota_day ON model_quota(day)",
  ];
  for(const sql of statements) await db.prepare(sql).run();
}
export async function invitationsRoute(request: Request, db: D1Database, uid: string, owner: string | undefined, json: Reply) {
  const path = new URL(request.url).pathname;
  const role = await modelRole(db, uid, owner);
  const now = Date.now();
  if (path === "/model/access" && request.method === "GET") return json({role});
  if (path === "/model/redeem" && request.method === "POST") {
    if (!owner) return json({error:"Invitation access is not configured."},503);
    let token: string;
    try {
      const raw = await input(request);
      if (Object.keys(raw).length !== 1 || typeof raw.token !== "string" || !TOKEN.test(raw.token)) throw Error();
      token = raw.token;
    } catch { return json({error:"Invalid invitation."},400); }
    if (role !== "none") return json({role});
    const digest = await hash(token);
    // One conditional UPDATE atomically binds one invitation to one Firebase UID.
    const row = await db.prepare(
      "UPDATE model_invites SET redeemed_uid=?, redeemed_at=? WHERE token_hash=? AND revoked_at IS NULL AND redeemed_uid IS NULL AND expires_at>? AND NOT EXISTS(SELECT 1 FROM model_invites WHERE redeemed_uid=? AND revoked_at IS NULL) RETURNING id"
    ).bind(uid,now,digest,now,uid).first();
    return row ? json({role:"guest"}) : json({error:"This invitation is expired, revoked, or already used."},409);
  }
  if (role !== "owner") return json({error:"Only the administrator can manage invitations."},403);
  if (path === "/model/invitations" && request.method === "GET") {
    try {
      const rows = await db.prepare(
        "SELECT id,label,created_at,expires_at,redeemed_uid,redeemed_at,revoked_at FROM model_invites ORDER BY (revoked_at IS NULL AND (redeemed_uid IS NOT NULL OR expires_at>strftime('%s','now')*1000)) DESC, created_at DESC LIMIT 100"
      ).all<Invite>();
      return json(rows.results.map(row=>({...row,redeemed:!!row.redeemed_uid})));
    } catch(error) {
      if (error instanceof Error && /no such table:\s*model_invites/i.test(error.message)) return json([]);
      throw error;
    }
  }
  if (path === "/model/invitations" && request.method === "POST") {
    let label: string;
    try {
      const raw = await input(request);
      if (Object.keys(raw).length!==1 || typeof raw.label !== "string" || !raw.label.trim() || raw.label.trim().length>80) throw Error();
      label=raw.label.trim();
    } catch { return json({error:"Choose an invitation label (1–80 characters)."},400); }
    await ensureInviteSchema(db);
    const id = crypto.randomUUID(), token=hex(crypto.getRandomValues(new Uint8Array(32)));
    const digest=await hash(token);
    const result=await db.prepare(
      "INSERT INTO model_invites(id,token_hash,label,created_at,expires_at) SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM model_invites WHERE revoked_at IS NULL AND (redeemed_uid IS NOT NULL OR expires_at>?))<? RETURNING id"
    ).bind(id,digest,label,now,now+DAY,now,MAX_ACTIVE).first();
    if (!result) return json({error:"Ten active invitations or invited accounts already exist. Revoke one first."},409);
    return json({id,token,expires_at:now+DAY},201);
  }
  const id = path.slice("/model/invitations/".length);
  if (path.startsWith("/model/invitations/") && INVITE_ID.test(id) && request.method === "DELETE") {
    const row=await db.prepare("UPDATE model_invites SET revoked_at=? WHERE id=? AND revoked_at IS NULL RETURNING id")
      .bind(now,id).first();
    return row ? json({revoked:true}) : json({error:"Invitation not active."},404);
  }
  return json({error:"Unknown invitation route."},404);
}
