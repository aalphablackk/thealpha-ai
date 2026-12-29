# Optional OpenAI provider (review only)

Alpha remains free by default. This review branch adds a separately enabled text provider, not a ChatGPT subscription replacement or an exact clone of Dot. The workspace commands, free models, automatic routing, memory and permissioned research tools retain their existing behaviour.

## Try locally

From the existing checkout (commit or save your own changes before switching):

```sh
git remote set-branches --add origin feature/openai-optional-provider
git fetch origin
git switch -c feature/openai-optional-provider --track origin/feature/openai-optional-provider
npm ci
npm run check
```

If the branch already exists locally, use `git switch feature/openai-optional-provider` followed by `git pull --ff-only`.

1. Visit [OpenAI API platform](https://platform.openai.com/) and create an API project/key. API billing is separate from ChatGPT Plus. Check the current model access and pricing first.
2. In the project root, edit your existing private `.env.local` without removing your other model settings. Never commit, prefix with `VITE_`, or share the API key.

   ```dotenv
   OPENAI_PAID_ENABLED=true
   OPENAI_API_KEY=your_own_project_api_key
   OPENAI_MODEL=gpt-6-luna
   OPENAI_MONTHLY_BUDGET_USD=15
   ```

3. Restart with `npm run dev`, open the local URL and choose Explore local demo (or sign in if already configured).
4. AI model settings: select OpenAI (paid), read the consent prompt and approve only if you accept API billing and cloud data processing. Ask a short non-sensitive question; compare its responsiveness and usefulness with Groq/Gemini. Refresh the usage panel afterwards.
5. Explicitly choose OpenAI again after reloading. Select a free provider or Automatic whenever you want to stop paid model use. To disable entirely, change `OPENAI_PAID_ENABLED=false` and restart.

An OpenAI voice call uses the same existing browser speech recognition and synthesis and requires additional call approval before sending paid text turns. It is not native OpenAI Realtime audio nor equivalent to Dot's live calls. Browser support, noise suppression, interruption and synthetic voice quality still vary. Test your actual microphone separately. No live wake-word audio is sent to OpenAI by this feature.

## Cost control and data boundaries

- The selectable server-configured models are allowlisted below. Automatic and fallback routes never select OpenAI. Cloud requests require explicit model consent; switching or refreshing invalidates consent. The shared model rate limit still applies (30 requests/day); a declined budget reservation may consume one quota slot.
- Before each OpenAI call, Alpha reserves a conservative estimate using input byte count plus framing allowance and maximum output of 4,096 tokens, including reasoning. On recognized completion, usage reports settle the reservation against uncached Standard token rates. If streaming is interrupted, usage cannot be validated, or the provider fails, the reservation is retained. No automatic paid retries occur.
- The budget counts estimated reported spend plus retained and outstanding reservations for the UTC month. An exhausted budget blocks further requests before contacting OpenAI. The local ledger stays in the checkout (`.alpha-paid-budget.json`, ignored and blocked from serving); a Worker ledger is isolated to the owner account and reserves atomically in D1. A different checkout/device/Worker maintains its own ledger. Never delete the ledger to circumvent a budget. Local ledger corruption or locking fails closed.
- This is **not a guaranteed provider billing cap**. Rates can change, token estimation is imperfect, actual usage can exceed reservations, other API activity is invisible to Alpha and the API bill may differ. OpenAI project budgets/notifications may be soft limits. Use a separate key/project, check its dashboard, set billing alerts and stop or revoke the key when required. Do not rely on the app alone.
- `store:false` requests no Responses API application storage; it does not guarantee zero retention. Only bounded text goes to the fixed Responses endpoint; no raw credentials, arbitrary tools, images or audio are enabled. Existing cloud consent rules still apply. Secrets remain server side.

Standard short-context, uncached text rates recorded from official pricing on 24 Dec 2026 (USD per 1M tokens); recheck before enabling.

| Model | Input | Output |
|---|---:|---:|
| gpt-6-luna | $0.10 | $0.50 |
| gpt-6.1-terra | $1.00 | $5.00 |
| gpt-6.2-sol | $2.00 | $10.00 |
| gpt-6.3-astra | $8.00 | $40.00 |

For example, 900 requests with 2,000 billed input plus 500 billed output tokens each on Luna would be approximately $0.405 at these rates, excluding other usage, tools, taxes, reasoning beyond that output count and changes in prices. Larger models, longer context and native audio can cost substantially more.

## Hosted Worker (not deployed)

Use the existing authenticated owner-only Worker setup. Apply the additive D1 schema (see existing Worker migration instructions), set `OPENAI_API_KEY` as a Worker secret, and configure the paid flag, model and bounded budget server-side. Do not put keys in Firebase Hosting, the Vite bundle, Wrangler tracked config or a browser. Keep production disabled unless the review is accepted and a separate deployment is approved. Hosting alone does not provide a secure model gateway.

For a future native OpenAI Realtime voice experiment, add a separate opt-in and authenticated server-generated ephemeral session credentials. Budget audio tokens and session duration, handle speech detection/cancelled responses, prove no surprise background microphone/cloud transmission, and test on real hardware before promising an interruption or latency improvement. This review does not implement or charge for Realtime.

## Review evidence and reading order

1. `worker/modelGateway.ts` — provider configuration, bounded request and explicit opt-in.
2. `worker/openaiStream.ts` — documented Responses SSE to Alpha's existing stream; incomplete responses remain incomplete.
3. `worker/openaiBudget.ts` — rates, reservation and settlement; `server/localPaidBudget.mjs` — durable local implementation; `worker/schema.sql` — D1 table.
4. `src/modelClient.ts` and `src/Assistant.tsx` — consent, selection, usage panel and existing voice bridge.
5. `tests/optional-openai.test.mjs` — deterministic provider/stream/budget/owner tests, no real key.
6. Run `node tests/optional-openai-vite.smoke.mjs` to exercise the actual local HTTP gateway and app entry against a synthetic OpenAI response, without paid API calls.

Official reference: [API pricing](https://developers.openai.com/api/docs/pricing), [Responses create](https://developers.openai.com/api/reference/resources/responses/methods/create), [streaming](https://developers.openai.com/api/docs/guides/streaming-responses), [Realtime](https://developers.openai.com/api/docs/guides/realtime).

No API key, paid request, deployment or merge was used for this review. Local mock integration, 137 tests, Worker TypeScript and production build passed. Account-specific model access, real provider latency, response quality and hardware voice acceptance remain to be tested by the owner.
