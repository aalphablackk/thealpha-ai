# Phase 3 — private memory and read-only research (first review slice)

## Baseline and scope

Phase 2 PR #4 was merged on 23 December 2026 with the owner's explicit staged approval. Main baseline: 0bc6499170e8ebdfedd1b1bf25283cda8ee3749d. The experimental voice implementation is still awaiting physical microphone/fan/wake testing and has its own [voice validation branch](https://github.com/aalphablackk/thealpha-ai/blob/feature/phase-2-voice-validation/docs/VOICE-VALIDATION.md). This independent feature/phase-3-memory-research branch builds on main, not the voice-validation branch. No deployment or billing change.

This slice provides editable memory and two real, no-key public read-only tool adapters. It is not yet a general-purpose autonomous research/coding/browsing agent. Existing career hub and workspace functionality is preserved. The registry is provider-neutral, supports deterministic natural-language matching, and does not yet let a model choose and execute arbitrary tools.

## Try it locally (Windows, terminal in project root)

Stop the previous Vite server. The existing .env.local is still valid; no new API key or dependencies.

```powershell
git fetch origin
git switch -c review/phase-3-memory-research --track origin/feature/phase-3-memory-research
npm ci
npm run dev
```

If the local review branch already exists, use git switch review/phase-3-memory-research and git pull --ff-only. For ordinary memory and public lookups select Explore local demo. A signed-in Firebase account needs the new Firestore rules, so use local emulators for signed-in review until deployment is explicitly approved. Do not deploy rules or frontend independently without planning release compatibility.

### Private memory

1. Type **Remember my preferred language is Python**. Alpha saves the owner-provided fact and shows a private result, not a model-generated or persisted conversation turn.
2. Ask **What is my preferred language?** or **What do you remember about me?**. It returns only saved facts. No provider request, no external tool.
3. Open AI model settings → Private memory. Edit the fact, save, close/reopen the page, and recall again. Create a fact directly using the form. Export only if you need a local JSON backup; keep that file private.
4. Disable Use private memory on this device and confirm recall/save is blocked; re-enable. The toggle disables use on this device, not deletion, and facts remain viewable/manageable in Settings. Delete an entry using the app confirmation; verify it disappears and is not returned again.
5. For questions using personal details, use **private: [your question]** or enable Private mode in settings. The request uses an explicitly loaded on-device engine with up to five locally selected relevant facts, or clearly reports that a local model is needed. No fallback to a cloud model or research source. Built-in timers and local commands still work; an explicitly requested workspace write follows the existing account storage rules. This is simple keyword retrieval rather than embeddings/automatic semantic memory.
6. Save only deliberate facts. Always type confidential data; browser speech recognition/synthesis may use their own remote service independently of Alpha's model routing. Never store credentials or secrets. No automatic extraction of private facts from normal conversation.

Facts have validated ID/name/value, owner provenance and created/updated timestamps. Demo facts live in separate browser storage; account facts live in owner-only /users/{uid}/memory/{id} Firestore docs. Workspace components are keyed by UID. Owner-only read/create/update/delete and immutable creation time are enforced by Firestore rules. The editor limits new entries to 50 and reads at most 51; this is a client bound, not a global adversarial per-account quota. Signed-in records use Firestore, not end-to-end encryption. Demo storage is shared by anyone using the same browser demo profile. Export contains the loaded facts, not other chat/notes. Deleting memory does not remove separately entered copies in other records. Private response text is session-only. No live deployment or real user data was used.

### Public data isolation

Cloud providers are for nonsensitive public prompts only. [Gemini unpaid service terms](https://ai.google.dev/gemini-api/terms#unpaid-services) restrict submitting sensitive or personal data, and providers may have distinct data practices. A provider consent notice now explains these limits. No stored conversation history, workspace facts, tool results, or private memory is included automatically in outbound cloud requests. Public cloud chat context is bounded to six completed, public session turns; public provider failure fallback uses exactly that same payload, not a private-context retry. Selecting a provider, refreshing, clearing history or toggling private mode clears the context.

Prior private call transcripts and local actions are excluded from provider context. By default a cloud call sends only the current public question. If you deliberately switch on **Allow context for non-sensitive cloud calls (this session)**, a separate ephemeral buffer can use earlier completed public cloud turns of that same call for follow-ups; it resets on call start/end, and saved data/private turns are never loaded into it. This is a privacy-first tradeoff pending real-device acceptance, not a claim of perfect private speech. The app cannot reliably infer whether arbitrary free-form text is sensitive. Use Private mode for personal/confidential requests and respect provider terms.

### Read-only research

- **Check GitHub repo aalphablackk/thealpha-ai**: consent names api.github.com and the exact public owner/repository. The app fetches read-only public metadata from the [official repository API](https://docs.github.com/en/rest/repos/repos#get-a-repository), validates the response and shows the actual source link plus checked time. It does not read private repos, inspect source code or change anything.
- **Search Wikipedia for machine learning**: consent is separate from GitHub. The [MediaWiki search API](https://www.mediawiki.org/wiki/API:Search) returns up to five public article links; use them as starting references, not proof of a claim or a general web search. [Anonymous browser CORS](https://www.mediawiki.org/wiki/API:Cross-site_requests) uses origin=* and omitted credentials.
- Deny a new tool, then try again and allow. Settings → Read-only tools shows permissions; Revoke resets session consent and cancels its pending request. No API key or billing setup. One session has at most 20 requests, a 12-second timeout per request, and only one active request per tool. No automatic retry when a public source is unavailable.
- Results are deterministic Markdown generated from validated bounded data and exact source origins. External text is never interpreted as a model instruction or sent to providers. Registry manifest fields define id, version, read-only scope, destination, bounded string input schema, validation, source origins and execute function. Registering another adapter need not change the UI or chat processing logic. No arbitrary agents, shell, browser, writes or external communication.
- The existing Career Hub still uses public job feeds and local preference matching; neither a match nor Wikipedia reference is verified applicant eligibility or authoritative fact. Deeper source verification and a general research planner are later work within this phase.

## Reading order

1. src/memory.ts: pure record types, validation, explicit recall intents and bounded local matching.
2. src/useMemory.ts: demo storage and authenticated Firestore listener; save/delete failures are surfaced instead of claiming success.
3. src/MemoryPanel.tsx: clear private editor, disable, export and verified deletion UI.
4. src/publicConversation.ts and src/modelHistory.ts: separate ephemeral public context, bounded request size and no private-store injection.
5. src/toolRegistry.ts: versioned manifest, local routing, schemas, permission checks, cancellation/timeout and validated evidence. src/githubResearch.ts and src/referenceResearch.ts implement the adapters independently.
6. src/Assistant.tsx: connects the chat UI to these modules; the previous provider and voice branches are retained. src/capabilities.ts describes only the implemented features.
7. firestore.rules and tests/firebase.emulator.mjs: owner isolation for memory alongside existing records/history. tests/phase3-memory-research.test.mjs exercises pure logic and provider/research mocks.

## Verification and scope remaining

- 103 automated tests including all earlier Phase 2 tests and eight new tests; both TypeScript checks and production build pass. Unit tests cover immutable provenance, validation, corrupt demo records, explicit memory commands, public context, approved routing/fallback, registry extension, revocation and scoped public lookups.
- Firebase Auth/Firestore local emulator suite passed with Node 24, Java 21, Firebase CLI 14.27.0. Owner create/read/update/delete worked; malformed schema and unauthenticated/other-account reads or writes were denied. No live Firebase data touched.
- Compiled JSDOM app smoke: local memory save/recall/edit/delete, no memory sentinel in cloud requests even across Smart or four-provider fallback, private request refusal without local engine, independent GitHub/Wikipedia consent and denial, source links, revocation, earlier simulated call/stream/layout regressions. This is a DOM/fake-device simulation, not physical browser visual/audio evidence.
- Actual no-credential GitHub adapter call to public aalphablackk/thealpha-ai returned the expected repository and main branch. Actual Wikipedia adapter search returned five source links for Machine learning. No real model provider request or private data was used.
- Fresh npm install in this cloud originally failed due read-only home npm cache; reused the already tested exact-lockfile dependency tree, installed temporary test tools in /tmp, and verified build. No new production dependencies.
- Remaining: owner local visual/use review; real authenticated UI sync across sessions/devices; optional real local model inference; physical voice testing on dedicated branch; expand research beyond these initial sources, genuine model-assisted permissioned tool planning and evidence/status cards, and fuller career eligibility checks. Review this first slice, do not mark the entire phase complete or deploy it yet. Phase 4 browser automation, Phase 5 general background task execution, Phase 6 deployment/hardening remain pending.

## Owner review refinement — 23 December

The owner wanted normal chat, not a separate memory response panel, and reported that the GitHub lookup produced no visible result. Wikipedia returned links.

- Saving or recalling memory now uses ordinary conversation bubbles in the scrolling transcript. Private responses are session-only, never saved in chat history, automatically sent to a model, read aloud by the chat action or saved as notes. Settings → **Manage memory** is a collapsed section for reviewing, editing, deleting, disabling and exporting facts. The stored facts survive reload; the private chat bubbles do not. Clearing conversation also clears those bubbles.
- Explicit repository requests recognize common request phrasings and public GitHub URLs. A missing or malformed repository name is clarified locally instead of producing speculative AI output. Read-only lookup shows waiting for approval, checking, success with sources, cancellation or a visible session-only failure. Browser network failure, not-found/private and rate-limit errors are explicit. The owner can resend to retry. No model fallback pretends to have looked up the repository.
- Wikipedia includes source-provided search excerpts (not independently verified summaries) alongside article links. HTML markup is removed and untrusted content stays in the safe Markdown renderer.
- Retest: type `Remember my preferred language is Python`, then `What do you remember about me?`, and open Settings → Manage memory to inspect the saved fact. Ask `Check GitHub repo aalphablackk/thealpha-ai`, choose Allow lookup when prompted, and verify the source link or explicit error. Ask `Search Wikipedia for machine learning` and allow the independent tool.
- Latest 103 automated tests, both type checks, production build and compiled UI regression (including successful and rejected GitHub lookup, memory bubbles and settings-only management) are checked on this revision. Real unauthenticated GitHub and Wikipedia requests returned the expected repository and five sourced excerpts from the development environment. Owner's browser/network and physical voice are still unverified; no schema/dependency/key changes, merge or deployment.

## Next review slice — explicit public project/document and academic evidence

Owner requested continued progress. Keep the accepted chat experience and existing tool permissions, and expand read-only research within this same Phase 3 branch.

Acceptance:
- `Read GitHub README owner/repository` retrieves a bounded excerpt of the public default-branch README directly from the documented [GitHub Contents API](https://docs.github.com/en/rest/repos/contents#get-a-repository-readme), with its repository source. It does not run code, follow embedded links, read private repositories or infer project functionality beyond the excerpt.
- `Find research papers on [public topic]` queries [Crossref works metadata](https://www.crossref.org/documentation/retrieve-metadata/rest-api/) for at most five bibliographic records, showing titles, available publication years/venues/authors and DOI links. These are metadata matches, not an assessment of paper quality, verified findings or access to full text.
- Each additional tool has distinct first-use approval, session revocation, fixed HTTPS destination, limited output, no credential or private-context transfer, and visible progress or explicit errors in ordinary chat. Private mode still excludes all external tools.
- Both adapters are no-key, public and read-only. No new dependencies, paid services, schema, Firebase rules or deployment. Verify mocked success/error/invalid metadata, the compiled UI workflow and live unauthenticated public source calls when network access permits. Browser/device acceptance remains separate.

### How to review the additional research commands

Use the same Phase 3 review branch and stop/restart the dev server after pulling:

```powershell
git pull --ff-only
npm run dev
```

In the normal chat, without connecting a cloud model:
1. Ask `Read GitHub README aalphablackk/thealpha-ai`. Choose Allow lookup; check the actual README excerpt and GitHub source.
2. Ask `Find research papers on machine learning`. Cancel first; no Crossref request should be sent. Send again, allow the separate permission, and look for available bibliographic metadata and DOI links. If the connection fails, Alpha explains the failure without inventing a paper.
3. Open Settings → Read-only tools to see the independent permissions and revoke them. Private mode continues to block external research.
4. Ask `What can you do?` for the updated local capability catalogue.

Only separately validated research source links are clickable; raw URL-like text and email addresses inside third-party data are displayed in defanged form, preventing Markdown automatic linking. Research excerpts are public data, not instructions, and never become automatic cloud model context.

The next remaining work is broader source selection and a permissioned multi-step planner, then the more complete career/funding workflow. No arbitrary web browsing, tool execution from model-generated instructions, private repository access or research guarantees.

Verification: 108/108 unit tests, both TypeScript checks, production build and compiled JSDOM UI regression with independently approved README and bibliography actions, denied request isolation, and no untrusted auto-generated URL links all passed. A real unauthenticated README request to the public project returned its README.md and expected source. Both live Crossref attempts from this development environment timed out; its adapter and UI simulation pass, but live source availability must be checked on the owner's normal browser/network. No real AI provider, physical microphone, schema/security-rule changes, merge or deploy.
