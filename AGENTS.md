# AGENTS.md

Guidance for coding agents working in this repo. This is the canonical agent guide: `CLAUDE.md` only imports it (`@AGENTS.md`), so edit here. Keep it under 12 KB: it loads into every thread, so details go in the files below.

**Read before you work on:**

- [`ARCHITECTURE.md`](ARCHITECTURE.md): any new route, page, store or module, board/solver changes, or where code goes. Update it when architecture changes (layout, lanes, recipes).
- [`docs/ui.md`](docs/ui.md): anything visible (colors, controls, text, nav, modals, or the Abyss, Stygian, Audit and Inventory pages).
- [`docs/server.md`](docs/server.md): caching, rate limits, sign-in, per-user tables, deploys, backups or asset URLs.
- [`docs/tasks/TEMPLATE.md`](docs/tasks/TEMPLATE.md): handing a task to another agent.

**Decisions (`adr/`, tracked):** every architectural rule should trace to an ADR in `adr/`. When a change would set or alter a convention, draft a **Proposed** ADR (copy `adr/template.md`) and say so — only the owner marks it **Accepted**. Don't treat a rule as settled law if no accepted ADR backs it; if a rule here has none, flag it rather than enforcing it in CI.

**Writing:** use the `humanizer` skill, if you have it, for docs, READMEs, patch notes and other longer text. Keep facts, commands and the owner's voice. In anything players see, use words a new player would know.

## Commands

```bash
pnpm dev                 # vite dev server
pnpm app:dev             # app-pages/ preview
pnpm build               # production → build/
pnpm check               # svelte-check + TypeScript
pnpm check:watch
pnpm update-types        # HUMAN ONLY — agents must never run this (see Hard rules)
pnpm test:unit           # all unit tests
pnpm exec playwright test
pnpm test                # unit + Playwright
```

**Which to run:** `pnpm check` and `pnpm test:unit` for any code change. Add Playwright for changes to pages or to routes they call.

**Without `.env`** `pnpm check` and `pnpm test:unit` work as they are. `pnpm build` and Playwright also need these two placeholders; the whole suite passes with them. Signing in and real data need the owner's `.env`.

```powershell
$env:PUBLIC_SUPABASE_URL = "http://127.0.0.1:9"; $env:PUBLIC_SUPABASE_KEY = "placeholder"
```

Playwright: `tests/`; CI: `.github/workflows/playwright.yml` (typecheck, unit, Playwright; `deploy.yml` waits for it). Local usually `vite dev`; CI serves `node build`. Set `PLAYWRIGHT_E2E=1` for SSR fixtures (`src/lib/e2e/`). Extend `src/lib/boards/solver.test.ts` when changing ranking/fallback.

Hooks (ADR-0019, Proposed): `agent-hooks/` blocks edits to `database.types.ts`, formats edited files, and typechecks before an agent finishes. `.claude/settings.json` (Claude Code) and `.codex/hooks.json` (Codex) only wire them up; keep logic in the scripts. Codex skips them until the owner trusts them with `/hooks`, and again after that file changes.

Agent shells (Cursor, Claude Code sandboxes) redirect `PLAYWRIGHT_BROWSERS_PATH` to an often-empty temp cache. Browsers are already installed in the user's default location — point at it instead of running `playwright install`:

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH = "$env:LOCALAPPDATA\ms-playwright"
```

## Prove logic changes

ADR-0035. For solvers, costs, parsers, import/export, merges and other pure logic. Not for markup, styling or simple routes.

1. Before editing, write the rule that must always hold, in one sentence ("if a full board exists, the solver returns one").
2. Test the rule on seeded random inputs (`src/lib/testing/prng.ts`), next to the example tests. Compare with a slow, obvious version where there is one. `boards/solver.fuzz.test.ts` is the pattern.
3. For a bug, see the test fail before you fix it.
4. When it passes, break the code on purpose and check that a test fails. If none does, fix the test.
5. Report the rule, what you broke and which test caught it. A written argument that the code is correct is not proof.

If a rule fails on old code, report it. Never loosen a rule to make it pass.

## Parallel work

Proposed, ADR-0029.

- One task per thread, one worktree per parallel task, at most 3 at once.
- Branches start from `develop` and PRs target `develop`. GitHub's default is `main`, so choose `develop` yourself.
- Parallel tasks never change the same files. Dependent tasks run in order.
- One task at a time may change lockfiles, `AGENTS.md`, migrations, shared types or synced account data.
- Stay within the brief's files. If that isn't possible, stop and report.
- The brief (`docs/tasks/TEMPLATE.md`) carries all needed context. Delegate once, then review the diff once.
- Small fixes don't need a plan or delegation.
- Playwright always uses port 5173: run it in one worktree at a time. Don't set `PLAYWRIGHT_E2E` locally then, or it may reuse another worktree's server.

## Environment

Declare app env in `src/env.ts` and import it from `$app/env/public` or `$app/env/private`. Kit config lives in `vite.config.ts` (`sveltekit()`). In-repo imports use `#lib/...` with a file extension.

Required (see `.env.example`):

- `PUBLIC_SUPABASE_URL` / `PUBLIC_SUPABASE_KEY` — anon key (client-safe)
- `PRIVATE_SUPABASE_KEY` — service role (server only). Required outside `vite dev`; `supabaseServer.ts` falls back to anon only in dev
- `DATABASE_URL` — Postgres session pooler (5432) for Better Auth; RLS-bypass role (typically `postgres`)
- `BETTER_AUTH_SECRET`, `GOOGLE_*`, `DISCORD_*`
- `BETTER_AUTH_URL` — public app URL at runtime (compose). Prefer explicit Better Auth `baseURL` when editing auth

Optional: `VALKEY_URL` / `REDIS_URL`, `PUBLIC_SENTRY_DSN`, Grafana OTLP vars, `METRICS_TOKEN` (Bearer for `/metrics`; Prometheus credentials_file).

Never commit, print or log a secret. The owner can copy `.env` into a worktree with the "Copy .env" action (`pnpm worktree env`, production keys left out); agents never run it unless the owner asks.

## Hard rules

- The browser never calls Supabase PostgREST — only Kit APIs + Better Auth’s `pg` pool.
- **RLS:** enabled on sensitive tables with **no policies** → deny `anon`/`authenticated` via PostgREST. Access only via service-role `serverDb` and Better Auth’s `DATABASE_URL` pool. Do not add broad `USING (true)` policies. Never expose the service role to the client.
- **Per-user data:** always gate on `locals.user` and scope by session id. A new per-user table needs its delete added to `deleteAccountRows()` (`server/account-deletion.ts`).
- **Never generate database types.** Agents must not run `pnpm update-types` / `supabase gen types`, and must not hand-edit `src/lib/types/database.types.ts`. It is generated against a live Supabase project the agent cannot verify, so regenerating can silently add or drop schemas and churn unrelated definitions. If a finding asks for regenerated types (e.g. `PostgrestVersion`, excluded schemas), skip it and say the owner must run `pnpm update-types`.
- Features needing new columns / RPCs stop at the type gate: `pnpm update-types` is the owner's step. Migrations in `migrations/` run in CI: on staging when `develop` is pushed, and on production in the deploy from `main`, before the new version goes live. Never apply one by hand. Until generated types land, model the shape in `definitions.ts` or a narrow local type.
- Don’t hand-edit `materialKey.ts`, `weapon-index.json` or `weapon-refinements.json` (`pnpm data:split-weapons` writes the last two).
- **Synced account data** (`src/lib/sync/**`, roster and goals): follow `.claude/skills/sync-change/SKILL.md` before editing and before calling it done.
- Keep every upstream deadline (`withDeadline`, `withinOr`): an unbounded stalled query hangs the whole route.
- Don’t put `/api/static` on layout SSR.

## Code shape

Full rules and examples: `ARCHITECTURE.md`, "Code shape in detail".

- A new module goes in its domain folder under `src/lib` with its test beside it. A component past ~500 lines splits into a kebab-case child folder plus tested pure-logic modules. No `#lib` barrels.
- **Route handlers** are a sequence of requirements, then a response: bad input → a `require*` validator (400), a DB error → `assertNoDbError` (generic 500), a CDN failure → `loadFromCdn` (502). No hand-rolled error mapping, `typeof` checks or cache plumbing in the handler.
- **Components:** props → `$derived` → markup. Lazy-equipment reactivity belongs in leaf components.
- **Stores:** one module per concern; invalidate owned/nearmiss only after a successful roster commit.

## Adding a feature

A second path for boards, equipment, inventory slices or auth-scoped data is a regression even when the feature works. Before writing a route or page, name the lane and use its single entry point. Conditions for each are in `ARCHITECTURE.md`, "Lanes in detail".

- **Boards + versions** → `ensureStaticBoards()`. Never re-derive SWR staleness or version rollover in a page.
- **Imaginarium Theater** → `theaterReadiness()`, `theater-view.ts`. Never hardcode a season or cast size.
- **Live Stygian** (ADR-0040) → `liveStygianBoard` only on the Stygian board.
- **Predicted Abyss teams** (ADR-0024, Proposed) → `abyssForecastBoard`; only the Abyss page reads it.
- **Weapon / artifact data in UI** → `useWeapon()` / `useEquipmentData()`, never `weaponByKey` or `equipmentVersion`. Icons: `weaponIconSrc`.
- **Roster-keyed DB read** → `require*` validation, then `cachedRosterRpc`.
- **Public CDN JSON** → a `#lib/server/*` loader, then `loadFromCdn` in the route.
- **Auth-scoped DB access** → `requireUser` + `assertNoDbError`; rows stay scoped to that id.
- **Client roster save** → `rosterSync().commit(...)`; pages read `charactersOwned`. Goals → `goalsSync()`; imports → `goalsAfterRoster()`.
- **Ignored characters** (ADR-0042, Proposed) → `useIgnored()`; sign-out buttons call `signOut()` (`app/sign-out.ts`).
- **Owned materials** (ADR-0044) → `useOwnedMaterials()`; imports attach them to the roster save.
- **GOOD inventory** → `loadRosterWeapons()` / `loadRosterArtifacts()`, never in bootstrap. A roster-only Save must omit `weapons` / `artifacts`.
- **Companion app** (ADR-0028/0031, Proposed) → The app gets an app key through [`/connect`](docs/sync-connect.md) (ADR-0037). Use `requireAppKeyUser` for [uploads](docs/sync-upload.md), [battle records](docs/sync-battle-records.md), [materials](docs/sync-materials.md), [planner reads and edits](docs/sync-goals.md), [achievements](docs/sync-achievements.md), [endgame](docs/sync-endgame.md) and [characters](docs/sync-characters.md). The Achievements and app pages are dev-only until release.
- **Recommended artifacts** (ADR-0025 and ADR-0027, Proposed) → `recommendedSets()`, `mainStatOptions()`, `substatOptions()`. Don't read `builds.sets` or `builds.main_stats`.
- **Owned-character sets** → `ownedGoodKeys` / `ownedNameIds`.
- **Characters table on the server** → `loadCharacters()`.
- **Equipment base stats** → `ensureBaseStatData()`. **Refinement text** → `ensureWeaponRefinements()`.
- **GOOD key/name comparison** → `foldGoodKey()`.
- **Modals and sheets** → `ModalSheet.svelte`, never a copied shell.

If something genuinely needs a new boundary, extract the named helper _in the same change_; don't leave the one-off in the page and don't record it here as an exception.

## UI

Full rules: `docs/ui.md`.

- **Show, don't tell** (ADR-0021): default to no explanatory text. One short sentence at most; a test caps static UI text at 20 words.
- **Never yellow/gold text on black**; use the foreground color. Text under 18px is white (`--foreground-*`); larger text and fills are warm (`--display-*`). On controls, gold is only for a view's one primary action or an intentional accent (ADR-0012, Proposed).
- Use the tokens and shared classes in `src/app.css` and `src/lib/ui/tokens.css`. Don't redeclare or locally restyle them.
- Nav comes from `navSections` (ADR-0017). Link to a character with `characterHref()` (ADR-0026, Proposed).
