import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  areas,
  kinds,
  blank,
  validate,
  workflow,
  ordered,
  activity,
  summary,
  week,
  dateKey,
  done,
  statuses,
  hasKey,
  safeLink,
} from "../src/model.ts";
import { command, duration } from "../src/local.ts";
import { repoPath, fetchProject } from "../src/github.ts";
import { loadEngine } from "../src/ai.ts";

const today = "2026-12-22",
  now = new Date(today + "T09:00:00");
const entry = (n = 0, kind = kinds[n][0]) => ({
  ...blank(n, today, kind),
  title: "Review",
  notes: "Write checks",
  start: "10:00",
  finish: "11:00",
});

test("all six areas have valid records and status options", () => {
  assert.equal(areas.length, 6);
  assert.equal(kinds.length, areas.length);
  for (const [index, types] of kinds.entries()) {
    for (const kind of types) {
      const v = entry(index, kind);
      assert.equal(validate(v), "");
      assert.equal(done(v), false);
      assert.equal(done({ ...v, status: statuses(kind).at(-1) }), true);
    }
  }
});
test("weeks start on Monday, crossing calendar years without UTC drift", () => {
  assert.equal(dateKey(now), today);
  assert.deepEqual(week("2027-01-03"), [
    "2026-12-28",
    "2026-12-29",
    "2026-12-30",
    "2026-12-31",
    "2027-01-01",
    "2027-01-02",
    "2027-01-03",
  ]);
});
test("bad intervals, empty time blocks and impossible dates are rejected", () => {
  const v = entry(0, "Time block");
  for (const change of [
    { start: "" },
    { finish: "09:00" },
    { start: "08:65" },
    { date: "2026-02-30" },
    { status: "Interview" },
    { title: " " },
    { priority: "Urgent" },
  ])
    assert.ok(validate({ ...v, ...change }));
});
test("HTTPS links exclude embedded credentials and obvious API keys", () => {
  assert.ok(safeLink("https://github.com/aalphablackk/thealpha-ai"));
  for (const link of [
    "http://example.org",
    "javascript:alert(1)",
    "https://test:pass@example.com",
  ])
    assert.ok(validate({ ...entry(), link }));
  const sample = ["gsk", "simulated_test_value"].join("_");
  assert.ok(hasKey(sample));
  assert.ok(validate({ ...entry(), notes: sample }));
});
test("agenda favours important open tasks, then time and completion", () => {
  const a = { ...entry(), priority: "High", start: "12:00", finish: "13:00" },
    b = { ...entry(), priority: "Low" },
    c = { ...entry(), status: "Done", priority: "High" };
  assert.deepEqual(ordered([b, c, a]), [a, b, c]);
});
test("performance counts completed daily work only, by completion day", () => {
  const v = {
    ...entry(),
    status: "Done",
    completed: today,
    date: "2026-12-20",
  };
  assert.equal(
    activity([v, { ...v, area: 1 }, { ...v, status: "Open" }], today)[1].count,
    1,
  );
});
test("workflows trim blanks, retain priority, generate distinct tasks and bound writes", () => {
  const v = {
    ...entry(3),
    notes: " First step\n\nSecond step  ",
    priority: "High",
  };
  const r = workflow(v, today);
  assert.deepEqual(
    r.map((x) => x.title),
    ["First step", "Second step"],
  );
  assert.equal(r[0].priority, "High");
  assert.equal(r[0].area, 0);
  assert.notEqual(r[0].id, r[1].id);
  for (const notes of ["", "x\n".repeat(41), "a".repeat(241)])
    assert.throws(() => workflow({ ...v, notes }, today));
});
test("daily summaries stay within today and the selected section", () => {
  const records = [
    entry(),
    { ...entry(), title: "Tomorrow", date: "2026-12-23" },
    { ...entry(1), title: "Algebra" },
  ];
  assert.doesNotMatch(summary(records, 0, today), /Algebra|Tomorrow/);
  assert.match(summary(records, 1, today), /Algebra/);
});
test("assistant creates tasks, reads briefing and completes by number", () => {
  const t = command("Hey Alpha, add task Review slides", [], 0, now).tasks;
  assert.equal(t[0].name, "Review slides");
  assert.match(command("daily briefing", t, 0, now).answer, /Review slides/);
  assert.equal(command("complete task 1", t, 0, now).tasks[0].done, true);
  assert.equal(command("Explain linear algebra", [], 0, now), null);
});
test("timer boundaries, collision and cancellation", () => {
  const end = command("start a 25 minute timer", [], 0, now).end;
  assert.equal(duration(end - now), "25:00");
  assert.equal(
    command("Set a timer for 2 hours", [], 0, now).end,
    +now + 7200000,
  );
  assert.equal(command("start a 2 hour timer", [], end, now).end, undefined);
  assert.equal(command("cancel timer", [], end, now).end, 0);
  assert.equal(command("set a timer for 0 seconds", [], 0, now).end, undefined);
});
test("public GitHub importer accepts repository paths only", () => {
  assert.equal(repoPath("https://github.com/owner/repo.git"), "owner/repo");
  for (const x of [
    "abc",
    "https://elsewhere.test/a/b",
    "a/b/issues",
    "a/..",
    "a/.git",
    "a/b?access_token=x",
  ])
    assert.throws(() => repoPath(x));
});
test("mocked GitHub responses create a reviewable project or a rate-limit notice", async () => {
  let sent;
  const v = await fetchProject("owner/repo", async (url, init) => {
    sent = { url, init };
    return Response.json({
      description: "demo",
      language: "TypeScript",
      open_issues_count: 2,
      default_branch: "main",
    });
  });
  assert.equal(sent.url, "https://api.github.com/repos/owner/repo");
  assert.equal(sent.init.credentials, "omit");
  assert.equal(v.area, 2);
  assert.match(v.notes, /TypeScript/);
  await assert.rejects(
    () =>
      fetchProject(
        "owner/repo",
        async () => new Response(null, { status: 429 }),
      ),
    /limit/,
  );
});
test("mocked browser AI answers locally and releases its session", async () => {
  let closed = false;
  globalThis.window = {
    LanguageModel: {
      availability: async () => "available",
      create: async () => ({
        prompt: async (s) => s,
        destroy: () => {
          closed = true;
        },
      }),
    },
  };
  try {
    const model = await loadEngine(true, () => {});
    assert.equal(await model.ask("example"), "example");
    model.close();
    assert.ok(closed);
    globalThis.window = {};
    await assert.rejects(() => loadEngine(true, () => {}), /browser/);
  } finally {
    delete globalThis.window;
  }
});
test("deployment manifest contains only hosting, rules and emulators", () => {
  const config = JSON.parse(readFileSync("firebase.json", "utf8"));
  assert.deepEqual(Object.keys(config).sort(), [
    "emulators",
    "firestore",
    "hosting",
  ]);
  assert.equal(config.hosting.public, "dist");
  assert.equal(config.firestore.rules, "firestore.rules");
  assert.deepEqual(config.hosting.rewrites, [
    { source: "**", destination: "/index.html" },
  ]);
});
