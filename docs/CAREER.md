# Career search and conversation

## What a person sees

Open **Career Hub** and enter one role or skill to start. For example, enter `data analyst, developer` as roles, `SQL, Python` as skills, `Nigeria, Africa` as locations and `senior, director` as exclusions. Select **Remote roles only** if needed. This is an example profile. Every new user makes their own choices.

Choose one or two times and confirm the time zone. The defaults are **07:00** and **19:00** in the device's detected zone. Clear both for manual search. **Save & search** checks the boards immediately. Edit preferences to change times, keywords or location. Saving an edited profile starts a new set of reports. **Remove search** removes preferences, scheduled checks and reports. Applications saved separately remain in the tracker.

| What you want | How to do it |
| --- | --- |
| Refresh a search | Select **Search now** or ask “Find jobs for me”. The public feed can be cached for 30 minutes. |
| Hear the top results | Use the microphone to say “Read my latest job matches”, pause to send the finalized transcript automatically. Tap Stop to cancel before sending. |
| Understand a match | In Career Hub ask “Why the first one?” or check the matched terms beside each job. |
| Compare reports | Switch between **View previous** and **View latest**. A role may appear in both. |
| Prepare an application | Open the source, confirm the vacancy and eligibility, then **Save to tracker** and review the draft before saving. Applying is always manual. |
| Ask an open question | Enable browser AI or local Qwen in the assistant settings. **Discuss** prepares a draft with listing details and the chosen skills. Review it, send it and ask follow-ups. |

**Match input** speaks replies to unedited microphone transcripts and shows typed replies as text. Editing a transcript counts as typing. Every reply remains readable. **Always speak**, **Text only**, **Read aloud** and stop controls are available. Speech output is limited to the first 1,200 characters. Browser permission, language support, audio playback rules and connectivity vary. Browser speech processing may send audio or text to the browser provider. There is no always-listening mode. General conversation needs a compatible device and an enabled model. The career commands above work without downloading a model.

## What the search covers

The public [Jobicy feed](https://jobicy.com/jobs-rss-feed) and [Arbeitnow API](https://www.arbeitnow.com/blog/job-board-api) provide a limited sample of remote and Europe-focused roles. The app reads up to 100 records from each first page. It sends no commercial Jobicy key, paid direct-link request, CV or personal search keywords to either board. Direct browser requests expose the network address to the boards. A board's CORS policy, quota or outage can block a request. A partial search names the missing source. If both fail, retry later. Use the Worker for server-side access where browser requests are blocked.

A role phrase must occur in the title when roles are specified. Without roles, a skill must match the title, tags or short excerpt. Exclusions search the title and tags. Location filters use the listing's words and allow explicit worldwide remote posts. Add relevant regional terms yourself. A remote job may be geographically restricted. Keywords cannot establish work authorisation. Each matching role adds five points and each matching skill adds two. Newer postings break ties. Duplicates and known expired listings are filtered before showing up to ten matches. Always verify the original link. No complete web search, automatic outreach, application submission, email alert or phone push is included.

## Choose a schedule

| Mode | Storage and timing |
| --- | --- |
| Local demo | The shared browser demo retains its local preferences and reports. Use sample data on shared devices. |
| Signed in, while open | Profile and results stay in the current tab's session storage. Sign-out clears them. Keep the tab open. Browser suspension may delay a search until the tab resumes. |
| Signed in, background enabled | A separate Worker stores the UID, preferences, next check, status and two most recent scheduled reports in D1. The app fetches them on return. Manual results are local and may disappear after reload. |

The dashboard shows a summary once a report exists. Results arrive **inside the app**. The Worker checks scheduled searches every five minutes in batches of three accounts. These times are targets. Quotas, deployment propagation, queue length and outages can delay a check. Missed intervals are combined into one check. A total feed failure keeps the last successful scheduled reports and schedules a retry in 30 minutes. Local times skipped during a daylight-saving change are skipped for that day.

## Optional background setup for the operator

Stay on Firebase Spark and Workers Free. Check [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) and [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) before enabling. Both are quota-limited. Stop if a step requires billing. This setup targets a small personal deployment. Profile CPU time on real feeds before inviting more people. No Cloud Functions, Groq, Fish Audio or model keys are needed.

1. Follow [Firebase setup](FIREBASE.md) for a dedicated project. Confirm the exact Hosting origin, Firebase project ID and successful sign-in. Run these commands from the repository root on the feature branch after installing Node 24 and running `npm ci`. Check the Cloudflare account and select a unique Worker name and database if the example names already exist.

```sh
npx wrangler@4 login
npx wrangler@4 whoami
npx wrangler@4 d1 create alpha-careers
node -e "require('node:fs').copyFileSync('worker/wrangler.example.json','worker/wrangler.json',1)"
```

2. Edit the ignored `worker/wrangler.json`. Replace `database_id` with the new D1 ID, `FIREBASE_PROJECT_ID` with the Firebase project ID and `APP_ORIGIN` with the precise HTTPS site origin, such as `https://YOUR_PROJECT_ID.web.app`, without a trailing slash. The other Firebase hostname and localhost are separate origins. Keep the binding named `DB`. Check these values before the remote command.

```sh
npx wrangler@4 d1 execute alpha-careers --local --file worker/schema.sql --config worker/wrangler.json
npx wrangler@4 deploy --dry-run --config worker/wrangler.json
npx wrangler@4 d1 execute alpha-careers --remote --file worker/schema.sql --config worker/wrangler.json
npx wrangler@4 deploy --config worker/wrangler.json
```

3. Add the **operator-controlled** Worker HTTPS origin to the root `.env.local` file. Use the actual Workers URL. This build setting is public and receives Firebase ID tokens. Never point it at someone else's service. Do not add access tokens or credentials. Remove any development Firebase overrides before building.

```dotenv
VITE_CAREER_WORKER_URL=https://alpha-careers.YOUR_SUBDOMAIN.workers.dev
```

4. Rebuild and publish Hosting to the same verified Firebase project. Keep the per-user rules deployed as in the Firebase guide.

```sh
npm run check
firebase deploy --only hosting --project YOUR_PROJECT_ID
```

5. Sign in. Under **Career Hub → Edit preferences** or the initial form, select **Search while the app is closed** and save. Confirm the Background label and next time. No schedule exists until someone opts in. Choosing a time alone keeps the default while-open behaviour.

## Live acceptance and operations

- Test two disposable accounts. Choose different roles. Verify that the second user never sees the first profile or reports. Test direct source links, a partial outage, and a tracker save. Check that no credential is sent to a job board.
- Set a time a few minutes ahead. Close all tabs and wait through a cron cycle. Check the Worker invocation and reopen the app. The **report time** should precede reopening. Repeat for the other slot and review both digests. Record latency and CPU usage. Review any quota or timeout errors. A successful manual search does not prove the scheduler ran.
- The app asks the Worker for the current account's schedule when configured. The Worker verifies a Firebase ID token and uses its subject as the account ID. It has no Firebase admin credentials. The Worker and D1 operator can access stored data. Deleting a Firebase account does not remove D1 rows automatically. Remove the schedule first or arrange a verified operator deletion. Sign-out alone leaves a background schedule running. A failed deletion must be retried. Account export covers workspace items only.
- To stop background checks for one user, uncheck the option and save or use **Remove search**, then reload and confirm. To retire the service, first remove its cron trigger, redeploy the Worker and confirm checks have stopped. Keep the endpoint available while users remove their records. Remove the build setting, rebuild Hosting, then retire the Worker and handle residual D1 data under your retention policy. Rolling back Hosting alone leaves scheduled jobs active.
