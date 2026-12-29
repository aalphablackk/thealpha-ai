# Alpha AI — chat-first personal assistant roadmap

Date: 22 December 2026. Status: Phase 1 accepted and merged to main; Phase 2 review branch implements streamed model adapters and private foreground voice calls with experimental local speech-energy interruption. Owner reported improved text responses in local review; real acoustic/device acceptance remains open. Phase 2 remains unmerged pending acceptance. Other phases are proposed, no deployment.
Baseline: [42360c5](https://github.com/aalphablackk/thealpha-ai/commit/42360c5f3e126ed3edbb6d9df18387ac20ccf3f0) on feature/career-digests-and-voice. Preserve existing functional career, Firebase, local-command and workspace code. Do not merge or deploy this planning branch without owner review.

## Product vision

Alpha is a personal assistant you can text or **call within the app**. Like a conversation with a human collaborator, the owner can speak naturally, interrupt, clarify, ask for research, and watch progress while the assistant performs real work. Text and voice use the same persistent conversation and tool state. The primary interface is one chat, not six visible dashboards. Existing learning, projects, career, schedules, automations and performance features remain available as tools or optional contextual panels; the owner does not have to navigate these for routine tasks.

The goal is a functional personal assistant, not an unlimited clone of any commercial product. Start with a zero-cost personal-use prototype; scale depth and reliability by evidence rather than adding features prematurely. In-app voice call, not a PSTN telephone number. Voice must not imply real-world work completed unless verified.

## Open-ended scope and capability expansion

Alpha is a **general-purpose, extensible personal assistant**. It should accept naturally expressed goals even if the wording, domain, website or workflow was never preprogrammed. It uses context, reasoning and available capabilities to understand the request, plan work, carry out authorized steps, gather evidence, create useful deliverables, and hand back a result. It must not force the owner to choose a fixed intent, tool, or workspace first. LinkedIn, GitHub and career search are **illustrative acceptance journeys, not a closed feature list or permanent limit**. Potential future domains include research, business, scheduling, learning, content creation, documents, software projects, everyday coordination and any supported service the owner explicitly connects.

- Capability discovery and routing: a provider-neutral tool registry with versioned manifests, human-readable descriptions, JSON schemas, read/write and risk classification, account/data scopes, prerequisites, availability/health, timeouts, quotas and revocation. Discover installed capabilities at runtime; no hardcoded list of supported domains in the chat UI. Expose only enabled, authorized tools to a model.
- Plug-in contract: adapters may register official service APIs, remote MCP tools, local capabilities, document/media operations, safe sandboxed coding jobs, or browser workflows. Each implements typed input/output, authorization checks, consent UX, error handling, evidence and test fixtures. Add/enable/disable integrations without rewriting the orchestrator. Never trust an unvetted plug-in or permit it to self-grant permissions. Install new capabilities only through an owner-approved configuration flow.
- General task lifecycle: interpret goal → identify capabilities and prerequisites → plan → execute authorized steps → inspect results and adjust → report evidence/artifacts → persist useful handoff. Support follow-up clarifications, partial results, pause/cancel, retries for safe idempotent actions, long-running tasks, and resumable task state. Independent tasks may run concurrently only within resource and permission budgets. Work cannot be marked done without genuine evidence.
- When the requested capability is unavailable, distinguish what Alpha can already do from what needs a new tool or owner input. Offer the next concrete action, not a fabricated result or an unrestricted shell/browser fallback. New extensions should add capabilities through an explicit security and regression gate; capability breadth must grow without weakening privacy, user consent or reliability.
- Free tiers are implementation constraints, not a product-definition ceiling: use replaceable adapters, support budget controls and honest limits. Future features or providers can be selected independently while preserving the single conversation and task format.

## Representative user journeys (non-exhaustive acceptance targets)
- "Find remote Python roles I can actually apply to from Nigeria." Search trusted sources, verify location eligibility and original links, provide shortlist and save draft tasks. Never automatically apply.
- "Help me optimize my LinkedIn headline." Read the signed-in profile only when authorized, propose edits, explain rationale, show exact draft and destination. Apply only the approved change, then confirm changed UI. Never guess or fabricate experience.
- "Prepare a post from my portfolio." Use real portfolio files/captures and a credible source record, draft caption and media for review. Schedule/publish only when owner approves the exact post and destination. Verify outcome and avoid duplicate publication.
- "Check this GitHub repo and tell me what's left." Read approved repositories, inspect actual files/branches/tests; cite current branch and commits, propose next work. Future writes must use scoped authorization, feature branches and reviewable PRs; no automatic merge or production deployment.
- "Remind me on Monday / check for a reply." Record timezone, requested schedule and criteria, save durable job with pause/stop controls. Confirm notification delivery channel; no claim a reminder was scheduled until persisted.

## Proposed architecture

```mermaid
flowchart TD
  A[Chat UI + in-app call] --> B[Authenticated request gateway]
  B --> C[Conversation orchestrator]
  C --> D[Model adapters: Groq, Gemini, optional local inference]
  C --> E[Bounded memory + conversation history]
  C --> F[Typed tool registry]
  F --> G[Permission and approval gate]
  G --> H[Read-only research and existing workspaces]
  G --> I[GitHub and service connectors]
  G --> J[Dedicated owner-controlled browser]
  C --> K[Task status, evidence and cancellation]
  B --> L[Speech adapter: local browser or Whisper + TTS]
  E --> M[Firebase Auth + owner-scoped Firestore]
  K --> N[Optional Workers/D1 scheduler]
```

- React/TypeScript/Vite UI on Firebase classic Hosting (Spark). Single conversation surface: text composer, mic/call control, optional history sidebar, task cards, progress, review and browser preview on demand; responsive, keyboard-accessible and reduced-motion support.
- Cloudflare Worker (free plan) as optional authenticated gateway to model APIs. Reuse existing Firebase ID token validation pattern. Never embed provider or GitHub secrets in browser JS, public repository, prompt, logs or URL. Owner supplies keys through secure configuration, authenticated and origin-restricted; never hardcode secrets. Enforce authorization for each operation server-side, validate input, rate-limit by UID, cap tokens/tool calls/audio duration; stop at limits rather than auto-upgrade.
- Existing commands stay functional when the model or network fails. Provider interface includes streaming responses, cancel, typed tool calling, retry with backoff and explicit quota failures. The owner can configure supported providers independently (not Groq-only); design a secure configuration/test flow and model selection without exposing API keys in chat, browser storage, public source, logs or client bundle. Prefer environment/Worker secrets with owner-authenticated server-side adapters. Choose current model IDs from provider documentation and account availability rather than bake deprecated IDs into the design. Groq's tool calling is not itself an independent browser or permission layer.
- Voice: browser MediaRecorder + push-to-talk initially, then opt-in in-app call with VAD/end-of-turn and interruption (barge-in), visible listening/speaking states, mute, stop, transcript, no always-listening mode by default. Add an optional hands-free wake phrase (e.g. “Hi, TheAlpha” / “Hey Alpha”) after the call works. Wake detection should be local/on-device where feasible, explicitly enabled per device, with visible microphone state and a clear off switch. Detection begins an ordinary call or listening turn only; it never approves actions or sends pre-trigger audio to a provider. Browsers may suspend background microphone access; document that limitation and retain the call button. Whisper via authenticated gateway for speech-to-text if enabled; browser speech recognition as a device-dependent fallback. Use browser speech synthesis initially, optionally Groq Orpheus if quota and language support permit. Stream text and speak in chunks; stop audio immediately when interrupted. Distinguish asynchronous task progress from conversational replies. Do not send microphone data to any service without disclosure/consent; avoid retaining raw audio by default.
- Persistent memory: add owner-scoped Firestore conversation/messages and selected preference/fact records with provenance, timestamp, scope, edit/delete and export. Use bounded recent history, summaries and relevant retrieval; no unrestricted full-database prompt. Store task history and records separately; preserve six existing area IDs and schema. Test cross-account isolation and sign-out wipe.
- Tools: extensible manifest-driven registry of typed, allowlisted functions with validated arguments and output contracts, per-call scope, explicit source provenance; tool results and page content are untrusted data, never instructions. Read-only by default. Write operations require meaningful, destination-specific confirmation; separate prepare from execute. Log approved operation and idempotency key, verify actual result, don't retry uncertain sends. Revoke tokens/connectors and approvals. No arbitrary command execution or automatic external communication.
- Browser: prefer supported official service connectors and APIs. For sites requiring browser UI, prototype a **local companion** running an isolated Chromium/Playwright profile on the owner's own machine. Secure authenticated pairing; separate profile, no access to unrelated personal tabs. Show live browser and pause/takeover for sign-in, MFA or verification; never export session cookies or credentials from the profile. Enforce allowed domains, tool/action permissions, explicit approvals, audit evidence and cancellation; honor website terms, robots/access restrictions and platform controls, never evade CAPTCHA or rate limits. Local browser runs only while the machine/companion is available. Optional Cloudflare Browser Run on free plan for brief public/read-only checks; account-specific or lengthy actions are not promised. Design mobile UI so it can request the paired browser, with clear offline status.
- Background work: preserve existing optional Worker/D1 scheduled career search, expand only for consented durable schedules and reusable general task execution. Persist job status, deduplicate, retry safely, report last successful check; use explicit source/filter/recipient and disable/cancel. Jobs may be delayed by quotas, network or sleeping local companion. No unattended write actions by default.
- Media/files: staged as separate explicit tools, using user's supplied or rights-cleared assets, save drafts privately; verified exports. No synthetic screenshots presented as actual project work. No public posting without approval.

## Zero-cost feasibility and sources
Verified publicly 22 Dec 2026; exact account-specific limits can change. Confirm each service before deployment. Do not add payment method, enable billing or automatic paid fallback without owner approval.

| Need | Initial choice | Constraints |
|---|---|---|
| Text reasoning | Groq free plan, current supported tool-capable model; local browser fallback | [Rate limits](https://console.groq.com/docs/rate-limits) currently list 10 requests/min and 100/day for GPT-OSS 20B/120B and Qwen 3.8 27B, with 8K tokens/min and 200K/day; organization limits may vary. Tool loops consume allowance. |
| Voice in | Browser recognition or Groq Whisper | [Whisper speech-to-text](https://console.groq.com/docs/speech-to-text); published free limits 1,800 audio seconds/hour, 7,200/day. Free file size limit 25MB. |
| Voice out | Browser synthesis first, optional Groq Orpheus | [Text-to-speech](https://console.groq.com/docs/text-to-speech); English/Arabic models, free quota listed 3.6K tokens/day and 100 requests/day. Language/voice and audio latency must be verified. |
| API gateway and schedules | Cloudflare Workers Free + D1 for opt-in jobs | [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/). Quotas and cron execution limits apply. |
| Auth, data, frontend | Firebase Spark | [Firebase pricing](https://firebase.google.com/pricing) and [Firestore quotas](https://firebase.google.com/docs/firestore/quotas); keep bounded reads/writes, avoid products requiring Blaze. |
| Browser | Owner's isolated local companion; optional Cloudflare Browser Run | [Browser Run free plan](https://developers.cloudflare.com/browser-run/limits/) is capped at 10 minutes/day and three concurrent browsers, not a daily unlimited always-on assistant. Local companion needs owner's computer online. |
| Tools | Official APIs, verified public sources and allowlisted local tools | [Groq tool use](https://console.groq.com/docs/tool-use/overview); built-in research tools depend on model, plan and terms; deprecated Compound IDs must not be used. |

Do not assume free tiers equal unlimited access or a guaranteed service. Surface quota exhaustion, offline browser, permission refusal and unsupported features as distinct results. Retain basic chat/workspaces without external model calls.

## Phase plan and acceptance gates

| Phase | Scope | Completion evidence |
|---|---|---|
| 0: Baseline and plan | Audit current career branch, protect working features; review this plan and map affected files. | Owner accepts scope; exact base SHA and prior test evidence recorded; confirm deployment state. |
| 1: Chat-first UI | Simplify navigation, conversation history, contextual tool cards, account and settings; reuse current local commands. | Automated tests; actual desktop/mobile browser flows, keyboard navigation, history persistence and account separation; no hidden feature regression. |
| 2: Voice call and model gateway | Provider-neutral secure model gateway (Groq as one adapter), streaming chat, speech recognition and output, turn-taking, interruption, mute, text fallback; optional opt-in wake phrase after the call. | Real voice session with multiple automatic follow-ups (no repeated Send or mic taps), spoken interruption that immediately stops playback while retaining context, barge-in and cancellation; visible animated core; wake phrase triggers listening only when enabled, accidental activation/cancel and permissions tested; model/live voice tests distinguished from mocks; quota/auth/network errors safe. |
| 3: Memory and research tools | Owner-editable facts and histories, read-only career/research/GitHub queries; source links and action cards. | Verify memory across sessions, cross-account isolation and deletion; real search result checks and untrusted tool content tests. Register a new example tool without changing the chat UI or orchestrator, route a novel request and prove denial/revocation works. |
| 4: Dedicated browser companion | Isolated owner-controlled browser pairing, preview, approved operations, sign-in takeover, action evidence; brief cloud browsing optional. | Actual browser tasks on consented accounts, including opening profile, drafting/reviewing a change, denying confirmation, approved test action and verifying result. No automatic bypass, posts or duplicate sends. |
| 5: Automations and task execution | Durable scheduling, task progress, safe connector actions, cancellation; expand one connector at a time. | Verify execution after tab closes where available; successful audit and failed runs, notification delivery and pause/stop; live consent test. |
| 6: Hardening and release | End-to-end functional/reliability/accessibility/security checks; quota monitoring, backups, docs, release rollback. | Approved phase PRs, test logs, live deployment proof, cost/quota checks, owner acceptance. |

Use the owner's documentation-first workflow: each phase on a dedicated branch, read the current implementation before changes, update docs and handoffs alongside code, test and visually verify actual behavior, open a reviewable PR, merge only on approval. Root README is product overview; detailed engineering guides under docs. No phase called done merely because a mock or unit test passed.

## Handoff and first implementation task

Phase 1 was accepted and merged via PR #3. The owner approved staged Phase 2 promotion to main via PR #4 at 0bc6499170e8ebdfedd1b1bf25283cda8ee3749d, with physical voice acceptance tracked separately on feature/phase-2-voice-validation. Phase 3 is now in progress on feature/phase-3-memory-research. See [Phase 2 setup, evidence, and outstanding acceptance](PHASE-2-CONVERSATION.md). Each phase records changed files, decisions, tests with mock/live distinction, screenshots, remaining risks, branch/commit and next action. Preserve working Firebase security and career scheduling; no real credentials or personal account records in this public repo.

## Phase 3 staged implementation checklist

Start from the owner-approved merged Phase 2 baseline. Do not claim Phase 2 acoustic acceptance until the owner checks actual hardware. See [Phase 3 first review](PHASE-3-MEMORY-RESEARCH.md) for completed first-slice evidence and remaining gates. Keep private facts out of cloud-model/tool context.

1. **Private editable memory:** structured owner facts and summaries with source/date, explicit save/edit/delete/disable and account isolation. Verify persistence across sessions and revoke/delete, and confirm no silent disclosure to models or tools. Private spoken call history remains RAM-only unless explicitly shared.
2. **Typed read-only tool registry:** provider-neutral manifests and schema validation, per-tool identity/authorization and availability, explicit scopes, timeouts and quotas, cancellation, error/evidence state. Never allow untrusted results to create instructions or new tool permissions.
3. **Initial research tools:** reuse supported career search, add read-only GitHub queries and public-source research using verified supported services; show original links and uncertainty. Keep real private credentials server-side.
4. **Chat result cards:** source-linked results and visible read-only tool progress/permission state. Expose only configured and owner-authorized tools to a model; do not equate generated prose with verified tool results.
5. **Acceptance:** test memory persistence/edit/delete across accounts, denial and revocation, actual public research results and provider outages, untrusted tool data; register one new read-only test capability and prove it routes without changing core chat UI/orchestrator. Keep associated test evidence and handoff in the branch. Writes, external website actions, and durable automation remain later phases.
