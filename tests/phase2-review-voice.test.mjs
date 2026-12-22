import test from "node:test";
import assert from "node:assert/strict";
import {
  isEndCallIntent,
  callShareIntent,
  retainCallTurn,
} from "../src/callConversation.ts";
import { preferredVoice } from "../src/voicePreference.ts";
import {
  createVoiceActivityDetector,
  listenForInterruption,
} from "../src/voiceActivity.ts";
import { loadEngine } from "../src/ai.ts";

test("speech hang-up recognises imperatives and conversational tails, not discussion", () => {
  for (const q of [
    "Cut the call. I don't want to talk to you again.",
    "end the call now",
    "please hang up",
    "I want to end the call",
    "stop this call",
    "could you cut the call please",
    "I don’t want to talk to you anymore",
  ])
    assert.ok(isEndCallIntent(q), q);
  for (const q of [
    "how do I end a call",
    "what does hang up mean",
    "I said “cut the call”",
    "if I end the call what happens",
    "cut the callback",
    "discuss ending the call",
  ])
    assert.ok(!isEndCallIntent(q), q);
});
test("spoken sharing requires explicit chat-directed intent and preserves specific question", () => {
  for (const q of [
    "send that in chat",
    "please put it in the chat",
    "could you show me your last answer in chat please",
    "write that in chat so I can read",
  ])
    assert.deepEqual(callShareIntent(q), { kind: "last" }, q);
  assert.deepEqual(callShareIntent("Explain Fibonacci and write it in chat"), {
    kind: "current",
    question: "Explain Fibonacci",
  });
  assert.deepEqual(callShareIntent("send this in chat: explain TypeScript"), {
    kind: "current",
    question: "explain TypeScript",
  });
  assert.equal(callShareIntent("How do I send that in chat?"), null);
  assert.equal(callShareIntent("tell me what a chat is"), null);
});
test("private call context is bounded by six turns and safe answer/question sizes", () => {
  let turns = [];
  for (let i = 0; i < 15; i++)
    turns = retainCallTurn(
      turns,
      "q".repeat(5000),
      "a".repeat(30000),
      String(i),
      i,
    );
  assert.equal(turns.length, 6);
  assert.equal(turns[0].id, "9");
  assert.equal(turns.at(-1).q.length, 3200);
  assert.equal(turns.at(-1).a.length, 24000);
});
test("explicit browser voice choice wins; clearly female-labelled choices preferred without gender inference", () => {
  const voices = [
    {
      voiceURI: "default",
      name: "Example default",
      lang: "en-GB",
      default: true,
    },
    { voiceURI: "us", name: "English Female", lang: "en-US" },
    { voiceURI: "gb", name: "UK English Female", lang: "en-GB" },
    { voiceURI: "other", name: "Example Voice", lang: "en-GB" },
  ];
  assert.equal(preferredVoice(voices, "").voiceURI, "gb");
  assert.equal(preferredVoice(voices, "other").voiceURI, "other");
  assert.equal(preferredVoice(voices, "missing").voiceURI, "gb");
  assert.equal(
    preferredVoice(
      voices.filter((v) => !v.name.includes("Female")),
      "",
    ).voiceURI,
    "default",
  );
  assert.equal(preferredVoice([], ""), undefined);
});
test("local VAD ignores noise and short spikes, then detects sustained speech exactly once", () => {
  const detect = createVoiceActivityDetector({ warmupMs: 120, holdMs: 120 });
  for (let at = 0; at < 350; at += 30) assert.equal(detect(0.004, at), false);
  assert.equal(detect(0.09, 360), false);
  assert.equal(detect(0.004, 390), false);
  assert.equal(detect(0.09, 420), false);
  assert.equal(detect(0.09, 510), false);
  assert.equal(detect(0.09, 540), true);
  assert.equal(detect(0.09, 570), false);
});
test("local barge detector does not acquire a microphone if already cancelled", async () => {
  const control = new AbortController();
  control.abort();
  await listenForInterruption(control.signal, () =>
    assert.fail("must not detect"),
  );
});

test("native AI releases each prompt session instead of retaining private call prompts", async () => {
  const old = globalThis.window;
  let created = 0,
    destroyed = 0;
  globalThis.window = {
    LanguageModel: {
      availability: async () => "available",
      create: async () => {
        created++;
        return { prompt: async (value) => value, destroy: () => destroyed++ };
      },
    },
  };
  try {
    const engine = await loadEngine(true, () => {});
    assert.equal(await engine.ask("first"), "first");
    assert.equal(await engine.ask("second"), "second");
    engine.close();
    assert.equal(created, 2);
    assert.equal(destroyed, 2);
    await assert.rejects(engine.ask("closed"), /unloaded/);
  } finally {
    if (old === undefined) delete globalThis.window;
    else globalThis.window = old;
  }
});

test("acoustic detector fails closed if echo cancellation isn't confirmed and releases the track", async () => {
  const oldNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const oldAudio = globalThis.AudioContext;
  let stopped = 0;
  const track = {
    getSettings: () => ({ echoCancellation: false }),
    stop() {
      stopped++;
    },
  };
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      mediaDevices: {
        getUserMedia: async () => ({
          getTracks: () => [track],
          getAudioTracks: () => [track],
        }),
      },
    },
  });
  globalThis.AudioContext = class {};
  try {
    const control = new AbortController();
    await assert.rejects(
      listenForInterruption(control.signal, () =>
        assert.fail("unsafe detection"),
      ),
      /Echo cancellation/,
    );
    assert.equal(stopped, 1);
  } finally {
    if (oldNavigator)
      Object.defineProperty(globalThis, "navigator", oldNavigator);
    else delete globalThis.navigator;
    if (oldAudio === undefined) delete globalThis.AudioContext;
    else globalThis.AudioContext = oldAudio;
  }
});
