# Learn by tracing The Alpha Ai

Start with `npm run dev` and select **Explore local demo**. Make experiments on a separate branch. Use invented examples whenever you capture screenshots or share test data.

## 1. React and TypeScript

Read [main.tsx](../src/main.tsx), then [Workspace.tsx](../src/Workspace.tsx). Trace the difference between a user, the signed-out screen and demo mode. Find where selecting an area changes the heading and records.

**Exercise** Add a count of unfinished tasks for the current day. Derive it from the existing list. Avoid a second stored counter that can drift. Mark a task complete and reopen it to check both directions.

## 2. Modelling a record

Read [model.ts](../src/model.ts) and [Editor.tsx](../src/Editor.tsx). Compare a Bug and a Job application. They share the same storage shape but permit different statuses. The editor modifies a draft until you press Save.

**Exercise** Add a test that rejects an end time equal to its start. Locate the code that already handles the condition. Then design an overlap warning that still allows intentionally overlapping blocks.

## 3. Authentication and permissions

Read [firebase.ts](../src/firebase.ts), [firestore.rules](../firestore.rules) and the [integration test](../tests/firebase.emulator.mjs). Run the [emulators](TESTING.md). Trace the UID through the document path and through the rules.

**Exercise** Explain why hiding a task in React would fail to enforce privacy. Use the test that signs in as another user to show what actually prevents access. Add a test rejecting a write with a document ID different from the path.

## 4. Automation and trusted actions

Create a task workflow titled **Weekly release**. Enter one step per line.

```text
Review outstanding bugs
Run the tests
Update the handoff
```

Save it and select **Run workflow**. Confirm the three tasks, then inspect the dashboard and the `workflow` function. Read the batch write in Workspace. Observe that running twice creates two sets.

**Exercise** Design a duplicate warning that still permits a deliberate second run. Decide which fields identify a duplicate and write a unit test before changing the UI.

## 5. Local commands and generative AI

Read [local.ts](../src/local.ts), [Assistant.tsx](../src/Assistant.tsx) and [ai.ts](../src/ai.ts). Compare **show tasks** with **Explain recursion**. The first reads structured data. The second needs an enabled model. A model answer stays text unless the user saves it.

**Exercise** Implement a command to list only high-priority tasks. Write tests for an empty list and a mix of open and complete tasks. Avoid loading a model for this command.

## 6. Review a real change

Run `npm run check`. Read the first failing assertion before changing a test. Verify in the browser, run the emulator suite if persistence changed and use `git diff --check` before committing. Add a worklog entry with the revision, observed result and any remaining unknowns. Explain your change in three sentences as if handing it to another developer.

## Career search lab

1. Trace “Find jobs” through [conversation.ts](../src/conversation.ts), [Workspace.tsx](../src/Workspace.tsx) and [useCareer.ts](../src/career/useCareer.ts). Which branch avoids loading the language model? Which part decides whether to speak?
2. In [career tests](../tests/career.test.mjs), change the example profile to match only one skill. Predict the order before running `node --test tests/career.test.mjs`. Compare your reasoning with [rank](../src/career/search.ts).
3. Find the stale-write guard in [the Worker](../worker/index.ts). Explain what would happen if a user edited the schedule during a slow search. Add a test for two workers trying to write the same scheduled report.
4. Restore your test fixtures. Confirm that the app can still store an application without a model, Worker or API key.


## 6. Phase 2: models and private voice calls

Read these files in this order. The goal is to understand the small functions and their ownership, not memorise the UI.

| File | What to trace |
| --- | --- |
| [callLifecycle.ts](../src/callLifecycle.ts) | Explicit call start, pause, scheduled next turn, resume and cancellation. Notice there is no auto-start at page load. |
| [voiceTurn.ts](../src/voiceTurn.ts) | Interim vs final recognition, timer reset during speech, submitted/cancelled/incomplete outcomes. A final recognised turn is emitted once. |
| [callConversation.ts](../src/callConversation.ts) | Intentional hang-up and share requests, and a bounded six-turn collection. A voiced turn is not automatically a saved chat record. |
| [Assistant.tsx](../src/Assistant.tsx) | Coordinates UI + small helpers: `ask` decides private voice versus persistent typed response, `updateTyped` pauses recognition while typing, `endCall` cancels listening and clears private context, `say` checks generation identity so cancelled playback cannot restart a microphone. |
| [voiceActivity.ts](../src/voiceActivity.ts) | Local RMS (root mean square) energy, adaptive quiet baseline, warmup and sustained-threshold detection, track release. An analyser is never connected to speaker output and does not transcribe or record. Echo cancellation must be confirmed; headset recommended. |
| [voicePreference.ts](../src/voicePreference.ts) + [speechChunks.ts](../src/speechChunks.ts) | Browser voice selection via URI, explicit label preference (not inferred gender), short utterance sequencing. Voice metadata can arrive asynchronously. |
| [modelHistory.ts](../src/modelHistory.ts) + [modelClient.ts](../src/modelClient.ts) + [modelStream.ts](../src/modelStream.ts) | Bounded context; authenticated fetch; handling partial UTF-8/SSE events and cancellation. The provider receives selected recent text, not audio. |
| [worker/modelGateway.ts](../worker/modelGateway.ts) + [worker/index.ts](../worker/index.ts) + [vite.config.mjs](../vite.config.mjs) | Server-only keys, fixed destinations, origin/owner validation and quota before upstream; development loopback vs production Firebase ID token. |
| [useConfirmation.tsx](../src/useConfirmation.tsx) | Reusable styled modal: one decision, safe cancel default, portal, keyboard escape, focus restore. No native JS popup. |

**Exercise 1:** read [call privacy/intent tests](../tests/phase2-review-voice.test.mjs). Add a new intentional hang-up example and a quoted/non-command example. Verify only the first ends the call. Next adjust `MAX_CALL_TURNS` in a scratch branch and run the test; explain why increasing it also affects provider context limits.

**Exercise 2:** feed the VAD fake quiet, brief spike and sustained energy. Change the hold duration, run the test, and consider the delay/false-trigger tradeoff. In a real call test with headphones, compare manual interruption to hands-free; note leading speech can be clipped because normal speech recognition starts after detection.

**Exercise 3:** choose and preview voices in AI model settings. Open the app with model variables blank, then privately configure a free-eligible provider as described in [Phase 2 setup](PHASE-2-CONVERSATION.md). Trace the text request from browser to local/remote gateway. Explain why the key is never a Vite variable. Cancel provider selection and verify the previous provider still selected.

**Local review:** after starting a call, ask a question, verify no chat card; say “send that in chat”, verify only the answer appears. Type a new message without hanging up, confirm the call resumes after the response, then say “cut the call.” Test Clear conversation Cancel and Escape before approving deletion. Do not merge until real behavior is acceptable.


**Live-review exercise:** Trace `createInterruptionSession.prepare` and `listen` in voiceActivity.ts. Explain why the test track is released after echo check, why an AudioContext is reused within one call, why capture is released before recognition, and why the readiness timeout must fall back to manual speech instead of holding the call indefinitely. Compare the ~0.006 minimum RMS and 80 ms hold against the previous conservative detector. Capture no real audio for tests. For layout, read the final chat-shell CSS blocks: viewport-bounded parent, flex children with min-height:0, one overflow-y:auto message pane, fixed-in-flow composer and call surface (not a blanket viewport scroll lock on workspaces).

### Follow the streamed reply through Markdown and provider fallback

Read `worker/modelGateway.ts` first: it validates the request, applies a bounded token limit, and distinguishes temporary upstream problems from local budget/auth/configuration failures. Then read `src/modelClient.ts` and `src/modelStream.ts`: the client reads SSE increments, distinguishes length from a successful completion, and handles cancellation. `src/providerPreference.ts` defines provider order; `src/providerFallback.ts` is the small asynchronous orchestrator that tries each configured and consented provider at most once, only for temporary errors before any output. `src/Assistant.tsx` coordinates the state, consent and retry panel; it intentionally never saves incomplete text as a successful turn. `src/MarkdownReply.tsx` maps untrusted Markdown to React elements, blocks raw HTML/images/unsafe links, and lets CSS scroll wide tables and code without scrolling the entire app. In `src/wakeWord.ts`, command quality is a smaller requirement than dictation, but actual device support still matters.

See `src/capabilities.ts` for the local, truthful feature catalogue; `src/local.ts` matches help/greeting intents before any cloud call; `Assistant.tsx` gives it the chosen model name and selects its spoken variant. `speechChunks.ts` strips common Markdown formatting before short TTS utterances.

Free-provider safety: `worker/modelGateway.ts` uses one server-side configuration validator for both listing and calling providers. It checks the Cloudflare account ID, exact allowed model and explicit Workers Free flag, and OpenRouter free slug. It applies zero-price routing for OpenRouter. Fallback never changes the selected model preferences or bypasses the shared quota. The mocked tests capture outgoing request shapes and verify no requests occur for invalid config.

For the Groq stream repair, read `src/modelStream.ts`: the decoder/frame scanner distinguishes an arbitrary network chunk from an individual SSE event; bounds apply to residual/event, not aggregate traffic. `src/continuation.ts` builds the bounded 3-message continuation context and deduplicates an exact echoed tail. `Assistant.tsx` keeps failed public output in RAM and saves one complete combined turn only after explicit Continue succeeds, requiring extra consent for different providers. `providerPreference.ts` locally prioritizes Gemini vs Groq without an extra LLM classification request; manual choice and Groq-first remain available.

Chat scrolling: `src/conversationScroll.ts` provides pure geometry helpers. The scroll handler in `Assistant.tsx` records whether the reader follows the newest message and remembers the position; layout and resize effects adjust only while pinned. The in-flow Latest button jumps instantly, returns focus to the log and hides at the bottom.

Noise-aware voice: read `src/voiceInput.ts` for the foreground constrained audio track, confirmed-settings label, local level meter and idempotent cleanup. `src/voiceTurn.ts` accepts a track only on the known supported path, stops on permission denial or finalization/no-speech timeouts, and never submits failed text. `src/voiceActivity.ts` measures the ambient floor before playback, applies a relative and absolute energy threshold, then releases the detector before opening speech recognition. It is not speaker identification or concurrent full-duplex audio. `Assistant.tsx` owns per-turn AbortController, permission delay, processed/default states and mute/end controls.

## Phase 3 first slice: memory, privacy, and tools

Read [Phase 3 walkthrough](PHASE-3-MEMORY-RESEARCH.md#reading-order). The memory model and hook are separate from the editor; only explicitly entered facts persist. A separate public context buffer prevents private records from leaking through provider fallback. Registry manifests own match/validate/execute; the chat coordinates consent and evidence, not special cases for every adapter. Register the public GitHub and Wikipedia tools without changing the conversation rendering logic.
