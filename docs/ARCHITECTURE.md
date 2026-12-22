# Architecture and decisions

## From sign-in to a saved record

1. `src/main.tsx` observes Firebase Authentication. A change of UID creates a fresh Workspace, so the previous account's state and assistant are unmounted. Demo mode uses its own browser store.
2. `src/firebase.ts` selects the local emulator in development mode when requested, then an explicit web configuration if present, otherwise Hosting's reserved endpoint. If configuration fails, account controls remain unavailable and the UI offers the demo.
3. `src/Workspace.tsx` subscribes to `users/{uid}/items` once for the signed-in user and releases the listener on unmount. Calendar navigation, filtering and charts use that collection in memory.
4. `src/Editor.tsx` edits a draft. `src/model.ts` validates its date, fields, times, links and status. The workspace sets a completion date for terminal statuses and clears it when reopening. Writes use Firestore batches. Concurrent edits to the same record are last-write-wins.
5. `firestore.rules` checks ownership from the authenticated UID and path for every operation. Writes additionally validate the field set, ID, basic types, sizes, priority and area. The browser enforces additional business rules. Users cannot use a different owner's path by changing a form value. There are no public read rules.

The demo store uses `alpha.demo.v1`. It starts with sample records until a change is saved. It is shared with anyone using that browser profile. Account records stay in Firestore. A local timer deadline uses `timer.{uid}`. On the chat-first branch, the most recent 30 turns are loaded from separate demo storage (alpha.demo.chat.v1) or owner-scoped Firestore users/{uid}/chatTurns documents. A turn is append-only (identifier, question, answer and createdAt), and account history is queried with orderBy and limit; unsynced replies remain in session and surface an explicit status. Clearing history requires confirmation, waits for outstanding writes on this device, removes persisted turns in bounded batches, and unloads the active model. Account changes remount Workspace. Another active device can append a new turn after clearing, as expected. History is not yet long-term semantic memory. Browser model downloads may remain cached.

## Item schema

| Group | Fields | Meaning |
| --- | --- | --- |
| Identity | id, area, kind | Client-generated UUID, zero-based area and record type. The six area indexes are persisted and must remain stable. |
| Content | title, notes, group, link | Short label, up to 24,000 characters of text, optional grouping and HTTPS reference. |
| Planning | date, start, finish, priority, status | Device-local date and optional 24-hour times. Time blocks need both times within a single day. |
| Progress | target, actual, plan, completed | Numeric values, improvement text and local date of completion. The chart counts completed dashboard items only, using completion date. |
| Ordering | updated | Device timestamp in milliseconds. This field is for display ordering, never authorisation. |

The app orders open agenda records first, then priority, time and recent edits. Weeks start on Monday. Updates do not keep historical versions. Reopening or deleting a completed record changes the chart.

## Assistant and automation

The assistant in `src/Assistant.tsx` tries explicit record commands and the deterministic parser in `src/local.ts` before optional generative inference. Dashboard commands refer to today. A section summary uses up to 20 records. A prompt prepared from a record is a draft capped at 3,200 characters. Review it before sending.

`src/ai.ts` supports the [browser Prompt API](https://developer.chrome.com/docs/ai/prompt-api) and a lazily loaded [WebLLM](https://webllm.mlc.ai/docs/user/basic_usage.html) model. The WebGPU choice uses Qwen2.5-1.5B-Instruct-q4f32_1-MLC. Enabling a model can download files from its distribution hosts. Text inference runs on the device. No generated answer is interpreted as an executable command. Browser speech may process audio remotely. A microphone result fills the composer for review.

Task workflows split up to 40 lines into separate tasks in one batch. Re-running intentionally creates another set. An AI workflow is an editable prompt. Scripts and integration notes are inert text. This keeps the app usable on Spark without a paid server or arbitrary code execution.

`src/github.ts` sends one unauthenticated GET to the public GitHub repository endpoint when Import project is selected. It omits credentials and returns a draft containing repository metadata. GitHub sees the requested public repository and network address. The [unauthenticated rate limit](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api) is normally 60 requests per hour per IP. A limit error leaves manual entry available.

## Job searches and input modes

`src/conversation.ts` recognises career requests and determines when to speak. The microphone starts an explicit, single browser recognition turn. src/voiceTurn.ts buffers interim/final speech and requests recognition stop after a short pause; only a finalized, non-cancelled transcript auto-submits once. Editing cancels recognition and resets the voice flag. src/timerAlert.ts primes Web Audio on user interaction and starts a continuous alternating tone at expiration independent of reply mode, with idempotent stop and unmount cleanup; the visible acknowledgement remains if sound is blocked. An active alarm must be dismissed before another timer starts. The reply mode is stored under `reply.{uid}`. The app always renders text. Ask and Discuss can prepare prompts for local inference. Board content is untrusted and never rendered as HTML or executed.

`src/career/search.ts` shares validation, time-zone conversion, feed normalisation and ranking between the frontend and Worker. `useCareer.ts` runs at workspace level so local checks work in all six areas. `CareerPanel.tsx` owns the questions, result links and tracker drafts. The save path reuses the existing Job application editor, item rules and owner path.

The optional `worker/index.ts` accepts one configured browser origin and verifies Firebase ID tokens with the Google public key set via jose, using the project's issuer and audience. Only the verified subject selects a row. GET /feed serves a half-hour public feed cache. GET, PUT and DELETE on /me retrieve, replace or cancel the schedule. PUT resets the reports. Cron selects the oldest three due records using the index on next_at. Conditional updates compare the profile revision and due time to avoid stale writes. [Operations and privacy](CAREER.md) cover data retention, consent and rollback.

## Design decisions

| Choice | Benefit | Trade-off |
| --- | --- | --- |
| React, TypeScript and Vite on classic Hosting | Deploy static files with no application server | Unattended career searches need a separate Worker |
| Email/password with per-user Firestore paths | Independent accounts and synchronised records | Email delivery and quotas depend on Firebase |
| One document per item | Efficient edits and atomic workflow creation | Initial subscription reads all records for that account |
| Local commands and opt-in models | No paid model APIs or embedded provider keys | Browser capabilities and model quality vary |
| Text and HTTPS references for career material | No storage billing dependency | No CV file uploads |
| On-demand GitHub public metadata | No personal token or repository write permission | No private repositories or continuous sync |

## Data handling

Keep exports, personal CVs, deployment logs, emulator verification URLs and credentials outside the public repository. The credential pattern check is only a convenience. Do not paste secrets. This release has no automatic backup restore, verified-email requirement for reads, or per-user quota enforcement. Review abuse controls and Firestore usage before wider public registration.
