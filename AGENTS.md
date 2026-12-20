# AGENTS.md

Guidance for coding agents working in this repo. This is the canonical agent guide: `CLAUDE.md` only imports it (`@AGENTS.md`), so edit here. When architecture changes, also update the human-facing `ARCHITECTURE.md` (layout, lanes, recipes).

**Decisions (`adr/`, tracked):** every architectural rule should trace to an ADR in `adr/`. When a change would set or alter a convention, draft a **Proposed** ADR (copy `adr/template.md`) and say so — only the owner marks it **Accepted**. Don't treat a rule as settled law if no accepted ADR backs it; if a rule here has none, flag it rather than enforcing it in CI.

## Commands

```bash
pnpm dev                 # vite dev server
pnpm build               # production → build/
pnpm check               # svelte-check + TypeScript
pnpm check:watch
pnpm update-types        # HUMAN ONLY — agents must never run this (see Types)
pnpm test:unit           # all unit tests (globs *.test.mjs + src/**/*.test.ts)
pnpm exec playwright test
pnpm test                # unit + Playwright
```

Playwright: `tests/`; CI: `.github/workflows/playwright.yml` (typecheck, unit, Playwright; `deploy.yml` waits for it). Local usually `vite dev`; CI serves `node build`. Set `PLAYWRIGHT_E2E=1` for SSR fixtures (`src/lib/e2e/`). Extend `src/lib/boards/solver.test.ts` when changing ranking/fallback.

Hooks (ADR-0019, Proposed): `agent-hooks/` blocks edits to `database.types.ts`, formats edited files, and typechecks before an agent finishes. `.claude/settings.json` only wires them up; keep logic in the scripts.

Agent shells (Cursor, Claude Code sandboxes) redirect `PLAYWRIGHT_BROWSERS_PATH` to an often-empty temp cache. Browsers are already installed in the user's default location — point at it instead of running `playwright install`:

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH = "$env:LOCALAPPDATA\ms-playwright"
```

## Environment

Declare app env in `src/env.ts` and import it from `$app/env/public` or `$app/env/private`. Kit config lives in `vite.config.ts` (`sveltekit()`). In-repo imports use `#lib/...` with a file extension.

Required (see `.env.example`):

- `PUBLIC_SUPABASE_URL` / `PUBLIC_SUPABASE_KEY` — anon key (client-safe)
- `PRIVATE_SUPABASE_KEY` — service role (server only). Required outside `vite dev`; `supabaseServer.ts` falls back to anon only in dev
- `DATABASE_URL` — Postgres session pooler (5432) for Better Auth; RLS-bypass role (typically `postgres`)
- `BETTER_AUTH_SECRET`, `GOOGLE_*`, `DISCORD_*`
- `BETTER_AUTH_URL` — public app URL at runtime (compose). Prefer explicit Better Auth `baseURL` when editing auth

Optional: `VALKEY_URL` / `REDIS_URL`, `PUBLIC_SENTRY_DSN`, Grafana OTLP vars, `METRICS_TOKEN` (Bearer for `/metrics`; Prometheus credentials_file).

## What this app is

SvelteKit 3 team finder for **Spiral Abyss** (2 halves) and **Stygian Onslaught** (3 fields), plus pulls, character kits/builds, investment sims, and tierlist. Roster: `localStorage` first; on login, empty cloud uploads local, differing cloud prompts use-cloud vs upload-local. Browser never calls Supabase PostgREST — only Kit APIs + Better Auth’s `pg` pool.

### Data flow

```
Supabase
  ├─ layout SSR             → characters + version numbers (not /api/static)
  ├─ GET  /api/static       → meta teams, enemies, schedules
  │                           CF 5m + route-local L1 15m SWR (+ Valkey L2)
  ├─ POST /api/teams        → roster-filtered lists (rpcCache)
  ├─ POST /api/nearmiss     → pull suggestions (rpcCache)
  ├─ GET  /api/tierlist     → tiers (route-local L1 SWR + Valkey)
  ├─ GET  /api/investment   → CDN investment JSON (L1; also team-config / Valkey)
  ├─ GET  /api/character-index, /api/character-kit/[nameId],
  │       /api/character-summary/[key], /api/tcg-cards, /api/emotes, /api/upgrade-costs
  │                           → public CDN JSON via #lib/server/* loaders + loadFromCdn
  │                             (upgrade-costs merges live+beta)
  ├─ GET  /api/character-analytics?nameId&mode → per-character usage series + top teams
  │                             (public meta, route-local L1/Valkey)
  ├─ GET  /api/theater      → newest Imaginarium Theater seasons (public CDN JSON)
  ├─ GET  /api/stygian-enemy-teams?enemyId → historical top teams per boss
  ├─ POST /api/stygian-cheap-clears  → owned Stygian teams × clears, cost/time frontier
  ├─ POST /api/stygian-clear-videos  → clear videos for team×boss pairs
  ├─ GET/POST/DELETE /api/roster → auth-gated characters slice
  ├─ GET  /api/roster/weapons   → auth-gated GOOD weapons (lazy)
  ├─ GET  /api/roster/artifacts → auth-gated GOOD artifacts (lazy)
  ├─ GET/POST/DELETE /api/sync/key → auth-gated sync key for a companion app (ADR-0028, Proposed)
  ├─ POST /api/sync/upload → whole-account GOOD capture; gated by the sync key, never a session
  ├─ GET/POST/DELETE /api/calculator-goals → auth-gated upgrade-goal sync (mirrors /api/roster)
  ├─ GET  /api/asset-proxy?u= → same-origin image proxy (allowlisted host) for html-to-image
  ├─ GET/POST /api/research → dev only (404 in production)
  ├─ POST /api/account-deleted → does this account still exist (lost deletion reply)
  ├─ GET  /api/health       → readiness
  └─ /api/auth/[...all]     → Better Auth

CDN → kits/builds (/characters/[slug]), investment + sims (/teams, /teams/configs/[slug];
      /team-configs/[slug] only redirects there)
```

Client bootstrap (`bootstrapClient` on layout mount): seed versions → warm `ensureStaticBoards()`; it does not touch the roster. Roster: the root layout (`src/routes/+layout.svelte`) points `rosterSync()` at the session with `setAccount` and fills the roster stores with `feedRosterStores()` (upload if missing; conflict popup if local≠cloud). Owned teams lazy via `ensureTeamsOwned` on Abyss / Stygian / Pulls. Investment via `loadInvestment()` on Teams / character sim tabs only. GOOD weapons / artifacts via `loadRosterWeapons()` / `loadRosterArtifacts()`, on demand from the pages that need them (never bootstrap).

Abyss/Stygian **page** SSR is SEO-only. `+layout.ts` rebuilds `Map<string, Character>` after serialization.

**Version rollover:** layout versions can advance while `/api/static` is SWR-stale. `ensureStaticBoards` busts once; if still stale, seeds with the payload’s own version stamps and retries on 30s backoff — never pretends layout versions matched a stale body.

### Caching (`src/lib/server/cache.ts`)

- `LRUCache` — per-process L1, TTL, singleflight (not cross-worker)
- Valkey L2 when `VALKEY_URL` / `REDIS_URL` set (shared across pm2)
- `rpcCache` / `charactersCache`; keys via `buildRpcKey`
- `checkRateLimit(ip, budget)` — per-IP budgets via Valkey when configured, else in-process fallback: `api` 60/min (shared, `enforceApiRateLimit`), `publicRead` 600/min for cached public CDN JSON fetched per character (`enforcePublicReadRateLimit`; Proposed ADR-0013)
- `getClientIp` — `CF-Connecting-IP` in prod; XFF only outside production
- `serverDb` has a 20 s per-request deadline (`withDeadline` in `cdn-fetch.ts`, aborting with a final `AbortError` so postgrest-js does not re-send). Keep it: `getOrSet` coalesces callers behind one in-flight promise, so an unbounded stalled query hangs the whole route. Valkey commands are bounded the same way (1 s via `withinOr` in `server/bounded.ts`; a stall becomes a cache miss / in-process rate limit), and `LRUCache` warns on fills over 5 s with Valkey vs compute timings — check those logs first if a route stalls.

Route-local caches (not exported from `cache.ts`): `/api/static`, `/api/tierlist`, investment/team-config. Cold `/api/static` can take several seconds — don’t put it on layout SSR.

### Solver (`src/lib/boards/solver.ts`) + board helpers (`src/lib/boards/board-solutions.ts`)

Solver (client-side; pages memoize with `createMemo` + fingerprints):

1. Force each of top `CANDIDATE_DEPTH=20` as first pick
2. Slot-aware fill: best unused team × open slot by `usage × affinity` (`MIN_SLOT_RATE` = 10% hard floor — never seat below)
3. Pairwise preferred-slot swaps; score `0.6×min + 0.4×mean` (recomputed after swaps)
4. Fallback: owned-only, then missing budget 0→4. Incomplete boards are hidden; pages CTA to Pulls instead
5. Pins (ADR-0014, Proposed): every entry point takes optional `SlotPins` (slot → team_key), seated first and never moved by the swap pass. Pages show one board, not a pager: `buildEndgameBoard` (`endgame-board.ts`) turns a mode's `EndgameSolver` (`abyssEndgameSolver`, `stygianEndgameSolver`) plus pins into the current board, per-slot offers and "Your pick" / "Adjusted" marks. A team is offered only if pinning it still yields a complete board with no more missing characters than the best board (`board-pins.ts`)

Abyss filters `MIN_ABYSS_USAGE_TOTAL`; both modes require `usage_rate >= 0.1%`. Slot-rate and memo fingerprint helpers live in `board-solutions.ts`. Mode-specific markup (chamber strips vs field heroes) lives in `AbyssSolutionBoard.svelte` / `StygianSolutionBoard.svelte` and their child folders; shared slot UI (mode tabs, offers tray/sheet, mark tag) in `ui/components/endgame-board/`.

### Layout (`src/lib`)

Grouped by domain: `equipment/`, `roster/`, `planner/`, `boards/`, `characters/`, `investment/`, `research/`, `patch-notes/`, plus `stores/`, `server/`, `sync/`, `app/`, `ui/`, `api/`, `types/`, `data/`. Only cross-domain basics stay top-level (`utils`, `definitions`, `site`, `asset-urls`, `cdn-fetch`, `query-state`, `nav-history`, `auth-client`). Put a new module in its domain folder with its test beside it; file names keep their domain prefix (`#lib/equipment/equipment-data.js`), so module names in these docs still grep. A component past ~500 lines splits into a kebab-case child folder (`ui/components/roster-build-card/`, or beside the route for pages) plus tested pure-logic modules in its domain folder; the parent keeps its path and props.

### Stores (`src/lib/stores/`)

One module per concern: `preferences.ts`, `roster.ts`, `boards.ts` (static boards, `ensureStaticBoards()`, and `setVersionNumbers()` — the only public version setter, which also invalidates roster reads), `teams.ts` (owned + near-miss), `tierlist.ts`, and `versions.ts` (a leaf: module-level version ints, no reactions). No barrel; import the module you need. Request-id counters drop stale team/nearmiss responses. Invalidate owned/nearmiss only after a successful roster commit.

### Auth & DB security

Better Auth, Google + Discord only. Lazy `getAuth()`; `authHandle` sets `locals.user` / `locals.session`. Roster table `user_rosters` (FK to `user`, unique `user_id`) — always gate on `locals.user` and scope by session id. Account deletion goes through Better Auth's `deleteUser`, which first runs `deleteAccountRows()` (`server/account-deletion.ts`): one transaction for the app's rows and the user, so a new per-user table needs its delete added there. The `DELETE` account-doc routes only serve tabs still running older code.

**RLS:** enabled on sensitive tables with **no policies** → deny `anon`/`authenticated` via PostgREST. Access only via service-role `serverDb` and Better Auth’s `DATABASE_URL` pool. Do not add broad `USING (true)` policies. Never expose the service role to the client.

### UI conventions

- **Show, don't tell** (ADR-0021): default to no explanatory text. Use an icon, number or clearer label first; add a line only if a player would get something wrong without it. One short sentence, under 10 words if possible; a test caps static UI text at 20. Never repeat the heading, describe what's on screen or explain our method. A tooltip adds one fact the screen can't show.
- Tokens: `src/app.css`. Cream/neutral hairlines on `--background-mid`; gold (`--accent-1`) on page base or intentional accents.
- **Never yellow/gold text on black** (`--accent-1` on `--background-color`) — reads murky; use cream foreground. Patch-notes popup uses black page base (`--background-color`), not `--background-mid`.
- **Controls** (ADR-0012, Proposed): enabled = neutral `--control-fill` (hover `--control-fill-hover`), no gold outline; selected = cream fill with dark text or an accent underline; disabled = silver/cream. Gold (`--accent-1`) only for a view's one primary action or an intentional accent. Never low-opacity `--accent-3` or washed gold borders — murky on dark. Older gold-bordered controls move over when touched.
- Shared text utilities in `app.css`: `.section-title`, `.section-lede`, `.meta-name`, `.meta-build`, `.meta-sub` — do not redeclare these in component `<style>` blocks.
- Page chrome also global: `.page-title`, `.page-meta`, `.page-meta-sep`, `.page-head-text`, `.back-link`. Only `.page-head` layout is per-page (column vs. space-between row, `pulls` adds a rule). Pages needing a meta _row_ add just `display: flex` + gap on top of `.page-meta`. The mixed-case character hero uses `.hero-title`, not `.page-title`.
- Cream text links on dark surfaces use the shared `.text-link` class (resting underline) instead of gold. `.board-section` (padded panel section, with `.board-section .section-title` spacing) is shared chrome in `app.css` — don't redeclare it.
- Abyss: both halves in the DOM (stack mobile, side-by-side desktop).
- Stygian: all three fields in the DOM; CSS grid stacks on small viewports. Primary actions on `pointerdown`; keyboard `click` only when `event.detail === 0`.
- Preload: `app.html` defaults to `tap`; Abyss/Stygian links use `hover` via `navSections`.
- **Nav** (ADR-0017): sections (currently Endgame, Account, Planner) are defined once in `navSections` (`ui/nav-links.ts`); the nav bar (with its hover row), phone drawer and on-page `SectionTabs` all read it. Add a page to the section whose question it answers; a new section needs a question the others don't cover. Settings holds preferences only: one page of sections (`routes/settings/sections/`), and `settingsLinks` feeds its index and the avatar menu.
- **Character view** (ADR-0026, Proposed): `routes/characters/CharacterPane.svelte` is the only one; the drawer and `/characters/[slug]` both render it. Link to a character with `characterHref()` (`characters/character-href.ts`), which opens the drawer.
- Build Audit (ADR-0016, Proposed): slim ranked list + detail. Selection is `?c=`, filter is `?show=` (shallow `goto`); wide screens show a sticky pane, narrow ones a `ModalSheet size="bottom"`. View logic in `roster/audit-view.ts`, set / main stat / ER goals in `roster/gear-goals.ts`; parts the roster has no data for (levels, weapon, artifacts) are left out, never graded as level 1 (`levelsKnownIn`); detail and filter tiles in `routes/tools/audit/audit-detail/`.
- Inventory follows the same grid + pane / bottom sheet pattern: `?tab=`, `?show=` (slot or weapon type), `?spare=1`, `?item=` (index in the bag). Open and close a pick in the URL with `openPick` / `closePick` (`ui/url-pick.ts`), so no dead Back press is left behind. View logic in `roster/inventory-view.ts`; tile, detail and filters in `routes/inventory/inventory-view/`.

### Code shape

Surfaces read top-down as named intentions; mechanism lives in the module that owns it. Extract to encode an invariant, not to shorten two lines.

**Route handlers** are a sequence of requirements, then a response. Errors become responses through the shared helpers, not ad hoc in the handler: bad input → a `require*` validator (400), a DB error → `assertNoDbError` (logged server-side, generic 500), a CDN failure → `loadFromCdn` (502). That keeps one policy per failure type and stops error details leaking to clients. So no hand-rolled error mapping (a `catch` that returns `err.message` or picks its own status), `typeof` checks, or cache plumbing in the handler. A `try` is fine when it isn't error _policy_ — e.g. the health probe reporting "degraded", or best-effort cleanup like cancelling a response body:

```ts
await enforceApiRateLimit({ request, getClientAddress });
const body = await requireJsonObject(request);
const characters = requireCharacterNameIds(body.characters);
await requireSupportedAbyssAndStygianVersions(abyssVersion, stygianVersion);
const rows = await cachedRosterRpc({
  cacheName,
  versionNumber,
  characters,
  run,
});
return Response.json({ rows });
```

Server helpers: `server/rate-limit.ts` (`enforceApiRateLimit`), `server/validation/` (`core.ts`: `requireUser` / `assertNoDbError` / `requireJsonObject` / `requireFiniteInteger` / `requireNumberInRange` / `requireCharacterNameIds`; domain files `roster.ts` (`requireRosterEntries`, inventory), `goals.ts`, `stygian.ts`, `research.ts` — add a validator to its domain file), `server/version-validation.ts` (`requireSupported*`, cached version sets), `server/cached-rpc.ts` (`cachedRosterRpc` — key + `[]` fallback + generic 500), `server/cdn-proxy.ts` (`loadFromCdn` — generic 502 for CDN loaders; `PUBLIC_CDN_CACHE_HEADERS`). Keep short-circuits visible: the `isPlaywrightE2e()` early return stays in the handler.

- **Components:** props → `$derived` → markup. Lazy-equipment reactivity belongs in leaf components (`WeaponBadge`, `WeaponIcon`, `WeaponName`, `InvestmentCR`), each via `useWeapon` / `useEquipmentData` from `equipment-data.svelte.ts` — callers should not need `{#key $equipmentVersion}`.
- **Client save flows:** roster data has one entry point, the synced document `rosterSync()` in `src/lib/app/roster-sync.ts` (design: `docs/design/account-sync.md`). The root layout calls `setAccount`, `refresh`, `feedRosterStores`, `watchRosterConflicts`; roster edits (the Characters page's edit mode and drawer) save through `useRosterDraft` (`roster-draft.svelte.ts`), which wraps `rosterSync()`; pages read `charactersOwned`, which only this module feeds. Calculator goals use the same pattern via `goalsSync()` (`src/lib/app/goals-sync.ts`).
- **Algorithm cores stay imperative:** `greedyPass` in `solver.ts`, `LRUCache` internals. Loops/mutation are clearest and cheapest there; keep only the _public_ surface declarative (`solveStygian`, `cache.getOrSet`, `placement.commit(team, slot)`).

### Adding a feature

Incremental work inside an existing lane is cheap; a second way to do something already solved is expensive forever. So before writing a route or page, name the lane and use its single entry point:

- **Boards + versions that agree** → `ensureStaticBoards()`. Never re-derive SWR staleness or version rollover in a page.
- **Imaginarium Theater** → `theaterReadiness()` for who can join, `theater-view.ts` for what the page shows (both in `roster/`). Season data comes from the pipeline's extractor; never hardcode a season or cast size.
- **Predicted Abyss teams** (ADR-0024, Proposed) → `abyssForecastBoard`, filled from `/api/static` while a new Abyss has no usage data. Only the Abyss page reads it.
- **Weapon / artifact data in UI** → `useWeapon()` / `useEquipmentData()`. Pages don't touch `weaponByKey` or `equipmentVersion`; "is an icon displayable" is `weaponIconSrc`.
- **Roster-keyed DB read** → `require*` validation, then `cachedRosterRpc`.
- **Public CDN JSON** (investment, character index/kit/summary, TCG cards, emotes, upgrade costs, Theater seasons) → fetch + L1/Valkey in a `#lib/server/*` loader, then `loadFromCdn` in the route. No route-file fetching or hand-rolled error mapping; a 404 for a missing entry stays in the handler.
- **Auth-scoped DB access** → `requireUser` + `assertNoDbError`; rows stay scoped to that id.
- **Client roster save** → `rosterSync().commit(...)`; pages read `charactersOwned`. Calculator goals → `goalsSync()`. An import updates character goals through `goalsAfterRoster()` (`planner/goals-from-roster.ts`).
- **GOOD inventory slices** → `loadRosterWeapons()` / `loadRosterArtifacts()` (`roster-inventory.ts` client module), on demand from the pages that need them (never bootstrap). Bootstrap still only loads the characters roster. `/inventory` browses the bag read-only (equip UI later). Import POST may include `weapons` / `artifacts`; roster-only Save must omit those keys so other columns stay.
- **Companion app upload** (ADR-0028, Proposed) → `POST /api/sync/upload`: `requireSyncKeyUser`, `requireCapture`, then `saveCapture()` and `saveCaptureGoals()` (`server/capture-upload.ts`). No other route accepts a sync key.
- **Recommended artifact sets** → `recommendedSets()` in `characters/character-builds.ts` (sets compared within each team, no default set; 2pc + 2pc pairs list every interchangeable set; ADR-0025, Proposed). Don't read `builds.sets` in UI or audit code.
- **Recommended main stats** → `mainStatOptions()` in the same module (either crit circlet, unless CRIT Rate is for a Favonius weapon or the set already grants it). Don't read `builds.main_stats` for what passes or what to show.
- **The game's own recommended artifacts** → already in `recommendedSets()` / `mainStatOptions()` and `substatOptions()` (ADR-0027, Proposed): after ours, marked `inGame`. The data is `game-builds.json`, attached as `game_build` by `withGameBuild()` (`server/game-builds.ts`) and written only by the pipeline. It may pass gear in the audit, never fail it.
- **Owned-character sets** → `ownedGoodKeys` / `ownedNameIds`.
- **Characters table on the server** → `loadCharacters()` (`src/lib/server/characters.ts`), the only loader for `charactersCache` (layout SSR and `/api/tierlist` both use it).
- **Equipment base stats** (character/weapon bases, level curves, artifact main stats) → `ensureBaseStatData()` in `equipment-data.ts`, not auto-started; stat-sheet components use `useEquipmentData({ baseStats: true })`.
- **Weapon refinement text** → `ensureWeaponRefinements()`, started when a tooltip first opens (`HoverTooltip`'s `onopen`), read via `weaponRefinements()`. `weapon-index.json` / `weapon-refinements.json` are derived from the pipeline's `weapons.json` by `pnpm data:split-weapons`; never edit them by hand (a sync test fails when they drift).
- **GOOD key/name comparison** → `foldGoodKey()` in `src/lib/utils.ts` (loose form, next to `toGoodKey`).
- **Research rendering** → citation numbering + entity lookup helpers in `src/lib/research/research-answer.ts`. Research UI is dev-only; its sheets load via dynamic `import()` inside `{#if dev}` so production bundles never include them.

A change that adds a _second_ path for boards, equipment, inventory slices, or auth-scoped data is a regression even when the feature works.

When a feature feels novel, first ask whether it's another board mode, another investment list, another equipment leaf, or another roster-keyed RPC — if so, extend that module. If it genuinely needs a new boundary, extract the named helper _in the same change_; don't leave the one-off in the page and don't record it here as an exception.

Modals and sheets use `ModalSheet.svelte` (backdrop, focus trap, Escape, scroll lock, close-on-navigate); one fixed look on the page base; pick `size="dialog"` (32rem), `size="sheet"` (72rem × 88vh) or `size="bottom"` (phone sheet docked to the bottom edge), `size="side"` (the nav drawer) and `nested` for stacking — no per-modal chrome, never a copied shell. Back closes the top modal (ADR-0020, Proposed); pass `openInUrl` when opening it already pushes a URL (`?item=`), or Back takes two presses.

New UI fills existing chrome (global text utilities + page chrome; only `.page-head` layout is per-page). Don't redeclare or locally restyle shared classes to make one page work.

Features needing new columns / RPCs stop at the type gate: the migration and `pnpm update-types` are the owner's steps. Until generated types land, model the shape in `definitions.ts` or a narrow local type — never hand-edit `database.types.ts`.

### Module boundaries

- `equipment-data.ts` — dynamic import of weapons/artifact JSON + pure lookups (`weaponIconSrc`, `displayWeaponRefinement`, `formatInvestmentCR`, `weaponName`, `weaponStars`, `artifactSetName`, `artifactSetIconSrc`, `artifactPieceIconSrc`, `resolveWeaponKey`, `resolveArtifactSetKey`); second on-demand table group via `ensureBaseStatData()` (character/weapon bases, level curves, artifact main stats — not auto-started)
- `equipment-data.svelte.ts` — component entry: `useEquipmentData()` (load + track `equipmentVersion`) and `useWeapon(() => key)` (reactive `weapon` / `icon`)
- `is-new-character.ts` — keep bootstrap free of heavy client modules
- `src/lib/app/roster-inventory.ts` — `loadRosterWeapons()` / `loadRosterArtifacts()` (not layout SSR); pure inventory helpers (clone, equip lookups) live in `src/lib/roster/roster-inventory.ts`
- `src/lib/app/roster-sync.ts` — `rosterSync()`, the only feeder of `charactersOwned`; `src/lib/app/goals-sync.ts` — `goalsSync()` (same pattern)
- `src/lib/server/characters.ts` — `loadCharacters()`, only loader for `charactersCache`
- `src/lib/utils.ts` — `foldGoodKey()` (loose GOOD key/name comparison) next to `toGoodKey`
- `src/lib/research/research-answer.ts` — research citation + entity helpers (`citeTokens`, `citeDisplayNumbers`, `citeSupsHtml`, `indexResearchEntities`, `resolveGearEntity`, …); research UI dev-only, sheets dynamic-`import()`ed inside `{#if dev}`
- `src/lib/roster/good-export.ts` — rebuild `IGOOD` (`source: "Lightkeepers"`, no materials) from roster + slices
- Large surfaces still to split: `PlannerItinerary.svelte` (~1,000 lines), `BuildPanel.svelte` — prefer extraction over growing further
- Do not add an unused `#lib` barrel (`src/lib/index.ts` is not used)

### Types / observability / deploy

- Domain types in `definitions.ts`. Don’t hand-edit `materialKey.ts`.
- Dead-code audit: `knip.jsonc` (run `pnpm dlx knip@5`); it treats `src/lib/types/**` as a public contract with the gitignored `scripts/` pipeline.
- **Never generate database types.** Agents must not run `pnpm update-types` / `supabase gen types`, and must not hand-edit `src/lib/types/database.types.ts`. It is generated against a live Supabase project the agent cannot verify, so regenerating can silently add or drop schemas and churn unrelated definitions. If a finding asks for regenerated types (e.g. `PostgrestVersion`, excluded schemas), skip it and say the owner must run `pnpm update-types`.
- Sentry hooks; Prometheus `/metrics` rejects requests with `CF-Connecting-IP` (tunnel); internal scrape OK. Compose binds app to `127.0.0.1:3000` when published. Deploy fails unless `http://127.0.0.1:3000/api/health` returns 200. Patch notes publish as the last deploy job (`publish-patch-notes.mjs`): once per note, tracked by a marker in its GitHub Release.
- Database server: `db/bootstrap.sh` reconciles prod and staging Postgres on deploy and does not touch `.env` or data volumes. Nightly dumps stay in `backups/backup.sh`. `backups/restore-check.sh` restores the newest dump into a throwaway database every Monday and checks `user` and `abyss_versions`.
- Assets: `https://api.lightkeepers.moe/genshin/ui/{UI_*}.webp`; TCG `characters/{name_id}/card.webp`; fallback `src/lib/assets/default-avatar.jpg`.
