# Phase 7 — Chat-native durable tasks (review only)

## Why this matters

Alpha can now take an explicitly requested schedule in the ordinary conversation instead of requiring the user to find the Automation Centre. This is a narrow first step toward a personal assistant that can actually act, show progress, and let its owner review the result. It is not autonomous planning or full Dot parity.

- Uses the existing owner-scoped Phase 5 Worker and D1 task schema. No new migration, credentials, dependencies, billing, or live external write integration.
- The local command parser handles supported requests without a model or paid API. It validates the task and exact target. A write requires a single explicit approval; declining has no remote effect.
- Worker-confirmed receipts distinguish saved, due, checked, paused, cancelled and failed. Unknown/uncertain outcomes are not successes. The assistant checks existing records and reconciles an uncertain create by its id before any new create. No automatic retry of uncertain writes.
- The Activity panel reads actual durable task status while open (refresh every 60 seconds, or manually). The existing Automation Centre remains the detailed manager.
- Automation replies are session-only, not saved chat/model context. Private mode and private voice require a typed normal-chat request; credentials and sensitive labels should never be entered.

## Run locally

From the existing repository (Node.js 24):

```sh
git fetch origin
git switch --track origin/feature/phase-7-chat-automation
npm ci
npm run check
npm run dev
```

For an existing local branch, use `git switch feature/phase-7-chat-automation` instead. Open the URL Vite prints.

### Quick free local demo check

1. Explore local demo. Type `Remind me in 30 minutes to review my project`. The response must explain that a signed-in, configured Worker is needed. Nothing is scheduled, no model is called.
2. Type `automation help` to see valid examples.
3. Open Activities. Durable tasks should explain that they need a configured signed-in account. Return to chat.

### Owner-only acceptance (optional Worker)

Use the existing Phase 5 setup in [PHASE-5-DURABLE-TASKS.md](PHASE-5-DURABLE-TASKS.md). Do not enable paid services or share credentials. This branch does not provision or deploy the Worker.

1. Sign in to your own Firebase account with your configured Worker.
2. Type `Remind me in 30 minutes to review my project`. Decline: no task should appear. Repeat and approve: the exact local time and label appear in the approval; the saved receipt follows real Worker confirmation.
3. Type `Show automations`. Check the task's status in chat and Activities, then Automation Centre.
4. Try `Pause automation: review my project`, `Resume automation: review my project` and `Cancel automation: review my project`. Review and approve each proposed change. An unknown label or ambiguous match must not change any task.
5. Type `Watch public GitHub repo octocat/Hello-World every 6 hours`; approve. Watch its next check and last successful metadata. The shared Worker cron only performs bounded public metadata reads.
6. Test invalid dates, a too-short reminder, duplicate labels and account change; no unapproved work should be sent. With private mode enabled, check that scheduling is blocked until you explicitly switch and type the request again.
7. With a configured Worker, close the tab and return after a due time. Verify the due result. Do not expect a push notification, email, or audible alarm from this durable reminder; the separate foreground timer is unchanged.

## Implementation map

- `src/automation/chat.ts`: bounded local syntax, task validation, exact match, confirmation and reconciliation.
- `src/automation/client.ts`: abort-signal handling in the existing client.
- `src/Assistant.tsx`: routes automation before model/external lookup, checks signed-in identity, temporarily displays progress and receipts.
- `src/ActivityPanel.tsx`: read-only status refresh and truthful limits.
- `tests/chat-automation.test.mjs`: focused parser, real SQLite Worker routes, mock transport edge cases, identity/approval/uncertain outcomes.

## Verification and boundaries

156 automated tests passed (including 8 new focused tests), frontend and Worker TypeScript checks passed, production build passed. Compiled full-app test (including demo automation guard) and compiled signed-in Automation Centre smoke against SQLite/test identity passed. These simulate browser/UI behavior, not real-account browser acceptance. Existing large bundle warnings remain. No real account/provider/cron calls or billing were used. Real-device, Firebase, deployed Worker and closed-tab schedule acceptance are still owner checks.

Public repository watching is not a general internet watch or private repo access. The Worker is not a general autonomous agent. No email, push, financial action, job submission, off-app notification, or arbitrary browsing is implemented by this slice. Free model defaults and separately opt-in OpenAI review are unchanged. This branch stacks after the native voice review; nothing is merged or deployed.
