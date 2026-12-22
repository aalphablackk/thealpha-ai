# Phase 1: chat-first experience — review handoff

**Status:** implemented for review; acceptance is not complete. Branch `feature/phase-1-chat-first`, based on approved documentation merge `00dc658dc98950a4921fc9bda1fee456ecdab806`. This phase is separate from main; no deployment or merge authorization is assumed.

## What changed

- After sign-in or local demo entry, the conversation is the main view. Existing six workspaces are collapsed in navigation by default, and accessible on demand. Return to Chat without resetting the assistant. Existing career replies stay in chat; Career Hub contains its detailed results.
- Individual messages are shown in chronological order in a bounded transcript. Local demo history uses a separate browser storage key; account history uses Firestore `users/{uid}/chatTurns/{id}`. Authenticated records are append-only, owner-readable and owner-deletable. Latest 30 turns appear per view, not unlimited retrieval. Historical records are not automatically deleted. Clear conversation is explicit and deletes remote history in bounded batches, with an error if incomplete.
- Original local commands, planner records, timers, browser speech, optional local AI and career tools remain. Phase 1 does not introduce autonomous tool execution or a new AI provider. After owner review, browser dictation now automatically submits a finalized turn after a short pause (~1.4 s), or browser recognition end; the Stop button cancels before submission, errors/incomplete transcripts remain editable, and typed input is unaffected. The core stays visible in a compact form with message history, the transcript scrolls without a visible scrollbar, and the timer rings continuously on expiry, independently of reply mode, until acknowledged by Stop alarm or a stop timer command (browser audio permitting). Full conversational voice, uninterrupted multi-turn calls and voice-activated barge-in remain Phase 2.
- The model/provider adapters in Phase 2 must allow independent, secure configuration of supported providers, not just Groq. No API key should ever be pasted into chat or committed. The current application remains usable without keys.

## Local verification

From an existing clean clone:

```sh
git fetch origin
git switch -c review/phase-1-chat-first --track origin/feature/phase-1-chat-first
npm ci
npm run check
npm run dev
```

Open the localhost URL the terminal prints. Choose Explore local demo. The Chat view should appear first, not a dashboard.

1. Enter `add topic TypeScript generics` and send. Then ask `show tasks`. Check both user and assistant turns are chronological.
2. Refresh the page, open local demo again; confirm both chat turns appear.
3. Expand Workspaces, open Learning Hub, confirm the new topic; navigate through other sections and return to Chat. Test narrow phone-sized viewport and desktop; ensure the composer and microphone remain accessible, no horizontal scroll or clipped text. Test keyboard focus.
4. Clear conversation, review the confirmation, verify the transcript and persistent storage are removed without deleting workspace records.
5. Start a three-second timer in Text only mode; confirm continuous alarm and visible Time’s up card. Wait at least five seconds, then tap Stop alarm; verify immediate silence. Repeat using “stop timer”. Cancel a second timer before expiry; confirm no sound. Closing or signing out of the app stops the sound. Keep the tab active and volume on.
6. On a supported browser, tap the microphone, speak 'show tasks', pause and confirm exactly one message sends without pressing Send. Speak and press Stop before the pause; verify no automatic send. Interrupt spoken playback using the microphone; check that the new turn starts. These are single browser dictation turns, not a duplex call.
7. Send enough messages to overflow the transcript. Verify keyboard/touch/wheel scrolling still works, no visible scrollbar, latest message visible, and the compact core remains visible above the transcript.
8. For account security, use the emulator instructions in [Testing](TESTING.md); test two disposable accounts and confirm chat history stays separate. For live Firebase later, deploy hosting **and** the new Firestore rules after approval.

## Verification evidence

- Node 24.24.0; clean npm ci with a writable temporary npm cache; baseline 23 unit tests passed.
- Updated `npm run check`: **32 unit tests passed, 0 failed** (including 6 owner-feedback regressions covering single auto-submit, resumed speech, cancel/error/incomplete speech and continuous alarm lifecycle/fallback and acknowledgement commands), TypeScript frontend and Worker checks, and production Vite build succeeded.
- A temporary jsdom production-bundle integration simulation verified chat-first entry, two command turns, saved topic, workspace navigation, conversation restoration after exiting/re-entering, and confirmed clearing. Firebase unavailable was simulated; this is not browser or live-account evidence.
- Real UI browser check remains outstanding: shared browser refused localhost, local Chromium binary missing, and Playwright Chromium download was denied by the network. Do not claim visual/mobile verification until checked in an actual browser.
- **Firebase emulator integration passed (1 suite, 0 failures)** with pinned Firebase CLI 14.27.0 and Java 21. Valid turn creation, invalid size/ID, immutable turns, cross-account and anonymous denial, and owner deletion were exercised along with existing workspace isolation. Latest Firebase CLI could not run on Java 21, so the documented pinned version was used. This is emulator evidence, not live-account verification.
- No production Firebase or paid provider calls, no deployments, no secrets. Results are specific to this branch; do not claim later phases are implemented.

## Next step

Owner reviews this phase locally, finishes the real desktop/mobile and account checks, and requests changes or approves the PR. Then create a separate Phase 2 branch for authenticated provider adapters + real conversational voice, including an explicit in-app call control followed by an optional, opt-in “Hi, TheAlpha” wake phrase. No passive microphone by default; test privacy, mute, cancellation and browser background limitations. Keep the existing project Firebase target and exact policy limits separate from implementation code.
