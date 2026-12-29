# Cloudflare GitHub deployment (free-plan review)

This deployment branch is based on the verified Phase 7 implementation. It does not merge or replace any review branch.

## Cloudflare setup

1. Create a free D1 database named `alpha-careers`. Apply `worker/schema.sql` from the exact branch; verify all five application tables and indexes.
2. In Workers & Pages, connect only this repository to a Worker named `thealpha-ai`. Select the `deploy/cloudflare-phase-7` production branch and disable preview branch builds.
3. Set the root directory to repository root. Build command (replace the final value with the D1 database ID shown in your dashboard):

   ```sh
   npm run check:worker && node worker/prepare-cloud-deploy.mjs thealpha-ai thealpha--ai YOUR_D1_ID
   ```

   Deploy command:

   ```sh
   npx --yes wrangler@4 deploy --config worker/wrangler.json
   ```

   For a verified Workers Free account, append `--workers-ai-free` to the build command. This adds the native `AI` binding and enables the project's existing 20B Cloudflare model. Never use this option on a paid account; omit it if the account plan is unknown. The free plan hard-limits usage rather than charging overage. See [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/).

   The generated config is intentionally untracked. Owner identity and provider credentials are not in GitHub. Use Cloudflare's automatically managed build token instead of a local Wrangler login.

4. In the Worker's **Runtime variables and secrets**, add `MODEL_OWNER_UID` and `AUTOMATION_OWNER_UID` for the owner's verified Firebase Auth UID. Set the Groq/Gemini model IDs and add `GROQ_API_KEY` / `GEMINI_API_KEY` as **Secret** values only. Leave paid OpenAI disabled. Groq and Gemini are optional if the verified Workers Free binding is enabled. No API keys go into Vite or GitHub commits.
5. Connect the existing Firebase Hosting frontend by setting `VITE_CAREER_WORKER_URL` and `VITE_MODEL_WORKER_URL` to the deployed Worker HTTPS origin in local ignored build configuration, then rebuild and redeploy the frontend. Firebase Firestore must be separately initialized and restricted by the project's rules.

## Acceptance

Verify deployment logs, the D1 binding, cron and CORS; unauthenticated and non-owner model requests must be rejected. Then sign in as the owner and check chat streaming, career data, and chat automation end-to-end. No paid provider calls without explicit approval. A successful build alone is not full acceptance.

## Current live connection

Cloudflare Worker HTTPS origin: `https://thealpha-ai.aalphablackk.workers.dev`. Firebase Hosting origin: `https://thealpha--ai.web.app`. A request without an authenticated token using the allowed origin was rejected with 401; a foreign origin was rejected with 403. D1 schema and per-user Firestore rules have been provisioned; actual owner chat, full cross-device sync, and the frontend endpoint require live acceptance.

Windows CMD (run from an existing checkout with Firebase CLI already signed in and the Firebase app configuration present):

```bat
cd /d C:\thealpha-ai
git fetch origin && git switch deploy/cloudflare-phase-7 && git pull --ff-only origin deploy/cloudflare-phase-7 && set "VITE_CAREER_WORKER_URL=https://thealpha-ai.aalphablackk.workers.dev" && set "VITE_MODEL_WORKER_URL=https://thealpha-ai.aalphablackk.workers.dev" && npm ci && npm run build && firebase deploy --only hosting --project thealpha--ai
```
