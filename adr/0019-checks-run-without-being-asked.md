# ADR-0019: Checks run without being asked

- **Status:** Proposed
- **Decider:** repo owner
- **Enforced by:** tooling (`.github/workflows/`, `agent-hooks/`)

## Context

CI never ran `pnpm check`, and `deploy.yml` started on every push to `main`
without waiting for the test workflow. Agents were told to typecheck, format
and leave `database.types.ts` alone, but nothing made them.

## Decision

- **CI:** `playwright.yml` runs the typecheck, unit tests and Playwright. Pull
  requests into `main` run it directly. `deploy.yml` calls it on pushes to
  `main`, and every deploy job needs it to pass.
- **Agent hooks:** plain Node scripts in `agent-hooks/` hold the logic. They
  refuse edits to the generated types, format each edited file, and typecheck
  before the agent finishes. `.claude/settings.json` and `.codex/hooks.json`
  only wire them up. `lib.mjs` reads the different ways the tools name edited
  files, so another agent tool needs wiring and at most a new case there.
- CI is the gate. Hooks give earlier feedback and cover only file-edit tools,
  not files changed through a shell.

## Consequences

- A deploy starts later, by the length of the test run. A flaky test can block
  one; re-run the failed job.
- A turn that changes code takes longer to finish, by one typecheck. Turns that
  change no code skip it.
- Files that were never formatted get reformatted in full on their first edit.
