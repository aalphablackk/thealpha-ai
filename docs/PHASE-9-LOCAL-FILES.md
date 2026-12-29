# Phase 9 — your computer, on your terms

This phase adds an owner-selected local project folder to the existing app.
It uses the browser's native directory picker in *read* mode, not a network
service. Local files stay in browser memory. No local helper install, API key,
payment, or change to Firebase/Cloudflare is needed for this feature.

## Try it on Windows

Open Command Prompt in the existing repository.

```cmd
cd /d C:\thealpha-ai && git fetch origin && git switch feature/phase-9-local-files && git pull --ff-only origin feature/phase-9-local-files && npm ci && npm run dev
```

Open the local URL in Chrome or Edge. Use the existing demo or sign-in flow.
Open Settings → Connected tools → Local files → Choose local folder and select
a small project folder (not your entire drive, Downloads or a private key
directory). The browser will display its own permission dialog. This is the
only pairing step, and the app asks for read permission only.

From the panel, list supported text files, find a filename, and preview a
relative path. In chat:

- `/local list`
- `/local find README`
- `/local read README.md` (or `/local read src/main.py`)
- `/local disconnect`

Explicit file results never go to the model, Firebase, browser history storage,
workspace notes or the automation backend. They are displayed in session only.
Disconnect clears local-file turns from the displayed conversation and drops
the folder handle. Refresh or close the page to end the session. To remove a
browser's own saved site permission, use its Site settings.

The app intentionally excludes hidden folders, dependency/build folders,
common credential names and non-text formats. It lists up to 60 matching
paths, visits up to 500 entries and six directory levels including the root,
and previews at most 64 KB of a file/12,000 characters of text. This is a
bounded filename search, not a full content index. Exclusions are defense in
depth, not a complete secret detector: choose a non-sensitive project folder.
No paths outside the chosen directory, executable process, file write,
deletion, automatic file upload or remote browser-to-computer control exists.
Reading a local file does not authorize sending its contents to a model.
Use the browser permission UI if access is refused or revoked.

## Vercel hosting

The new file feature works from supported HTTPS origins, including a Vercel
preview. It doesn't need a Cloudflare Worker or local API for file inspection.

For the existing model and automation service, import the GitHub repository
into Vercel as a Vite project and select the review branch for previews (do not
merge or change production until accepted). The public build-time values
`VITE_MODEL_WORKER_URL` and `VITE_CAREER_WORKER_URL` can point to the existing
HTTPS Worker origin. Add the exact production origin to Firebase Authentication
authorized domains and configure the Worker origin allowlist before testing
login or gateway requests. Do not use a wildcard or place provider secrets in
Vite variables.

A Vercel frontend alone is not a hosted backend. Vercel server functions can
read non-VITE environment variables, but replacing the Worker model gateway
requires token verification, authorization, a fixed upstream provider list,
bounded requests and durable budget enforcement. Worker-backed automation
also needs durable DB/cron resources. Until these are migrated and tested,
keep the existing Worker for those features. No Vercel production deploy was
made in this review.

Official references:
- [MDN: showDirectoryPicker](https://developer.mozilla.org/en-US/docs/Web/API/Window/showDirectoryPicker)
- [Vercel: Vite](https://vercel.com/docs/frameworks/frontend/vite)
- [Vercel: framework environment variables](https://vercel.com/docs/environment-variables/framework-environment-variables)

## Acceptance and limits

Verify folder selection with your real Chrome/Edge, a listed file, successful
preview, denial of hidden and parent paths, and disconnect. A different computer
must choose its own folder. This feature does not access an unattended computer,
signed-in browser profile, email account, private GitHub or desktop
applications. It does not provide general-purpose shell control. Those would
be separate tools with specific authorization and safe operational boundaries.
