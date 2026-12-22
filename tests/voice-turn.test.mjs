import test from "node:test";
import assert from "node:assert/strict";
import { createVoiceTurn } from "../src/voiceTurn.ts";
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
test("timer audio schedules three tones in a running audio context", () => {
  const original = globalThis.AudioContext;
  const tones = [];
  globalThis.AudioContext = class {
    state = "running";
    currentTime = 1;
    destination = {};
    createOscillator() { return { frequency: {value:0}, connect(){}, disconnect(){}, start(at){tones.push([at,this.frequency.value]);}, stop(){} }; }
    createGain() { return { gain:{setValueAtTime(){}, exponentialRampToValueAtTime(){}}, connect(){}, disconnect(){} }; }
    async close() { this.state = "closed"; }
  };
  try {
    const alert = createTimerAlert();
    alert.prime();
    assert.equal(alert.play(), true);
    assert.deepEqual(tones, [[1,660],[1.25,784],[1.5,660]]);
    alert.close();
  } finally { globalThis.AudioContext = original; }
});
