# Automatic free-provider routing

1. Open AI & models, keep **Automatic (free providers only)**.
2. Check **Remember automatic free routing on this device** once, or approve
   the first public Auto chat. Read the notice about public prompt/context
   sharing and free account limits.
3. Auto chooses Groq for quick tasks, Gemini for detailed tasks where
   configured, then other known free providers. A transient provider failure
   before output can automatically try the next configured free provider
   without another prompt. Every attempt still counts against the server
   quota. It stops on auth, budget, cancellation or partial output.
4. The approval is remembered in this browser for the signed-in account.
   Turn off the checkbox, choose local-only, or clear conversation history to
   revoke it. Refreshes and ordinary Auto routing preferences do not revoke.
5. Private mode, local files, saved memory and private calls remain excluded
   from automatic provider payloads. Public call context is separate. Paid
   OpenAI is never chosen automatically, and manual cross-provider
   continuation retains explicit review.

Verification: 187 automated tests and typechecks/build pass; three tests
cover provider allowlist including paid-marked variants, transparent fallback,
and remembered permission/account separation. Updated UI smoke expectations
were not executed because the runner dependency was unavailable. No real
provider API call or billing change was made.
