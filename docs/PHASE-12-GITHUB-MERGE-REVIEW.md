# Phase 12: GitHub merge review in chat

## What works

Alpha can now perform a public, read-only branch review instead of guessing from
a repository name or presenting an AI-generated answer as verified history.

1. In chat, enter an exact public repository link, or **Review merge candidates
   for owner/repository**.
2. Approve the new read-only lookup to GitHub. Alpha does not use a GitHub token
   or send private notes, local files or chat history.
3. It obtains the default branch and pinned commit; reads up to five
   non-default branches and up to twenty open PRs; compares the pinned commit
   SHAs; and displays ahead/behind, containment status, draft/open PR references
   and actual comparison links.
4. Ask **What can we merge?** to repeat the review of the verified repository.
   For an exact branch, ask **Compare branch feature/example**. Use **Review merge
   candidates for owner/repository @ feature/example** to supply both explicitly.
5. Review any unmerged work individually. A contained branch may be a cleanup
   candidate, but ancestry alone is not evidence of owner acceptance, CI
   success, a safe deployment, or equivalent content after a squash merge.

No branch is merged, closed, deleted, modified or published by this feature.
Private repositories are not supported. If a lookup fails, the relevant
comparison or PR list is marked unverified. Pagination, public GitHub API
rate limits and the existing 12-second/20-lookup session bounds apply; do not
treat this as a complete inventory of large repositories. The app does not
verify deployment bindings, automation references, approvals or branch protection.

The existing private-mode, owner/guest access, model quota and provider routes
are unchanged. The new tool runs directly in the browser with the existing
session consent UI, using only fixed GitHub HTTPS endpoints and pinned SHA URLs.
The public result is rendered through the existing escaped Markdown formatter.
It is not sent to an AI provider.

## Verification

- Four new regression cases exercise the registry consent gate, pinned ancestry,
  PR references, natural follow-up, exact selection, private-repository refusal
  and malformed/unavailable comparison evidence.
- `npm run check` passes the 198-test suite, Worker typecheck and production build.
- Vercel-mode production build passes (VITE_VERCEL_PROXY=true npm run build).
- The optional production-UI Chromium smoke is in
  `tests/github-merge-review-ui.smoke.mjs`; use a local Playwright installation
  and Chromium binary. A local headless Chromium fallback ran the production app smoke successfully.
  It verified mobile and desktop layout bounds, consent denial and approval,
  exact branch comparison, contextual follow-up, Settings permission revocation,
  private mode, and unsigned access. Mock GitHub API prevents remote mutations.
  A separate owner/guest invitation Settings smoke verified actual gateway/SQLite
  redemption, free provider access, diagnostics isolation and revocation with
  synthetic auth; no inference calls.
- A real uncached public GitHub request from the cloud timed out; the automated
  tool checks use synthetic API replies. The owner's real browser and live
  network acceptance remain unverified.

For real-device acceptance, open the existing chat app after deploying a
reviewed build, try the commands above on a known public repo, compare the
results to GitHub, verify Cancel sends nothing and followup reuses only that
verified repo, and inspect the layout on mobile and desktop. No paid calls are
needed.

## References

- [GitHub REST commit comparison](https://docs.github.com/en/rest/commits/commits#compare-two-commits)
- [GitHub REST pull request listing](https://docs.github.com/en/rest/pulls/pulls#list-pull-requests)
- [GitHub REST branch listing](https://docs.github.com/en/rest/branches/branches#list-branches)
