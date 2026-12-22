# Learn by tracing The Alpha Ai

Start with `npm run dev` and select **Explore local demo**. Make experiments on a separate branch. Use invented examples whenever you capture screenshots or share test data.

## 1. React and TypeScript

Read [main.tsx](../src/main.tsx), then [Workspace.tsx](../src/Workspace.tsx). Trace the difference between a user, the signed-out screen and demo mode. Find where selecting an area changes the heading and records.

**Exercise** Add a count of unfinished tasks for the current day. Derive it from the existing list. Avoid a second stored counter that can drift. Mark a task complete and reopen it to check both directions.

## 2. Modelling a record

Read [model.ts](../src/model.ts) and [Editor.tsx](../src/Editor.tsx). Compare a Bug and a Job application. They share the same storage shape but permit different statuses. The editor modifies a draft until you press Save.

**Exercise** Add a test that rejects an end time equal to its start. Locate the code that already handles the condition. Then design an overlap warning that still allows intentionally overlapping blocks.

## 3. Authentication and permissions

Read [firebase.ts](../src/firebase.ts), [firestore.rules](../firestore.rules) and the [integration test](../tests/firebase.emulator.mjs). Run the [emulators](TESTING.md). Trace the UID through the document path and through the rules.

**Exercise** Explain why hiding a task in React would fail to enforce privacy. Use the test that signs in as another user to show what actually prevents access. Add a test rejecting a write with a document ID different from the path.

## 4. Automation and trusted actions

Create a task workflow titled **Weekly release**. Enter one step per line.

```text
Review outstanding bugs
Run the tests
Update the handoff
```

Save it and select **Run workflow**. Confirm the three tasks, then inspect the dashboard and the `workflow` function. Read the batch write in Workspace. Observe that running twice creates two sets.

**Exercise** Design a duplicate warning that still permits a deliberate second run. Decide which fields identify a duplicate and write a unit test before changing the UI.

## 5. Local commands and generative AI

Read [local.ts](../src/local.ts), [Assistant.tsx](../src/Assistant.tsx) and [ai.ts](../src/ai.ts). Compare **show tasks** with **Explain recursion**. The first reads structured data. The second needs an enabled model. A model answer stays text unless the user saves it.

**Exercise** Implement a command to list only high-priority tasks. Write tests for an empty list and a mix of open and complete tasks. Avoid loading a model for this command.

## 6. Review a real change

Run `npm run check`. Read the first failing assertion before changing a test. Verify in the browser, run the emulator suite if persistence changed and use `git diff --check` before committing. Add a worklog entry with the revision, observed result and any remaining unknowns. Explain your change in three sentences as if handing it to another developer.

## Career search lab

1. Trace “Find jobs” through [conversation.ts](../src/conversation.ts), [Workspace.tsx](../src/Workspace.tsx) and [useCareer.ts](../src/career/useCareer.ts). Which branch avoids loading the language model? Which part decides whether to speak?
2. In [career tests](../tests/career.test.mjs), change the example profile to match only one skill. Predict the order before running `node --test tests/career.test.mjs`. Compare your reasoning with [rank](../src/career/search.ts).
3. Find the stale-write guard in [the Worker](../worker/index.ts). Explain what would happen if a user edited the schedule during a slow search. Add a test for two workers trying to write the same scheduled report.
4. Restore your test fixtures. Confirm that the app can still store an application without a model, Worker or API key.
