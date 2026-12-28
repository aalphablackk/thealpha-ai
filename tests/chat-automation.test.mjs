import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { automationIntent, checkedList, isDurableTask, runAutomationChat } from "../src/automation/chat.ts";
import { automationClient } from "../src/automation/client.ts";
import { automationRoute, runAutomationDue } from "../worker/automation.ts";
import { MINUTE, HOUR } from "../src/automation/tasks.ts";

const now = new Date(2026, 11, 28, 14, 0).getTime();
const owner = "synthetic-owner";
const parse = q => automationIntent(q, now);

function fixture(approve = true) {
  const sql = new DatabaseSync(":memory:");
  sql.exec(readFileSync(new URL("../worker/schema.sql", import.meta.url), "utf8"));
  const DB = { prepare(query) {
    const stmt = sql.prepare(query);
    return { bind(...args) { return {
      first: async () => stmt.get(...args),
      all: async () => ({ results: stmt.all(...args) }),
      run: async () => stmt.run(...args),
    }; } };
  } };
  let writes = [], decisions = [], states = [], progress = [];
  const client = automationClient("https://worker.example", async () => "synthetic-token", async (url, options) => {
    assert.equal(new URL(url).origin, "https://worker.example");
    assert.equal(options.headers.Authorization, "Bearer synthetic-token");
    if (options.method !== "GET") writes.push({ method: options.method, body: JSON.parse(options.body) });
    return automationRoute(new Request(url, options), DB, owner, owner,
      (data, status = 200) => Response.json(data, { status }), now);
  });
  const ctx = {
    client, pending: new Map(), approve: async decision => { decisions.push(decision); return approve; },
    receive: value => states.push(value), progress: value => progress.push(value),
    signal: new AbortController().signal, now: () => now,
  };
  const run = q => runAutomationChat(parse(q), ctx);
  return { DB, client, ctx, run, writes, decisions, states, progress };
}

test("chat grammar accepts only exact English local schedules and handles invalid intent without cloud fallback", () => {
  assert.equal(parse("Explain what a reminder is"), null);
  assert.equal(parse("watch a good movie"), null);
  assert.equal(parse("cancel timer"), null);
  assert.deepEqual(parse("show automations"), {kind:"list"});
  const r = parse("Could you please remind me in 30 minutes to review my project");
  assert.deepEqual(r.draft, {kind:"reminder",label:"review my project",dueAt:now+30*MINUTE});
  assert.equal(parse("remind me tomorrow at 9am to read").draft.dueAt, new Date(2026,11,29,9).getTime());
  assert.equal(parse("remind me on 2027-01-05 at 14:00 to review").draft.dueAt,new Date(2027,0,5,14).getTime());
  assert.equal(parse("remind me tomorrow at 12am to prepare").draft.dueAt,new Date(2026,11,29,0).getTime());
  assert.equal(parse("remind me tomorrow at 12pm to prepare").draft.dueAt,new Date(2026,11,29,12).getTime());
  assert.equal(parse("Watch public GitHub repo octocat/Hello-World every 6 hours").draft.intervalHours,6);
  for(const q of ["remind me tomorrow","remind me in 1 minute to read","remind me in 0 hours to clean",
    "remind me in 9999 days to review","remind me tomorrow at 9 to read","remind me on 2027-02-29 at 9am to read",
    "remind me on 2027-01-05 at 14:90 to read","remind me in 30 minutes to email a@example.com",
    "remind me in 30 minutes to enter password: abc","watch public github repo https://github.com/a/b every 24 hours",
    "watch github repo owner/repo every 1 hour","pause automation"])
    assert.equal(parse(q).kind,"help",q);
  assert.deepEqual(parse("pause automation: Watch octocat/Hello-World"), {kind:"change",action:"pause",target:"Watch octocat/Hello-World"});
});

test("approval denial sends only read and no create, pause, resume or cancel writes", async () => {
  const f = fixture(false);
  assert.equal(await f.run("remind me in 30 minutes to read"), "No automation was created.");
  assert.equal(f.writes.length, 0);
  assert.equal(f.ctx.pending.size, 0);
  assert.match(f.decisions[0].description, /no closed-tab notification delivery/);
  const input = { id:crypto.randomUUID(),kind:"github-watch",repo:"octocat/Hello-World",intervalHours:24 };
  await f.client.create(input);
  f.writes.length=0;
  assert.equal(await f.run("pause automation: Watch octocat/Hello-World"),"No automation change was sent.");
  assert.equal(f.writes.length,0);
});

test("chat creates, lists, pauses, resumes, cancels and renders verified due or watch results through real Worker and SQLite", async () => {
  const f=fixture();
  assert.match(await f.run("remind me in 30 minutes to read"), /Verified saved automation.+read/);
  assert.match(await f.run("watch public github repo octocat/Hello-World every 24 hours"), /Verified saved automation/);
  assert.match(await f.run("show automations"), /Watch octocat\/Hello\\-World/);
  assert.match(await f.run("remind me in 40 minutes to read"),/already an active automation/);
  assert.equal(f.writes.length,2);
  assert.match(await f.run("pause automation: Watch octocat/Hello-World"), /paused/);
  assert.match(await f.run("resume automation: Watch octocat/Hello-World"), /scheduled/);
  const checkAt=now+HOUR;
  await runAutomationDue(f.DB,checkAt,owner,async(repo,at)=>({type:"github-watch",repo,at,stars:12,openIssues:2,pushedAt:null}));
  const result=await f.run("show automations");
  assert.match(result,/Due recorded/);
  assert.match(result,/12 stars/);
  assert.match(result,/not proof of notification delivery/);
  assert.match(await f.run("cancel automation: Watch octocat/Hello-World"),/cancelled/);
  assert.equal((await f.client.list()).length,2);
  assert.match(await f.run("cancel automation: nonexistent"),/No exact matching/);
});

test("lost create response reconciles by approved ID; never repeats an already committed create",async()=>{
  const f=fixture();
  let send=0;
  f.ctx.client={...f.client,create:async(input,signal)=>{
    send++;
    await f.client.create(input,signal);
    throw Error("connection lost after commit");
  }};
  assert.match(await f.run("remind me in 40 minutes to call"),/couldn't verify whether/);
  assert.equal(f.ctx.pending.size,1);
  const previous=[...f.ctx.pending.values()][0];
  assert.equal((await f.client.list())[0].id,previous.id);
  assert.match(await f.run("remind me in 40 minutes to call"),/previous request did reach the Worker/);
  assert.equal(send,1);
  assert.equal(f.ctx.pending.size,0);
});

test("lost uncommitted create retains exact dueAt and UUID on deliberate retry",async()=>{
  const f=fixture();let attempts=[];
  f.ctx.client={...f.client,create:async(input,signal)=>{
    attempts.push(input);
    if(attempts.length===1)throw Error("network");
    return f.client.create(input,signal);
  }};
  const q="remind me in 40 minutes to compare";
  assert.match(await f.run(q),/couldn't verify/);
  const later=automationIntent(q,now+5*MINUTE);
  assert.match(await runAutomationChat(later,f.ctx),/Verified saved automation/);
  assert.deepEqual(attempts[0],attempts[1]);
});

test("invalid Worker state cannot become verified and ambiguous label changes do not write",async()=>{
  const f=fixture();
  const first={id:crypto.randomUUID(),kind:"reminder",label:"same",dueAt:now+HOUR};
  await f.client.create(first);
  await f.client.create({...first,id:crypto.randomUUID(),dueAt:now+2*HOUR});
  assert.match(await f.run("cancel automation: same"),/More than one/);
  assert.equal(f.writes.length,2);
  const tasks=await f.client.list();
  assert.ok(tasks.every(isDurableTask));
  assert.throws(()=>checkedList([tasks[0],tasks[0]]));
  assert.throws(()=>checkedList([{...tasks[0],status:"faked"}]));
  assert.throws(()=>checkedList([{...tasks[0],lastResult:{type:"github-watch",at:1}}]));
  f.ctx.client={...f.client,list:async()=>[{...tasks[0],nextAt:"invalid"}]};
  await assert.rejects(f.run("show automations"),/invalid task list/);
});

test("abort before approval or token retrieval sends no write",async()=>{
  const f=fixture(), control=new AbortController();
  f.ctx.signal=control.signal;
  f.ctx.approve=async()=>{control.abort();return true};
  await assert.rejects(f.run("remind me in 30 minutes to read"),{name:"AbortError"});
  assert.equal(f.writes.length,0);
  const aborted=new AbortController();aborted.abort();
  let tokens=0,requests=0;
  const c=automationClient("https://worker.example",async()=>{tokens++;return "t"},async()=>{requests++;return Response.json([])});
  await assert.rejects(c.list(aborted.signal),{name:"AbortError"});
  assert.equal(tokens,0);assert.equal(requests,0);
});

test("late approval does not send a reminder that is too close to its due time",async()=>{
  const f=fixture();let time=now;
  f.ctx.now=()=>time;
  f.ctx.approve=async()=>{time=now+29.5*MINUTE;return true};
  assert.match(await f.run("remind me in 30 minutes to read"),/No new request was sent/);
  assert.equal(f.writes.length,0);
});
