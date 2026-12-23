# Verification and release checklist

**Application revision** [31733ce](https://github.com/aalphablackk/thealpha-ai/commit/31733ce0a38f91afe8f963640393719709f5e135) · 22 December 2026. Documentation changes are tracked separately.

## Repeatable checks

Use Node 24. The emulator integration ran with Firebase CLI 14.27.0, Java 21 and a disposable demo project. Newer CLI versions can require a newer JDK. The simple local demo and frontend build do not need Java.

```sh
npm ci
npm run check
npm audit
```

For a repeat of the tested emulator combination, install the CLI into a temporary tool environment, or run this command with the matching Java installation.

```sh
npx --yes firebase-tools@14.27.0 emulators:exec --project demo-alpha --only auth,firestore "node --test --test-force-exit tests/firebase.emulator.mjs"
```

When the Firebase CLI is already installed, `npm run test:firebase` runs the same suite. The emulator prints permission errors for intentional denials. The final assertion count and exit code determine success. Never publish raw emulator action links or logs.

## Local sign-up walkthrough

Start the emulators in terminal one. Wait for both services to report ready.

```sh
npx --yes firebase-tools@14.27.0 emulators:start --project demo-alpha --only auth,firestore
```

In terminal two run `npm run dev:firebase`. Open the printed localhost URL on that computer. Create a disposable test account. Verification and reset links are printed in the emulator terminal. Auth uses port 9099 and Firestore uses 8080. Stop both terminals after testing. Emulator data is temporary by default. Do not run the integration command on top of an already-running suite.

## Phase 1 chat-first branch results

See [the Phase 1 handoff](PHASE-1-CHAT-FIRST.md). 32 unit tests passed (26 original plus 6 simulated voice-turn, Web Audio and alarm acknowledgement regressions); Worker typecheck and the production build passed. Firebase CLI 14.27.0 + Java 21 emulator integration passed, including owner-only chat-turn create/read/delete and denied overwrite/invalid/cross-account operations. A production DOM simulation passed the chat-first, workspace and persistence flow. Real browser visuals, native device voice and live Firebase deployment were not tested for this branch; review locally before approval.

## Earlier feature branch results

A clean checkout of the staged application tree passed `npm ci` and `npm run check` with 23 tests, Worker and React type checks and the Vite production build. The existing dependency directive and large chunk warnings remain. The entry bundle is about 257 kB compressed. The Firebase emulator integration test passed again. The dependency audit reported zero known vulnerabilities at test time.

- Nine new tests cover profile validation, Lagos and daylight-saving times, ranking, feed failures and URL handling, reply modes, schedule ownership, retry and report rotation, concurrent cancellation and Firebase token verification with synthetic tokens and a simulated key endpoint. Worker database tests use an in-memory SQLite adapter.
- Wrangler 4.176.2 ran all three schema statements locally and bundled the Worker with `--dry-run`. No Cloudflare resources were created. To repeat, use the local and dry-run commands in [Career setup](CAREER.md) with `worker/wrangler.example.json`.
- An additional temporary jsdom harness loaded the production demo with simulated job feeds, microphone and audio output. It confirmed a partial outage, search and cache reuse, text and spoken replies, application save and profile removal. This was a simulated UI check outside the committed test suite.
- Complete the [live career checklist](CAREER.md#live-acceptance-and-operations) on a controlled deployment. Real board access from the app, deployed authentication, cron timing and device speech remain unverified.

## Earlier baseline results

| Check | Evidence | Result |
| --- | --- | --- |
| Clean dependency install | npm ci completed, followed by tests and production build | Passed |
| Unit tests | 14 tests for record types, schedules, ordering, weeks, workflows, commands, GitHub parsing, model adapter and deployment manifest | 14 passed |
| Auth and Firestore integration | One emulator test creates two users, requests verification and reset emails, signs back in, writes all six areas, updates and deletes an owned record, and rejects invalid, anonymous and cross-account operations | Passed |
| Build | TypeScript check and Vite production build | Passed with chunk-size and dependency directive warnings |
| Dependency review | npm audit after Vite upgrade to 8.4.5 | Zero known vulnerabilities reported at run time |
| Desktop demo | Opened all six sections, requested daily briefing, added a topic through chat, ran a two-line workflow, reloaded, completed a task and confirmed chart count changed | Passed |
| Responsive layout | Checked the sign-in screen and demo dashboard in 375 × 810 and 820 × 840 frames, plus desktop dashboard | Passed visual inspection |
| GitHub and generative AI | Stubbed GitHub responses including throttling and a simulated browser AI session | Mocked only |

The original desktop interaction pass used [c0be149](https://github.com/aalphablackk/thealpha-ai/commit/c0be149c12a1a188ff016bbe37694a34a14fedb1). The phone and tablet checks used the later application revision. The emulator suite was repeated after the clean install. It verifies the SDK and rules, not inbox delivery or a live Hosting domain.

The production entry bundle is about 252 kB compressed. The optional model runtime is about 2.19 MB compressed and loads on demand, before model weights. A large chunk warning is expected. Review the network panel before changing dynamic imports.

## Still requires live acceptance

- [ ] Verify a deployed Spark project, reserved config, email verification link, recovery link and cross-device sync.
- [ ] Test actual microphone recognition, playback and a timer alert with the target browser.
- [ ] Complete one on-device inference, check cancellation by unloading after a response, then confirm local commands work without a model.
- [ ] Import a real public repository and compare its saved URL and default branch against GitHub.
- [ ] Test a real phone keyboard, landscape mode, long CV text, browser storage restrictions and export file handling.

Keep production credentials out of the test suite. Record the tested SHA again if implementation files change.


## Phase 2 review evidence

`npm run check` has 48 passing tests (32 baseline and 16 Phase 2 tests), both TypeScript checks, and a Vite build. Model-provider and speech tests use synthetic responses/fake speech. Actual loopback Vite routes accepted fake provider metadata, denied cross-origin and missing-Origin POSTs, denied an unexpected Host, rejected invalid provider, and did not expose fake keys in the served client module. The optional compiled-UI DOM smoke harness verified demo entry, explicit provider selection, streamed completion/cancel, automatic call follow-ups, mute/resume, interruption, local wake and termination with fake APIs. See [Phase 2 handoff](PHASE-2-CONVERSATION.md) for commands and real-device acceptance; these are not live mic, live provider, Firebase deployment or acoustic barge-in results.


### Phase 2 local-review regressions

58 automated tests pass, both TypeScript checks and production build pass. The compiled JSDOM mock verifies app modal Cancel/Confirm, Escape, Tab and focus restoration; private spoken questions/answers do not enter persisted chat; explicit share-last/share-current do; a typed exchange is saved and the call resumes; voice selection/preview uses the chosen URI; mocked microphone energy cancels playback before recognition reopens; spoken hang-up ends without a provider call. Native model prompt sessions are destroyed per request, and unknown echo-cancellation support declines acoustic interruption. Physical microphone, voice quality, real echo suppression/leading words and browser modal focus remain device checks. The owner independently reported a locally configured cloud-model response during review; no provider key or live provider call was used in the automated suite.


### Automatic call interruption + fixed-shell review

62 tests pass, both TypeScript checks and production build pass. Compiled UI mock checks start-call preflight capture release, readiness *before* speech, automatic quieter mocked voice interruption without clicking, compact core/call surface placement and composer preservation, continued typed/private-call/sharing/hang-up and modal behavior. CSS regression checks viewport boundary, flex scroll and fixed-in-flow controls. Explicit-only share parser rejects ordinary and discussion questions. This evidence is simulated audio, not a substitute for the owner's microphone/headphone/echo and mobile visual retest.

## Phase 3 initial review

103 automated tests, both TS checks, production build, Auth/Firestore emulator and compiled JSDOM simulation pass. Memory owner rules, actual public GitHub/Wikipedia lookups and public-context payload exclusion are documented in [Phase 3 review](PHASE-3-MEMORY-RESEARCH.md). This is not a credentialed live model, actual physical microphone, or production Firebase deployment test.
