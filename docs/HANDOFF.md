# Engineering handoff

**Updated 22 December 2026** · Branch `feature/career-digests-and-voice` · Tested implementation [31733ce](https://github.com/aalphablackk/thealpha-ai/commit/31733ce0a38f91afe8f963640393719709f5e135)

## Phase 1 chat-first review (22 December 2026)

Current working branch: `feature/phase-1-chat-first`, based on the career-and-voice branch plus the approved roadmap merge `00dc658dc98950a4921fc9bda1fee456ecdab806`. This change does not deploy or merge the career branch into main. See [phase acceptance and local steps](PHASE-1-CHAT-FIRST.md).

- Chat is the default view after authentication or demo entry. Workspaces are collapsed until deliberately opened; returning to chat keeps the mounted assistant. Existing commands and browser speech are preserved.
- Demo conversation history is independent from the signed-in history. Firestore authorizes create/read/delete only for the matching owner; individual turn documents cannot be overwritten. Apply the new Firestore rules with any future deployment.
- Owner local feedback: keep the animated core visible over long scrolling chat; hide only the scrollbar; continuous timer alarm with Stop alarm acknowledgement; auto-submit finalized speech after pause, with cancellation. Real device audio/microphone/visual acceptance still required.
- Provider-neutral API setup and true conversational voice (call control, then optional opt-in “Hi, TheAlpha” wake phrase) are Phase 2, not implemented here. Long-term selected memory, extensible tools, browser companion and automation are later phases.
- Confirm local review, visual layout and authentication isolation before approving this implementation. Follow existing branch-first workflow.

## Previous baseline state

The Alpha Ai is a Firebase-ready application with six workspaces, a browser assistant and an independent account flow. Source and tests are in the public repository. The owner intends to deploy to a dedicated Firebase Spark project. No production Firebase deployment or project ID is recorded. The previous private ChatGPT-hosted prototype is separate. Its settings and data do not migrate into this app.

The design constraint is zero paid APIs or required billing accounts. Keep the ordinary app usable when AI, microphone permissions or GitHub are unavailable. No Groq, Fish Audio, paid model API, functions backend or file storage setup is required.

## Career and speech branch

This branch adds a personal search profile, local scheduling, optional authenticated Worker schedules and input-aware speech. It has not been merged or deployed. No live search schedule is active from this work. Read [Career setup](CAREER.md) before testing. Leave the Worker URL unset for the base Firebase deployment. The existing Firestore schema and rules are unchanged. D1 stores a separate schedule only on opt-in.

The clean build, 23 automated tests, Firebase emulator suite, local D1 schema, Worker packaging and simulated UI flow passed. Verify actual board access, speech, production ID tokens and a closed-tab cron run before claiming live support. Hosting rollback does not disable the Worker. Disable the cron separately and plan D1 cleanup.

## Start here next time

1. Check `git status`, `git branch --show-current` and `git log -5 --oneline`. Keep outstanding work intact. The latest commit may be documentation-only.
2. Read [worklog](WORKLOG.md), [architecture](ARCHITECTURE.md) and [test results](TESTING.md). Read [Firebase deployment](FIREBASE.md) before changing the live environment.
3. Run `npm ci`, `npm run check`, then the emulator suite. For the local-only demo, use `npm run dev`. Keep any production credentials outside the project.
4. If Firebase is still pending, configure the owner's dedicated project and use the two deployment commands in the guide. The public repo name is not proof of the target project ID.
5. Record what actually ran, the commit, any failures, unresolved checks and the next owner action. Keep production data out of commits.

## What to watch

- The browser demo holds sample data and local edits. A new account intentionally starts empty. There is JSON export but no import or migration wizard.
- Server rules must ship alongside the frontend. Email verification is offered, while the current rules require a matching signed-in UID. Sign-up is open to visitors once Email/Password is enabled.
- One listener currently reads all items for the current user. Profile read volume and storage before adding dashboards that issue more queries.
- A workflow is user-triggered. Time blocks use the local date, cannot cross midnight and can overlap. Timers need an active tab. A browser may throttle alerts in the background.
- The AI section uses a browser model or WebGPU. A device without either retains local commands. The code does not run scripts, submit applications or modify GitHub.
- The app supports public repository metadata import. Testing used simulated GitHub responses. Live device AI, speech, real email delivery and Firebase Hosting remain unverified.

## Suggested backlog

| Priority | Change | Acceptance check |
| --- | --- | --- |
| First | Complete live acceptance after the owner deploys | Two accounts stay isolated across refresh and on different devices. Record the deployed revision. |
| Next | Provide backup restoration with a preview | Invalid records are rejected and duplicate IDs cannot overwrite existing items silently. |
| Next | Improve project grouping and follow-up dates | A project view shows its own milestones and bugs. Overdue applications can be listed without changing their statuses. |
| Later | Add a quota-conscious archive | Initial reads stay bounded while past weeks remain accessible. |
| Later | Broaden accessibility and low-memory QA | Keyboard navigation, reduced motion and devices without WebGPU each complete the basic workflows. |

## Handoff template

Copy this block into the next worklog entry.

- Date, branch and baseline SHA
- User goal and agreed boundaries
- Changed files, behaviour and migration implications
- Commands, results and test environment
- Mocked, skipped and live checks
- Deployment state and rollback point
- Remaining risks and next action


## Phase 2 review branch — model gateway and voice calls

Main is now the accepted Phase 1 release (`1648d2cf63daaeaf8214d4d1cbea6a028e196ff2`, PR #3). Phase 2 is separated on `feature/phase-2-conversation`. See [Phase 2 handoff](PHASE-2-CONVERSATION.md) for private key setup, provider selection, real-device acceptance checks and the no-deploy boundary. Do not merge until owner reviews. Local-review updates add private voice-only call turns, explicit written sharing, typed messages while a call continues, browser voice selection and preview, intentional hang-up detection, and opt-in local energy interruption with headset/echo-cancellation safeguards. In-app confirmations replace app-controlled browser-native popups. 58 tests and simulated compiled UI pass; owner reported a live local cloud response, while real acoustic/device acceptance remains open. Full-duplex and lossless interruption are not yet verified.


### Live review: interruption and fixed chat shell

Owner reported manual-interrupt-only behavior. This revision starts hands-free setup automatically per explicit call, verifies echo cancellation, reuses a local audio context, arms before playback with readiness timeout, and shows input/threshold/status/fallback. Lower-energy ~80 ms sustained local VAD is faster but not a guarantee of lossless acoustic interruption. Existing navigation/branding unchanged; the fixed chat shell keeps composer and compact active-call controls in view while only the conversation scrolls. 62 tests, TypeScript/build and mocked UI pass. Hardware retest required. Pull this review branch and restart Vite; no dependency changes.

Phase 2 defaults refinement: automatic Groq when configured, first-use cloud consent, explicit provider selection retained locally per account; female English voice preference includes documented Microsoft voice names and remains user-selectable. Keep provider keys in .env.local/Worker secrets.

Wake diagnostics refinement: persistent reasons in the call controls, explicit local pack installation consent with data caveat, UK/US fallback and matching call locale. No automatic download or remote wake.

Chat polish: compact accessible icon buttons, call controls and an Activities view grounded in saved workspace records and current session state. Reply mode and history-clear moved into Settings; no new external automation.

### Owner feedback: Markdown, length and provider routing
The review now uses safe semantic Markdown for model output, rejects a length finish as incomplete and keeps failed public text visible without saving it. The bounded output allowance is 4096 and GPT-OSS uses low reasoning effort. Optional Gemini failover uses explicit in-app session consent before sending context to both configured providers; only temporary upstream failure before tokens qualifies, and both attempts count toward the same budget. No automatic paid upgrades. Wake checks command-quality local packs and explains device limitations; no remote standby. Pull and run npm ci before restarting the review branch. Real provider, browser and local wake acceptance remains open. See [Phase 2 handoff](PHASE-2-CONVERSATION.md#owner-review-markdown-incomplete-output-provider-routing).

Capability help is now grouped by implemented function, dynamic selected-model state, and future limitations; the spoken answer is intentionally concise and no cloud request is needed for help or common greetings.

### Expanded free-only provider review
Added optional Cloudflare Workers AI and OpenRouter free adapters, with the documented free-plan attestation/model restriction and route price guardrails. Automatic uses ordered Groq → Gemini → Cloudflare → OpenRouter, one attempt each only after a pre-output temporary failure and explicit session consent. Keep existing keys, configure optional additions as described in [free provider setup](PHASE-2-CONVERSATION.md#optional-free-only-fallback-setup-cloudflare-and-openrouter). No deployment or real paid requests.

### Owner report: streaming truncation and continuation
Repaired aggregate-chunk limit bug in SSE parser; actual live Groq failure still needs retest. Continue response sends bounded question + tail explicitly to the same or separately approved alternate provider and retains incomplete text across continuation errors/cancel. Retry restarts; one saved turn on completion. Automatic Smart prefers Gemini detailed/Groq quick, with configurable Groq-first/manual choices and unchanged free-only gates. See [owner stream report and routing](PHASE-2-CONVERSATION.md#owner-report-groq-stream-stopped-halfway-continue-without-starting-over).

### Final Phase 2 text review and next phase planning
Owner reports text replies now behaving well and has deferred physical voice checks; Continue appears only for incomplete replies. Added jump-to-latest and non-yanking scroll behaviour. Phase 2 remains reviewable with physical voice/wake acceptance outstanding; Phase 3 can be prepared as a dedicated review branch, never implying production acceptance. See [staged Phase 3 checklist](CHAT-FIRST-ASSISTANT.md#phase-3-staged-implementation-checklist-planning-only). Work on Phase 3 code is not included in Phase 2.

### Noise-aware voice review
Owner reported fan interference and wants natural spoken interruption. Actual recognition now optionally uses a constrained microphone track on supported desktop Chromium, with confirmed-settings status and local signal meter, bounded no-speech/finalization feedback and cancellation cleanup. Calibrate ambient fan level before playback; local sustained-energy interruption opens the next speech turn automatically. Actual acoustic performance and wake availability remain unverified. See [Windows and fan retest](PHASE-2-CONVERSATION.md#real-device-windows-verification). No paid service, remote wake or recording added.

## 23 December: staged release and Phase 3

Owner approved Phase 2 promotion; main is 0bc6499170e8ebdfedd1b1bf25283cda8ee3749d (PR #4). Physical voice tests and refinements live on feature/phase-2-voice-validation; app voice remains experimental. Current branch feature/phase-3-memory-research adds owner-controlled memory, public-only session context and read-only tool registry with GitHub/Wikipedia references. Review [Phase 3 handoff](PHASE-3-MEMORY-RESEARCH.md) before editing. No merge or deploy of Phase 3.

### Phase 3 owner feedback: keep research and memory conversational

The first local review requested ordinary chat bubbles for memory and a settings-only manager, and reported a silent GitHub lookup. The review branch now includes session-only memory replies in the existing transcript, a collapsed Manage memory section, visible read-only lookup progress and failure responses, and Wikipedia search excerpts. No API keys or Firebase rules changed. See [latest owner retest](PHASE-3-MEMORY-RESEARCH.md#owner-review-refinement--23-december). Broader research planning and real-device voice acceptance remain outstanding. Same PR #5, no merge or deploy.

### Phase 3 public evidence expansion
The next review adds distinct no-key GitHub README and Crossref scholarly metadata tools, alongside existing repository and Wikipedia lookups, using the same registry and chat bubbles. See [Phase 3 review instructions](PHASE-3-MEMORY-RESEARCH.md#next-review-slice--explicit-public-projectdocument-and-academic-evidence). GitHub README verified against the real public repository; Crossref timed out from this development environment and remains a real-network owner check. Output links are constrained, and untrusted automatic URLs are defanged. Do not treat results as verified source code operation or paper findings. No key, dependency, Firebase rule, production deployment or merge change.

## Phase 4 — dedicated browser companion
This review branch stacks on the Phase 3 review. Added optional locally token-paired isolated headed Chromium navigation, explicit approval in ordinary chat/settings, read-only exact-host destination constraints, session-only private preview and one-way manual takeover. See [Phase 4 review](PHASE-4-BROWSER-COMPANION.md) for setup/retest. 113 automated tests, both TS checks, production build and compiled simulated UI completed; live headed browser/device acceptance remains open. No merge/deployment.

### Phase 5 durable automation review slice
Automation Centre adds owner-allowlisted D1-backed one-shot reminders and bounded 6/24-hour public GitHub metadata checks, explicit create/resume/cancel confirmations, status, pause and removal. Shared cron runs independently of existing career digests; claim/revision guards prevent duplicate or stale completion. Reminder is a durable due-status record, not push/email delivery. See [Phase 5 review and rollback](PHASE-5-DURABLE-TASKS.md). Tested 117 unit/integration tests, both typechecks, production build and compiled signed-in panel with SQLite/test identity. Real Worker account, closed-tab cron, Firebase auth, live sources and delivery remain unverified. Additive D1 table; private owner configuration stays blank in source. No deployment, paid service or merge.

## Phase 6 — release hardening review slice
Stacked after Phase 5. Added bounded versioned owner-controlled workspace backup, strict validation, explicit restore-copy confirmation, fresh IDs, duplicate detection, and owner-scoped collision-checking Firestore transactions. Added WebSocket blocking in automatic browser preview and closed-page status correctness. See [Phase 6 review](PHASE-6-RELEASE-HARDENING.md). 129 tests, both type checks, production build, full-app and two targeted UI simulations passed. Firebase emulator scenario for owner restore and cross-account denial is added but not yet run (temporary CLI install did not finish in review window). Real hardware, deployed account, Firebase and Worker operations remain acceptance gates. No merge, billing or deployment.

## Optional OpenAI provider review (after Phase 6)

Separate stacked branch `feature/openai-optional-provider`, based on `feature/phase-6-release-hardening`. No merge or deployment. Read [setup, privacy, budget and code walkthrough](OPENAI-OPTIONAL-PROVIDER.md). Free providers remain the automatic default; paid OpenAI is explicit and disabled by default. Mocked gateway/ledger tests, local HTTP smoke, TypeScript and build pass. Owner acceptance requires a private API key, deliberately enabled API billing and a real-device trial. Native OpenAI Realtime remains separate.

## Separate native speech-to-speech review

Branch feature/openai-realtime-voice follows optional OpenAI text. [Setup and limitations](OPENAI-NATIVE-VOICE.md): local WebRTC, separate paid consent, single-call ownership, server watchdog and trusted usage sideband. Free call fallback remains. No hosted native route; real API and hardware acceptance pending.

## Phase 7 — chat-native durable schedules

Branch `feature/phase-7-chat-automation` stacks on `feature/openai-realtime-voice`. The deterministic local parser and owner-approved chat flow use the existing durable Worker; Activities reads actual status. No model invocation or uncontrolled outside action. [Setup, acceptance and limitations](PHASE-7-CHAT-AUTOMATION.md). 156 tests, both TypeScript checks, production build and two compiled UI simulations pass. Live account, cron, push notifications and device acceptance are not proven. No merge or deployment.

## Phase 9 — owner-selected local folder (review)

Stacked on the Phase 8B settings/repository review. See
[Phase 9 local files and Vercel setup](PHASE-9-LOCAL-FILES.md). A read-only native
folder picker and explicit local chat commands expose bounded text inspection
without an HTTP local bridge, cloud transmission or persistent filesystem
grant stored by the app. Disconnect clears the folder and local chat results.
The existing isolated browser companion stays independent. No cloud runtime,
authentication, automation, or paid provider changes. Real Windows picker
and Vercel deployment are owner acceptance steps.

## Phase 10 — Vercel gateway review

See [Vercel deployment, environment variables and rollback](PHASE-10-VERCEL-GATEWAY.md).
The optional same-origin Vercel function delegates authentication, rate limits,
paid accounting and automation persistence to the existing Worker. An optional
free-only Vercel provider mode accepts server environment keys but requires an
updated Worker with the shared owner-only durable quota endpoint. Firebase
Hosting and ordinary local development remain available. Natural local-file
commands now work without a slash; actual local access stays read-only and
session-only. No real deployment, paid call or main merge.

## Phase 10 runtime packaging fix (production incident)

The owner merged the Phase 10 stack in PR 16; Vercel then reported
ERR_MODULE_NOT_FOUND for worker/modelGateway.ts in the deployed function.
The function now explicitly includes the three provider-module sources and
loads them only in authenticated optional direct-provider mode. The default
Worker proxy does not depend on loading them at cold start. No database,
Firebase identity, environment secret or provider entitlement is changed.
183 tests with two isolated package tests, typechecks and build passed.
Live Vercel redeployment and unauthenticated/authenticated smoke remain separate.

## Vercel production client wiring fix

After server options were set the Vercel gateway correctly returned 401 for
an unsigned request, but the generated browser bundle threw "No model
gateway configured" before requesting providers: VITE_VERCEL_PROXY was
absent at build time. The Vercel-only build command now sets its own proxy
mode. The local and Firebase build commands remain unchanged. The client
still requires the owner token; environment-specific server URLs and
Firebase config remain in Vercel. All 184 tests and both builds passed.
The compiled Vercel output was checked for actual authenticated gateway
code, not just the route string. Live owner provider list remains a separate
acceptance gate.

## Remembered automatic free-provider routing

Automatic mode asks once for account/device-specific permission to send
public chat and associated allowed public context to configured free
providers. It remembers the choice and can choose the best free provider
or automatically retry another once before output. Settings → AI & models →
Remember automatic free routing can revoke the permission; local-only
selection or clearing chat also revokes it. Refreshing providers or changing
automatic routing preference no longer causes repeated approval prompts.
Private mode, private file reads, saved memory, paid OpenAI, independent
tool permissions and public call context controls remain separate.
187 automated tests, typechecks and build pass. The prior compiled UI smoke
script was adapted to the changed approval behavior but not run in this
environment; live provider calls remain an owner test.

## Hybrid Vercel + Worker free routing

The explicit Vercel free-provider flag supports a unified list of verified
Worker-backed free models and server-side Vercel free key/model pairs.
Direct Vercel requests consume the existing owner-only shared D1 quota;
Worker proxy requests consume quota only in the Worker. Paid and unknown
providers are excluded in hybrid mode. Owner can disable hybrid to use
the old Worker-only interface. Settings note layout corrected after a
user screenshot. 188 tests, typechecks and build passed. Worker quota
patch is on the existing deployment branch; verify live deploy and
authenticated model requests without enabling any billing.

## Owner-only provider configuration status

Vercel AI & models now includes a collapsible diagnostic view of server
key/model presence, valid-pair status, direct-mode flag and Worker provider
availability. Only the Firebase owner can query it; no key/model values,
provider requests or quota claims are made. No new authentication or
environment variables are required. 189 automated tests and builds pass;
live authenticated diagnostics remains an owner acceptance check.

## Invite-only multi-account model access

The configured administrator has a new Settings → Invitations section.
Single-use links expire unredeemed in 24 hours and grants can be revoked.
Guests only receive free provider access; paid OpenAI, diagnostics and
owner automations remain owner-only, with separate Firebase user data.
The existing shared request quota is now global (30/day, guests 10/day).
The first explicit owner invitation creation initializes the additive D1 schema if needed; an optional SQL migration is included. See [invitation rollout](MODEL-INVITATIONS.md).

## Phase 12 — public GitHub merge review (review only)

Separate branch feature/phase-12-github-merge-review from the invitation merge.
Chat can compare public branch commit ancestry against a pinned default commit
and list visible open PR references (including drafts). Natural follow-up reuses
only verified GitHub context. No merge/deletion, backend change or deployment.
[Commands, bounds and acceptance tests](PHASE-12-GITHUB-MERGE-REVIEW.md).

## Phase 13 — personal conversation continuity (review only)

Stacked on Phase 12, [personal conversation guide](PHASE-13-PERSONAL-CONVERSATION.md).
Adds natural explicit name and memory commands, private workspace and saved
chat lookups, and separate bounded on-device dialogue for private text and
active calls. The cloud prompt better handles conversational follow-ups;
saved memory, private lookup results and private dialogue remain excluded
from cloud model and fallback requests. No new provider, billing dependency,
database schema, permission, or deployment is introduced.

## Phase 12–14 consolidation and workspace conversation

PRs #25 and #26 were merged in dependency order on 2 January 2027; the exact integrated tree passed 203 tests, both typechecks, both production builds, and the private conversation, GitHub review and invitation Chromium simulations. Vercel reported successful deployment for the Phase 13 main merge. Older implementation branches are already ancestors of main; deployment-only Worker differences and historical voice-validation notes are preserved rather than merged blindly. Phase 14 adds private contextual work and application queries plus confirmation-gated, revision-checked workspace project status updates. See [Phase 14](PHASE-14-WORKSPACE-CONVERSATION.md). No new provider permissions, secrets, billing, remote connector actions or schema changes.

## Phase 15 voice reliability and answer quality

Browser speech output now has a bounded watchdog and one unstarted named-voice fallback; recognition/network failures pause the call and allow explicit retry (including browser-default mic). New private latest-answer preview, visible remembered opt-in call context, bounded local-context continuity, detailed follow-up routing and voice-style provider prompt. See [Phase 15](PHASE-15-CONVERSATIONAL-VOICE.md). Vercel frontend/direct provider code and separate Worker rollout remain distinct; this is not a native realtime voice provider or a guarantee of physical device speech support.
