# Experimental native OpenAI voice — local review

Separate stacked review after optional OpenAI text. Native speech-to-speech WebRTC, not browser recognition piped through a text model. Free/default browser calls are unchanged.

## Try locally

```sh
git remote set-branches --add origin feature/openai-realtime-voice
git fetch origin
git switch -c feature/openai-realtime-voice --track origin/feature/openai-realtime-voice
npm ci
npm run check
npm run dev
```

If the branch already exists locally, switch and pull --ff-only. In your existing private .env.local use [optional server-side OpenAI setup](OPENAI-OPTIONAL-PROVIDER.md) and add OPENAI_REALTIME_ENABLED=true. Native voice also requires OPENAI_PAID_ENABLED=true, a private API key and valid monthly budget. Restart Vite. Check model access/pricing before enabling; never use a VITE prefix for secrets.

1. Open Alpha chat; a separate headphones icon appears only for the opt-in local experiment. Automatic, normal browser call, and wake phrase do not turn on paid native voice.
2. Open the dialog, read the data and billing notice, then click **Start paid 2-minute native call** to request mic access and start. No API request or microphone merely on opening the dialog.
3. Ask a non-sensitive question; speak while Alpha's native Marin voice is replying. Semantic turn detection, automatic interruption, laptop far-field noise reduction, echo cancellation and gain control are requested. Test the fan/noisy room scenario with headphones.
4. Verify listening/thinking/speaking indicators, mute, End native call and hiding the page. Confirm mic release and no saved voice transcript. Native voice has no workspace tools, saved memories or automatic actions; use normal chat for those.

## Budget and security

Fixed gpt-realtime-2.1-mini model, official short-context Standard rates recorded Dec 24 2026: audio $10 input / $20 output per 1M tokens; text $0.60 input / $2.40 output. See [pricing](https://developers.openai.com/api/docs/pricing). Context reuse can increase usage independently of elapsed time. Account-specific pricing may differ.

- Loopback/host/origin validation, explicit paid consent, bounded audio-only SDP, and one active local call. Unified server-side call creation returns only SDP and opaque local ID, no OpenAI master or minted key.
- A **$1 conservative reservation** is deducted from shared estimated monthly budget before creation and never refunded on browser usage, short call, cancellation or failure. With $15 and no paid text usage, at most 15 reservations / up to 30 minutes. Actual bill may differ significantly.
- A mandatory authenticated server sideband observes response.done usage, counts observed tokens at higher audio rates, deduplicates responses and attempts termination at 12 responses or $0.50 observed usage. Browser cannot report refunds. Monitor failure terminates. Both browser and server target a 120-second limit including setup; server hangup independently retries up to three times.
- Private .alpha-realtime-active/ marker protects simultaneous calls. Explicit recovery can terminate known orphan IDs after old process exits; uncertainty blocks new calls. If call creation returned no ID, manually verify billing and active call status; do not clear marker or ledger to bypass uncertainty. Revoke a key and inspect billing if termination unconfirmed.
- **Not a guaranteed billing cap.** Browser connects media directly to OpenAI; server crash/suspension, hangup delays, unavailable network, usage received after generation, price changes, and other API clients can cause extra charges. Keep server running and check account billing/alerts. Never expose development gateway publicly.
- No hosted Worker or production native audio route is enabled. Future hosted use needs durable independent termination and authenticated owner access, not unrestricted credential minting.

## Code reading and review

- server/realtimeVoice.mjs: fixed session configuration, reservation, trusted sideband, watchdog, recovery.
- vite.config.mjs: loopback-only signaling, request limit and protected marker.
- src/realtimeVoice.ts: browser media, peer connection, turn state and cleanup.
- src/RealtimeVoice.tsx: paid dialog, mute, end and usage.
- tests/realtime-voice.test.mjs and tests/realtime-client.test.mjs: mocked model/consent/budget/monitor/watchdog/recovery, loopback authentication and browser lifecycle.
- node tests/realtime-voice-vite.smoke.mjs: actual local HTTP gateway with synthetic upstream and sideband.

Official [WebRTC unified interface](https://developers.openai.com/api/docs/guides/voice-webrtc), [call creation](https://developers.openai.com/api/reference/resources/realtime/subresources/calls/methods/create), [server controls](https://developers.openai.com/api/docs/guides/voice-server-controls), [hangup](https://developers.openai.com/api/reference/resources/realtime/subresources/calls/methods/hangup).

No live paid API or real microphone/audio testing. Model access, actual speech quality, latency and interruption remain owner acceptance tests. No deployment or merge.
