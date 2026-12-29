# Phase 8B — settings and contextual GitHub review

## User experience

Settings have six labeled sections: AI & models, Voice & audio, Privacy,
Memory, Connected tools and Chat history. Only one panel is visible at a time.
Tabs support keyboard navigation; returning to chat restores focus. Existing
provider choices, privacy controls, consent, memory and clear-history safeguards
are preserved.

After a verified public GitHub profile lookup, a natural request such as
"check the luxury wig and tell me what you think" resolves the listed repository.
"Check that whole repo" uses the last verified repository or explicit user URL.
Ambiguity is clarified instead of guessing. Private mode and chat clearing reset
temporary context. Explicit public repository URLs still work.

## Review scope and safety

The public review checks repository metadata, a commit-pinned file tree, and up
to six selected documentation, configuration and source entrypoint files.
It reports observed structure, conventional tests and CI, setup documentation,
and limited configuration/code signals with links to the reviewed commit.
It does not execute code, read credentials, access private repositories, or
claim a comprehensive security audit. Missing files and API limits are reported
honestly. No new provider key, paid API, browser automation, or write access is
required. The existing read-only tool confirmation remains.

## Verification

- 167 automated tests; Worker typecheck and production build passed.
- Compiled DOM interaction checks passed, including contextual GitHub follow-ups.
- Desktop 1360×900 and mobile 390×844 / 390×580 local responsive browser checks.
- Actual unauthenticated public request to aalphablackk/luxury-wig returned a
  commit-pinned review of main (2cf6602e971e401c27be7c3ea805f8f3909f987d).
  Findings apply only to that commit.
- Owner's live Firebase check remains pending.

## Windows CMD deployment (after reviewing the branch)

```cmd
cd /d C:\thealpha-ai
git fetch origin && git switch feature/phase-8b-settings-repo-review && git pull --ff-only origin feature/phase-8b-settings-repo-review && set "VITE_CAREER_WORKER_URL=https://thealpha-ai.aalphablackk.workers.dev" && set "VITE_MODEL_WORKER_URL=https://thealpha-ai.aalphablackk.workers.dev" && npm ci && npm run build && firebase deploy --only hosting --project thealpha--ai
```

The existing backend remains unchanged. Check settings on phone and desktop,
then ask for a GitHub profile, a named repository from that profile, and a
whole-repo review without repeating the URL.

## Remaining work

Private repository authorization, secure file and connector integrations,
approved execution/editing and broader background workflows are distinct
capabilities, not unlocked just by changing the conversational model. They
require separate scoped implementations and acceptance tests.

## Follow-up: branch-aware review

After verifying a repository, say "Show branches" to list the first 12 public
branches and then "Review branch feature/checkout" (use the actual name).
"Check that whole repo" now retains the selected branch. An explicit
`Audit public repo owner/repository on branch feature/checkout` also works.
The branch list and review remain separate approved, read-only tools. The app
will not silently substitute the default branch for a missing branch, and a
commit is resolved again when the review runs. Additional safe public
entrypoints under public/js are inspected within the six-file bound.

Actual requests verified that luxury-wig has three public branches: main,
feature/firebase-integration, and preview/luxury-portrait-rail. The Firebase
branch review pinned a8a1876977c390c8d65fc6a9a477aa41e76e6bc3 and found 89 file
paths, 18 conventional test paths, and six selected files including
public/index.html, public/js/bag.js, and public/js/accounts.js. This explains
why the documentation-only default branch cannot represent the complete project.

Follow-up verification: 170 automated tests, Worker typecheck, production
build and compiled DOM smoke passed, including branch list, selection and
follow-up. No changes to deployment commands or backend.
