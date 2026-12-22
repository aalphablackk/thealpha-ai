import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
test("chat viewport is bounded, only conversation content scrolls and controls remain in flow", () => {
  const css = readFileSync("src/style.css", "utf8");
  // Inspect the final local-review rules rather than older workspace rules.
  const final = css.slice(css.indexOf("/* Keep Alpha's existing identity"));
  assert.match(
    final,
    /\.chat-home\s*\{[^}]*height:\s*100dvh[^}]*overflow:\s*hidden/s,
  );
  assert.match(
    final,
    /\.chat-home \.chat-layout\s*\{[^}]*min-height:\s*0[^}]*overflow:\s*hidden/s,
  );
  assert.match(
    final,
    /\.conversation \.answers,[^}]*flex:\s*1 1 0[^}]*min-height:\s*0[^}]*overflow-y:\s*auto/s,
  );
  assert.match(
    final,
    /\.conversation \.ask\s*\{[^}]*position:\s*static[^}]*flex:\s*none/s,
  );
  assert.match(final, /\.call-surface\s*\{[^}]*flex:\s*none/s);
  assert.match(final, /@media \(max-width: 480px\)/);
});
