// Optional compiled DOM smoke: ALPHA_JSDOM_MODULE=/path/to/jsdom/lib/api.js node tests/phase5-automation-ui.smoke.mjs
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { build } from "vite";
import { automationRoute, runAutomationDue } from "../worker/automation.ts";

const { JSDOM } = await import(process.env.ALPHA_JSDOM_MODULE || "jsdom");
const dir = await mkdtemp(join(tmpdir(), "alpha-phase5-"));
let w;
try {
  await build({
    configFile: false,
    define: { "process.env.NODE_ENV": JSON.stringify("production"), "import.meta.env.VITE_CAREER_WORKER_URL": JSON.stringify("https://worker.example") },
    build: {
      outDir: dir, emptyOutDir: true, minify: false,
      lib: { entry: resolve("tests/phase5-automation-ui.entry.tsx"), name: "AutomationUI", formats: ["iife"], fileName: () => "smoke.js" },
    },
  });
  const dom = new JSDOM("<main id='root'></main>", { url: "https://alpha.example", runScripts: "outside-only", pretendToBeVisual: true });
  w = dom.window;
  w.HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  w.HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
  w.Request = Request; w.Response = Response; w.AbortSignal = AbortSignal;
  w.confirm = () => assert.fail("No native browser confirm");
  const sql = new DatabaseSync(":memory:");
  sql.exec(await readFile(new URL("../worker/schema.sql", import.meta.url), "utf8"));
  const DB = {
    prepare(text) {
      const stmt = sql.prepare(text);
      return { bind(...args) { return {
        first: async () => stmt.get(...args),
        all: async () => ({ results: stmt.all(...args) }),
        run: async () => stmt.run(...args),
      }; } };
    },
  };
  const requests = [];
  w.fetch = async (url, init) => {
    assert.equal(new URL(url).origin, "https://worker.example");
    assert.equal(init.headers.Authorization, "Bearer synthetic-id-token");
    assert.equal(init.redirect, "error");
    requests.push(init.method);
    return automationRoute(new Request(url, init), DB, "test-owner", "test-owner", (data, status = 200) => Response.json(data, { status }));
  };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  async function until(fn, label) {
    for (let i = 0; i < 200; i++) {
      const value = fn();
      if (value) return value;
      await wait(20);
    }
    throw Error(label + ": " + w.document.body.textContent);
  }
  const button = label => [...w.document.querySelectorAll("button")].find(el => el.textContent.trim() === label);
  const click = label => { assert.ok(button(label), label); button(label).click(); };
  const set = (el, value) => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value").set.call(el, value);
    el.dispatchEvent(new w.Event("input", { bubbles: true }));
    el.dispatchEvent(new w.Event("change", { bubbles: true }));
  };
  const text = str => w.document.body.textContent.includes(str);
  w.eval(await readFile(join(dir, "smoke.js"), "utf8"));
  await until(() => button("Review schedule"), "signed-in durable task form");
  assert.deepEqual(requests, ["GET"]);
  set(w.document.querySelector("select"), "github-watch");
  await until(() => w.document.querySelector("input[placeholder='octocat/Hello-World']"), "switch to GitHub watch");
  set(w.document.querySelector("input[placeholder='octocat/Hello-World']"), "octocat/Hello-World");
  click("Review schedule");
  await until(() => button("Schedule"), "schedule confirmation");
  click("Cancel");
  await until(() => !button("Schedule"), "cancel kept form");
  assert.deepEqual(requests, ["GET"], "denial never sends schedule");
  click("Review schedule");
  await until(() => button("Schedule"), "confirm reopened");
  click("Schedule");
  await until(() => button("Pause"), "created task shown");
  assert.ok(text("Watch octocat/Hello-World"));
  click("Pause");
  await until(() => button("Resume"), "paused task");
  click("Resume");
  await until(() => button("Resume task"), "resume confirmation");
  click("Resume task");
  await until(() => button("Pause"), "resumed task");
  const due = sql.prepare("SELECT next_at FROM automation_tasks").get().next_at;
  await runAutomationDue(DB, due, "test-owner", async (repo, at) => ({
    type: "github-watch", repo, at, stars: 12, openIssues: 2, pushedAt: null,
  }));
  click("Refresh status");
  await until(() => text("12 stars"), "verified result shown");
  assert.equal(w.document.querySelector("a").href, "https://github.com/octocat/Hello-World");
  click("Cancel task");
  await until(() => w.document.querySelector("dialog[open]"), "cancel confirmation");
  w.document.querySelector("dialog[open] button.primary, dialog[open] button.danger").click();
  await until(() => text("cancelled") && !button("Pause"), "cancelled record");
  click("Remove task");
  await until(() => w.document.querySelector("dialog[open]"), "remove confirmation");
  w.document.querySelector("dialog[open] button.danger").click();
  await until(() => text("No durable tasks scheduled"), "removed record");
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM automation_tasks").get().n, 0);
  sql.close();
  console.log("PASS compiled signed-in automation panel: cancel approval, schedule, pause, resume, refresh actual SQLite result, cancel, remove; synthetic auth/source and no network.");
} finally {
  w?.close();
  await rm(dir, { recursive: true, force: true });
}
