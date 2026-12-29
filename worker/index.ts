import { createRemoteJWKSet, jwtVerify } from "jose";
import { automationRoute, runAutomationDue } from "./automation.ts";
import { configuredProviders, modelChat, openAIBudgetStatus, readBounded, type ModelEnv } from "./modelGateway.ts";
import { d1PaidBudget } from "./openaiBudget.ts";
import { invitationsRoute, modelRole } from "./modelAccess.ts";
import {
  fetchBoards,
  nextRun,
  parseProfile,
  rank,
  type Profile,
  type Feed,
  type Schedule,
} from "../src/career/search.ts";
type Env = ModelEnv & { FIREBASE_PROJECT_ID: string; APP_ORIGIN: string; DB: D1Database; MODEL_OWNER_UID?: string; AUTOMATION_OWNER_UID?: string };
type Row = {
  uid: string;
  profile: string;
  next_at: number;
  revision: string;
  error: string | null;
  latest: string | null;
  previous: string | null;
};
const keys = createRemoteJWKSet(
  new URL(
    "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com",
  ),
);
export async function identify(request: Request, project: string) {
  const token = request.headers
    .get("Authorization")
    ?.match(/^Bearer ([^ ]+)$/)?.[1];
  if (!token || !project) throw Error("Missing identity");
  const { payload } = await jwtVerify(token, keys, {
    algorithms: ["RS256"],
    issuer: "https://securetoken.google.com/" + project,
    audience: project,
    requiredClaims: ["exp", "iat", "auth_time", "sub"],
  });
  const now = Date.now() / 1000;
  if (
    !payload.sub ||
    payload.sub.length > 128 ||
    typeof payload.auth_time !== "number" ||
    payload.auth_time > now ||
    typeof payload.iat !== "number" ||
    payload.iat > now
  )
    throw Error("Invalid identity");
  return payload.sub;
}

async function read(db: D1Database, uid: string): Promise<Schedule | null> {
  const row = await db
    .prepare("SELECT * FROM alerts WHERE uid=?")
    .bind(uid)
    .first<Row>();
  if (!row) return null;
  return {
    profile: parseProfile(JSON.parse(row.profile)),
    next: row.next_at,
    error: row.error,
    latest: row.latest ? JSON.parse(row.latest) : null,
    previous: row.previous ? JSON.parse(row.previous) : null,
  };
}
export async function sharedFeed(
  db: D1Database,
  now: number,
  fetcher = fetchBoards,
) {
  const cached = await db
    .prepare("SELECT payload FROM feed_cache WHERE id=1 AND fetched>?")
    .bind(now - 30 * 60000)
    .first<{ payload: string }>();
  if (cached) return JSON.parse(cached.payload) as Feed;
  const feed = await fetcher();
  await db
    .prepare(
      "INSERT OR REPLACE INTO feed_cache (id,fetched,payload) VALUES(1,?,?)",
    )
    .bind(feed.fetchedAt, JSON.stringify(feed))
    .run();
  return feed;
}

// Limit each invocation's work. A stale run cannot replace a newer profile,
// recreate a deleted account schedule or write a duplicate digest.
export async function runDue(
  db: D1Database,
  now: number,
  fetcher = fetchBoards,
) {
  const due = await db
    .prepare(
      "SELECT uid,profile,next_at,revision FROM alerts WHERE next_at<=? ORDER BY next_at LIMIT 3",
    )
    .bind(now)
    .all<Row>();
  if (!due.results.length) return;
  let feed: Feed | undefined;
  try {
    feed = await sharedFeed(db, now, fetcher);
  } catch {
    /* retry at the next scheduled attempt */
  }
  const writes = due.results.map((row) => {
    const current = [row.uid, row.revision, row.next_at];
    if (!feed)
      return db
        .prepare(
          "UPDATE alerts SET next_at=?,error=? WHERE uid=? AND revision=? AND next_at=?",
        )
        .bind(
          now + 30 * 60000,
          "Search unavailable. The last successful results are still listed. Retrying later.",
          ...current,
        );
    const profile = parseProfile(JSON.parse(row.profile));
    const digest = rank(feed, profile, now);
    return db
      .prepare(
        "UPDATE alerts SET previous=latest,latest=?,next_at=?,error=NULL WHERE uid=? AND revision=? AND next_at=?",
      )
      .bind(JSON.stringify(digest), nextRun(profile, now), ...current);
  });
  await db.batch(writes);
}

// One durable daily gate shared by both Worker inference and an authenticated
// Vercel free-provider gateway. An owner cannot bypass it by switching hosts.
export async function claimModelQuota(db: D1Database, uid: string, guest = false) {
  const day = new Date().toISOString().slice(0, 10);
  // All accounts share the existing 30/day UTC ceiling; each guest is capped
  // at 10. A guest grant is checked again inside the atomic quota statement.
  const grant = guest ? " AND EXISTS(SELECT 1 FROM model_invites WHERE redeemed_uid=? AND revoked_at IS NULL)" : "";
  const statement = db.prepare(
    "INSERT INTO model_quota(uid,day,count) SELECT ?,?,1 WHERE " +
    "(SELECT COALESCE(SUM(count),0) FROM model_quota WHERE day=?)<30" + grant +
    " ON CONFLICT(uid,day) DO UPDATE SET count=count+1 WHERE count<? RETURNING count"
  );
  const row = await statement.bind(uid,day,day,...(guest ? [uid,10] : [30])).first();
  return !!row;
}

export async function route(req: Request, env: Env, verify = identify) {
  if (!env.APP_ORIGIN || req.headers.get("Origin") !== env.APP_ORIGIN)
    return new Response("Forbidden", { status: 403 });
  const headers = {
    "Access-Control-Allow-Origin": env.APP_ORIGIN,
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Cache-Control": "no-store",
    Vary: "Origin",
  };
  const json = (value: unknown, status = 200) =>
    Response.json(value, { headers, status });
  if (req.method === "OPTIONS")
    return new Response(null, { headers, status: 204 });
  let uid: string;
  try {
    uid = await verify(req, env.FIREBASE_PROJECT_ID);
  } catch {
    return json({ error: "Sign in again to use this service." }, 401);
  }
  const path = new URL(req.url).pathname;
  try {
    if (path.startsWith("/automation/"))
      return await automationRoute(req, env.DB, uid, env.AUTOMATION_OWNER_UID, json);
    if (path.startsWith("/model/")) {
      if (["/model/access","/model/redeem","/model/invitations"].includes(path) || path.startsWith("/model/invitations/"))
        return await invitationsRoute(req, env.DB, uid, env.MODEL_OWNER_UID, json);
      const role = await modelRole(env.DB, uid, env.MODEL_OWNER_UID);
      if (role === "none") return json({error:"Model access is not enabled for this account. Ask the administrator for an invitation."},403);
      const guest = role === "guest";
      // Guests may never use the owner's paid provider or configuration diagnostics.
      const modelEnv = guest ? {...env,OPENAI_PAID_ENABLED:"false",OPENAI_API_KEY:undefined} : env;
      if (path === "/model/diagnostics" && req.method === "GET")
        return guest ? json({error:"Administrator access required."},403) : json(configuredProviders(env));
      if (path === "/model/providers" && req.method === "GET") return json(configuredProviders(modelEnv));
      if (path === "/model/budget" && req.method === "GET") return json(guest ? null : await openAIBudgetStatus(env, d1PaidBudget(env.DB,uid)));
      if (path === "/model/quota" && req.method === "POST") {
        try {
          if (!req.headers.get("Content-Type")?.startsWith("application/json")) throw Error();
          const input = await readBounded(req, 128);
          if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).length) throw Error();
        } catch { return json({error:"Invalid quota request."},400); }
        const claimed = await claimModelQuota(env.DB, uid, guest);
        return json({ claimed }, claimed ? 200 : 429);
      }
      if (path === "/model/chat" && req.method === "POST") {
        const response = await modelChat(req, modelEnv, () => claimModelQuota(env.DB, uid, guest), fetch, guest ? undefined : d1PaidBudget(env.DB,uid));
        return new Response(response.body,{status:response.status,headers:{...headers,"Content-Type":response.headers.get("Content-Type") || "application/json"}});
      }
      return json({error:"Unknown model route."},404);
    }
    if (path === "/feed" && req.method === "GET")
      return json(await sharedFeed(env.DB, Date.now()));
    if (path !== "/me") return json({ error: "Unknown path." }, 404);
    if (req.method === "DELETE") {
      await env.DB.prepare("DELETE FROM alerts WHERE uid=?").bind(uid).run();
      return json(null);
    }
    if (req.method === "PUT") {
      if (
        !req.headers.get("content-type")?.startsWith("application/json") ||
        Number(req.headers.get("content-length")) > 6000
      )
        return json({ error: "Invalid search profile." }, 400);
      let p: Profile;
      try {
        const body = await req.text();
        if (body.length > 3000) throw Error();
        p = parseProfile(JSON.parse(body));
        if (!p.morning && !p.evening) throw Error();
      } catch {
        return json(
          { error: "Check the search fields and choose at least one time." },
          400,
        );
      }
      await env.DB.prepare(
        "INSERT OR REPLACE INTO alerts(uid,profile,next_at,revision) VALUES(?,?,?,?)",
      )
        .bind(
          uid,
          JSON.stringify(p),
          nextRun(p, Date.now()),
          crypto.randomUUID(),
        )
        .run();
    } else if (req.method !== "GET")
      return json({ error: "Unsupported operation." }, 405);
    return json(await read(env.DB, uid));
  } catch {
    return json({ error: "Service unavailable. Try again later." }, 503);
  }
}

export default {
  fetch: (request, env) => route(request, env),
  scheduled: async (event, env) => {
    // Independent bounded jobs: one failed subsystem must not suppress the other.
    const results = await Promise.allSettled([
      runDue(env.DB, event.scheduledTime),
      runAutomationDue(env.DB, Date.now(), env.AUTOMATION_OWNER_UID),
    ]);
    if (results.some(result => result.status === "rejected"))
      throw Error("One or more scheduled checks failed.");
  },
} satisfies ExportedHandler<Env>;
