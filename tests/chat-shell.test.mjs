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
  assert.match(activity, /optional Worker can run public metadata watches/);
  assert.match(activity, /no external messages or autonomous writes/);
});

test("latest scroll geometry tolerates rounding, preserves away state, and supports short conversation", async () => {
  const {latestScrollTop,isNearLatest}=await import("../src/conversationScroll.ts");
  assert.equal(latestScrollTop({scrollHeight:1500,clientHeight:300,scrollTop:500}),1200);
  assert.equal(isNearLatest({scrollHeight:1500,clientHeight:300,scrollTop:500}),false);
  assert.equal(isNearLatest({scrollHeight:1500,clientHeight:300,scrollTop:1170.5}),true);
  assert.equal(latestScrollTop({scrollHeight:100,clientHeight:300,scrollTop:0}),0);
  assert.equal(isNearLatest({scrollHeight:100,clientHeight:300,scrollTop:0}),true);
});
test("jump to latest is an accessible in-flow control above the composer",()=>{
  const ui=readFileSync("src/Assistant.tsx","utf8");
  const css=readFileSync("src/style.css","utf8");
  assert.match(ui,/onScroll=\{trackTranscriptScroll\}/);
  assert.match(ui,/className="latest-message-row"[\s\S]*?aria-label="Jump to latest message"[\s\S]*?<form\s+className="ask"/);
  assert.match(css,/\.conversation \.latest-message-row\s*\{[^}]*flex:\s*none[^}]*justify-content:\s*center/);
  assert.doesNotMatch(css,/\.conversation \.latest-message-row\s*\{[^}]*position:\s*(fixed|absolute)/);
});
