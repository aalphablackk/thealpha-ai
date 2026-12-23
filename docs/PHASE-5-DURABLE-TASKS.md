# Phase 5 — durable read-only automation

This stacked Phase 5 review sits on the tested Phase 4 review tree, remote commit `f97d86070eda70a1096702327bb844d0d49b6950`; review and merge earlier phases first. No deployment or live schedule is authorized.

## Scope and acceptance

Implement a small real vertical slice in the existing Cloudflare Worker + D1 (Free-plan intended, no paid APIs, keys, external messages, or LLM calls). Automation Centre has a dedicated durable-task panel for one-shot private reminders and periodic public GitHub repository metadata watches. This is separate from local chat timers and the existing career schedule. The UI should show pending, paused, cancelled, completed and latest verified results (or explicit errors). The owner must approve schedule creation; no automatic schedules from chat or a provider. Reminders are private D1 due-status records, not push/email/audio notifications while closed. GitHub watches are public metadata observations, not code analysis or repository writes.

Security and reliability gates:
- Use the Worker origin check and verified Firebase identity; a new explicit `AUTOMATION_OWNER_UID` allowlist gates all automation operations and cron execution. Exclude private repo credentials, identifiers, contact information and arbitrary external URLs from tasks. Server validates schema independently of UI. Fixed HTTPS GitHub API route only; no redirects/credential transmission.
- Max five retained tasks per owner; create with a client UUID for safe retry. Changes use update revision and unique claim token; stale or cancelled runs cannot update state. Claim a limited due batch, use finite lease (retry after crash), preserve last verified result if the next check fails, and keep one-time reminders terminal.
- Watch intervals 6 or 24 hours; after an error wait until next regular check, not aggressive immediate retry. Show observed result and exact last success/next due. The queue survives tab closure in deployed Worker/D1; local demo never claims it will run closed-tab work.
- Review via automated Node SQLite transport tests, Worker and frontend TypeScript/build. Real Worker account, auth ID tokens, live cron, and browser user acceptance remain deployment-stage checks. No Firestore rules changes or production credentials in source.

## Try it locally

1. Run `npm ci` and `npm run check`. For the normal demo, `npm run dev`, choose Workspaces → Automation Centre; Durable automations explicitly explains that a signed-in, configured Worker is needed for closed-tab work.
2. For the owner-only live-review setup (only after separately authorized deployment), use the **existing free-plan** Worker and D1 dedicated to this project. Apply the additive table/index in `worker/schema.sql` before deploying the Worker. Set `AUTOMATION_OWNER_UID` to the intended Firebase UID only in the private Worker settings; leave the template blank. Use the exact frontend `APP_ORIGIN`, existing Firebase project verification, and the existing `VITE_CAREER_WORKER_URL` HTTPS origin. No new account, credentials, model billing or provider API keys are required. No activation is requested here.
3. Sign in as the allowlisted owner. Open Automation Centre, choose a public repo watch (e.g. `octocat/Hello-World`, 6 or 24 hours), review/approve and verify its saved next due time. For a reminder, choose a non-sensitive label and a date/time at least one minute in the future; the app interprets the date/time in the local device timezone, saves a timestamp and displays the localized date/time.
4. Keep this tab closed over the next 5-minute cron window and reopen. Refresh to inspect the last actual checked time/result, pause and resume, cancel, then remove. Separate unauthorized account should get 403 and no private tasks. GitHub metadata limits may delay or fail results; a failed run preserves the previous observation and waits for the next normal interval.

## Rollback and data lifecycle

Set the real Worker's `AUTOMATION_OWNER_UID` blank to prevent new operations and new cron claims for all durable tasks. Cancel or remove jobs through the owner UI first if the service is reachable. Clearing the variable does not erase saved D1 rows, and a read-only request already in flight may still finish; cancellation or deleting the row invalidates that run's revision/claim. Roll back Worker/frontend together as appropriate; do not drop/overwrite the existing career, cache or model tables. If removing this feature permanently, delete durable tasks deliberately in the dedicated D1 table after reviewing the backup requirements. Hosting rollback alone does not stop Worker cron.

The latest verified result is a bounded public count/last-push snapshot, not a promise a repo changed, private repo access or code review. A reminder becomes completed when the Worker records its due status, not proof a notification was delivered. Browser app refreshes once per minute while the automation workspace is visible. Task creation deduplicates by the same client UUID (including repeated form submission after an uncertain response in the current mounted panel). Refresh the actual saved list when retrying after a reload. A completed or cancelled task counts toward the five-record cap until removed.

## Verification

- Full application `npm run check`: 117/117 unit/integration tests passed, frontend and Worker TypeScript checks passed, production build passed.
- Nine new tests run Worker routing and real SQLite schema through a D1 transport simulation; exercise origin and identity denial, owner allowlist, field validation, cap, UUID retry, due reminder one-shot, duplicate/cancel/pause/delete and lease races, retry cadence, successful result preservation, allowlisted anonymous GitHub fetch and client credential routing.
- Compiled signed-in panel DOM smoke: actual React component bundled with Vite, synthetic Firebase user and mocked local transport to Worker/SQLite, simulated external repo metadata. Verified approval denial sends no create, schedule, pause/resume, status refresh, cancel, remove. Command: `ALPHA_JSDOM_MODULE=/path/to/jsdom/lib/api.js node tests/phase5-automation-ui.smoke.mjs`. JSDOM is temporary test tooling, not a production dependency.
- External Worker cron while the browser is closed, real Firebase verification, browser/device visual check, delivery notifications and live GitHub API acceptance for the new watcher remain unverified. No external action or live network request was issued by the implementation tests, and nothing was merged or deployed.

Stacked verification: 122/122 automated tests (including Phase 4 and nine Phase 5 tests), Worker/frontend TypeScript and production build passed; compiled full app regression including Phase 4 pairing/manual browser workflow and separate compiled React automation panel with simulated Worker/SQLite passed. No live deployment or closed-tab notification proof.
