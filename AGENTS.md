# Working on The Alpha Ai

Read [the current handoff](docs/HANDOFF.md) and [worklog](docs/WORKLOG.md) before implementation. Inspect the working tree and current branch. Preserve user changes and keep commits focused.

- Maintain the free-only design. Do not introduce a paid API, billing dependency or cloud inference fallback without an explicit change in scope.
- Keep all six existing area IDs stable. Coordinate schema changes across the item model, forms, Firestore rules and tests.
- Keep personal data, API credentials, service accounts, local environment files and emulator logs out of Git.
- Run `npm run check`. For changes to authentication, data ownership or rules also run the emulator suite in [Testing](docs/TESTING.md).
- Update the worklog and handoff for material changes. Identify the tested revision, mocked checks and remaining live checks. Document any deployment or rollback implications.
- A GitHub push and a Firebase deployment are separate operations. Check the intended Firebase project and current rules before deploying.
