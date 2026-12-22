import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { command } from "../src/local.ts";

function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? files(join(dir, entry.name))
      : /\.tsx?$/.test(entry.name)
        ? [join(dir, entry.name)]
        : [],
  );
}
test("application source does not invoke native JavaScript alert, confirm or prompt", () => {
  for (const file of files("src")) {
    const source = readFileSync(file, "utf8");
    // session.prompt(...) in ai.ts is the on-device model API, not window.prompt.
    assert.ok(
      !/\b(?:window|globalThis|self)\s*\.\s*(?:alert|confirm|prompt)\s*\(|(?<![\w.])(?:alert|confirm|prompt)\s*\(/.test(
        source,
      ),
      file,
    );
  }
});
test("help describes cloud or local model and call controls without external autonomy claims", () => {
  const result = command("what can you do", [], 0, new Date("2026-12-22"));
  assert.match(result.answer, /cloud or on-device AI model/);
  assert.match(result.answer, /Start voice call/);
  assert.match(result.answer, /cannot independently operate external websites/);
  assert.doesNotMatch(
    result.answer,
    /Enable on-device AI for open-ended questions/,
  );
});
