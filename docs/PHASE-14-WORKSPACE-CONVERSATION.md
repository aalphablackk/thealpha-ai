# Phase 14: private workspace conversation and verified status updates

This follow-on uses the existing real workspace records, not a simulated model or new paid service.

## Chat examples

1. **What are we working on now?** then **What about WriteMuse?** then **What's next?**
   The immediate context stays in this browser session, and the assistant shows existing project notes, status and recorded next steps.
   A different request, private-mode change, reload, or account change clears the follow-up context.
2. **Show my applications** then **And interviews?** or **And offers?**.
   **Where have I applied?** filters the saved application tracker to Applied, Interview and Offer entries. The summary counts saved statuses, not actual submissions or independently verified employer responses.
3. **Mark project WriteMuse as in progress** (also Open or Done).
   A single, exact Project Laboratory title must match. Review the old/new status and confirm or cancel; duplicate titles require the workspace editor. The assistant reports success only after the actual local save or signed-in Firestore transaction completes. A concurrent revision or removed record requires reviewing again. The transaction updates only status, revision timestamp and completion date, preserving other fields. No external repository change occurs.

Private context results are session-only, not model prompts or persistent chat entries. Voice requests for project writes must be typed and confirmed. Firebase rules, account boundaries, model/provider configuration and invitation quotas are unchanged.

## Acceptance

Run `npm ci`, `npm run check`, and `VITE_VERCEL_PROXY=true npm run build`. A compiled Chromium smoke uses a simulated local model and demo workspace; it verifies contextual lookups, confirmation cancellation and success, reload persistence, no outside requests, and responsive bounds. See `tests/personal-conversation-ui.smoke.mjs`. Unit tests cover duplicate/stale/removed project records and application counts. No actual job application, paid call or external mutation was performed. Firebase production authenticated sync and all real device/voice tests remain separate acceptance gates.
