# ADR-0029: Agents work in parallel from written briefs

- **Status:** Proposed
- **Decider:** repo owner
- **Enforced by:** review only; `t3.json` sets the worktree default

## Context

Claude and Codex both work on this repo through T3 Code, sometimes at once. Two
agents in one checkout overwrite each other, and a new thread knows nothing of
the conversation that led to it. `AGENTS.md` had grown to 27 KB and loads into
every thread.

## Decision

- One task per thread. Parallel tasks each get a worktree, at most 3 at once,
  and never change the same files. Dependent tasks run in order.
- Lockfiles, `AGENTS.md`, migrations, shared types and synced account data
  belong to one task at a time.
- A task is handed over with a brief from `docs/tasks/TEMPLATE.md`. The agent
  stays within its files, or stops and reports.
- Branches start from `develop` and PRs target `develop`.
- `AGENTS.md` stays under 12 KB: commands, hard rules and entry points. Details
  live in `ARCHITECTURE.md`, `docs/ui.md` and `docs/server.md`.
- New worktrees don't get `.env` automatically.

The companion app's repo follows the same rules.

## Consequences

- Each worktree needs its own `pnpm install` before the agent starts.
- Without `.env`, the typecheck and unit tests work. The build and Playwright
  need two placeholder values (`AGENTS.md`). Signing in and real data don't work.
- GitHub's default branch is `main` and `t3.json` can't set a base, so whoever
  starts a thread has to choose `develop`.
- Playwright uses a fixed port, so only one worktree can run it at a time.
- `pnpm worktree` still copies `.env`. It stays the owner's tool.
- Part of `docs/` is now tracked; the rest stays local.
