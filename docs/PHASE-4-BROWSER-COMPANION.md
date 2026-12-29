# Phase 4 — dedicated browser companion (review slice)

**Base:** Phase 3 review branch `a1cdc9976c0945881bbad513acf9c4bf059c207d`. This stacked branch is deliberately unmerged; promote phases one by one only after review. The owner's browser is separate from cloud models and the app's ordinary browser tab.

## Scope and acceptance

- A free local Node/Playwright companion, listening only on loopback (fixed port 43131), lets a paired Alpha session open an owner-approved HTTPS URL on an exact startup-allowlisted public DNS hostname. Pairing uses a fresh random bearer generated at startup; it is not written to browser storage, Firebase, repo, cloud model, logs or chat. Requests require an exact approved browser origin and loopback Host header, validated protocol/arguments and temporary in-memory session.
- Launch a new headed Playwright Chromium process and isolated temporary browser context. Existing Chrome profiles, passwords, cookies and unrelated tabs are never read. While Alpha has control, deny non-read HTTP verbs, downloads, service workers, cross-host requests and top-level redirects. If a source needs third-party content or authentication, accept that the read-only preview can be limited; manual owner control is a separate action, not an automatic browser fallback.
- Opening a page requires destination-specific in-app confirmation. Return actual observed title, current HTTPS URL and timestamp only after navigation succeeds. Screenshot preview is deliberate, session-only and separate from chat/model history. No extraction of page text into a cloud model, no form fills, posts, credential entry or untrusted page instructions.
- Owner can hand browser over: companion stops automating and screenshot capture, switches the existing isolated window to manual browsing, and cannot resume automatically. Close that session before opening another automated preview. The normal browser remains accessible to the owner; no forced CAPTCHA/MFA handling, hidden clicks or takeover of other profiles.
- Test denied pairing, origin/host/token mismatch, malformed/forbidden destinations, blocked redirects, cancellation/close/takeover, and success/failure evidence. Real browser/device acceptance remains separate. No public tunnel, payment, Firebase rule or deployment change. Browser control from another device and account-specific automated changes are later security-gated work, not claimed by this slice.

## Review locally (desktop Windows/macOS/Linux)

Node 24 recommended. In a clean Phase 4 review checkout:

```powershell
git fetch origin
git switch --track origin/feature/phase-4-browser-companion
npm ci
npm run check
```

Two terminals, same computer. One runs the existing `npm run dev` (use its exact default localhost:5173 origin). In the other:

```powershell
cd companion
npm ci
npm run install-browser
npm start -- github.com en.wikipedia.org
```

Playwright downloads its free Chromium build, which can take disk space/data. On Linux, system libraries and a graphical desktop may be required. Sandbox stays enabled; do not disable it to make a test pass. Use only your own trusted domains. A custom app origin requires setting ALPHA_COMPANION_ORIGIN to its exact HTTPS or local development origin before launching. No tunnel or remotely reachable server.

1. Expand Alpha AI model settings → Browser companion. Copy the random temporary code from the local terminal into the masked field and press Pair companion. Never enter the code into chat.
2. Type `Open website https://github.com/` in ordinary chat. Cancel the first approval, then repeat and approve. Confirm the separate Chromium window opens and the actual source title/URL appear in browser settings.
3. Show private preview only if comfortable with its content. The app never stores the preview or credentials. Some websites depend on third-party resources or redirects; automated read-only mode deliberately blocks those and may not render the full page.
4. Choose Take control manually. Verify the preview disappears, automatic navigation is disabled and you can manually use the isolated window. If a login is needed, type credentials only into the actual website yourself, not into Alpha. A manual window is not a controllable automation session. Close or Disconnect afterward. Ctrl+C stops the companion.
5. Shut down the companion and test that Alpha reports unavailable rather than claiming a browser operation completed.

Security limits: public DNS precheck and exact HTTPS hostname/verb/redirect constraints are defense in depth, not a hostile-web network isolation guarantee; restrict the allowlist to sites you trust. The browser opens public pages in an isolated temporary context; no access to existing browser profile, downloads, hidden tabs, private tokens or arbitrary model-selected actions. Same-computer foreground only; deployed HTTPS local-network permission and real desktop/browser acceptance are not verified. The app asks for a fresh approval for every open, screenshot or manual takeover. The server caps request size and rate; connection timeout and cancellation are explicit.

### Evidence

113/113 automated tests pass, including actual loopback HTTP server requests with a mock browser adapter, strict origin/token/hostname/IP controls, redirects and write rejection, local-only client pairing, manual takeover and preview refusal. Worker/frontend TypeScript and production build pass. Compiled JSDOM user-path smoke passes with mock browser calls (pair, deny/open in chat, separate preview and manual takeover confirmations, disconnect, no model/token leak) plus earlier regression suite. Physical headed Chromium, actual website access and sign-in manual control on the owner's hardware remain unverified. No live accounts, paid services, schema changes, merge or deployment.
