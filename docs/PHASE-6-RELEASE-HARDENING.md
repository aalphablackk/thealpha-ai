# Phase 6 — release hardening: local workspace backup and restoration

Stacked review slice after Phase 5 review head `0e3a269bf1ae93d9089a66fa944adf5e8a501ecf`; promote earlier phases in sequence after review. This does not merge, deploy, activate billing, or change Firebase rules.

## Goal and acceptance

- Workspace settings exports a versioned, bounded local JSON backup of the six workspace record sections. It is not a full account, chat, memory, automation or provider-configuration backup: account tokens, API credentials, chat history, memory and scheduler state are not read.
- Backup and restore use exact schema validation, reject unknown fields, duplicate IDs, malformed records, invalid URLs, recognized credential patterns, oversized files and unsupported versions. The old raw-array export remains importable. Fail closed instead of silently exporting or importing partial data.
- Choosing a file only previews it; no account or demo data is changed until the owner checks the confirmation and selects the copy action. Identical content already in the destination is skipped. Restore creates new record IDs, preserves original records, and never executes workflows or opens links.
- Signed-in copies use a transaction under the currently authenticated UID, fail if offline or if any newly generated ID exists, and never update existing documents. Demo copies preserve the latest locally saved records. Neither mode calls a cloud model, opens the imported links, or sends the file to an external processing service.
- Run the normal test/build checks, add negative tests for the data boundary, and independently simulate the owner-facing settings workflow. Real owner multi-device Firebase testing, device voice, browser companion and scheduler production acceptance remain separate prerequisites.

## Security and scope

Backups are deliberately local files. Workspace notes may contain sensitive private text, and credential-pattern detection cannot identify every arbitrary credential someone typed into a note. Review the file privately before sharing it. Nothing is imported into chat memory or model context. Version 1 supports 200 records and 2 MiB per file, with explicit rejection above that limit; larger-scale archival remains future work. Use one demo tab at a time (browser storage is not an account-wide concurrent database). No external dependency or paid service is introduced.

## Review locally

On the separate Phase 6 review branch:

```sh
npm ci
npm run check
npm run dev
```

1. Open local demo. Select the account/workspace settings in the sidebar. Choose **Export records** and privately inspect the local JSON.
2. Expand **Restore a backup safely**. Choose the exported file, check the preview (identical records should skip), discard it and verify nothing changes.
3. Use a synthetic file with one changed title and a valid record, review the destination and check the explicit confirmation. Copy. Verify the original remains unchanged and the new record has a distinct ID.
4. Reimport the same file; verify the copy count is zero. Try invalid JSON or a file with an extra field; verify errors and no writes.
5. For signed-in acceptance, use a disposable emulator account first and a second account to test isolation. Do not use real private backups in a test repository, fixture or screenshot.

## Recorded checks (23 December 2026)

- Full Phase 3 baseline plus Phase 6 local changes: `npm run check` passed 114/114 automated tests, frontend and Worker TypeScript and production build.
- Independent compiled app simulation: `ALPHA_JSDOM_MODULE=/tmp/alpha-next-ui-harness/node_modules/jsdom/lib/api.js node tests/phase6-backup-ui.smoke.mjs` passed. It exercises the actual production-built settings UI, with simulated demo browser APIs, local export, malformed-file rejection, preview discard, explicit confirmation, new IDs, no original overwrite, duplicate re-import skip and no external backup-data processing. For another environment use a temporary compatible jsdom installation and set the module path accordingly. This is simulated DOM evidence, not a real-device visual test.
- Owner transaction staging has mock negative checks for account changes before and during reads, existing-ID collisions and read failure, all before any write is staged. Firebase rules were not changed; an actual owner-facing signed-in import and two-account emulator/device flow remain to be tested. No actual account, provider credential, public release or production backend was accessed.

## Release gate and rollback checklist

| Separate gate | Acceptance before deployment | Current limitation |
|---|---|---|
| Phase 2 voice | Physical call, mic/noise/interrupt and permission lifecycle; actual free model keys | Device/provider test pending |
| Phase 3 research/memory | Sign-in persistence, cross-account memory isolation, source and error controls, live research network | Prior emulator/mock evidence; live Crossref network pending |
| Phase 4 browser | Actual local browser pairing, denial, takeover, revocation and cleanup on owner's machine | Dedicated Phase 4 review evidence required |
| Phase 5 automation | Authenticated Worker/D1 schema, after-tab-close scheduled execution, cancellation and persisted outcomes | Dedicated Phase 5 review, free-plan and actual cron acceptance required |
| Phase 6 backup | Real local file choice/download + disposable signed-in restore; confirm account-switch and existing-ID denial | Unit and simulated compiled UI pass; real signed-in acceptance pending |
| Release | Final stacked regression, approved PRs, verified exact Firebase Spark/optional Worker Free target, no billing upgrade, user approval, live smoke and rollback verification | Not deployed |

Before a release, verify free-plan quotas from current official Firebase and Cloudflare docs, verify the project and Worker origin separately using their supported tooling without exposing credentials, document the approved exact revisions, and run the Firebase Auth/Firestore emulator checks from [Testing](TESTING.md). Confirm actual responsive/keyboard behavior on an owner-supported desktop/mobile browser, especially the new modal, file field and disabled confirmation. Hosting rollback alone does not stop a Worker cron; preserve separate Worker rollback/pause and data migration steps from Phase 5 before activation. Backup restoration adds records but never auto-removes them (use explicit per-record deletion if needed). Keep private files on the owner device, never in the public project.

This delivery is a limited implementation slice, not proof of the entire end-to-end release. No merge, deployment or paid infrastructure is authorized by this work.

## Stacked final verification

- 129/129 automated tests, Worker/frontend TypeScript and production build passed on the stacked Phase 6 implementation (this includes all prior phases). Compiled full-app, Automation Centre and backup settings JSDOM regressions passed. The browser-only backend hardening below has its own additional focused regression; it does not change the tested frontend bundle behavior.
- Browser companion release hardening now explicitly blocks WebSocket connections during automated preview and allows ordinary WebSocket passthrough only after the owner requests manual takeover. Closed preview pages are not presented as an open verified page. Tests use a mock Playwright context; real headed browser remains device acceptance. The owner-supplied allowlist and public DNS check are defense in depth, not a general hostile-website sandbox.
- Added a real Firebase-emulator integration scenario for an owner restore transaction, new-ID collision refusal and cross-account denial. The temporary Firebase CLI installation did not finish within the review window and was stopped; emulator scenario remains unexecuted on this exact revision. No live data accessed. Run the official disposable-project command below before release (Java 21 + Node 24, CLI 14.27.0 from Testing):

```sh
npx --yes firebase-tools@14.27.0 emulators:exec --project demo-alpha --only auth,firestore "node --test --test-force-exit tests/firebase.emulator.mjs"
```

Earlier Phase 3 emulator evidence is retained, but this does not replace fresh Phase 6 testing.
