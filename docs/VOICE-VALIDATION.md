# Phase 2 voice validation

The owner approved promoting the reviewed Phase 2 conversation implementation without claiming acoustic acceptance on 23 December 2026. Main merged PR #4 at 0bc6499170e8ebdfedd1b1bf25283cda8ee3749d. This branch starts from the exact tested implementation f40e3487e9b0d3da3d47837b085bd7901cf2e546; subsequent additions here are voice-focused only.

## Local review (Windows)

Run from the project root:

```powershell
git fetch origin
git switch -c review/phase-2-voice-validation --track origin/feature/phase-2-voice-validation
npm ci
npm run dev
```

If the local review branch already exists, use git switch review/phase-2-voice-validation, then git pull --ff-only. Keep .env.local private and unchanged. Do not type or publish secrets. Use public, non-sensitive test prompts, not personal information, when a cloud model is active.

1. Start call; confirm the call controls and microphone indicator. Ask a short question, pause, hear the reply, and ask another without clicking.
2. Ask a longer spoken question; while Alpha speaks, let a steady fan run. It should not interrupt. Then say "Set a timer for seven seconds" without touching buttons. Playback should stop, next listening should recognize the command, and the timer should ring until stopped. Repeat fan off/on and with a headset. Record actual symptoms and input-track status; do not assume complete noise suppression.
3. Check context after interruption and typed messages, female voice preference/preview, mute, resume, and explicit chat sharing. Verify private spoken turns are not saved unless explicitly shared. See [noise and Windows microphone troubleshooting](PHASE-2-CONVERSATION.md#real-device-windows-verification).
4. Opt into wake detection only where a supported installed English language pack is available. Try "Hi, TheAlpha", disable, and verify the microphone closes. If unsupported, retain manual call; do not enable remote standby.
5. End the call; confirm microphone capture stops. Test error and permission denial, page hide, muted call and cancel.

## Follow-up engineering edge cases

- "Are you with me? I can't hear you", "Can you hang up only after you finish explaining?" and "Hang up? No, I can hear you now" must not cause an immediate hang-up. Only explicit immediate commands such as "End the call now" should end the call. The current broad hang-up matcher needs regression coverage and a narrow fix.
- Speech playback failure must release microphone capture but should show a recoverable pause, with explicit Resume/text rather than silently ending the conversation. Ensure manual ending, mute, hidden-tab and cancellation paths still release tracks.
- No claim of lossless full-duplex, perfect fan cancellation, or universal wake availability. Record both simulated and actual-device results distinctly, then open a review PR for any code changes. Do not merge until owner acceptance. Phase 3 is separate and does not depend on completion of these physical tests.
