# Verification and release checklist

**Application revision** [98084d3](https://github.com/aalphablackk/thealpha-ai/commit/98084d3daa0860b6b5b9915acbd14f4ea3ec8af6) · 22 December 2026. Documentation changes are tracked separately.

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

## Results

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
