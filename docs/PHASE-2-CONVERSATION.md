# Phase 2 — model connections and in-app calls

Status: implementation **for review**, not a complete production release. Branch `feature/phase-2-conversation`, based on today's accepted Phase 1 release on main: [1648d2c](https://github.com/aalphablackk/thealpha-ai/commit/1648d2cf63daaeaf8214d4d1cbea6a028e196ff2). No deployment, account configuration, real API calls, or paid usage.

## Test the local app

If you already have the review branch checked out: stop Vite, run `git pull --ff-only`, `npm ci` (new Markdown packages), then `npm run dev`. Your ignored `.env.local` remains unchanged.

From your existing clean checkout:

```bash
git fetch origin
git switch -c review/phase-2-conversation --track origin/feature/phase-2-conversation
npm ci
npm run dev
```

Open the localhost URL printed in the terminal and choose **Explore local demo**. Built-in commands (timer, tasks, career) and optional browser/WebGPU AI still work without a cloud key. Select **Start voice call** to try the command “show tasks”, then “set a timer for 7 seconds”, without a second mic tap. End the call or say “end call”.

### Connect a cloud model privately

1. Copy `.env.example` to `.env.local` (ignored by Git). Edit it privately in your local IDE. Choose one or two providers. Put the API key in the matching non-Vite variable, and the exact free-eligible chat-completion model identifier your provider console currently offers in the corresponding model variable:

   | Provider | Key variable | Model variable | Model/key setup |
   | --- | --- | --- | --- |
   | Groq | `GROQ_API_KEY` | `GROQ_MODEL` | [Groq console](https://console.groq.com/), [model list](https://console.groq.com/docs/models), [OpenAI compatibility](https://console.groq.com/docs/openai) |
   | Gemini | `GEMINI_API_KEY` | `GEMINI_MODEL` | [Google AI Studio](https://aistudio.google.com/apikey), [compatibility](https://ai.google.dev/gemini-api/docs/openai) |
   | Cloudflare Workers AI | `CLOUDFLARE_API_TOKEN` + account ID and explicit Free-plan flag | `@cf/openai/gpt-oss-20b` only | [Workers AI REST setup](https://developers.cloudflare.com/workers-ai/get-started/rest-api/), [pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) |
   | OpenRouter (free) | `OPENROUTER_API_KEY` | `openrouter/free` or explicit `:free` model | [API keys](https://openrouter.ai/settings/keys), [free models](https://openrouter.ai/collections/free-models) |

   Leave unused variables blank and `VITE_MODEL_WORKER_URL` blank for local testing. Do not add a billing method if you need strict zero-cost usage. Model and quota availability vary by region/account; the app artificially caps requests but cannot guarantee a provider's charges. Do not paste keys in a chat, browser settings form, screenshot, source control, or `VITE_*` environment variable.

2. Restart the dev server (`npm run dev`), open the app on localhost again, and click **AI model settings** (sliders). Select the configured provider and review the data-sharing prompt. Try “Explain Django to a beginner”, then “Give me an example”. Generative replies visibly stream; Stop reply cancels the current stream without persisting partial text. Provider changes require explicit in-app consent. In Automatic mode only, optionally approve **Use approved fallback providers (this session)** when alternatives are configured. The confirmation uses Alpha’s styled dialog with Cancel, keyboard Escape, and focus restored on close.

3. Call mode: start a call, speak, and pause approximately 1.4 seconds. Browser synthesis speaks completed replies in short chunks and opens the next voice turn. Spoken questions and answers are **private to the active call** by default: no live transcript in the composer, no new chat cards, no Firestore/local-history writes. The last six private turns exist only in memory and are discarded on hang-up. Type during the call to temporarily pause microphone capture; Send persists the typed exchange normally and resumes automatic follow-ups when ready. If a reply is still generating, stop it or wait before sending. Explicit “send that in chat” / “put that in chat” saves only the latest spoken answer with the label “Shared from voice call”; a question ending “and write it in chat” shares the requested answer. The Share latest answer button does the same. Share before ending the call.

   **Interrupt and speak** cancels playback or a cloud reply and opens the next turn. **Start voice call** now performs a one-time local microphone and echo-cancellation preflight, releases the test track, and automatically enables hands-free interruption for that call when available. You do not click it per turn. A reusable local audio context arms the detector before speaking (bounded readiness wait with fallback). With headphones and confirmed browser echo cancellation, the detector monitors only while Alpha is answering. The call panel shows ready/listening state, input level and threshold, and any reason it could not arm. Lower-energy input (adaptive minimum RMS 0.006, ~80 ms sustained after short warmup) triggers playback/stream cancellation, releases the capture, and opens ordinary speech recognition after a brief acoustic settle delay. You may disable hands-free in the call. There is no recording, upload, transcription, or model request from the detector itself. It cannot guarantee capturing the opening word; noise/echo can cause a false trigger, and it fails closed if echo cancellation isn't confirmed. Use the manual button when unavailable. This remains turn-taking with experimental speech-energy barge-in, **not proven full-duplex audio**. Actual overlap can miss leading words, and input level can be affected by device selection, browser support, echo, and headphones. If hands-free displays ready but not listening during speech, or input remains near zero as you speak, report that indicator and check browser microphone selection. Manual Interrupt and speak always remains available when Alpha answers.

   Mute disables both microphone recognition and local interruption; Resume restores turns. Say “cut the call”, “end the call”, or “hang up” (including a conversational tail) or use End call; the app interprets these locally and does not send them to the model. Hidden page, navigation out of Chat, sign-out, recognition error, or unavailable speech stops the microphone and detector. Incomplete recognition is not auto-sent. Browser recognition/synthesis may use an online speech service. If a cloud model is selected, recent private call context may be sent as text with the question to that provider under its terms; private here means no app history persistence, not that remote services cannot process the conversation.

   In **AI model settings → Speaking voice** choose among the browser's available voices and Preview voice. The selected URI is stored on this browser. Automatic prefers an English voice explicitly labelled female; the Web Speech API does not expose standardized gender information, so names without such a label are not assigned a gender. If none is labelled or the chosen voice is unavailable, the browser's available default is used.

4. Optional **Enable wake phrase**: the browser must expose local SpeechRecognition with an installed English (UK or US) language pack and allow `processLocally = true`. The app checks UK then US; if neither is installed, it shows why. A downloadable pack can be installed only after explicit confirmation, and installation does not start a microphone. The app never silently downloads a pack or falls back to remote wake detection. Say **“Hi, TheAlpha”** or **“Hey Alpha”** as a standalone phrase; it ends the wake listener and starts an on-device recognition call. The wake listener ignores other words and never sends any pre-trigger transcript or audio to the model. This feature is experimental; support varies, and no microphone starts by default. The user must explicitly re-enable after leaving the page or waking; no background listening. [Browser API documentation](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/processLocally).

## When ready to deploy (not done here)

Keep the Firebase Spark UI and Firestore rules; reuse separate Cloudflare Worker + D1 already described in [Career setup](CAREER.md). No Firebase Functions are required. Do not deploy without separate owner approval.

- Copy `worker/wrangler.example.json` to the ignored `worker/wrangler.json`. Configure the Firebase project, exact Hosting origin, D1 database and **MODEL_OWNER_UID** (the real Firebase Authentication UID obtained privately from your own account). Empty UID denies all model calls; a signed-in different user is forbidden.
- Apply `worker/schema.sql` migration to the existing D1 database before enabling the model service. It adds an idempotent `model_quota` table; existing career tables are preserved.
- Configure only chosen model IDs in Worker variables. Set API keys using the Worker secret mechanism (e.g. `npx wrangler secret put GROQ_API_KEY --config worker/wrangler.json`, then enter key only into the terminal prompt). Follow official [Worker secret guidance](https://developers.cloudflare.com/workers/configuration/secrets/). Never commit the real config or echo its secrets.
- Set the public HTTPS Worker origin, not any token, as `VITE_MODEL_WORKER_URL` in your private build configuration; the frontend obtains the current Firebase ID token and calls that origin. Only the configured owner account and exact allowed Origin may use the gateway. Local demo at deployed static site cannot use remote owner keys.
- Manually verify account access, CORS, one successful live provider response and provider limits on a test deployment first. The production worker uses a shared owner-wide atomic 30 requests/day UTC budget, not a guarantee of zero provider billing. Local dev has a process-memory 30/day budget that resets on restart. Failed upstream/cancelled attempts consume the request slot; model output cap is now 4096 tokens and timeout 90 seconds. GPT-OSS 20B/120B uses lower reasoning effort to leave room for output. No automatic same-provider retry or paid-tier upgrade; each explicitly approved fallback consumes its own quota slot only after a temporary upstream error before any output.

## Local review refinements

The owner reported that speaking over Alpha did not interrupt and had to click Interrupt manually. The previous opt-in-per-call switch was easy to miss and conservative sensitivity could miss quiet input. Call-start preflight and auto-arming address that path; real hardware retest is still necessary. The app's chat shell now stays within the viewport: only the message pane scrolls, with composer and call controls remaining visible. Active calls use Alpha’s compact on-screen animated core and status panel, without changing workspace navigation or the visual identity.

In-app confirmations replace browser-native JavaScript popups for history deletion, model consent, record deletion, and career-search removal. Cancel or Escape never performs the action; Cancel receives focus first and the trigger regains focus on dismissal. Workflow and verification-email outcomes use inline status (the browser may still show its own microphone/OS permission prompt). “What can you do?” now describes configured cloud or on-device model and voice-call capabilities without implying independent external action.

## Architecture and security

- `worker/modelGateway.ts`: fixed allowlisted HTTPS destinations, server-controlled model identifiers/API keys, bounded JSON body and complete alternating user/assistant pairs, known-token-prefix guard, fixed system prompt, no tool/arbitrary URL execution, sanitized HTTP error, no redirect, output streaming.
- `worker/index.ts` + schema: existing Firebase ID-token verification and exact origin check, owner UID gate, atomic D1 cap. Local Vite plugin is loopback only; hostile Host/Origin and missing-Origin POST are blocked. Vite denies env/secret files. No provider credential returned in metadata, browser bundle, local chat history, or URL.
- `src/modelHistory.ts`, `src/modelClient.ts`, `src/modelStream.ts`: recent conversation (at most 6 previous pairs, 18,000 characters, UTF-8 request limit), consent-gated ordered provider choice, incremental SSE decoder, stop signal and incomplete-response guard. Recognizable key prefixes are filtered, but **do not rely on a pattern filter** for arbitrary sensitive content. User controls cloud-provider opt-in.
- `src/callLifecycle.ts`, `src/voiceTurn.ts`, `src/speechChunks.ts`, `src/wakeWord.ts`, `Assistant.tsx`: voice lifecycle stops on unknown/error, no duplicate prompts, no active microphone after End, local-only experimental wake support. `callConversation.ts` handles deliberate sharing/hang-up and bounded RAM-only history; `voiceActivity.ts` provides local-only optional speech-energy detection, `voicePreference.ts` chooses from actual available browser voices, and `ai.ts` destroys the native model prompt session on completion. `useConfirmation.tsx` is shared by four app actions. Study walkthrough: [Phase 2 learning path](STUDY.md#6-phase-2-models-and-private-voice-calls).

## Evidence and acceptance checklist

- 80 tests: 32 baseline + 48 Phase 2 and local-review regression tests. Included provider request validation/no fallback, auth/owner/quota checks, simulated upstream SSE, abort/incomplete response, known key rejection, automatic call lifecycle, wake opt-in/cancel/local support, speech chunks, app-only confirmation policy, current help, bounded private call memory, explicit share/end intents, labelled voice preference, local interruption detection, echo-cancellation denial and native AI prompt-session disposal, quiet/sustained-vs-transient VAD, delayed call start, explicit-only share, fixed viewport shell CSS. Both TypeScript checks and Vite production build pass.
- Actual loopback dev gateway exercised using **fake** provider values: list shows configured IDs/model names but no key, hostile origin/invalid host/missing POST origin → 403, invalid provider → 400. No upstream provider request. Served client model adapter contained no fake key.
- Simulated compiled application UI: demo entry, explicit provider selection and mock response, visible partial stream and cancel preserving draft, two automatic call turns, mute/resume, one-time call microphone preflight, detector armed before playback, automatic quiet speech-energy interruption, persistent compact call surface/composer, private-call transcripts not saved, explicit share-last/share-current, typed call exchange and continuation, spoken hang-up without a model request, voice preview, opt-in local wake, end call and no microphone restart. Also verified provider consent cancel/accept, Escape and keyboard focus restoration, record and chat deletion, career search removal. Also verified semantic Markdown and unsafe content blocked, length failure shown without saving and successful explicit retry, and one consented ordered fallback from Groq through Gemini and Cloudflare to OpenRouter (mocked). See optional `tests/phase2-ui.smoke.mjs`; JSDOM and fake speech/network interfaces are not a live browser/microphone.

To repeat the DOM smoke on Linux/macOS with a temporary dependency (not the production app):

```sh
npm install --prefix /tmp/alpha-ui-harness jsdom@27.2.0 --no-package-lock
NODE_ENV=development npx vite build --outDir /tmp/alpha-ui-smoke
ALPHA_JSDOM_MODULE=/tmp/alpha-ui-harness/node_modules/jsdom/lib/api.js ALPHA_UI_BUILD_DIR=/tmp/alpha-ui-smoke node tests/phase2-ui.smoke.mjs
```

Remaining before Phase 2 full acceptance:

- [x] Owner reported a natural response from the locally configured cloud model during review. This is owner-reported live evidence, not an independent credentialed test; verify quota and selected model privately.
- [ ] Actual device microphone and voice on a supported desktop/mobile browser: try a preferred voice, ask two questions, start a call, allow microphone setup, check “Hands-free listening” plus input meter while Alpha answers, speak while using headphones without clicking Interrupt, verify “cut the call” with a trailing sentence, pause/mute/end, explicit share vs private voice, type and send without hanging up. Compare results with manual interruption, especially leading-word loss and false echo triggers. Confirm denied permission or missing browser echo cancellation safely falls back; test local wake support if installed.
- [ ] Confirm mobile layout, accessible modal controls, Cancel/Escape and actual keyboard focus, and no wake listener while hidden. The scripted VAD check uses simulated microphone energy and cannot establish acoustic quality.
- [ ] Review production Firebase/Worker settings, authenticated live owner/non-owner behavior, D1 quota, data handling and rollback only if deploying later.

Do not mark Phase 2 fully accepted until owner validates actual behavior. Existing Phase 1 release remains stable on main.

### Default model and speaking voice
Automatic model selection recommends configured Groq first; if absent, it selects the next configured provider in the fixed priority order, still requiring first-use consent. The first open-ended request asks for consent before sending conversation context; a manual selection also asks for consent. Provider preference is saved locally per account, but consent is session-only and is reset when provider configuration is refreshed. Select None (local only) or an explicit alternative in Settings; choose Automatic to restore the default. API keys still belong in private `.env.local` or hosted Worker secrets; no key input or storage in the browser.

Automatic speaking voice prefers known English female voices (including Microsoft Hazel, Susan, Zira, and exact available natural English voices Sonia, Jenny and Aria), or explicitly female-labelled browser voices. A saved explicit URI still wins; choose Automatic and Preview voice to reset. Unknown voice names are not gender-guessed. Physical voice availability varies by browser/OS. Microsoft's documented voice lists: https://support.microsoft.com/en-gb/accessibility/windows/narrator/appendix-a-supported-languages-and-voices and https://support.microsoft.com/en-us/education/learning-accelerators/download-languages-and-voices-for-immersive-reader-read-mode-and-read-aloud .


### Wake detection setup
The wake control now has a persistent status showing installed pack checks, browser incompatibility, missing or downloading packs, permission failure, microphone failure, listening, and browser-initiated end. If a pack is downloadable, select **Install local language pack**, read the download caveat, and confirm. Browser-dependent download size is unknown; Wi-Fi is recommended. Once ready, separately choose **Enable wake phrase**. No microphone is enabled during installation; no automatic restart occurs after leaving the tab. The chosen language follows the wake-triggered local call. Availability now asks for short-command quality where supported, rather than requiring a full dictation pack. A command-quality pack may be less reliable for longer local call turns. If your browser cannot support local speech, keep using **Start voice call**. See [MDN availability](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/available_static) and [installation](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/install_static). Actual pack availability, download, and permission behavior must be checked on your own browser.

### Compact chat controls
The chat heading uses labelled, focusable icon buttons for voice call, wake, Activities and settings. Hover or use keyboard focus to identify controls; accessibility names remain explicit. The active call card has compact mute/resume, hang-up, manual interruption, hands-free and share controls with the same labels and behavior. Activities presents the real foreground session state, today's saved task counts and recent workspace records; it does not imply an external/background agent. Opening and closing Activities during a call preserves the call and text composer. Reply mode and destructive conversation-history controls live inside Settings. Wake diagnostic status and download confirmation remain visible and unchanged in behavior.

## Owner review: Markdown, incomplete output, provider routing

- Written responses and active streams render GitHub-flavored Markdown (tables, headings, lists, code fences, blockquotes and inline emphasis) using pinned react-markdown and remark-gfm. Raw HTML and embedded images are not rendered; only HTTPS links without credentials are supported, opened separately. Tables and code scroll horizontally within the conversation.
- The previous 700-token limit and treating `finish_reason: length` as success caused silent truncation. A greater bounded 4096-token completion limit and GPT-OSS low reasoning reduce premature cut-offs. [Groq completion and reasoning parameters](https://console.groq.com/docs/reasoning). Length, filtered, interrupted and malformed streams are failures, not completed chat turns. When text was received and the reply was not deliberately cancelled, the incomplete public response stays visible with Retry reply, but is not saved. Retry explicitly or ask for smaller sections; private spoken text remains private. No model can guarantee a complete arbitrarily long answer.
- Automatic mode optionally permits an ordered, session-only fallback chain: Groq → Gemini → Cloudflare Workers AI → OpenRouter free. Enable in settings only when alternatives are configured, and read the separate consent dialog, which names every destination. After an upstream 429 or 5xx, or upstream connection failure before any output, the next configured and consented provider receives the same bounded context once. The selected preference remains Automatic for the next request, and Alpha identifies the provider used in the status. No fallback for manual selections, absent consent, partial output, abort, invalid credentials or local daily budget. At most four attempts per question, all sharing the 30-request daily budget. Provider account/model billing settings govern actual cost; use free-eligible models and avoid enabling billing if strict free use is required. No automatic account upgrade or model switch beyond these configured choices.
- Wake setup now checks local command quality (UK and US), not dictation quality. [Chrome 150 speech recognition quality](https://developer.chrome.com/release-notes/150) describes command quality as a lower hardware requirement. Older browser builds or devices may report no pack even after updating; microphone permission and browser capability are separate prerequisites. Never use remote wake microphone standby or auto-download. If unsupported, Start voice call remains available. After a local wake, the recognition call stays local and may have lower accuracy with a command-only pack.
- Local acceptance: ask "How can I build my own ML model?" and inspect semantic tables/code/headings. If a provider limits its answer, check that it is visibly incomplete and Retry does not duplicate history. With free-eligible alternatives configured, opt into provider fallback for this session; do not deliberately burn your provider quota to test fallback. Check wake on the actual device; real microphone, local language pack and live upstream switching cannot be established by mocks.

Verification: 80 automated tests, Worker/frontend TypeScript, production build and compiled JSDOM interface simulation all passed on the review update. No actual provider credentials or microphone/audio devices were accessed. No merge or deployment.

**Capability help:** Ask “What can you do?” for five Markdown sections grouping current capabilities, an honest selected-model label, examples, and a clear future-feature boundary. It is answered locally without spending provider quota and talks naturally in a separate concise spoken variant instead of reading the Markdown template. General spoken Markdown strips common formatting delimiters. “How are you?” is a warm local greeting, not a generic model disclaimer.

## Optional free-only fallback setup (Cloudflare and OpenRouter)

Keep all keys private in the root `.env.local`; the new providers are optional and require no frontend key fields. Stop the dev server before editing, then restart. Do not enable paid billing, purchase credits or upgrade your plan for this workflow.

### Cloudflare Workers AI
1. Sign in to [Cloudflare dashboard](https://dash.cloudflare.com/) and confirm the account is on **Workers Free**, not Workers Paid. In Workers AI, copy the account ID and use the [official REST API guide](https://developers.cloudflare.com/workers-ai/get-started/rest-api/) to create an API token scoped to your selected account with required Workers AI Read/Edit permissions. Keep it private.
2. Add these lines to the existing `.env.local`:

```dotenv
CLOUDFLARE_ACCOUNT_ID=your_account_id
CLOUDFLARE_API_TOKEN=your_private_workers_ai_token
CLOUDFLARE_MODEL=@cf/openai/gpt-oss-20b
CLOUDFLARE_FREE_PLAN_CONFIRMED=true
```

Set the confirmation to true **only** if you personally confirmed Workers Free and no paid inference billing. The gateway refuses Cloudflare if it is absent/false, ID invalid, or the model isn't the allowlisted [GPT-OSS-20B](https://developers.cloudflare.com/workers-ai/models/gpt-oss-20b/). Its official [pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) includes 10,000 neurons/day on Workers Free; operations beyond free allowance fail. On Workers Paid, usage over the allowance can cost money. Alpha cannot query account plan or other products' usage with the inference token, so the attestation is not financial verification. Set false or remove token if your plan changes. It uses the official fixed [OpenAI-compatible REST endpoint](https://developers.cloudflare.com/workers-ai/configuration/open-ai-compatibility/) without AI Gateway, prepaid credits, or alternate paid models.

### OpenRouter
1. Sign in at [OpenRouter API Keys](https://openrouter.ai/settings/keys). Create a key; do not add credits or paid billing. Review [free models](https://openrouter.ai/collections/free-models) and provider privacy terms. Set a zero credit limit if the account offers this control; do not assume free routes guarantee zero data retention.
2. Add:

```dotenv
OPENROUTER_API_KEY=your_private_openrouter_key
OPENROUTER_MODEL=openrouter/free
```

The free router or explicit `:free` model is the only accepted configuration; paid/auto model IDs are refused. The gateway sets the documented [provider max-price routing](https://openrouter.ai/docs/guides/routing/provider-selection#max-price) prompt, completion, per-request and image prices to numeric zero and requires request parameters. Only text completion is supported; no web search, tool calls or paid plugins. A free route may be unavailable or rate-limited; do not bypass that by adding credits. The router may choose a different free upstream model, governed by OpenRouter and upstream privacy terms.

### Use or disable fallback
- Restart `npm run dev`. Under **AI model settings**, check which configured providers appear. Automatic chooses Groq first if configured, then remaining configured alternatives in order. The initial provider sends data only after explicit consent. For the session opt in to **Use approved fallback providers (this session)** to allow the named alternatives. Read the full data sharing notice.
- Each question tries at most one request per configured and consented provider, only after a retryable rejection before text. The first provider that succeeds supplies the entire answer; there is never a second answer or paid model switch. Cancel, bad credentials, partial output and local daily budget stop the chain. Provider labels and fallback status identify the actual service, not the OpenRouter upstream model.
- Uncheck fallback to revoke consent for alternatives, or select a specific provider to disable automatic switching. Provider refresh resets consent. The shared cap is 30 attempts per day (local process memory, hosted Worker D1), not an entitlement to provider quota. Avoid deliberately exhausting providers to test.
- For future hosted Worker deployment, use protected secrets (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `OPENROUTER_API_KEY`, existing Groq/Gemini keys); model IDs and plan flag are operator-side Worker variables. Never put keys in `wrangler.example.json` or `VITE_*`. No hosting/deploy performed in this review.


Verification of expanded provider routing: 80/80 tests, Worker/frontend type checks, Vite production build, and compiled JSDOM UI smoke all passed. UI simulation verifies a single approved four-provider chain, one answer and provider status. Gateway tests mocked official endpoint and payload format, free-plan/slug guards, quota and all stop rules. Actual free-plan account, network inference and upstream billing are not verified. No token, external billable request, merge or deploy.
