# Invite-only AI access

The administrator is still the Firebase UID in the existing Worker secret
`MODEL_OWNER_UID`. Other Firebase accounts can use their own workspace,
but cloud AI requires an invitation.

## Using invitations

1. Sign in as the configured administrator. Open **Settings → Invitations**.
2. Give the invitation a descriptive label and choose **Create invitation
   link**. Copy it and share it privately with the intended guest.
3. The recipient opens the link, signs in (or creates their own account) and
   confirms the displayed account. A signed-in recipient can accept right
   away, or switch accounts first. The invitation can be redeemed only once.
4. The guest can use configured free providers on any device signed in to
   that Firebase account. Their own cloud sync, conversations, and local
   routing preferences are separate. Automatic cloud routing still requires
   the usual device/account consent for public chat.
5. The administrator can see the invitation label, status and redeemed
   account's Firebase UID. Revoke a pending link or active account in
   Settings. Revocation blocks subsequent requests; it cannot undo an
   already-started inference.

An unused link expires after 24 hours. Keep it private; the first signed-in
account to confirm it receives access. At most 10 active invitations or
guest grants are allowed. A guest has up to 10 requests per UTC day; everyone
shares the existing 30-request daily ceiling. All claims are atomic, and
direct Vercel requests and Worker inference share the same D1 table.
The ceiling counts **requests, not tokens**; maintain free provider accounts
and billing restrictions. Guest access never grants owner diagnostics, paid
OpenAI, existing owner-only automation, secret values, or another user's data.

## Production rollout (existing Worker and database only)

The first explicit administrator **Create invitation link** action can initialize the additive schema on the existing `alpha-careers` D1 binding. No GET or guest action creates tables. The migration adds a table and indexes only; no existing rows, credentials, rules, or service bindings need to change. Operators can optionally apply the SQL in advance:

- Cloudflare Dashboard → Workers & Pages → D1 → the existing database →
  Console: execute the statements in
  [the invitation migration](../worker/migrations/2026-12-29-model-invitations.sql).
- Alternatively, from a correctly authenticated local checkout with the
  existing Worker config (do not create a new database or use a paid plan):

  ```sh
  npx wrangler@4 d1 execute alpha-careers --remote --file worker/migrations/2026-12-29-model-invitations.sql --config worker/wrangler.json
  ```

Deploy the Worker from its existing
`deploy/cloudflare-phase-7` production branch, then the Vercel frontend
from main. Keep `ALPHA_VERCEL_FREE_PROVIDERS=true` if the already-configured
Vercel free models are desired. No new environment variables are required. After first creation, verify the table exists and the invitation is listed.
An old Worker will not support invitation management; don't mistake the
automatic Vercel build for a successful Worker migration.

## Acceptance and rollback

- Owner: existing account lists and chats with a configured free model,
  and Settings has an Invitations section.
- Unauthorized account: no provider access and no admin controls.
- Guest: accept on the intended account, list only free providers, chat on
  another device, and confirm a second account cannot redeem the same link.
- Revoke: subsequent guest provider and quota requests fail; owner stays
  operational.
- Client links use URL fragments, remove the fragment on opening, and keep
  the pending token only in tab session storage until accepted/dismissed.
  Server stores only the token digest. Generated link appears once.

Tests also check creation against the legacy schema without changing existing quota counts. Tests use SQLite with the same schema and the actual Worker/Vercel handlers,
synthetic authentication, fake provider configuration, and no paid calls.
Rollback by redeploying the previous Worker/frontend revisions; the additive
table can remain in place. Never drop the existing model quota or user data.
