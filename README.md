# The Alpha Ai

A chat-first personal assistant for learning, projects, applications and daily work. Start a conversation, then reveal the workspaces when you need them. Use email and password on Firebase, or try the browser demo without an account. Your own Firebase deployment runs independently of ChatGPT.

[Assistant roadmap](docs/CHAT-FIRST-ASSISTANT.md) · [Phase 1 review](docs/PHASE-1-CHAT-FIRST.md) · [Phase 2 setup and review](docs/PHASE-2-CONVERSATION.md) · [Phase 3 first review](docs/PHASE-3-MEMORY-RESEARCH.md) · [Personalised job search and voice](docs/CAREER.md) · [Deploy on Firebase Spark](docs/FIREBASE.md) · [Learn the code](docs/STUDY.md) · [Continue development](docs/HANDOFF.md) · [Test evidence](docs/TESTING.md)

## See it locally

Install Git and Node.js 24. Open a terminal in the parent folder where you want to keep the repository.

```sh
git clone https://github.com/aalphablackk/thealpha-ai.git
cd thealpha-ai
npm ci
npm run dev
```

Open the URL Vite prints. Choose **Explore local demo**. In the opening chat, send **add topic TypeScript generics**, then expand Workspaces and open Learning Hub. Choose **Plan task**, enter a time and save. Mark the task complete and check the Performance Tracker.

Local demo data stays in this browser and does not transfer automatically to an account. For real accounts follow [Firebase setup](docs/FIREBASE.md). For local test accounts use [the emulator instructions](docs/TESTING.md).

## Workspaces

| Section | What you can do |
| --- | --- |
| 01 Daily Dashboard | Schedule tasks and time blocks, prioritise, move across weeks, search all dates and run a focus timer. |
| 02 Learning Hub | Track topics, exercises and concepts, save assistant responses as notes and export notes as text. |
| 03 Project Laboratory | Store specifications, milestones and bugs. Import public GitHub repository details into a draft for review. |
| 04 Automation Centre | Run repeatable task lists, reuse AI prompts, document API integrations and store or copy scripts. |
| 05 Career Hub | Find jobs by role, skills and location. Schedule morning and evening searches. Save matches, track applications and keep CV text and portfolio links. |
| 06 Performance Tracker | Review weekly completions, record target and actual values, compare outcomes and write improvement plans. |

Select a record title or pencil to view the full contents or edit. Delete requires a second click. The account panel exports a JSON copy of all six sections. Store exports privately.

## Career conversations

Set your preferences in Career Hub. Ask **“Find jobs for me”**, then **“Why the first one?”**. Review the source on Jobicy or Arbeitnow and choose whether to save a draft application. Scheduled results appear in the app. A separate, optional [Worker on the free plan](docs/CAREER.md) lets opted-in accounts search with the tab closed.

## Assistant

- **Built-in commands** work without any model. Try `daily briefing`, `show tasks`, `complete task 1`, `add bug Fix navigation`, `add job application Graduate engineer`, `summarise this section`, `set a timer for 10 minutes` and `cancel timer`. Check the latest numbers with `show tasks` before completing a task. Commands use today's date even when the calendar displays another date.
- **Open-ended assistance** is optional. Click AI model settings. Connect a configured Groq, Gemini, Cloudflare Workers AI (Workers Free) or OpenRouter free provider using the local server or authenticated Worker; choose the provider explicitly. See [safe model setup](docs/PHASE-2-CONVERSATION.md). Browser AI and Qwen 2.5 1.5B remain available on compatible devices (downloads may exceed 1 GB). Text replies render Markdown. Automatic Smart mode prefers Gemini for detailed prompts and Groq for quick conversation; choose Groq-first or an explicit provider in settings. Incomplete replies can be explicitly continued without restarting; an explicitly approved, session-only ordered fallback chain is available for temporary upstream failures before any output. [Free provider key setup](docs/PHASE-2-CONVERSATION.md#optional-free-only-fallback-setup-cloudflare-and-openrouter).
- **Voice** uses your browser's microphone recognition and speech synthesis. Tap the microphone, speak, then pause to submit automatically. Tap Stop to cancel before submission or edit the transcript. Match input speaks voice replies and keeps typed replies in text. The animated Alpha core and call controls remain visible as the conversation grows; only the message pane scrolls, with the composer fixed in the chat area. Choose Always speak, Text only or Read aloud at any time. Availability varies by browser. **Start voice call** automatically opens the next microphone turn after each spoken reply, with mute, end, and interrupt-and-speak controls. Voice turns stay out of saved chat unless explicitly shared; typed messages during the call remain normal chat. Say “cut the call” to end or “send that in chat” to share the most recent answer. Start voice call automatically checks microphone permission and confirmed echo cancellation, enabling experimental hands-free interruption for that call when supported. The local level detector arms before playback, shows status/input threshold, and requires no per-turn click. Use headphones; a manual interrupt fallback remains. This is not verified full-duplex audio. Choose and preview a browser speaking voice in AI model settings; the automatic choice prefers explicitly female-labelled English voices. The experimental optional wake phrase requires an installed on-device English (UK or US) command speech pack. Some browser speech services otherwise use an internet connection.
- **History** displays the newest 30 saved turns. Local demo saves on this device; signed-in history uses owner-scoped Firestore documents. A failed sync leaves the reply visible with a status instead of repeating an action. Clear conversation requires confirmation. Use Save as note to keep a selected response separately. Keep the tab open for the timer; at expiry it rings until you acknowledge using Stop alarm or say “stop timer” (when browser audio is permitted). Closing the tab also stops the alarm.

## Chat-native durable schedules (optional signed-in Worker)

Try `Remind me in 30 minutes to review my project`, `Watch public GitHub repo octocat/Hello-World every 6 hours` or `Show automations`. The chat asks before any durable change and shows the confirmed result. Activities displays current Worker records. [Phase 7 review and local acceptance](docs/PHASE-7-CHAT-AUTOMATION.md). Demo mode remains local; reminder due status appears in the app, not as closed-tab notifications.

## Optional OpenAI (paid, opt-in only)

The separate [OpenAI review branch guide](docs/OPENAI-OPTIONAL-PROVIDER.md) describes the optional server-side Responses API provider. It defaults to disabled; automatic/free fallback never spends OpenAI credit. API billing is independent of ChatGPT Plus. A configurable local/owner-scoped monthly estimate protects against unintended requests but is not a guaranteed billing cap. Existing browser voice uses text replies. The separate [experimental native WebRTC voice review](docs/OPENAI-NATIVE-VOICE.md) is local-only, separately opted in, and disabled by default.

## Cost and boundaries

Designed for Firebase **Spark** with classic Hosting, email/password Authentication and the default Firestore database. The base app requires no paid AI calls, Firebase Functions or secret API keys. Optional model keys stay on the local server or the owner-only Worker; no live paid use is required. Background search uses a separate Cloudflare Worker and D1 on their free tiers. Public GitHub imports are read-only and rate-limited. Chat also supports public [branch and merge-candidate review](docs/PHASE-12-GITHUB-MERGE-REVIEW.md), with pinned commit evidence and open PR references; no merge or deletion is performed. Service quotas, device capabilities and connectivity still apply. The app has no automatic paid fallback.

Workflows run on demand. Script records are text. API records document endpoints and do not execute arbitrary requests. AI cannot submit applications, commit code or independently run background jobs; the optional Worker runs explicitly approved bounded schedules. There is no cloud file upload. See [data flows and design choices](docs/ARCHITECTURE.md).

## Engineering

```sh
npm run check
npm audit
```

The first command runs unit tests, TypeScript and the production build. For the separate Firebase integration suite read [Testing](docs/TESTING.md). Changes and next steps live in the [worklog](docs/WORKLOG.md), [handoff](docs/HANDOFF.md) and [changelog](CHANGELOG.md).
