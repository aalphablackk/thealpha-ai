# Worklog

## 21 December 2026 · Initial implementation

- Reviewed the earlier assistant and retained its animated cyan core, browser speech and timer commands. Rebranded the standalone application as The Alpha Ai.
- Confirmed that the supplied repository was empty and public. [Initial commit](https://github.com/aalphablackk/thealpha-ai/commit/b817df3c12b96d3200d865c732d385428cfd0aaf) excluded secrets, dependency directories and build outputs.
- Built six workspaces on a shared item model. Connected task planning, weekly outcomes, saved notes and batch task workflows.
- Added Firebase email/password accounts and owner-scoped Firestore rules. A preliminary server proxy was discarded when the free-only requirement was clarified. No proxy code or paid integration was pushed.
- Verified request and record isolation with disposable Firebase accounts. The environment's Java 21 worked with Firebase CLI 14.27.0. Running the tests inside emulators:exec kept the services and test client together.

## 22 December 2026 · Integration and verification

- Recovered local work, checked the remote tip and finished styling. [Application commit](https://github.com/aalphablackk/thealpha-ai/commit/c0be149c12a1a188ff016bbe37694a34a14fedb1) added Firebase Hosting, account flows, the dashboard, assistant, public GitHub import, integration test and six workspaces.
- Verified a daily briefing, chat-created study topic, all six sections, a workflow that expanded an agenda from four to six demo items, persistence after reload, and the completion count moving from one to two.
- Upgraded Vite to 8.4.5 after the dependency review. Added local emulator mode, guarded offline writes, refined validation, cleared model context when clearing chat and checked calendar rollover. [Application and test revision](https://github.com/aalphablackk/thealpha-ai/commit/98084d3daa0860b6b5b9915acbd14f4ea3ec8af6).
- Completed a clean install, 14 unit tests, TypeScript check, production build and the separate emulator suite. Reviewed phone and tablet layouts. The repeat dependency audit returned zero known vulnerabilities.
- Documented the [deployment sequence](FIREBASE.md), [architecture](ARCHITECTURE.md), [repeatable checks](TESTING.md), [study exercises](STUDY.md) and [handoff](HANDOFF.md). The remaining release step is Firebase project setup and live acceptance by the deployer.

## 22 December 2026 · Career discovery and speech

- Branched `feature/career-digests-and-voice` from `main` at `156ff7e`. Pushed [31733ce](https://github.com/aalphablackk/thealpha-ai/commit/31733ce0a38f91afe8f963640393719709f5e135) for the application and tests. No merge, billing setup or deployment.
- Added four career questions, location and remote filters, editable times, match explanations, original source links, tracker drafts and assistant commands. Voice drafts receive speech by default. A typed or edited message receives text.
- Shared the ranker and schedule code with an optional Worker and D1. Added token verification, origin checks, opt-in and deletion. No Firestore rules or persisted workspace fields changed.
- Ran 23 tests, the production build, dependency audit, Firebase emulator integration, local D1 schema and Worker dry run. Repeated installation and checks from the staged tree. The interface check used simulated feeds and speech. See [test boundaries](TESTING.md).
- Next, verify real feeds and devices, then test two accounts and a closed-tab schedule on an operator-owned free deployment. See [handoff](HANDOFF.md) and [operations](CAREER.md).


## 22 December 2026 · Phase 1 chat-first assistant

- Owner approved the general-purpose [chat-first roadmap](CHAT-FIRST-ASSISTANT.md); docs merge into career/voice branch at `00dc658`.
- Phase 1 branch preserves local commands, career search, timers, speech settings and workspaces. Chat is now the default after sign-in/demo; secondary workspaces are collapsed with a visible return-to-chat control.
- Added bounded recent history UI; demo data is separate and persists locally; authenticated turns have owner-only Firestore paths/rules. Clear history is confirmation-gated. Unsuccessful storage leaves the existing reply in session instead of repeating the operation.
- Added turn validation, ordering, bounded retrieval, corruption tolerance, and emulator access-control assertions. 26 unit tests, Worker type check and Vite production build passed. Firebase Auth/Firestore emulator suite also passed with CLI 14.27.0 and Java 21, including the new conversation isolation checks. Temporary production DOM simulation passed chat-first navigation, two turns, record creation, re-entry and confirmed clearing. The simulation is not real browser visual evidence.
- Real browser access to the app's localhost was refused by the shared preview; system Chromium executable was unavailable and the Playwright browser download returned 403. Visual acceptance is outstanding. See [Phase 1 review](PHASE-1-CHAT-FIRST.md).
- No live Firebase, Groq, external browser automation or production deployment. Review the PR, test locally and confirm before merging; start Phase 2 only after approval.

## 22 December 2026 · Local review refinements

- Owner tested Phase 1 locally and requested an audible timer, invisible chat scrollbar, automatic sending after silence, and the animated Alpha core always visible. Added a compact core, keyboard-accessible scrolling, three-tone timer chime with visual fallback, and explicit single-turn recognition with ~1.4 s silence handling, cancellation, manual edit fallback and duplicate protection.
- Five new regression tests use fake recognition/audio interfaces: finalized multi-segment submission once, resumed speech postponing submission, cancellation/error/incomplete recognition preserving draft without sending, unavailable audio fallback and three scheduled tones. Total 31 tests, Worker and React typecheck and production build passed. No actual microphone, speaker, or browser rendering was verified here; owner device checks remain required. The earlier security emulator results apply to unchanged rules/history.
- Phase 2 must support an opt-in continuing voice call, automatic turns, voice-driven barge-in, context retention and configurable model providers. This refinement does not claim duplex voice. Same review branch/PR, no merge or deployment.

### Timer follow-up from owner testing
- Owner confirmed the first timer sounded on their device, but wanted an alarm requiring acknowledgement. Replaced short chime with a continuous alternating Web Audio tone; Stop alarm (button or local command) silences it immediately. Prevent a new timer while an expired alarm is awaiting acknowledgement. Visual alert remains when sound is blocked; closing or signing out stops the sound.
- Updated simulated audio regression to verify repeat start is idempotent, both audio nodes stop and disconnect, and another alarm can ring; added local command acknowledgement test. 32 unit tests and production build pass. Actual sustained playback remains for local device review.

- Owner requested a hands-free “Hi, TheAlpha” wake phrase and call mode. Added Phase 2 acceptance criteria: call first, optional local wake detection with deliberate enable/disable, microphone visibility, no default background listening, no pre-trigger audio uploads, and no implied action approval. Documentation only; no new voice implementation or merge.


### Phase 2 review slice — 22 December 2026
- Owner accepted Phase 1 and approved promotion to main. PR #2 merged to the career/voice branch, PR #3 promoted the complete accepted baseline to main at `1648d2c`.
- Created `feature/phase-2-conversation` from that exact main commit. Added fixed-destination Groq/Gemini streaming gateway, local loopback development adapter and production owner-UID/D1 request cap, explicit provider selection, bounded text context, cancellation, opt-in half-duplex call lifecycle, mute, short TTS chunks and guarded foreground local-only wake phrase. No keys added, no external provider requests, no deploy.
- 16 new focused tests + 32 baseline tests passed (48 total), both TS checks and production build passed. Real Vite route security checks and simulated compiled React UI also passed; test details and live acceptance steps in [Phase 2 handoff](PHASE-2-CONVERSATION.md).
- User acceptance still required, including live provider with private key and free model, real microphone/audio, cancellation/permission denial and wake support when installed. Full voice-activated acoustic barge-in and subsequent agent tools are not represented as complete.


### Owner local-review feedback — 22 December 2026
- Owner locally confirmed hearing a natural cloud-model reply; we did not request their key. Updated local help to explain configured model and call capabilities.
- Replaced native JavaScript confirmations with an app-styled reusable accessible modal (safe Cancel default, Escape/Tab, focus restoration). Changed workflow/email status to inline feedback; reusable confirmation also guards editor record deletion.
- Implemented voice-only call memory (six turns in RAM), explicit written sharing, text composer during call, intentional local hang-up phrases, persistent browser voice URI and preview, automatic explicitly female-labelled voice preference, local optional interruption detector with echo cancellation. No speech-activity upload, no overlapping recognition during playback, private call context discarded when ended. Native model sessions are disposed after each prompt.
- 58 tests plus TypeScript/build and mocked compiled UI pass. Added [study walkthrough](STUDY.md#6-phase-2-models-and-private-voice-calls). Actual device/acoustic checks still needed; no new deploy or merge.


### Second live-review refinement
- Owner reported that natural spoken interruption failed without a manual click. Call start now performs echo-safe mic preflight and arms automatically for responses; a shared call audio context avoids repeated resume latency. Playback waits briefly for detection readiness. Lower-energy 80 ms sustained detector and visible input/threshold/status/fallback make real-device debugging possible. No raw audio recording, upload or simultaneous playback recognition; leading speech and echo quality still need owner testing.
- Kept Alpha visual identity/navigation, constrained chat to viewport, separated scrolling conversation from compact persistent call surface and composer. No workspace redesign.
- 62 tests pass, both TS checks/build and mocked UI regression pass, with low-energy automatic interruption, no unrequested share and fixed shell. Owner hardware/visual acceptance remains outstanding; no merge or deployment.

### Owner review: Markdown response, truncated answer, wake capability and provider fallback
- Baseline PR #4 head `0fddba7`. Found 700-token cap and incorrectly successful length finish; implemented bounded larger output and failed-stream recovery.
- Added pinned MIT Markdown rendering packages, safe content restrictions, table/code styling and public incomplete-reply retry state. Private calls preserve existing privacy.
- Groq default with optional session-approved Gemini fallback for pre-output temporary upstream rejection only; separate request budget slots, manual selection preserved. No secret, account, deployment or billing changes.
- Wake capability probes command-quality local UK/US packs, with clearer unsupported notice, explicit installation and no remote standby fallback. Actual wake compatibility remains device-dependent.
- Verification: 76 automated tests passed; Worker and frontend type checks and Vite production build passed. Compiled JSDOM UI smoke passed with mocked providers and devices, including Markdown semantic output, unsafe link/image/HTML removal, partial length recovery, and approved Groq-to-Gemini fallback. Live device/provider acceptance remains pending.
- Owner requested a structured “What can you do?” reply. Added a local dynamic Markdown catalogue and concise spoken answer; a greeting no longer needs a model call. Common Markdown decorations are stripped for reading aloud.

### Expanded free-only model fallback
- User requested Cloudflare Workers AI and OpenRouter free as additional alternatives. Fixed server endpoint, account ID validation and Workers Free attestation + exact GPT-OSS 20B model for Cloudflare; free-router/explicit free slug plus zero-price routing on OpenRouter. No frontend key collection or paid fallback.
- Refactored session consent and automatic priority selection to ordered bounded chain. Manual, cancellation, partial reply, nonretryable errors and quota remain fail-closed. No live key access.
- 80/80 automated tests plus Worker/frontend types, production build and full compiled JSDOM screen flow pass. Tested all four ordered mocked provider attempts with one final reply; all real account, live streaming, pricing and device verification remains owner acceptance.

### Owner report: Groq invalid stream, continuation and detailed routing
- Fixed verified SSE parser defect (aggregate network chunk before line split), added proper per-event/residual bounds and UTF-8/CRLF/multiline framing. No raw provider trace, so actual live symptom requires retest.
- Added explicit continuation based on original question + bounded last 3,200 characters, exact overlap merge, fresh consent if provider changes, no fallback or persistence until completion. Cancellation preserves continuation partial. Retry starts over.
- Automatic Smart prioritizes Gemini technical/detailed and Groq conversational via local heuristic, with Groq-first and manual selection retained. No key, deployment or billing changes.
- 86/86 tests, Worker/frontend types, production build and compiled app smoke pass, including valid large batch, smart routing, continuation cancel/cross-consent and unique combined saved turn. No provider calls or secrets used.

### Owner text acceptance feedback and jump-to-latest refinement
- Owner reports text handling improved, no incomplete-reply continuation control needed in that test; real voice checks deferred. Added contextual Latest action and scroll-following state, preserving earlier-message reading while new replies stream or arrive. Phase 3 staged plan documented without implementing Phase 3 in the Phase 2 branch.
- 88/88 automated tests, both type checks, production build and compiled JSDOM interface smoke passed. Simulated realistic scroll metrics and actual React scroll/new reply events; browser/mobile visual and physical voice remain unverified.

### Fan interference and natural interruption review
- Owner reports speech not recognized in a noisy environment, wants spoken barge-in during Alpha playback. Actual recognition used default browser capture; new foreground processed audio track on supported Chromium now receives browser noise/echo/gain constraints, local level meter and confirmed-settings status. Browser default remains labelled fallback, local wake unchanged.
- Measured ambient calibration before playback, bounded no-transcript/finalization recovery, track cleanup on every terminal state. Real fan, recognition and acoustic interruption require owner hardware acceptance; no audio recorded, added charges or deployment.
- 95/95 tests plus Worker/frontend types, production build and compiled JSDOM simulated calls passed, confirming conditioned track use, steady fan ignored, speech-energy barge-in, private context and full track release. Actual acoustic speech/wake remains user device acceptance.

## 23 December 2026 · Phase 3 first review

- Owner approved Phase 2 release independently of acoustic tests. Main merged PR #4 at 0bc6499170e8ebdfedd1b1bf25283cda8ee3749d; dedicated voice branch preserves the exact tested implementation with a real-device checklist.
- Phase 3 started from that main baseline. Implemented explicit owner memory (save/read/edit/delete/disable/export), UID-scoped Firestore rules, separate private request and ephemeral public context, and schema-validated session-authorized read-only registry. GitHub and Wikimedia reference adapters use fixed public sources, not model-generated citations. No paid dependencies or new keys.
- 103 automated tests, frontend/Worker checks, production build, local Firebase emulator isolation and compiled UI simulation passed; actual public API lookups succeeded. Physical device voice, signed-in live Firebase/browser and full research planner remain open. See [Phase 3 review](PHASE-3-MEMORY-RESEARCH.md).

### 23 December — Phase 3 local-review refinement

- Baseline `871d6f5`, PR #5. Owner reported memory confirmations/recall appearing as a separate interface and GitHub producing no visible response; Wikipedia produced links.
- Moved ephemeral private replies into the normal transcript without including them in persistence or model context; memory administration remains in a collapsed Settings section. Source lookups show progress and explicit failure/denial as ordinary chat replies; public adapter recognizes repository commands and URLs, and Wikipedia adds sanitized excerpts.
- Ran 103 tests, TypeScript/Worker check, production build, compiled simulated UI including success/failure/independent consent; live public GitHub and Wikipedia adapter calls returned results. No production deployment, cloud model, physical mic or owner browser retest.

### 23 December — Phase 3 additional public evidence tools

- Owner requested continued progress in parallel with the opportunity tracker. Started from verified PR #5 remote head `8172e49` in a separate checkout, preserving the earlier checkout and main/voice-validation.
- Added public GitHub README excerpt and Crossref bibliographic DOI metadata searches using separate, bounded, no-key sessions. Explicit commands route to fixed read-only destinations and use the existing permission dialog, visible progress, source-bearing normal chat, and revocation. Raw untrusted address/URL-like text is defanged before Markdown rendering, preventing GFM automatic links outside validated sources.
- Real unauthenticated GitHub README lookup returned the expected public The Alpha AI README. Crossref requests from this environment timed out; mocked valid/invalid/rate-limit results tested, and actual browser-network acceptance remains outstanding. No private information, external AI inference, dependency, billing, data-model or deploy change.
- Final verification: 108/108 unit tests passed, Worker and frontend TypeScript checks and production build succeeded, and compiled JSDOM UI smoke passed (independent source consent, denial, README and DOI links and blocked untrusted automatic links, plus prior regression flows). This is simulated UI evidence, not live browser/mic or Crossref network acceptance.

## Phase 4 — browser companion review slice
- Base exact Phase 3 review tree at a1cdc997. Separate companion package with pinned Playwright and isolated temporary Chromium, fixed loopback pairing, allowlist/DNS check, bounded local API and explicit confirmation; no model tool transfer, account automation or arbitrary browser clicks.
- Chat and Settings now expose verified open status, optional private screenshot and irreversible manual takeover until close. All credentials and screenshots remain session-local. Read-only automatic mode blocks other hosts, non-read verbs and redirects; manual user interaction is a separate mode.
- 113 automated tests and worker/frontend build/type checks passed. Actual loopback server used mock browser adapter. Compiled JSDOM UI passed simulated pairing/deny/approval/screenshot/takeover/disconnect and no cloud leakage. No headed physical device browser or real sign-in tested. No paid infrastructure, main merge or deployment.

### 23 December — Phase 5 durable task execution review slice
- Independent Phase 5 implementation based on verified `a1cdc997` Phase 3 tree; stack above Phase 4 for review. Added owner-gated task routes and additive D1 table, safe UUID creates, bounded lease-based cron, private one-shot due reminders, anonymous 6/24-hour public GitHub metadata watches, latest success/error state, pause/resume/cancel/remove, and the Automation Centre panel. No auto-sending, AI calls or false off-app notifications.
- `npm run check`: 117 tests passed; Worker/frontend TypeScript and production build passed. Real SQLite transport and provider fixtures exercise concurrent claims, cancellation, ownership, source validation and caps. Compiled React signed-in panel smoke passed using synthetic auth and Worker/SQLite transport, with create denial, scheduling, pause/resume, verified metadata state, cancellation and removal. No real account or cron exercised. See [phase guide](PHASE-5-DURABLE-TASKS.md) for live review and rollback. No merge or deploy.
- Phase 5 stacked above Phase 4 review tree and retested: 122/122, build and both TS checks, full compiled app UI and dedicated automation panel simulation passed. No live Worker/cron/notification verification or deploy.

## Phase 6 — release hardening review slice
- Stack on Phase 5 review: bounded local versioned workspace backup, malformed/credential-shaped data rejection, local preview, explicit restore consent, fresh IDs, owner-scope and existing-record preservation. No chat memory, tokens, provider keys or scheduler data included; no external file processing.
- Browser companion defense in depth: deny WebSockets in automatic preview, allow manual owner control only following takeover, and do not claim a closed page as open. Mock browser regressions pass; actual headed browser remains owner acceptance.
- 129/129 combined automated tests, Worker/frontend TypeScript, production build, full app plus targeted Automation Centre and backup settings compiled UI simulations passed. Added owner restore collision/cross-account test to disposable Firebase integration suite; temporary CLI install was stopped when it did not finish in the review window, so that new emulator scenario is still pending. No live data.
- Final real device/browser/provider, closed-tab cron, account sync and release/rollback verification require owner review. Main unchanged; no deploy or paid services.

## 2026-12-24 — Optional OpenAI review

- Added server-side Responses streaming with a priced text-only allowlist, explicit opt-in, no automatic paid fallback, and no native OpenAI audio.
- Added local persistent and owner-scoped D1 monthly estimated-use ledgers, preflight reservation, reported token settlement and visible usage. Uncertain usage is retained rather than refunded. The budget is not a universal billing guarantee.
- Verified 137 automated tests, Worker typecheck, production build, and a synthetic local Vite HTTP smoke (including origin rejection, explicit consent, text streaming and ledger). No real API calls or deployment.
- Documented exact local setup, model price reference, voice limitations and future acceptance in [OPENAI-OPTIONAL-PROVIDER.md](OPENAI-OPTIONAL-PROVIDER.md).

## Experimental native OpenAI speech-to-speech

Added separately enabled local WebRTC and voice dialog with semantic VAD, automatic interruption and requested noise/echo suppression. Shared conservative $1 reservation, sideband usage monitor, two-minute watchdog, count/usage cutoff, server hangup and durable recovery marker. No live paid API/audio testing, deployment or merge.

## 2026-12-28 — Chat-native durable automation

- Routed precise reminders and bounded public GitHub metadata watches through ordinary chat with explicit owner approval, exact task lookup, validated result receipt and conservative ambiguous-write reconciliation.
- Added optional Worker-backed durable status inside Activities, manual/60-second refresh while open, and honest reporting of reminder due records rather than claiming notification delivery. No Worker schema, provider default, Firebase, or billing change.
- 156 automated tests (eight new), frontend/Worker typechecks, production build and two compiled UI simulations passed. Owner live acceptance and closed-tab due-status verification remain separate. [Phase 7 guide](PHASE-7-CHAT-AUTOMATION.md). No merge/deploy.

## 2026-12-29 — Phase 9 local project files

- Owner-selected browser folder with a read-only picker, explicit local chat
  commands and matching settings panel. Sensitive paths, common secret file
  names, traversal, oversized/binary files and runaway scans are rejected.
  Results remain session-only, excluded from prior model/saved chat context;
  disconnect drops the handle and clears local turns.
- Four new tests; 174 total automated tests, Worker/frontend typechecks and
  production build pass. Chromium executable is missing from this review
  environment; a real native folder picker test remains necessary.
- Vercel frontend setup notes retain the authenticated Worker and document
  server-only key rules. No backend migration, deployed testing, merge, or
  paid calls performed.

## 2026-12-29 — Vercel gateway and conversational file intents

- Added an actual same-origin Vercel Node function with fixed browser service
  route, exact origin and Bearer header checks, allowlisted Worker operations,
  bounded request bodies, no redirects and no-store streaming.
- Default proxy preserves the existing owner-authenticated Worker, paid ledger
  and durable automation. Optional Vercel-side free-provider keys only use
  free gateway configuration and the same Worker D1 quota gate. No in-memory
  substitute or fallback to paid providers in direct mode.
- Added explicit conversational local-folder listing, filename search and
  preview intents without sending local content to a model.
- Seven new tests; 181 automated tests, frontend/Worker typechecks and build
  passed. Vercel live deployment, account sign-in, real provider calls and real
  local picker remain acceptance gates. No provider charges or production
  hosting writes made.

## 2026-12-29 — Vercel runtime packaging repair

- Production runtime log confirmed the shared worker/modelGateway.ts source
  was missing from the function bundle. Declare its three-file dependency
  closure explicitly with Vercel includeFiles and defer loading it until
  optional authorized direct-provider requests. The normal proxy can cold
  start with no TypeScript provider source in its package.
- Isolated deployment-directory tests exercise the actual function entry,
  standard proxy with absent optional files, and free-provider mode with
  included files. Missing optional modules produce a controlled 502 rather
  than crashing the process.
- 183 tests passed, Worker and frontend typechecks and production build
  passed. No inference requests, credentials or production backend changes.
  Verify the Vercel runtime after its Git-triggered deploy.

## 2026-12-29 — Vercel build enables gateway automatically

- Live API returned expected unsigned 401, but Vercel's browser bundle had
  compiled the request function to an unconditional "No model gateway
  configured" exception. Set VITE_VERCEL_PROXY=true in the Vercel-only
  build command. No runtime credentials, auth checks, or provider policy
  changed; regular npm build stays compatible with Firebase Hosting.
- 184 automated tests pass. Actual Vercel build command with synthetic
  Firebase metadata produced authenticated model fetch code rather than
  the unconditional error. Both typechecks and standard build pass.

## 2026-12-29 — automatic switching without repeated approvals

- New per-account/device remembered free routing permission replaces each
  automatic provider's first-use prompt and previously session-only fallback
  approval. A single transparent confirmation applies to configured free
  providers and public continuation. Current configured provider IDs are
  rechecked on each request and unknown or paid-marked providers excluded.
- Private/local chat stays local, manual/paid selection and manual
  cross-provider continuation retain permission, and retry still stops on
  partial output, cancellation, owner/auth or budget errors.
- Added three tests for approved free list, fallback and account-isolated
  permission storage/revocation; 187 tests, typechecks and Vite build pass.
  Existing UI smoke expectations updated; DOM smoke not run here.

## 2026-12-29 — hybrid free providers and settings wrapping

- The owner had Vercel provider keys but only Worker-side providers were
  visible. Explicit free-provider mode now retains verified free Worker
  providers and adds Vercel key/model pairs, preferring the configured
  Vercel pair for duplicate provider IDs. Direct cases claim shared D1
  quota, Worker cases retain Worker enforcement; paid and unknown routes
  denied. One new mixed-provider regression test; 188 passed.
- Reported screenshot showed note text flowing down the checkbox's tiny
  grid column. Wrapped title and note into the same second grid cell,
  with helper text and actual configured names on separate readable lines.
  Build/typechecks pass; real browser visual test not yet done.

## 2026-12-29 — configuration diagnosis in app

- Added Vercel-only owner-verified GET /model/diagnostics, returning boolean
  presence/validation status for three direct-provider pairs and Worker
  availability. Never leaks values, runs inference or consumes quota.
- AI & models expands the result under "Why is a provider missing?" after
  successful refresh; Firebase/local gateways are unchanged.
- 189 tests passed; unauthenticated, owner rejection and no-secret tests
  pass. Live owner check pending.

## 2026-12-29 — invite-only cloud AI access

- Added hashed single-use invitation creation and redemption, account
  status, owner-only list/revoke, 24-hour expiry, and ten active grants/links.
- Added owner Settings category and signed-in account confirmation, preserving
  per-user Firebase storage and explicit routing consent.
- Vercel and Worker enforce the same aggregate D1 gate and deny paid
  provider/diagnostic access to guests. Fixed OpenAI availability helper
  copy to reflect the actual provider list.
- 194 automated tests, Worker typecheck and production build pass, including
  real SQLite semantics and synthetic-auth gateway tests. The compiled
  Chromium smoke is included; local Chromium executable is missing, so
  actual browser rendering and live Firebase/Worker acceptance remain pending.
- On the first explicit administrator create action, initialize the additive invitation table/indexes if missing; legacy SQLite test confirms existing quota rows remain unchanged.

## 2026-12-29 — public GitHub merge review

- Added a bounded, consent-gated public read-only lookup, pinning comparisons to
  commit SHAs and distinguishing branches already contained by ancestry from
  branches with commits missing from the default branch.
- Added open and draft PR references, exact branch review and safe contextual
  follow-up. The tool does not infer acceptance, CI or deployment safety.
- Four additional tests; 198 tests, Worker typecheck and production build pass.
  The direct public GitHub call timed out and the optional compiled Chromium
  smoke could not launch because this environment lacks the executable.

- Follow-up QA: headless Chromium fallback successfully ran the compiled
  application entry point with synthetic GitHub responses. Verified lookup
  denial, approval, exact branch comparison, contextual follow-up, permission
  revocation in Settings, private mode, no unauthorized model API, and layout
  bounds. Separately verified owner invitation creation, guest redemption,
  free provider listing, diagnostics isolation and revocation through the real
  gateway with synthetic auth and SQLite. The browser routing fixture now
  reconstructs verified same-origin metadata omitted by Playwright; production
  origin checks were not changed. No live GitHub/provider acceptance claimed.

## 2026-12-30 — personal conversational continuity

- Added private, provider-free lookups of saved workspace status and recent
  saved chat. Named project updates are explicitly labeled as saved records;
  the app cannot confuse them with verified external or background work.
- Polite memory commands, preferred-name greetings, and explicit confirmed
  deletion via chat. No automatic capture of ordinary conversations.
- Bounded four-turn private on-device dialogue, separately isolated from
  calls, saved history, local files and cloud fallback payloads; reset on
  memory changes, privacy changes, model unload or call end as appropriate.
- Updated cloud/local model tone and follow-up guidance. No provider or
  deployment changes; privacy and free-only constraints stay in effect.
- 203 tests and both TypeScript checks/standard build passed. Compiled
  production Chromium smoke (simulated browser model) verified preferred
  name persistence, project/history lookup, local-model continuation,
  private reply disappearance after reload, deletion cancellation and
  confirmation, mobile/desktop bounds and no external requests. Live
  authenticated provider and voice acceptance remain unverified.
- Vercel-mode production build and previously approved GitHub merge-review
  Chromium regression also passed using mocked public GitHub responses.

## 2027-01-02 — integrated private continuity and workspace actions

- Merged PR #25 (main 9fbb1054) then #26 (main 0854c4cf). The integrated tree matches the previously stacked phase 13 feature tip. Both previews and the combined production Vercel status passed; actual signed-in provider and hardware acceptance are separate.
- Added scoped project and career-tracker follow-ups, private source-labelled status answers and a narrowly confirmed project-status update (local demo save or signed-in revision-checked Firestore transaction).
- Research and provider consent remain separate; no external changes occur, and private lookup text remains outside model history.

## 2027-01-02 — recoverable conversational voice

- Addressed the speaking-state stall, recognition-error call loss and hidden cloud-context consent.
- Added voice playback watchdog, default-voice recovery, explicit mic retry, session-only answer preview, remembered scoped permission and real multi-turn browser smoke.
- Improved local/public follow-up context and validated voice-specific system prompt without paid fallback, scope or quota changes.
