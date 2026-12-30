# Phase 13: personal conversation continuity

The purpose is to move from a generic Q&A interface toward a helpful personal
assistant while keeping the existing data boundaries intact.

## Try in the conversation

- **Call me Alpha** — explicitly saves a preferred name in private memory.
  The next typed greeting uses it locally. The rest of the conversation
  does not automatically share it with an AI provider.
- **Please remember my preferred language is Python** — explicitly saves your
  fact. Edit or remove it under Settings → Memory, or say
  **Forget my preferred language** and review the exact deletion.
- **What are we working on now?** — opens a concise list of recorded active
  projects and tasks. These are saved workspace records, not proof that a
  background job is running.
- **What's the update on my project WriteMuse?** — searches Project Laboratory
  by text contained in a title or group. Use the existing public GitHub
  tools for a fresh external repository check.
- **What did we discuss about publishing?** — searches the currently available
  saved chat (at most 30 recent turns), shows up to three dated excerpts, and
  says when it cannot find a match. “What did we talk about last time?” shows
  the latest saved turn. It does not infer what was decided or look up new facts.
- **private: Explain my plan** followed by **private: Continue with that** —
  with a loaded on-device model, the second request includes at most four
  preceding completed private local turns, plus relevant explicitly saved
  facts. Call dialogue and typed private dialogue are isolated.

Personal lookups are session-only, require no provider or external network,
and do not add retrieved facts to provider history. Existing Firebase memory
and workspace sync behavior is unchanged. The local model must be explicitly
loaded; use text for confidential information because browser speech
recognition/playback may use online services. If a private spoken lookup
returns a result, the app can display it on explicit request rather than
reading sensitive data aloud. Changing memory, unloading the model or
changing private-mode settings clears the private model context; ending a
call clears its context. Clear history removes the dialogue buffers as well.

## Scope and rollout

This is a separate review branch. Run npm ci, npm run check, and npm run dev
to test. Optional compiled Chromium smoke:

    CHROMIUM_PATH=/path/to/chromium ALPHA_PLAYWRIGHT_MODULE=/path/to/playwright node tests/personal-conversation-ui.smoke.mjs

The browser smoke uses a simulated on-device model, not a live model.
No new cloud provider keys, paid inference, Firebase schema migration or
Worker database changes are needed. Cloud prompt changes take effect only
when the appropriate Vercel/Worker backend is released. Live authenticated
provider behavior, browser voice and human acceptance remain separate.
