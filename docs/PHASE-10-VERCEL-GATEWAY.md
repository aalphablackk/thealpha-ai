# Phase 10 — Vercel deployment and environment variables

The app now has an actual Vercel Node.js function, `/api/alpha`, so your Vercel
site uses a same-origin API for chat models, careers and automation instead
of calling a local Vite endpoint. It stays compatible with Firebase Hosting
and its existing direct Cloudflare Worker setup. No existing hosting target or
production environment was changed.

The existing Worker remains the identity, daily request-limit, paid-use ledger,
durable schedule and data service. Vercel is a second hosting option, not a
replacement for D1 or the existing Worker. The function validates the app
origin, method, Firebase bearer shape and an exact bounded route; then only
forwards to the configured HTTPS workers.dev host with the configured Worker
app origin (the existing Worker APP_ORIGIN). The Worker actually verifies the
Firebase token and owner UID. Server-side proxies do not turn a non-owner token
into an owner token. All results are no-store; provider/Worker redirects,
arbitrary URLs and browser cross-origin access are blocked.

## 1. Get the preview branch (Windows CMD)

```cmd
cd /d C:\thealpha-ai && git fetch origin && git switch feature/phase-10-vercel-gateway && git pull --ff-only origin feature/phase-10-vercel-gateway && npm ci && npm run check && npm run dev
```

This is the ordinary local/demo workflow; it does not require Vercel variables.
For the browser-local file tool, see [Phase 9](PHASE-9-LOCAL-FILES.md).

## 2. Configure a Vercel review deployment

Import the existing GitHub repo into a personal Hobby project, framework
Vite, preview branch feature/phase-10-vercel-gateway. Keep the current Firebase
site and production branch intact. Use Node 22 or 24. Allow Fluid compute
for the function's 120-second maximum; no plan upgrade is required for that
duration on Hobby. Hobby limits and project eligibility still apply.

In Project Settings → Environment Variables add these *Preview* settings
(first four values are examples for the current project; verify the actual
Worker APP_ORIGIN and exact preview hostname):

| Variable | Value |
|---|---|
| VITE_VERCEL_PROXY | true |
| VITE_FIREBASE_CONFIG | Firebase web app's public configuration JSON from Project settings → Your apps. Required outside Firebase Hosting. |
| ALPHA_WORKER_URL | https://thealpha-ai.aalphablackk.workers.dev |
| ALPHA_WORKER_APP_ORIGIN | https://thealpha--ai.web.app (must match the deployed Worker's APP_ORIGIN) |
| ALPHA_VERCEL_ORIGIN | Exact HTTPS preview/assigned domain, no trailing slash. Omit only if the automatically provided VERCEL_URL deployment hostname is the URL you will open. |
| ALPHA_VERCEL_FREE_PROVIDERS | false |

Only the two VITE-prefixed values go into the frontend. The Firebase client
configuration is public application metadata, not an Admin service-account
key. Add the exact Vercel hostname to Firebase Authentication → Settings →
Authorized domains. For this prototype, never add an arbitrary preview host
or wildcard to the Worker itself. The function passes the already configured
Worker origin; existing Firebase access remains valid.

Rebuild the preview after editing Vite variables. Sign in as the authorized
owner, check the provider list, chat with an already configured free model,
then test Activities and Career Hub. Do not enable or select paid models
without separately approving their cost. No local API or local machine needs
to run for the hosted service. No production deployment was performed.

## 3. Optional: put free model API keys directly in Vercel

The default proxy mode above does **not** use provider secrets placed in
Vercel; those remain in Cloudflare. If you want the Vercel dashboard itself
to be the place where you add API keys, this branch also has an optional
direct **free-only** Vercel gateway.

First update the existing Worker to this branch's `worker/index.ts` after
review; it adds authenticated POST /model/quota, reusing the existing
persistent D1 `model_quota` table. No new D1 schema or replacement database
is required. Keep the existing Worker name, D1 binding, APP_ORIGIN and owner
UIDs. If Wrangler is not authenticated, the normal Worker deploy command
will not work; in that case keep default proxy mode. Do not paste credentials
or change account identity to work around login.

From your existing local configured Worker directory, the standard command
(after confirming that `wrangler.json` is your existing untracked correct
configuration) is:

```cmd
cd /d C:\thealpha-ai\worker && npx --yes wrangler@4 deploy --config wrangler.json
```

This is a **later owner action**, not something already deployed. Verify
the intended Worker target first. The Firebase app continues to work even
if you keep the old Worker in default proxy mode.

Next put these variables in the Vercel preview's own server-side environment
(no VITE_ prefix). Set them to the actual operator-approved free-account
keys/models; use only an account that won't bill for this model.

```text
ALPHA_VERCEL_FREE_PROVIDERS=true
GROQ_API_KEY=<your free Groq key>
GROQ_MODEL=<your supported free Groq model>
GEMINI_API_KEY=<your free Gemini key>
GEMINI_MODEL=<your supported free Gemini model>
OPENROUTER_API_KEY=<optional free OpenRouter key>
OPENROUTER_MODEL=openrouter/free
```

Configure at least one complete key/model pair. The gateway uses only
these free-provider fields, ignoring paid OpenAI and Cloudflare tokens in
this mode. OpenRouter's model/price guard remains in force. Groq and Gemini
are free only if your provider account and chosen model actually have free
quota; Vercel cannot independently inspect that account's billing plan.
Keep paid billing disabled. No provider key is returned in model lists,
request errors, UI or build. The signed-in owner must pass the Worker's
Firebase verification before all requests; each inference consumes the same
D1 30/day quota as direct Worker chat. A quota route that is unavailable,
exhausted or non-owner blocks inference rather than falling back to an
in-memory or unlimited request counter. No direct paid OpenAI model or native
OpenAI Realtime voice is supported in this Vercel mode; use reviewed existing
flows separately where available.

When switching back, set ALPHA_VERCEL_FREE_PROVIDERS=false, rebuild preview,
and remove any unused Vercel provider secrets. Existing Worker providers
then service chat again. Firebase deployment remains an independent choice.

## 4. Conversational local file access

You can now say “Can you access my computer?”, “List my local files”,
“Search my local folder for README”, “Read README.md from my local folder”,
and “Disconnect my local folder.” These explicit actions run locally, not
through inference, and do not automatically hand file contents to a model.
Connect one folder first in Settings → Connected tools. Arbitrary shell
access and desktop control aren't implemented. Model-assisted review of
private files and arbitrary provider sharing need a separate explicit consent
workflow.

## Official references

- [Vercel Function Web API](https://vercel.com/docs/functions/functions-api-reference)
- [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite)
- [Framework environment variables](https://vercel.com/docs/environment-variables/framework-environment-variables)
- [Function duration](https://vercel.com/docs/functions/configuring-functions/duration)
- [Vercel Hobby plan and limits](https://vercel.com/docs/plans/hobby)

## Verification

Automated tests simulate request streaming, origin/route rejections, exact
bearer forwarding, owner rejection, common shared quota, free model
authorization, direct paid-model refusal, and natural local commands. The
existing Worker inference/paid ledger tests, Firebase path and other app tests
are retained. Live Vercel build/runtime and real authenticated Worker use are
separate acceptance gates; no production deploy or paid provider API calls
were made.

## Production packaging incident and repair

After PR 16 merged, the Vercel production Node.js function logged
`ERR_MODULE_NOT_FOUND` for `/var/task/worker/modelGateway.ts`.
Vercel's [includeFiles setting](https://vercel.com/docs/project-configuration/vercel-json)
now explicitly packages the module and its two TypeScript dependencies.
The normal Worker proxy also avoids importing optional direct-provider
code during function initialization; authenticated direct-provider requests
load it lazily. An isolated runtime test checks this exact file closure,
and a second test removes the optional files to verify normal proxy startup.
No environment variable or paid-provider change is needed for this fix.

The new build must still be deployed before retesting. An unauthenticated
request to `/api/alpha?route=%2Fmodel%2Fproviders` with the configured app
origin should return 401 when the server is configured, or structured 503
if variables are missing, not a function invocation crash. 183 automated
tests passed on Node 24; the real Node 26 Vercel runtime remains a hosted
acceptance gate.

## Important: production frontend gateway activation

The project build command now activates Vercel proxy mode automatically
(`VITE_VERCEL_PROXY=true npm run build`). This is specific to Vercel's
`vercel.json` and does not change the ordinary Firebase/local build.
The dashboard variable is no longer required for Vercel. If the provider
list is empty after this deployment, use Settings → AI & models → Refresh
and inspect its exact error. Default mode lists Worker-configured providers;
optional direct free-provider mode still requires a key/model pair, owner
verification and the shared Worker quota route. 184 tests passed and the
actual generated Vercel bundle contains authenticated gateway requests.

## Hybrid free-provider list and layout repair

When `ALPHA_VERCEL_FREE_PROVIDERS=true`, the owner-authenticated Vercel
function now combines the Worker-hosted free provider list (including
native Cloudflare Workers AI) with valid Vercel key/model pairs. If both
locations define the same provider, the Vercel pair wins. Its request first
claims the same persistent D1 daily quota. Worker-held providers are
forwarded normally and claim quota in the Worker once, not twice. Paid
and unknown providers are excluded from hybrid mode. Existing default
proxy mode is unchanged.

A deployment-branch PR updates only the existing Worker index with the
owner-only quota endpoint; the existing bindings, account, keys and free
plan remain unchanged. Authenticated live quota and actual model account
availability still require owner testing.

For Groq/Gemini/OpenRouter each needs an actual account key and model
identifier. Only configure free accounts, and never prefix provider
secrets with VITE_. The exact model's free-tier access must be verified
in that account; provider availability is not guaranteed by the app.
The direct-mode toggle remains explicit. The settings panel now lists
connected provider names and uses a proper wide help-copy column.
188 tests passed; the actual visual rendering is awaiting review.

## Owner-only configuration diagnostics

In AI & models, after checking providers, expand **Why is a provider missing?**
The signed-in owner sees whether Vercel direct free mode is enabled, whether
each Groq/Gemini/OpenRouter key and model ID exists, whether the pair passes
local configuration checks, and whether the corresponding Worker provider
is configured. Values are never returned. No provider calls or quota
claims are made by diagnostics. A detected pair is not evidence of an active
free-tier entitlement or successful inference; verify with an ordinary chat.
The route first authenticates via the existing Worker provider endpoint.
189 tests passed, including denial for unauthenticated and non-owner
requests and no secret/model value disclosure.
