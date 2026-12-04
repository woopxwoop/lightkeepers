---
name: sync-change
description: Checklist to run BEFORE editing synced account data or its contract, and again before calling the change done. Use for any change to src/lib/sync/**, src/lib/app/roster-sync.ts or goals-sync.ts, the account-doc API routes (/api/roster, /api/calculator-goals) and src/lib/server/account-doc*.ts, a limit or schema shared by client and server (MAX_CALCULATOR_GOALS, parse/fromWire/toWire, request body fields), or a review comment about lost, duplicated or reverted roster/goal data.
---

# Sync change checklist

Bugs here come from checking one step on one client. Each question below
caught a real bug in this repo: a guest question merging against the wrong
base, raising the goal cap while old tabs truncate, and a fix that worked for
one save but not the next. Answer every question in writing before editing,
then again against the finished diff.

## 1. Who reads and writes this data?

Name each one and what code it runs:

- **The deployed client.** That is `main`, not this branch: `git show main:<path>`.
  Tabs stay open across a deploy. The version poll only reloads a tab when it
  navigates, so a tab left on the page keeps running `main`'s code indefinitely.
- **Another tab on the same device.** It shares `localStorage`, and its storage
  events arrive late.
- **Another device** writing to the server between this tab's reads.
- **The guest slot**, while signed out, and what happens to it at sign-in.
- **The server route**, and what it does with requests from each client version.

## 2. After each response, what does each client believe?

For 200, 409 and error, write down what the client stores as the agreed copy
(its merge base and revision):

- After a 200 the engine records **what it sent** as the server's copy at the
  new revision (`server: tracked(sent, res.rev)` in `synced-doc.ts`). If the
  server stored anything different, the client is now wrong about it. Answer
  with the 409 body instead (`accountDocWriteResponse`'s `storedDiffers`).
- After a 409 it merges the body three ways and may retry, at most
  `maxConflictRetries` times.
- An open question (`ask`) keeps its own idea of the base. Check which base
  Save and later reads use while it is open (`askBaseOf`).

## 3. Walk it through more than one step

For each actor in 1, trace on paper:

- two saves in a row (the second save starts from whatever the first left behind);
- a refresh or reload between them;
- a sign-out, a guest edit, then a sign-in.

A fix that only holds for one step is not a fix.

## 4. Changing a limit, schema or request field

- What does `main`'s parser do with the new data? (It may truncate, drop or
  reject it, and then save the result back.)
- What does the new server do with `main`'s requests? (Fields will be missing;
  lists will be cut down.)
- Data an old client cannot show must survive that client's saves. See
  `goalLimit` / `goalsForClientWrite` for the pattern: the client says what it
  can show, and the server treats a client that says nothing as the old one.
- Draft a Proposed ADR in `adr/` if this sets a rule for future changes.

## 5. Prove it before calling it done

- Add a scenario test that replays the exact sequence from 3 (see
  `src/lib/sync/goals-legacy-client.test.ts` for an old client on the real engine).
- Run the fuzz tests: `src/lib/sync/goals.fuzz.test.ts` (removals, cap, old
  tab, guest) and `src/lib/sync/synced-doc.fuzz.test.ts` (interleavings). Add
  any new actor or operation the change introduces to the goals fuzz.
- Break the fix on purpose and confirm a test fails. For the fuzz, run
  `FUZZ_COUNT=1 FUZZ_RUNS=150` and check that the failure is common enough
  for the default run count to catch it.
- Run `pnpm test:unit` and `pnpm check`.

## Known gap

The goals fuzz puts the old tab on its own device. An old and a current tab on
the same device share storage, and the old tab can store its cut-down list
there. That case is not handled.
