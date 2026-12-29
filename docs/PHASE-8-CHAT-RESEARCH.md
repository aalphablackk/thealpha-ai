# Phase 8A — Conversation-first UI and public profile research

The owner tested the hosted app successfully using the free Workers AI binding,
then identified two gaps: chat controls were consuming the conversation area,
and asking "can you check my github?" resulted in a canned model refusal
instead of using a real source. This phase addresses those exact cases.

## What changed
- The chat viewport has one bounded message scroller and a stable, in-flow
  composer. The decorative orb stays in the workspace assistant instead of
  the chat-first view. Repeated quick actions only show when the conversation is
  empty. Small viewports constrain call controls; existing settings, actions,
  voice controls and jump-to-latest remain accessible.
- Public GitHub profile lookup is separate from repository metadata and README
  tools. Natural profile questions ask for the exact public link, then the link
  itself triggers a read-only GitHub API operation after consent. It lists a
  verified profile and up to six recently updated public owned repositories.
  No private repository access, account tokens, model-generated fake results,
  or arbitrary internet browsing. The original repo and README routes remain.
- The capability catalogue describes the new route. Other existing capabilities
  still include reminders/watches, career search using supported public boards,
  local memory, notes and tasks, text/voice, Crossref and Wikipedia research.

## Acceptance and limits
Automated tests cover the owner's exact request, profile links, independent
consent, public-only results, partial-source failure, responsive CSS structure
and preservation of existing routes. All 164 automated tests, production build and Worker typecheck passed.
Compiled React DOM simulation also passed, including the owner’s exact
two-message profile lookup, permission dialog and composer controls.
This is not a physical browser/device layout test. No new API keys or paid providers are required.

The app isn't a Dot clone yet. The next capability stages need secure,
user-authorized OAuth connectors (mail/calendar/GitHub private work),
broader source-backed search, file handling, long-running jobs with persisted
status and secure browser/code execution, and explicit approval boundaries.
Do not claim those are already functioning. User-controlled public/free
provider routing is retained; private memory never silently enters cloud prompts.

## Firebase frontend update (Windows CMD)
The existing Cloudflare backend is already live. In the existing checkout:

```bat
git fetch origin
git switch feature/phase-8-chat-research
git pull --ff-only origin feature/phase-8-chat-research
set "VITE_CAREER_WORKER_URL=https://thealpha-ai.aalphablackk.workers.dev"
set "VITE_MODEL_WORKER_URL=https://thealpha-ai.aalphablackk.workers.dev"
npm ci
npm run build
firebase deploy --only hosting --project thealpha--ai
```

Refresh the hosted site, sign in as the owner, type "can you check my github?"
and send your public profile URL. Approve the public lookup. Confirm the
profile and recent repositories are linked and that messages and composer
remain accessible. Test phone and desktop separately.
