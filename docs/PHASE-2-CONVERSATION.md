# Phase 2 — model connections and in-app calls

Status: implementation **for review**, not a complete production release. Branch `feature/phase-2-conversation`, based on today's accepted Phase 1 release on main: [1648d2c](https://github.com/aalphablackk/thealpha-ai/commit/1648d2cf63daaeaf8214d4d1cbea6a028e196ff2). No deployment, account configuration, real API calls, or paid usage.

## Test the local app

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

   Leave unused variables blank and `VITE_MODEL_WORKER_URL` blank for local testing. Do not add a billing method if you need strict zero-cost usage. Model and quota availability vary by region/account; the app artificially caps requests but cannot guarantee a provider's charges. Do not paste keys in a chat, browser settings form, screenshot, source control, or `VITE_*` environment variable.

2. Restart the dev server (`npm run dev`), open the app on localhost again, and click **AI model settings** (sliders). Select the configured provider and review the data-sharing prompt. Try “Explain Django to a beginner”, then “Give me an example”. Generative replies visibly stream; Stop reply cancels the current stream without persisting partial text. Provider changes require explicit selection, no automatic fallback.

3. Call mode: start a call, speak, and pause approximately 1.4 seconds. After the full response is generated, browser synthesis speaks it in bounded chunks and opens the next microphone turn. **Interrupt and speak** cancels playback or a cloud reply, opens the next turn and retains completed conversation history; an interrupted question remains in working context until the next completed response. Mute disables automatic listening; Resume resumes it. End call, navigation out of Chat, hidden page, sign-out, recognition error, or unavailable speech stops the microphone. Incomplete recognition is not auto-sent. Manual typing still works.

   This is **half-duplex turn-taking**, not concurrent acoustic full-duplex audio. Natural automatic barge-in while Alpha is speaking is intentionally **not enabled**; microphone and synthesized output aren't used simultaneously (reduces self-echo). Use the explicit interrupt button. A future reviewed WebRTC/audio/VAD adapter must demonstrate natural overlap handling, echo cancellation, real latency and bounded cost on actual hardware. Browser recognition/synthesis may be processed by the browser's online speech service; not by Alpha's model gateway. No raw audio recording/upload by Alpha.

4. Optional **Enable wake phrase**: the browser must expose local SpeechRecognition with an already installed English (UK) language pack and allow `processLocally = true`. The app checks local availability, never downloads a pack or falls back to remote wake detection. Say **“Hi, TheAlpha”** or **“Hey Alpha”** as a standalone phrase; it ends the wake listener and starts an on-device recognition call. The wake listener ignores other words and never sends any pre-trigger transcript or audio to the model. This feature is experimental; support varies, and no microphone starts by default. The user must explicitly re-enable after leaving the page or waking; no background listening. [Browser API documentation](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/processLocally).

## When ready to deploy (not done here)

Keep the Firebase Spark UI and Firestore rules; reuse separate Cloudflare Worker + D1 already described in [Career setup](CAREER.md). No Firebase Functions are required. Do not deploy without separate owner approval.

- Copy `worker/wrangler.example.json` to the ignored `worker/wrangler.json`. Configure the Firebase project, exact Hosting origin, D1 database and **MODEL_OWNER_UID** (the real Firebase Authentication UID obtained privately from your own account). Empty UID denies all model calls; a signed-in different user is forbidden.
- Apply `worker/schema.sql` migration to the existing D1 database before enabling the model service. It adds an idempotent `model_quota` table; existing career tables are preserved.
- Configure only chosen model IDs in Worker variables. Set API keys using the Worker secret mechanism (e.g. `npx wrangler secret put GROQ_API_KEY --config worker/wrangler.json`, then enter key only into the terminal prompt). Follow official [Worker secret guidance](https://developers.cloudflare.com/workers/configuration/secrets/). Never commit the real config or echo its secrets.
- Set the public HTTPS Worker origin, not any token, as `VITE_MODEL_WORKER_URL` in your private build configuration; the frontend obtains the current Firebase ID token and calls that origin. Only the configured owner account and exact allowed Origin may use the gateway. Local demo at deployed static site cannot use remote owner keys.
- Manually verify account access, CORS, one successful live provider response and provider limits on a test deployment first. The production worker uses a shared owner-wide atomic 30 requests/day UTC budget, not a guarantee of zero provider billing. Local dev has a process-memory 30/day budget that resets on restart. Failed upstream/cancelled attempts consume the request slot; model output cap is 700 tokens and request timeout 45 seconds. No automatic retries or paid fallback.

## Architecture and security

- `worker/modelGateway.ts`: fixed allowlisted HTTPS destinations, server-controlled model identifiers/API keys, bounded JSON body and complete alternating user/assistant pairs, known-token-prefix guard, fixed system prompt, no tool/arbitrary URL execution, sanitized HTTP error, no redirect, output streaming.
- `worker/index.ts` + schema: existing Firebase ID-token verification and exact origin check, owner UID gate, atomic D1 cap. Local Vite plugin is loopback only; hostile Host/Origin and missing-Origin POST are blocked. Vite denies env/secret files. No provider credential returned in metadata, browser bundle, local chat history, or URL.
- `src/modelHistory.ts`, `src/modelClient.ts`, `src/modelStream.ts`: recent conversation (at most 6 previous pairs, 18,000 characters, UTF-8 request limit), no automatic provider choice, incremental SSE decoder, stop signal and incomplete-response guard. Recognizable key prefixes are filtered, but **do not rely on a pattern filter** for arbitrary sensitive content. User controls cloud-provider opt-in.
- `src/callLifecycle.ts`, `src/voiceTurn.ts`, `src/speechChunks.ts`, `src/wakeWord.ts`, `Assistant.tsx`: voice lifecycle stops on unknown/error, no duplicate prompts, no active microphone after End, local-only experimental wake support.

## Evidence and acceptance checklist

- 48 tests: 32 baseline + 16 Phase 2 regression tests. Included provider request validation/no fallback, auth/owner/quota checks, simulated upstream SSE, abort/incomplete response, known key rejection, automatic call lifecycle, wake opt-in/cancel/local support, speech chunks. Both TypeScript checks and Vite production build pass.
- Actual loopback dev gateway exercised using **fake** provider values: list shows configured IDs/model names but no key, hostile origin/invalid host/missing POST origin → 403, invalid provider → 400. No upstream provider request. Served client model adapter contained no fake key.
- Simulated compiled application UI: demo entry, explicit provider selection and mock response, visible partial stream and cancel preserving draft, two automatic call turns, mute/resume, interrupt playback, opt-in local wake, end call and no microphone restart. See optional `tests/phase2-ui.smoke.mjs`; JSDOM and fake speech/network interfaces are not a live browser/microphone.

To repeat the DOM smoke on Linux/macOS with a temporary dependency (not the production app):

```sh
npm install --prefix /tmp/alpha-ui-harness jsdom@27.2.0 --no-package-lock
NODE_ENV=development npx vite build --outDir /tmp/alpha-ui-smoke
ALPHA_JSDOM_MODULE=/tmp/alpha-ui-harness/node_modules/jsdom/lib/api.js ALPHA_UI_BUILD_DIR=/tmp/alpha-ui-smoke node tests/phase2-ui.smoke.mjs
```

Remaining before Phase 2 full acceptance:

- [ ] A real Groq/Gemini free-eligible model response with the owner's private key (never share the key with the assistant).
- [ ] Actual device microphone and voice on a supported desktop/mobile browser; confirm pause timing, blocked permission, mute/end, interrupted audio, two follow-ups, local wake availability and no wake listener while hidden.
- [ ] Confirm mobile layout and accessible control visibility. Physical overlap/echo-cancel automatic voice barge-in remains a separate engineering milestone.
- [ ] Review production Firebase/Worker settings, authenticated live owner/non-owner behavior, D1 quota, data handling and rollback only if deploying later.

Do not mark Phase 2 fully accepted until owner validates actual behavior. Existing Phase 1 release remains stable on main.
