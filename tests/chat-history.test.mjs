import test from "node:test";
import assert from "node:assert/strict";
import { parseDemoHistory, isChatTurn, recentTurns, MAX_VISIBLE_TURNS } from "../src/chatHistory.ts";
const turn = (i) => ({ id: "t-" + i, q: "q" + i, a: "a" + i, createdAt: i });
test("demo history tolerates invalid or missing serialized data", () => {
  assert.deepEqual(parseDemoHistory("{"), []);
  assert.deepEqual(parseDemoHistory(null), []);
  assert.deepEqual(parseDemoHistory(JSON.stringify([turn(1), null, { id: "broken" }])), [turn(1)]);
});
test("recent history deduplicates optimistic and saved turns and maintains stable chronological order", () => {
  assert.deepEqual(recentTurns([turn(3), turn(1)], [turn(2), turn(1)]), [turn(1), turn(2), turn(3)]);
  assert.equal(recentTurns(Array.from({length: 80}, (_, i) => turn(i))).length, MAX_VISIBLE_TURNS);
  assert.equal(recentTurns(Array.from({length: 80}, (_, i) => turn(i)))[0].createdAt, 50);
});
test("chat validation rejects excess content and invalid timestamps", () => {
  for (const invalid of [{ ...turn(1), q: "x".repeat(3201) }, { ...turn(1), a: "" }, { ...turn(1), createdAt: -1 }])
    assert.equal(isChatTurn(invalid), false);
});
