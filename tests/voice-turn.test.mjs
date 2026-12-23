import test from "node:test";
import assert from "node:assert/strict";
import { createVoiceTurn } from "../src/voiceTurn.ts";
import { command } from "../src/local.ts";
import { createTimerAlert } from "../src/timerAlert.ts";

function session(t, silenceMs = 15) {
  const calls = [], recognition = {
    start() { calls.push("start"); },
    stop() { calls.push("stop"); this.onend(); },
    abort() { calls.push("abort"); this.onend(); },
  };
  const turn = createVoiceTurn(recognition, {
    draft: text => calls.push(["draft", text]),
    submit: text => calls.push(["submit", text]),
    ended: () => calls.push("ended"),
    error: () => calls.push("error"),
  }, silenceMs);
  t.after(() => turn.cancel());
  turn.start();
  return { calls, recognition, turn };
}
const result = (transcript, isFinal = true) => Object.assign([{ transcript }], { isFinal });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
test("voice pause submits a finalized multi-part turn exactly once", async t => {
  const { calls, recognition:r } = session(t);
  r.onresult({ results: [result("show", false)] });
  r.onresult({ results: [result("show"), result("tasks")] });
  await sleep(60);
  r.onend();
  assert.deepEqual(calls.filter(x => Array.isArray(x) && x[0] === "submit"), [["submit", "show tasks"]]);
  assert.equal(calls.filter(x => x === "stop").length, 1);
});
test("speaking again postpones auto-submit", async t => {
  const { calls, recognition:r } = session(t, 40);
  r.onresult({ results: [result("show")] });
  r.onspeechstart();
  await sleep(60);
  assert.ok(!calls.includes("stop"));
  r.onresult({ results: [result("show"), result("tasks")] });
  await sleep(70);
  assert.ok(calls.some(x => Array.isArray(x) && x[1] === "show tasks" && x[0] === "submit"));
});
test("cancel, failed and incomplete recognition leave draft without sending", async t => {
  for (const how of ["cancel", "error", "partial"]) {
    const { calls, recognition:r, turn } = session(t);
    r.onresult({ results: [result("show", how !== "partial")] });
    if (how === "cancel") turn.cancel();
    if (how === "error") r.onerror();
    await sleep(45);
    r.onend();
    assert.ok(!calls.some(x => Array.isArray(x) && x[0] === "submit"), how);
  }
});
test("timer audio falls back safely when browser audio is unavailable", () => {
  const alert = createTimerAlert();
  alert.prime();
  assert.equal(alert.play(), false);
  alert.close();
});
test("alarm runs until acknowledged, stops idempotently and can ring again", () => {
  const original = globalThis.AudioContext;
  const started = [], stopped = [], disconnected = [];
  globalThis.AudioContext = class {
    state = "running";
    destination = {};
    createOscillator() {
      return { frequency: {value:0}, connect(){}, disconnect(){disconnected.push(this);},
        start(){started.push(this);}, stop(){stopped.push(this);} };
    }
    createGain() { return { gain:{value:0}, connect(){}, disconnect(){disconnected.push(this);} }; }
    async close() { this.state = "closed"; }
  };
  try {
    const alert = createTimerAlert();
    alert.prime();
    assert.equal(alert.play(), true);
    assert.equal(alert.play(), true);
    assert.deepEqual(started.map(n => n.frequency.value), [720, 1.8]);
    assert.equal(stopped.length, 0);
    alert.stop();
    alert.stop();
    assert.equal(stopped.length, 2);
    assert.equal(disconnected.length, 4);
    assert.equal(alert.play(), true);
    alert.close();
    assert.equal(stopped.length, 4);
  } finally { globalThis.AudioContext = original; }
});
test("an expired timer must be acknowledged before starting another", () => {
  const now = new Date();
  assert.equal(command("stop alarm", [], 0, now, true).answer, "Timer alarm stopped.");
  assert.equal(command("stop timer", [], 0, now, true).end, 0);
  assert.match(command("set 3 seconds", [], 0, now, true).answer, /previous timer alarm/);
  assert.equal(command("set 3 seconds", [], 0, now, false).end, +now + 3000);
});

test("speech turn uses an approved audio track and default only if the overload is unsupported",()=>{
  const calls=[],track={kind:"audio",readyState:"live"};
  const recognition={start(input){calls.push(input);if(input)throw new TypeError("unsupported track");},stop(){},abort(){}};
  const turn=createVoiceTurn(recognition,{draft(){},submit(){assert.fail()},ended(){},error(){assert.fail()}});
  turn.start(track,()=>calls.push("fallback"));
  turn.cancel();
  assert.deepEqual(calls,[track,"fallback",undefined]);
});
test("no speech ends the bounded listening turn without sending text",async()=>{
  const events=[];
  const recognition={start(){},stop(){},abort(){events.push("abort");this.onend();}};
  const turn=createVoiceTurn(recognition,{draft(){},submit(){assert.fail()},ended(outcome){events.push(outcome)},error(){assert.fail()}},15,"en-GB",30);
  turn.start();await sleep(75);
  assert.deepEqual(events,["empty","abort"]);
});
test("recognition permission failure does not retry another microphone",()=>{
  const calls=[];
  const recognition={start(track){calls.push(track);const e=new Error("denied");e.name="NotAllowedError";throw e},stop(){},abort(){}};
  const track={kind:"audio"};
  const turn=createVoiceTurn(recognition,{draft(){},submit(){assert.fail()},ended(outcome){calls.push(outcome)},error(code){calls.push(code)}});
  turn.start(track,()=>assert.fail("no retry after permission denial"));
  assert.deepEqual(calls,[track,"error","NotAllowedError"]);
});

test("recognition stop watchdog never silently sends a stalled browser result",async()=>{
  const events=[];
  const recognition={start(){},stop(){events.push("stop");},abort(){events.push("abort")}};
  const turn=createVoiceTurn(recognition,{draft(){},submit(){assert.fail("no silent send")},ended(outcome){events.push(outcome)},error(code){events.push(code)}},10,"en-GB",1000,20);
  turn.start();recognition.onresult({results:[result("unfinished",false)]});
  await sleep(80);
  assert.deepEqual(events,["stop","error","abort","timeout"]);
});
