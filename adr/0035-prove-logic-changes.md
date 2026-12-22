# ADR-0035: Logic changes are proved by tests that can fail

- **Status:** Accepted (2026-12-21)
- **Decider:** repo owner
- **Enforced by:** review only; the solver rules by
  `src/lib/boards/solver.fuzz.test.ts`

## Context

Agents write most of the code and its tests. Example tests check the cases the
author thought of, so they share the author's blind spots. The board solver had
over 1,200 lines of them, yet all four solvers could leave a slot empty when a
full board existed. Comparing them with an exhaustive search on random team
pools found it in minutes: on the unfixed code, about 7% of the Stygian pools that had
a full board failed.

The sync engine already worked this way (`src/lib/sync/*.fuzz.test.ts` and the
sync-change checklist).

## Decision

A change to pure logic (solvers, costs, parsers, import/export, merges) comes
with a rule that must hold for every input. The rule is tested on seeded random
inputs, against a slow and obvious version where one exists. The agent then
breaks the code on purpose and checks that a test fails. The steps are in
`AGENTS.md`, "Prove logic changes".

We don't use formal proof tools (Lean, Dafny). They need the code rewritten or
modelled in another language, and a proof is only as good as its written spec.

## Consequences

- Logic changes take longer, and the random tests add a few seconds to
  `pnpm test:unit`. Keep each file to about two seconds.
- Runs use fixed seeds, so a failure repeats and CI doesn't flake. A rare bug
  can still slip past the default run count; raise it once when changing the
  logic.
- Markup, styling and simple routes are exempt. Playwright covers those.
