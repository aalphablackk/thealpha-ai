# Deploy The Alpha Ai on Firebase Spark

This repository ships a static Vite app. Only a project owner needs to do the Firebase setup. People using your deployed app create individual email/password accounts.

## 1. Set up a dedicated project

1. Open [Firebase Console](https://console.firebase.google.com/) and create a new project. Choose the no-cost **Spark** plan, leave billing unlinked and skip Analytics if it is unnecessary. Copy the **project ID** from Project settings. A GitHub repository name is independent of your Firebase project ID.
2. In Project overview choose the web icon **</>** and register a web app. Use the default **Hosting** site. If Hosting is not initialised yet, open **Build → Hosting → Get started**. Use classic Hosting. The repository already contains the build folder settings and rewrites.
3. In **Authentication → Sign-in method**, enable **Email/Password** and save. The passwordless email link option is unnecessary. In Authentication settings check that your deployed domain is authorised.
4. In **Firestore Database**, create the default database in Standard edition and Native mode, choose a suitable region and start in production mode. Use the project’s free database. The rules in this repo will grant each signed-in user access to their own records.
5. Skip Cloud Functions, Cloud Storage, phone authentication and App Hosting. If a step asks you to link a billing account, stop and check which product you selected.

**Use a dedicated project.** Deploying this rules file replaces the default database rules. An existing project with another app needs a rules review and a separate Hosting target before using these commands.

## 2. Get the code

Use Node.js 24, Git and the Firebase CLI. The commands below work in PowerShell or a normal terminal.

```sh
git clone --branch feature/career-digests-and-voice https://github.com/aalphablackk/thealpha-ai.git
cd thealpha-ai
npm ci
npm run check
npm install -g firebase-tools
firebase login
firebase projects:list
```

For an existing clone, check `git status` and preserve edits. Run `git fetch origin`, `git switch feature/career-digests-and-voice` and `git pull --ff-only` before `npm ci`. You do not need to run `firebase init`. It can overwrite the checked-in files. Java is used for the emulator suite only.

## 3. Deploy only the intended services

Replace `YOUR_PROJECT_ID` with the ID shown by `firebase projects:list`. Do not include angle brackets. Run from the repository root. Check that the project still shows Spark.

```sh
firebase deploy --only firestore:rules --project YOUR_PROJECT_ID
firebase deploy --only hosting --project YOUR_PROJECT_ID
```

Wait for the rules deployment to succeed before publishing Hosting. The CLI prints the Hosting URL. Open that URL in a browser. Publishing code to GitHub alone does not deploy it.

The production build reads the public web configuration from [Firebase Hosting's reserved JSON endpoint](https://firebase.google.com/docs/hosting/reserved-urls) at `/__/firebase/init.json`. In the normal setup no local config file, service account or AI key is needed. For development against a specific project, you can put the web app's JSON config on one line in an ignored `.env.local` as `VITE_FIREBASE_CONFIG='{"apiKey":"…","authDomain":"…","projectId":"…","appId":"…"}'`. Remove this override before building for another project. Vite client configuration is public. Never put a private key, password or access token there.

The Firebase-only release supports browser searches while open. To enable unattended searches, follow the [separate Worker and D1 guide](CAREER.md) after verifying Hosting.

## 4. Verify the release

- Open the Hosting URL in a clean browser session. Check that **Create account**, **Sign in** and **Forgot password?** appear.
- Create a test account, check delivery of the verification email and sign out. Sign back in, create a task and wait for **Synced**. Reload to check it persists.
- Use a second test account to confirm the first task is absent. Request a password reset and finish the link flow using an inbox you control.
- Test a workflow with two lines, complete one new task, then check the current week's chart. Test microphone permissions and optional on-device AI on the target computer.
- In Firebase Console inspect Authentication users, Firestore usage and Hosting release history. Record the commit, URL, date and outcome in your private release log. Keep credentials and user records out of GitHub.

## Common fixes

| Symptom | Check |
| --- | --- |
| Only the demo appears | A plain Vite server has no Hosting config. On the deployed domain, check that `/__/firebase/init.json` returns JSON containing the expected project ID. Register the web app in that project. |
| Authentication operation disabled | Enable Email/Password, verify the project ID and check authorised domains. |
| Missing permissions | Deploy the rules to the same default database as the web app and sign in again. Keep owner checks enabled. |
| Read or write limit reached | Check Usage. Wait for quota reset or reduce use. The separate local demo will not sync with your account. |
| AI unavailable | Keep local commands enabled. Try a compatible desktop browser and check GPU support, storage and connectivity before downloading a model. |
| CLI cannot find dist | Run `npm run check` in the repo root and resolve any errors. |

## Cost control and rollback

The [Firebase pricing table](https://firebase.google.com/pricing) lists Spark quotas. At the time of this handoff, standard Firestore includes 50,000 reads and 20,000 writes daily and 1 GiB of stored data. Classic Hosting has a 360 MB daily transfer allowance. Check current limits before sharing widely. Every account loads its records on sign-in, so monitor consumption. Never link a billing account if you intend to stay free. Downloads can still consume ISP or mobile data.

For a broken UI release, roll back the Hosting release in the console or rebuild the last verified commit. Hosting rollback does not roll back rules or user data. Review the previous rules separately and redeploy them only if compatible. Never restore permissive development rules to fix a sign-in issue.

References include [password authentication](https://firebase.google.com/docs/auth/web/password-auth), [Hosting quickstart](https://firebase.google.com/docs/hosting/quickstart) and [Firestore rule conditions](https://firebase.google.com/docs/firestore/security/rules-conditions).
