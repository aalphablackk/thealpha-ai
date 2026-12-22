import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import {
  defaults,
  parseProfile,
  nextRun,
  normalize,
  rank,
  fetchBoards,
  describe,
} from "../src/career/search.ts";
import { route, runDue } from "../worker/index.ts";
import { careerIntent, shouldSpeak } from "../src/conversation.ts";

const profile = {
  ...defaults(),
  zone: "Africa/Lagos",
  roles: "data analyst, developer",
  skills: "React, sql",
  regions: "Nigeria, Africa",
  avoid: "senior",
  remoteOnly: true,
};
const job = {
  url: "https://jobicy.com/jobs/123-analyst",
  jobTitle: "Data Analyst",
  jobGeo: "Anywhere",
  companyName: "Example",
  jobExcerpt: "<p>SQL &amp; business analysis</p>",
};
const listing = {
  url: "https://www.arbeitnow.com/jobs/123",
  company_name: "Another",
  title: "Developer",
  remote: true,
  location: "Lagos, Nigeria",
  tags: ["React", "SQL"],
};
function sample(now = Date.now()) {
  return {
    fetchedAt: now,
    listings: [
      ...normalize("Jobicy", { jobs: [job] }),
      ...normalize("Arbeitnow", { data: [listing] }),
    ],
    unavailable: [],
  };
}
test("profile keeps only known settings and rejects invalid schedules or credentials", () => {
  assert.deepEqual(
    parseProfile({ ...profile, cv: "private", uid: "other" }),
    profile,
  );
  for (const value of [
    { roles: "", skills: "" },
    { morning: "25:00" },
    { zone: "X/Space" },
    { morning: "19:00" },
    { skills: "a@example.com" },
    { regions: "https://example.com" },
    { remoteOnly: "true" },
  ])
    assert.throws(() => parseProfile({ ...profile, ...value }));
});
test("twice daily in Lagos, one slot, manual only and daylight saving", () => {
  const run = (after, config = {}) =>
    new Date(
      nextRun({ ...profile, ...config }, Date.parse(after)),
    ).toISOString();
  assert.equal(run("2026-12-22T05:59Z"), "2026-12-22T06:00:00.000Z");
  assert.equal(run("2026-12-22T06:00Z"), "2026-12-22T18:00:00.000Z");
  assert.equal(
    run("2026-12-22T07:00Z", { evening: "" }),
    "2026-12-23T06:00:00.000Z",
  );
  assert.equal(nextRun({ ...profile, evening: "", morning: "" }, 0), 0);
  assert.equal(
    run("2026-03-08T04:00Z", { zone: "America/New_York", morning: "02:30" }),
    "2026-03-08T23:00:00.000Z",
  );
});
test("ranks by role and skills, checks location, deadline, exclusions and duplicates", () => {
  const feed = sample();
  const candidate = feed.listings[1];
  for (const value of [
    { title: "Senior developer" },
    { remote: false },
    { expires: 1 },
    { place: "Berlin" },
    { title: "Sales" },
  ])
    feed.listings.push({
      ...candidate,
      url: listing.url + "-alt",
      company: "Other",
      ...value,
    });
  feed.listings.push({ ...candidate, url: listing.url + "-duplicate" });
  const result = rank(feed, profile);
  assert.deepEqual(
    result.matches.map((m) => m.company),
    ["Another", "Example"],
  );
  assert.equal(result.matches[1].excerpt, "SQL & business analysis");
  assert.deepEqual(result.matches[0].reasons, ["developer", "react", "sql"]);
  assert.match(describe(result), /Developer at Another/);
  assert.equal(
    rank(feed, { ...profile, roles: "", skills: "Java" }).matches.length,
    0,
  );
});
test("feed does not pass credentials or keywords, rejects off-site URLs and tolerates one outage", async () => {
  for (const url of [
    "https://jobicy.com.example/x",
    "javascript:alert(1)",
    "http://jobicy.com/path",
    "https://user@jobicy.com/job",
  ])
    assert.throws(() => normalize("Jobicy", { jobs: [{ ...job, url }] }));
  const feed = await fetchBoards(async (url, options) => {
    assert.equal(options.credentials, "omit");
    assert.equal(options.headers, undefined);
    assert.doesNotMatch(url, /Nigeria|SQL/i);
    return url.includes("jobicy")
      ? Response.json({ jobs: [job] })
      : new Response("", { status: 503 });
  });
  assert.deepEqual(feed.unavailable, ["Arbeitnow"]);
  assert.equal(feed.listings.length, 1);
  await assert.rejects(
    fetchBoards(async () => {
      throw Error("offline");
    }),
    /unavailable/,
  );
});
test("typed and dictated replies with explicit overrides and local career commands", () => {
  assert.equal(shouldSpeak("auto", false), false);
  assert.equal(shouldSpeak("auto", true), true);
  assert.equal(shouldSpeak("text", true), false);
  assert.equal(shouldSpeak("voice", false), true);
  assert.equal(careerIntent("Hey Alpha, can you find jobs for me?"), "search");
  assert.equal(careerIntent("Read my latest job matches."), "latest");
  assert.equal(careerIntent("Why the first one?"), "why");
  assert.equal(careerIntent("Add task find jobs"), null);
});

// Use the Worker SQL against real SQLite, replacing D1 transport and token identity.
function setup() {
  const connection = new DatabaseSync(":memory:");
  connection.exec(
    readFileSync(new URL("../worker/schema.sql", import.meta.url), "utf8"),
  );
  const DB = {
    prepare(sql) {
      const stmt = connection.prepare(sql);
      return {
        bind(...args) {
          return {
            first: () => stmt.get(...args),
            all: () => ({ results: stmt.all(...args) }),
            run: () => stmt.run(...args),
          };
        },
      };
    },
    batch: (statements) => statements.map((stmt) => stmt.run()),
  };
  const env = {
    DB,
    APP_ORIGIN: "https://example.web.app",
    FIREBASE_PROJECT_ID: "example",
  };
  const call = (uid, method = "GET", body, origin = env.APP_ORIGIN) =>
    route(
      new Request("https://worker.example/me", {
        method,
        headers: { Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
      env,
      uid ? async () => uid : undefined,
    );
  const read = async (uid) => (await call(uid)).json();
  return { DB, call, read };
}
test("origin, missing auth, account isolation, rejected schedules and delete", async () => {
  const { call, read } = setup();
  assert.equal((await call(null)).status, 401);
  assert.equal(
    (await call("A", "GET", undefined, "https://foreign.example")).status,
    403,
  );
  assert.equal(
    (await call("A", "PUT", { ...profile, evening: "", morning: "" })).status,
    400,
  );
  assert.equal((await call("A", "PUT", { ...profile, uid: "B" })).status, 200);
  assert.equal(await read("B"), null);
  await call("B", "DELETE");
  assert.deepEqual((await read("A")).profile, profile);
  await call("A", "DELETE");
  assert.equal(await read("A"), null);
});
test("shared feed, rotation, no duplicate run and retry without losing results", async () => {
  const { DB, call, read } = setup();
  await call("A", "PUT", profile);
  await call("B", "PUT", { ...profile, roles: "pilot" });
  const first = (await read("A")).next;
  let fetched = 0;
  const fetcher = async () => {
    fetched++;
    return sample(first);
  };
  await runDue(DB, first, fetcher);
  await runDue(DB, first, fetcher);
  assert.equal(fetched, 1);
  assert.equal((await read("A")).latest.matches.length, 2);
  assert.equal((await read("B")).latest.matches.length, 0);
  const second = (await read("A")).next;
  await runDue(DB, second, async () => sample(second));
  const third = (await read("A")).next;
  await runDue(DB, third, async () => {
    throw Error("outage");
  });
  const saved = await read("A");
  assert.equal(saved.latest.at, second);
  assert.equal(saved.previous.at, first);
  assert.match(saved.error, /unavailable/);
  assert.equal(saved.next, third + 1800000);
});
test("a scheduled run cannot undo opt-out or overwrite an edited profile", async () => {
  const { DB, call, read } = setup();
  await call("A", "PUT", profile);
  await call("B", "PUT", profile);
  const now = (await read("B")).next;
  await runDue(DB, now, async () => {
    await call("A", "DELETE");
    await call("B", "PUT", { ...profile, skills: "Java" });
    return sample(now);
  });
  assert.equal(await read("A"), null);
  assert.equal((await read("B")).latest, null);
});

// Simulate the Google public-key endpoint. No real Firebase account or key is used.
test("verification accepts the intended project and rejects a different audience or issuer", async (t) => {
  const { generateKeyPair, SignJWT, exportJWK } = await import("jose");
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const key = await exportJWK(publicKey);
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.match(
      String(url),
      /^https:\/\/www\.googleapis\.com\/service_accounts\//,
    );
    return Response.json({
      keys: [{ ...key, kid: "fixture", alg: "RS256", use: "sig" }],
    });
  });
  const { identify } = await import("../worker/index.ts");
  async function request(project = "alpha", issuer = "alpha") {
    const now = Math.floor(Date.now() / 1000);
    const token = await new SignJWT({ auth_time: now })
      .setSubject("example")
      .setIssuer("https://securetoken.google.com/" + issuer)
      .setAudience(project)
      .setProtectedHeader({ alg: "RS256", kid: "fixture" })
      .setIssuedAt(now)
      .setExpirationTime(now + 60)
      .sign(privateKey);
    return new Request("https://worker.example/me", {
      headers: { Authorization: "Bearer " + token },
    });
  }
  assert.equal(await identify(await request(), "alpha"), "example");
  await assert.rejects(identify(await request("other"), "alpha"));
  await assert.rejects(identify(await request("alpha", "other"), "alpha"));
});
