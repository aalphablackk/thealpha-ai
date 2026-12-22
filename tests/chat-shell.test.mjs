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
test("compact controls retain accessible names and activity panel is a bounded view", () => {
  const ui = readFileSync("src/Assistant.tsx", "utf8");
  const css = readFileSync("src/style.css", "utf8");
  const activity = readFileSync("src/ActivityPanel.tsx", "utf8");
  assert.match(ui, /className="icon-control call-launch"[^>]*title="Start voice call"[^>]*aria-label="Start voice call"[^>]*>[\s\S]*?<Phone aria-hidden="true"\/>/);
  assert.match(ui, /className="icon-control call-end"[^>]*title="End call" aria-label="End call"/);
  assert.match(ui, /aria-label="Activities"[^>]*aria-expanded=\{activities\}/);
  assert.match(css, /\.conversation \.activity-panel\s*\{[^}]*flex:\s*1 1 0[^}]*overflow-y:\s*auto/);
  assert.match(activity, /items\.filter\(item => item\.area === 0/);
  assert.match(activity, /Background external actions are not enabled/);
});
