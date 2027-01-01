# Architecture

How Lightkeepers is put together, and where new code goes. The decisions
behind these rules, and their status, are in [`adr/`](adr/README.md). If you're adding
something, read **Lanes** and **Recipes** first: most work extends an existing
lane rather than opening a new one. The **in detail** sections are the full
rules; `AGENTS.md` has the short version. See also [`docs/ui.md`](docs/ui.md)
and [`docs/server.md`](docs/server.md).

## The app in one paragraph

A SvelteKit 3 app that suggests Genshin Impact endgame teams for **Spiral
Abyss** (2 halves) and **Stygian Onslaught** (3 fields) from the player's
roster, plus pull suggestions, character kits/builds, investment sims, a tier
list, and an upgrade planner. The roster lives in `localStorage` first; signing
in (Google/Discord via Better Auth) syncs it to Postgres. The browser never
talks to the database directly. Everything goes through the app's own `/api/*`
routes, so service keys and caches stay on the server.

## Layout

```
app-pages/           desktop Svelte pages and browser preview
src/
  routes/            pages + API routes (src/routes/api/*)
  lib/
    equipment/       weapon/artifact tables, build stats (lazy-loaded data)
    roster/          roster cards, inventory, GOOD import/export, audit grades + list/detail view
    planner/         upgrade goals, itinerary, upgrade costs
    boards/          team solver, board helpers, tier list, pull suggestions
    characters/      kits, builds, Traveler kits, rotations, TCG cards, emotes
    investment/      investment sims and build cards
    codes/           redemption codes: file format and which to show
    pulls/           wish history: UIGF and paimon.moe files, merging, pity and guarantee
    patch-notes/     patch-note catalog, clips + "seen" state (recorder: repo-root `patch-notes/recorder/`)
    stores/          client stores, one module per concern
    app/             client bootstrap, roster/goals sync, chunk recovery
    sync/            synced-document engine behind roster/goals sync
    server/          server-only: auth, DB, caches, CDN loaders, validation
    ui/              components (+ ModalSheet), icons, focus/scroll helpers
    api/  types/  data/  e2e/  assets/
    utils.ts definitions.ts site.ts asset-urls.ts cdn-fetch.ts
    query-state.ts nav-history.ts auth-client.ts   ← cross-domain basics only
tests/               Playwright end-to-end specs
```

A new module goes in its domain folder with its test beside it
(`foo.ts` + `foo.test.ts`). File names keep their domain prefix
(`#lib/equipment/equipment-data.js`), so they stay greppable.

When a component grows past ~500 lines, split it: child components go in a
kebab-case folder named after it (`ui/components/roster-build-card/`), or beside
the route for page files (`routes/tools/pulls/LedgerRow.svelte`); pure logic
moves to a tested module in the domain folder. The parent keeps its path and
props, so callers don't change. `RosterBuildCard`, `StygianSolutionBoard`,
`SummaryTool`, `CharacterBuildsPanel`, and the pulls and
planner pages follow this shape.

## Desktop pages

The companion bundles Planner (Goals and Audit), Endgame, Characters and Achievements from
`app-pages/` ([ADR-0038](adr/0038-app-pages-in-the-site-repo.md)). Run
`pnpm app:dev` to preview them with sample data, `pnpm app:check` to check
types and `pnpm app:build` to write the bundle to `app-pages/dist/`.

Set `APP_UI` to the absolute path of the companion's `app/ui/` to preview
its real window and build into `app/ui/pages/`. The companion pins a commit
of this repo. Players get changes when the pin moves and the app ships.

The pages can import domain folders, `utils`, `types` and `data` from `#lib`.
They can't reach stores, `app`, `api`, `server`, routes, sign-in or SvelteKit,
not even through another file; a test follows the imports. Most of `ui/` still
uses stores, so a component has to take its data as props before it is shared.

A page keeps what it last read, only in memory, and reads again on each visit
without redrawing what is equal (`src/newest.ts`). Anything of the player's is read
through `session.read()` (`src/session.ts`), which forgets it when the key or game
UID changes and waits until the new account's roster is uploaded.
Characters is read once ahead of its first visit, after the first page is drawn
(`session.ahead()`).

Colors come from `src/lib/ui/tokens.css`, which the site loads too, so a new
color goes there and not in a page. Sizes stay with each: 1rem is 14px in the
app's window and about 20px over the game.

## Data flow

```
Postgres (Supabase)
  ├─ layout SSR            → characters + current version numbers
  ├─ GET  /api/static      → meta teams, enemies, schedules (CDN + L1 + Valkey caches)
  │                          + predicted Abyss teams until usage data arrives
  ├─ POST /api/teams       → teams the roster can field
  ├─ POST /api/nearmiss    → pull suggestions
  ├─ GET  /api/tierlist    → tier list
  ├─ /api/roster, /api/roster/{weapons,artifacts,materials}, /api/calculator-goals
  │                        → sign-in-gated account data
  ├─ GET /api/achievements → in-game achievements from the companion app, sign-in-gated
  ├─ /api/sync/apps, /api/sync/app → connect the companion app from `/connect`, one app key per computer (ADR-0037)
  ├─ POST /api/sync/upload → a companion app's capture, gated by that key (ADR-0028)
  ├─ POST /api/sync/battle-records → teams read from the game, gated by the app key (ADR-0034, 0036)
  ├─ GET /api/sync/characters → every character, the player's own levels and gear, and suggested goals, gated by the app key
  ├─ GET /api/sync/achievements → achievements as the page shows them, gated by the app key
  ├─ GET /api/sync/endgame → the player's Abyss and Stygian boards and Theater cast, gated by the app key
  ├─ GET/POST /api/sync/materials → the materials the planner knows, and how many the player has, gated by the app key (ADR-0045)
  ├─ POST /api/sync/pulls → wish history for one game UID, gated by the app key (ADR-0049)
  ├─ GET /api/sync/goals   → planner goals and scoped totals, gated by the app key (ADR-0031)
  ├─ POST /api/sync/goals, GET /api/sync/goals/choices → one goal change, and what can be added; app keys only (ADR-0037)
  └─ /api/auth/*           → Better Auth

CDN (api.lightkeepers.moe) → kits, builds, investment sims, images
  └─ proxied by /api/investment, /api/character-*, /api/tcg-cards, /api/emotes, /api/upgrade-costs, /api/codes
```

On the client, `bootstrapClient` only seeds the version numbers and starts
`ensureStaticBoards()` to warm the meta boards. The roster is not bootstrapped
there: the root layout (`src/routes/+layout.svelte`) points `rosterSync()` at
the session with `setAccount` and fills the roster stores from its view with
`feedRosterStores()` — start there when tracing sign-in or changing roster
behavior. Everything heavier loads on demand from the page that needs it (owned
teams, investment data, GOOD inventory, equipment tables).

## Lanes: one entry point per concern

Each concern has exactly one way in. A second way to load the same thing is a
bug even if it works, because caches, versions and stores drift apart.

| Concern                            | Entry point                                                                                                  |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Meta boards + version numbers      | `ensureStaticBoards()` / `setVersionNumbers()` in `stores/boards.ts`                                         |
| Owned teams, near-miss pulls       | `ensureTeamsOwned()` / `ensureNearMissTeams()` in `stores/teams.ts`                                          |
| Weapon/artifact data in UI         | `useWeapon()` / `useEquipmentData()` (`equipment/equipment-data.svelte.ts`) + lookups in `equipment-data.ts` |
| Static game JSON (`src/lib/data/`) | only through `equipment/equipment-data.ts` (`game-builds.json`: `server/game-builds.ts`)                     |
| Achievements                       | `loadAchievements()` (`app/achievements.ts`), names from `achievementCatalog()` (`roster/`)                  |
| Roster reads/saves                 | read `charactersOwned`; save via `rosterSync().commit()` (`app/roster-sync.ts`)                              |
| Planner goals                      | `goalsSync()` (`app/goals-sync.ts`)                                                                          |
| Characters ignored in the audit    | `useIgnored()` (`app/ignored.svelte.ts`) over `ignoredSync()`; sign out with `signOut()` (`app/sign-out.ts`) |
| GOOD inventory                     | `loadRosterWeapons()` / `loadRosterArtifacts()` (`app/roster-inventory.ts`), on demand                       |
| Roster-keyed DB reads (server)     | `require*` validators → `cachedRosterRpc()`                                                                  |
| Public CDN JSON (server)           | a `#lib/server/*` loader → `loadFromCdn()`                                                                   |
| Signed-in DB access (server)       | `requireUser()` + `assertNoDbError()`                                                                        |
| Characters table (server)          | `loadCharacters()` (`server/characters.ts`)                                                                  |
| Modals and sheets                  | `ModalSheet.svelte`                                                                                          |
| Main nav, page tabs, phone drawer  | `navSections` in `ui/nav-links.ts` (ADR-0017)                                                                |
| Character view and links to it     | `CharacterPane.svelte`, `characterHref()` (ADR-0026)                                                         |

## Recipes

**Add an API route.** A handler reads as a list of requirements, then a
response. Errors become responses through shared helpers — `require*` (400),
`assertNoDbError` (logged, generic 500), `loadFromCdn` (502) — so each failure
type has one policy and error details never leak to clients. Don't map errors
by hand in a handler (a `try` for a health probe or best-effort cleanup is
fine), and no type checks or cache plumbing:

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

Validators live in `server/validation/` (`core.ts` for shared primitives, one
file per domain: `roster`, `goals`, `stygian`). Add yours to its
domain file.

**Proxy new CDN JSON.** Write a loader in `src/lib/server/` (fetch + L1/Valkey
cache), call it from the route through `loadFromCdn()`, and return
`Response.json(payload, { headers: PUBLIC_CDN_CACHE_HEADERS })`. A 404 for a
missing entry stays visible in the handler.

**Add a modal or sheet.** Wrap the content in `ModalSheet` — it owns the
backdrop, focus trap, Escape, the Back button (ADR-0020), scroll lock, and
transitions:

```svelte
<ModalSheet
  open={$fooOpen}
  onclose={() => fooOpen.set(false)}
  label="Foo"
  size="dialog"
>
  {#snippet head()}<h2 class="section-title">Foo</h2>{/snippet}
  …content…
</ModalSheet>
```

`size` is `"dialog"` (32rem) or `"sheet"` (72rem × 88vh); pass `nested` when it
opens over another modal. Pass `openInUrl` when opening it already
pushes a URL. There are no per-modal style overrides. If it's a
layout-level sheet, mount it with `<LoadOnFirstOpen>` so its code loads on first
open.

**Show a weapon or artifact.** Use the leaf components (`WeaponIcon`,
`WeaponName`, `WeaponBadge`, `WeaponTooltip`, `ArtifactIcon`) or `useWeapon()`.
They load the equipment tables lazily and re-render when data arrives — no
`{#key}` wrappers in the caller.

**Add a store.** Put it in the matching `stores/` module (or a new one for a new
concern). No barrel file: import the module you need.

**Add a test.** Name it `*.test.ts` next to the module; `pnpm test:unit` picks up
every `src/**/*.test.ts` automatically. Change the solver? Extend
`boards/solver.test.ts` and keep `boards/solver.fuzz.test.ts` passing. Logic
changes also need a rule tested on random inputs (`AGENTS.md`, "Prove logic
changes").

## Conventions

- **Imports:** in-repo imports use `#lib/...` with a file extension. Same-folder
  `./x` imports are fine; `../` out of a folder is not.
- **Components:** props → `$derived` → markup. Lazy-data reactivity lives in leaf
  components, not their callers.
- **Algorithms stay imperative inside** (`solver.ts`'s greedy pass, `LRUCache`),
  with a small declarative public surface.
- **Styling:** color tokens are in `src/lib/ui/tokens.css`; other tokens and
  shared classes are in `src/app.css` (`.section-title`,
  `.page-title`, `.text-link`, `.board-section`, …) — reuse them, don't redeclare
  them in a component. Panels are filled, without an outline; controls sit on a
  neutral `--control-fill`, not a gold outline (ADR-0012); never gold text on
  the black page background.
- **Generated files** — `src/lib/types/database.types.ts`, `materialKey.ts`, and
  `src/lib/data/weapon-{index,refinements}.json` — are never edited by hand.
  Weapon JSON is regenerated with `pnpm data:split-weapons` after the data
  pipeline refreshes `weapons.json`.

## Data flow in detail

SvelteKit 3 team finder for **Spiral Abyss** (2 halves) and **Stygian Onslaught** (3 fields), plus pulls, character kits/builds, investment sims, and tierlist. Roster: `localStorage` first; on login, empty cloud uploads local, differing cloud prompts use-cloud vs upload-local. Browser never calls Supabase PostgREST — only Kit APIs + Better Auth’s `pg` pool.

```
Supabase
  ├─ layout SSR             → characters + version numbers (not /api/static)
  ├─ GET  /api/static       → meta teams, enemies, schedules
  │                           CF 5m + L1 15m SWR (+ Valkey L2)
  ├─ POST /api/teams        → roster-filtered lists (rpcCache)
  ├─ POST /api/nearmiss     → pull suggestions (rpcCache)
  ├─ GET  /api/tierlist     → tiers (L1 SWR + Valkey)
  ├─ GET  /api/investment   → CDN investment JSON (L1; also team-config / Valkey)
  ├─ GET  /api/character-index, /api/character-kit/[nameId],
  │       /api/character-summary/[key], /api/tcg-cards, /api/emotes, /api/upgrade-costs
  │                           → public CDN JSON via #lib/server/* loaders + loadFromCdn
  │                             (upgrade-costs merges live+beta)
  ├─ GET  /api/character-analytics?nameId&mode → per-character usage series + top teams
  │                             (public meta, L1/Valkey)
  ├─ GET  /api/theater      → newest Imaginarium Theater seasons (public CDN JSON)
  ├─ GET  /api/codes        → redemption codes that work (public CDN JSON; L1 5m)
  ├─ GET  /api/stygian-enemy-teams?enemyId → historical top teams per boss
  ├─ POST /api/stygian-cheap-clears  → owned Stygian teams × clears, cost/time frontier
  ├─ POST /api/stygian-clear-videos  → clear videos for team×boss pairs
  ├─ GET/POST/DELETE /api/roster → auth-gated characters slice
  ├─ GET  /api/roster/weapons   → auth-gated GOOD weapons (lazy)
  ├─ GET  /api/roster/artifacts → auth-gated GOOD artifacts (lazy)
  ├─ GET/POST/DELETE /api/roster/materials → auth-gated owned amounts: load, undo a removal, remove (ADR-0044)
  ├─ GET/POST/DELETE /api/sync/apps → auth-gated connected computers; POST returns a one-time code (ADR-0037)
  ├─ POST/DELETE /api/sync/app → the app trades that code for an app key, or revokes it; no session
  ├─ POST /api/sync/upload → whole-account GOOD capture; gated by the app key, never a session
  ├─ POST /api/sync/battle-records → teams read from the game, gated by the app key (ADR-0034, 0036)
  ├─ GET /api/sync/characters → every character, the player's own levels and gear, and suggested goals, gated by the app key
  ├─ GET /api/sync/achievements → achievements as the page shows them, gated by the app key
  ├─ GET /api/sync/endgame → the player's Abyss and Stygian boards and Theater cast, gated by the app key
  ├─ GET/POST /api/sync/materials → the materials the planner knows, and how many the player has, gated by the app key (ADR-0045)
  ├─ POST /api/sync/pulls → wish history for one game UID, gated by the app key (ADR-0049)
  ├─ GET /api/sync/goals   → planner goals and scoped totals, gated by the app key (ADR-0031)
  ├─ POST /api/sync/goals, GET /api/sync/goals/choices → one goal change, and what can be added; app keys only (ADR-0037)
  ├─ GET/POST/DELETE /api/pulls   → auth-gated wish history per game UID; DELETE removes one UID (ADR-0043)
  ├─ GET  /api/battles → auth-gated saved endgame wins (ADR-0036)
  ├─ GET/POST/DELETE /api/calculator-goals → auth-gated upgrade-goal sync (mirrors /api/roster)
  ├─ GET/POST /api/audit-ignored → auth-gated list of characters the Build Audit ignores (ADR-0042)
  ├─ GET  /api/asset-proxy?u= → same-origin image proxy (allowlisted host) for html-to-image
  ├─ POST /api/account-deleted → does this account still exist (lost deletion reply)
  ├─ GET  /api/health       → readiness
  └─ /api/auth/[...all]     → Better Auth

CDN → kits/builds (/characters/[slug]), investment + sims (/teams, /teams/configs/[slug];
      /team-configs/[slug] only redirects there)
```

Client bootstrap (`bootstrapClient` on layout mount): seed versions → warm `ensureStaticBoards()`; it does not touch the roster. Roster: the root layout (`src/routes/+layout.svelte`) points `rosterSync()` at the session with `setAccount` and fills the roster stores with `feedRosterStores()` (upload if missing; conflict popup if local≠cloud). Owned teams lazy via `ensureTeamsOwned` on Abyss / Stygian / Pulls. Investment via `loadInvestment()` on Teams / character sim tabs only. GOOD weapons / artifacts via `loadRosterWeapons()` / `loadRosterArtifacts()`, on demand from the pages that need them (never bootstrap).

Abyss/Stygian **page** SSR is SEO-only. `+layout.ts` rebuilds `Map<string, Character>` after serialization.

**Version rollover:** layout versions can advance while `/api/static` is SWR-stale. `ensureStaticBoards` busts once; if still stale, seeds with the payload’s own version stamps and retries on 30s backoff — never pretends layout versions matched a stale body.

## Solver and board helpers

`src/lib/boards/solver.ts` and `src/lib/boards/board-solutions.ts`.

Solver (client-side; pages memoize with `createMemo` + fingerprints):

1. Force each of top `CANDIDATE_DEPTH=20` as first pick
2. Slot-aware fill: best unused team × open slot by `usage × affinity` (`MIN_SLOT_RATE` = 10% hard floor — never seat below)
3. Pairwise preferred-slot swaps; score `0.6×min + 0.4×mean` (recomputed after swaps). If no first pick filled every slot, `findFullBoard` (`full-board.ts`) searches every seating, so a full board is never missed. The top board's score can still be below the best possible
4. Fallback: owned-only, then missing budget 0→4. Incomplete boards are hidden except in Stygian Video clears (ADR-0040); pages CTA to Pulls instead. Without a saved roster, Abyss and every Stygian mode solve over every team as if the player owned everyone (`no-roster.ts`) and skip `/api/teams`; Stygian still asks for clears, with every character
5. Pins (ADR-0014, Proposed): every entry point takes optional `SlotPins` (slot → team_key), seated first and never moved by the swap pass. Pages show one board, not a pager: `buildEndgameBoard` (`endgame-board.ts`) turns a mode's `EndgameSolver` (`abyssEndgameSolver`, `stygianEndgameSolver`) plus pins into the current board, per-slot offers and "Your pick" / "Adjusted" marks. A team is offered only if pinning it still yields a complete board with no more missing characters than the best board (`board-pins.ts`)

Live Stygian (ADR-0040) uses the same cheap-clears lane with a schedule ID. Boss IDs match videos across cycles. Video clears shows partial boards in measured cycles too, still requiring usage there; `stygianClearedBosses` says which bosses anyone has cleared. Without usage, a Fearless clear at baseline makes a seat eligible. If the full solver fails, search every pair of fields, then single fields, minimizing total time at the best coverage. Offers must keep that coverage. Check each boss's clears independently of the roster so the board can distinguish missing videos from unavailable teams.

Abyss filters `MIN_ABYSS_USAGE_TOTAL`; both modes require `usage_rate >= 0.1%`. Slot-rate and memo fingerprint helpers live in `board-solutions.ts`. Mode-specific markup (chamber strips vs field heroes) lives in `AbyssSolutionBoard.svelte` / `StygianSolutionBoard.svelte` and their child folders; shared slot UI (mode tabs, offers tray/sheet, mark tag) in `ui/components/endgame-board/`.

## Modules and stores in detail

**Layout (`src/lib`).** Grouped by domain: `equipment/`, `roster/`, `planner/`, `boards/`, `characters/`, `investment/`, `pulls/`, `patch-notes/`, plus `stores/`, `server/`, `sync/`, `app/`, `ui/`, `api/`, `types/`, `data/`. Only cross-domain basics stay top-level (`utils`, `definitions`, `site`, `asset-urls`, `cdn-fetch`, `query-state`, `nav-history`, `auth-client`). Put a new module in its domain folder with its test beside it; file names keep their domain prefix (`#lib/equipment/equipment-data.js`), so module names in these docs still grep. A component past ~500 lines splits into a kebab-case child folder (`ui/components/roster-build-card/`, or beside the route for pages) plus tested pure-logic modules in its domain folder; the parent keeps its path and props.

**Stores (`src/lib/stores/`).** One module per concern: `preferences.ts`, `roster.ts`, `boards.ts` (static boards, `ensureStaticBoards()`, and `setVersionNumbers()` — the only public version setter, which also invalidates roster reads), `teams.ts` (owned + near-miss), `tierlist.ts`, and `versions.ts` (a leaf: module-level version ints, no reactions). No barrel; import the module you need. Request-id counters drop stale team/nearmiss responses. Invalidate owned/nearmiss only after a successful roster commit.

- `equipment-data.ts` — dynamic import of weapons/artifact JSON + pure lookups (`weaponIconSrc`, `displayWeaponRefinement`, `formatInvestmentCR`, `weaponName`, `weaponStars`, `artifactSetName`, `artifactSetIconSrc`, `artifactPieceIconSrc`); second on-demand table group via `ensureBaseStatData()` (character/weapon bases, level curves, artifact main stats — not auto-started)
- `equipment-data.svelte.ts` — component entry: `useEquipmentData()` (load + track `equipmentVersion`) and `useWeapon(() => key)` (reactive `weapon` / `icon`)
- `is-new-character.ts` — keep bootstrap free of heavy client modules
- `src/lib/app/roster-inventory.ts` — `loadRosterWeapons()` / `loadRosterArtifacts()` (not layout SSR); pure inventory helpers (clone, equip lookups) live in `src/lib/roster/roster-inventory.ts`
- `src/lib/app/roster-sync.ts` — `rosterSync()`, the only feeder of `charactersOwned`; `src/lib/app/goals-sync.ts` — `goalsSync()` (same pattern)
- `src/lib/server/characters.ts` — `loadCharacters()`, only loader for `charactersCache`
- `src/lib/utils.ts` — `foldGoodKey()` (loose GOOD key/name comparison) next to `toGoodKey`
- `src/lib/roster/good-export.ts` — rebuild `IGOOD` (`source: "Lightkeepers"`, no materials) from roster + slices
- Large surfaces still to split: `PlannerItinerary.svelte` (~780 lines), `BuildPanel.svelte` — prefer extraction over growing further
- Do not add an unused `#lib` barrel (`src/lib/index.ts` is not used)
- Domain types in `definitions.ts`. Don’t hand-edit `materialKey.ts`.

## Code shape in detail

Pages and route handlers should read as a list of named steps, with the details in the module that owns them. Extract a helper when it enforces a rule. Saving two lines isn't enough reason.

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

Server helpers: `server/rate-limit.ts` (`enforceApiRateLimit`), `server/validation/` (`core.ts`: `requireUser` / `assertNoDbError` / `requireJsonObject` / `requireFiniteInteger` / `requireNumberInRange` / `requireCharacterNameIds`; domain files `roster.ts` (`requireRosterEntries`, inventory), `goals.ts`, `stygian.ts` — add a validator to its domain file), `server/version-validation.ts` (`requireSupported*`, cached version sets), `server/cached-rpc.ts` (`cachedRosterRpc` — key + `[]` fallback + generic 500), `server/cdn-proxy.ts` (`loadFromCdn` — generic 502 for CDN loaders; `PUBLIC_CDN_CACHE_HEADERS`). Keep short-circuits visible: the `isPlaywrightE2e()` early return stays in the handler.

- **Components:** props → `$derived` → markup. Lazy-equipment reactivity belongs in leaf components (`WeaponBadge`, `WeaponIcon`, `WeaponName`, `InvestmentCR`), each via `useWeapon` / `useEquipmentData` from `equipment-data.svelte.ts` — callers should not need `{#key $equipmentVersion}`.
- **Client save flows:** roster data has one entry point, the synced document `rosterSync()` in `src/lib/app/roster-sync.ts` (design: `docs/design/account-sync.md`, a local-only file that may be missing from your checkout). The root layout calls `setAccount`, `refresh`, `feedRosterStores`, `watchRosterConflicts`; roster edits (the Characters page's edit mode and drawer) save through `useRosterDraft` (`roster-draft.svelte.ts`), which wraps `rosterSync()`; pages read `charactersOwned`, which only this module feeds. Calculator goals use the same pattern via `goalsSync()` (`src/lib/app/goals-sync.ts`).
- **Algorithm cores stay imperative:** `greedyPass` in `solver.ts`, `LRUCache` internals. Loops/mutation are clearest and cheapest there; keep only the _public_ surface declarative (`solveStygian`, `cache.getOrSet`, `placement.commit(team, slot)`).

## Lanes in detail

Before writing a route or page, name the lane and use its single entry point:

- **Boards + versions that agree** → `ensureStaticBoards()`. Never re-derive SWR staleness or version rollover in a page.
- **Imaginarium Theater** → `theaterReadiness()` for who can join, `theater-view.ts` for what the page shows (both in `roster/`). Season data comes from the pipeline's extractor; never hardcode a season or cast size.
- **Live Stygian** (ADR-0040) → `liveStygianBoard` from `/api/static` only on `/tools/stygian`. The game schedule can lead usage. All measured stores and the desktop endgame route keep the latest YSHelper version.
- **Predicted Abyss teams** (ADR-0024, Proposed) → `abyssForecastBoard`, filled from `/api/static` while a new Abyss has no usage data. Only the Abyss page and `syncEndgame()` read it.
- **Weapon / artifact data in UI** → `useWeapon()` / `useEquipmentData()`. Pages don't touch `weaponByKey` or `equipmentVersion`; "is an icon displayable" is `weaponIconSrc`.
- **Redemption codes** (ADR-0046) → `/api/codes` for the file, `shownCodes()` (`codes/redemption-codes.ts`) for what to show now. The file is cached, so never show its list unfiltered. `CodesSheet.svelte` is the only place that shows them. `app/new-codes.ts` asks once per page load, when idle, and marks the Codes button when a code is new to this browser (`codes/codes-seen.ts`). The scripts repo finds the codes; the site never calls their sources.
- **Roster-keyed DB read** → `require*` validation, then `cachedRosterRpc`.
- **Public CDN JSON** (investment, character index/kit/summary, TCG cards, emotes, upgrade costs, Theater seasons, redemption codes) → fetch (through `server/cdn-file.ts`) + L1/Valkey in a `#lib/server/*` loader, then `loadFromCdn` in the route. No route-file fetching or hand-rolled error mapping; a 404 for a missing entry stays in the handler.
- **Auth-scoped DB access** → `requireUser` + `assertNoDbError`; rows stay scoped to that id.
- **Client roster save** → `rosterSync().commit(...)`; pages read `charactersOwned`. Calculator goals → `goalsSync()`. An import updates character goals, and weapon goals when it is certain which copy they are for, through `goalsAfterRoster()` (`planner/goals-from-roster.ts`).
- **GOOD inventory slices** → `loadRosterWeapons()` / `loadRosterArtifacts()` (`roster-inventory.ts` client module), on demand from the pages that need them (never bootstrap). Bootstrap still only loads the characters roster. `/inventory` browses the bag read-only (equip UI later). Import POST may include `weapons` / `artifacts`; roster-only Save must omit those keys so other columns stay.
- **Battle teams** → the companion reads them from the game and sends them to `POST /api/sync/battle-records`. They go through `boards/battle-teams.ts` and `writeBattleTeams()` (`server/battle-teams-store.ts`) into `user_battle_teams`, in one locked transaction (`server/transaction.ts`, on `getPool()`): one row per team and stage, linked by `team_key` to the `teams` the usage stats use. `user_battle_records` holds only each season's owned characters; `boards/stygian-seasons.ts` and `boards/abyss-seasons.ts` list the seasons and need new ones each game version; Theater stages are looked up in the pipeline's season file (`server/theater.ts`). The Battles pages show them. The only HoYoLAB decoder, `boards/battle-chronicle.ts`, serves a local tool that writes a file and never uploads ([`BATTLE-CHRONICLE.md`](BATTLE-CHRONICLE.md)).
- **Pull history** (ADR-0043, Proposed) → `GET`/`POST`/`DELETE /api/pulls` for the signed-in player, through `loadPulls()`, `savePulls()` and `removePulls()` (`server/pulls-store.ts`). The page is `/history/pulls` (Account > History), dev-only for now through `pullHistoryShown` (`ui/nav-links.ts`): production answers 404, `/history` opens Battles, and the tab is called Battles. Only that page calls `/api/pulls`. The companion sends [one UID at a time](docs/sync-pulls.md) to `POST /api/sync/pulls` (ADR-0049, Proposed). It uses `requireAppKeyUser`, `requireSyncedPulls` and the same `savePulls()`. In the browser: `usePullHistory()` holds its state, `readWishFile()` reads a UIGF or paimon.moe file, `savePullBatches()` saves it in pieces, and `pullLanes()` turns `bannerPity()` into what the page shows. Item names and art come from `loadPullItems()`. Pulls without IDs get made-up ones (`made-up-id.ts`), which `mergePulls()` swaps for the real ones when they arrive. Check a UID with `isUid()` / `uidProblem()` only. Saving never loses a pull; the player removes one UID at a time.
- **Battle history** → `GET /api/battles` through `loadBattles()` (`app/battles.ts`), only on `/history/battles` (each mode's newest season) and `/history/battles/[mode]` (all of them). Its layout loads once and shares the result with `battlesState()`. `battle-summary.ts` counts a season and `battle-history.ts` adds names, dates and pictures; `battle-fights.ts` picks the fights and teams in a season's row. A "+" means wins may be missing; never show a guess. Season dates and bosses are in `abyss-seasons.ts` and `stygian-seasons.ts`, Theater's in its season file.
- **Achievements** → `loadAchievements()` (`app/achievements.ts`) for the player's, `achievementCatalog()` (`roster/achievement-catalog.ts`) for names and rewards, `roster/achievements-view.ts` for what the page shows. The companion app gets the same view from `GET /api/sync/achievements` through `syncAchievements()` (`server/sync-achievements.ts`). Only the companion upload writes them. `achievements.json` comes from the pipeline's `extract-achievements.ts`; rerun it after a game update.
- **Companion app formats** (ADR-0038) → Call `requireFormatVersion(url, 1)` after the rate limit and before reading the key, body or data. [Format versions](docs/sync-versions.md) also cover public character builds. Skip the browser's `/api/sync/apps` and key revocation (`DELETE /api/sync/app`).
- **Companion app upload** (ADR-0028, Proposed) → `POST /api/sync/upload`: `requireAppKeyUser`, `requireCapture`, then `saveCapture()` and `saveCaptureGoals()` (`server/capture-upload.ts`), then `userAchievements.save()` (`server/user-achievements.ts`).
- **Desktop app page** → `/app`. Its button is `GET /app/download`, which redirects to the newest installer through `latestInstaller()` (`server/app-release.ts`).
- **Companion planner read** (ADR-0031, Proposed) → `GET /api/sync/goals`: `requireAppKeyUser`, `goalsDoc.read`, then `syncGoals()` with the planner catalog.
- **Traveler elements** → `roster/traveler-elements.ts`. The one roster entry shares level and gear; constellation and talents are per element (`progress.element`, `progress.otherElements`). Read them for a goal through `rosterProgressForNameId()`.
- **Companion materials** (ADR-0045) → `GET /api/sync/materials` sends `syncMaterials()`, the only materials the app answers for. `POST`: `requireAppKeyUser`, `requireSyncedMaterials`, then `saveSyncedMaterials()` (`server/user-materials.ts`) with the time the request arrived.
- **Companion characters** → `GET /api/sync/characters`: `requireAppKeyUser`, then `syncCharacters()`, whose suggested goals come from the same `applyGoalEdit()` as an add. `GET /api/character-builds/[id]` is public and sends `appBuilds()`, the Builds tab's own picks as text and icons.
- **Companion endgame** → `GET /api/sync/endgame`: `requireAppKeyUser`, then `syncEndgame()` (`server/sync-endgame.ts`) runs the pages' own `buildEndgameBoard()` and `theaterReadiness()` on the server. Boards for everyone come from `loadStaticBoards()` (`server/static-boards.ts`), which `/api/static` also sends.
- **Companion Build Audit** → [`GET /api/sync/audit`](docs/sync-audit.md) uses `readAudit()` to grade the saved roster with `gradeAuditRoster()`. POST changes one flag in `ignoredDoc`.
- **Companion planner edit** (ADR-0037) → `POST /api/sync/goals`: `requireAppKeyUser`, `requireGoalEdit`, then `saveGoalEdit()` applies `applyGoalEdit()` or, for Audit, `appendAuditSuggestions()` to the stored list and retries when another save got there first.
- **Connecting the companion app** (ADR-0037) → `/connect` and `app/app-connect.ts` in the browser, `appKeys` and `requireAppKeyUser` (`server/app-key-auth.ts`) on the server. See [how the app gets its key](docs/sync-connect.md).
- **Recommended artifact sets** → `recommendedSets()` in `characters/character-builds.ts` (sets compared within each team, no default set; 2pc + 2pc pairs list every interchangeable set; ADR-0025, Proposed). Don't read `builds.sets` in UI or audit code.
- **Recommended main stats** → `mainStatOptions()` in the same module (either crit circlet, unless CRIT Rate is for a Favonius weapon or the set already grants it). Don't read `builds.main_stats` for what passes or what to show.
- **The game's own recommended artifacts** → already in `recommendedSets()` / `mainStatOptions()` and `substatOptions()` (ADR-0027, Proposed): after ours, marked `inGame`. The data is `game-builds.json`, attached as `game_build` by `withGameBuild()` (`server/game-builds.ts`) and written only by the pipeline. It may pass gear in the audit, never fail it.
- **Artifact guides** (ADR-0041, Proposed) → `loadWornGear()` loads `artifact-guides.json` for the audit through `loadArtifactGuides()` in `equipment-data.ts`. `auditArtifacts()` grades each build separately. Only its `avoid` list can remove a pick. The audit reads total ER from `computeRosterSheetStats()`. Unmet notes (low ER, and main stats of characters artifacts barely help) are `mild` goals in `gear-goals.ts`. A set marked `fallback` passes, but sorts last and shows as "Usable". The Builds tab and `appBuilds()` add the guides' sets through `setPicks()` (and their stats through `mainPicks()` and `substatPicks()`, which also hide the ones the guide excludes), which moves the ones our sims put 9% or more behind (`USABLE_LOSS_PCT`) under "Also usable" and labels sets that need a teammate or a reaction ("Furina teams", "Lunar teams"). Sets that only our sims or the game pick get theirs from `characters/set-needs.ts`; names and icons are in `characters/reactions.ts`.
- **Talent guides** (ADR-0048, Proposed) → `character-summary.ts` adds `talent-guides.json` to every Builds summary as `guide_priority` (`server/talent-guides.ts`). `plannerTargetFromBuilds()` lifts talents to `talent_min`, so the audit, new Planner goals and desktop suggestions agree. `talentOrder()` puts the audit's talents in the guide's order. A character without sims is graded from the guides alone once they have a talent guide, which also gives them a Builds summary.
- **Weapon guides** (ADR-0050) → `character-summary.ts` adds `weapon-guides.json` to the Builds summary as `guide_weapons` (`server/weapon-guides.ts`). `weaponPicks()` merges it with the simmed weapons for display, and keeps the guide's `fallback` ones under "Also usable". A weapon guide alone gives a character a Builds page, but no audit row and no level targets (Kachina). Never add guide weapons to `weapons`: the audit reads that list as "we have sims". The audit doesn't grade weapons.
- **Separate builds** (ADR-0051, Proposed) → a character whose artifact guide has several builds gets `builds` in the summary (`server/build-summaries.ts`): the pipeline's numbers per build, with that build's talent and weapon guide. Read one through `buildSummary()` and `buildGuide()` (`characters/build-summary.ts`), never by filling gaps from the mixed fields. `wornBuildId()` / `wornSummary()` (`roster/worn-build.ts`) decide which build the player runs; in the browser use `loadWornSummary()` (`app/worn-summary.ts`).
- **Owned-character sets** → `ownedGoodKeys` / `ownedNameIds`.
- **Editing planner goals** (add, star, configure, remove) → `new GoalEditor(useGoalsDraft())` from `app/goal-editor.svelte.ts` with `GoalEditorModals.svelte`. The Planner page and the itinerary both use it.
- **Planner materials** → `materialTabs()`, `materialDays()` and `cardGoals()` (`planner/material-cards.ts`) lay out what `groupMaterials()`, `aggregateGoalCosts()` and, with saved amounts, `materialsLeft()` already worked out. Cards hold what is missing and each tab's `done` the rest; an unknown amount stays on its card, never under Done. Never regroup or recount in a component. Today's domains come from `useFarmDay()` (`app/farm-day.svelte.ts`). Whose materials show (all, starred or one goal) is a `MaterialScope` (`planner/material-scope.ts`), kept for the visit and never saved.
- **Owned materials** → `ownedFromGood()` reads a GOOD file's `materials` and `materialsLeft()` works out what is still needed (`planner/owned-materials.ts`). A missing ID is unknown, never 0. Crafting is `craftSpares()` (`planner/crafting.ts`), which the desktop pages use too; never write a second version. Imports save the amounts by attaching `materials` to the roster save, never on their own (ADR-0044): `saveMaterials()` (`server/user-materials.ts`) when signed in, the guest bag in `app/roster-inventory.ts` when signed out. An import that arrives twice replaces nothing newer (`server/import-once.ts`); what one couldn't save is in `importProblem` (`app/import-problem.ts`). Components read them through `useOwnedMaterials()` (`app/owned-materials.svelte.ts`), which also has Remove and Undo. Only Settings shows them so far.
- **Characters table on the server** → `loadCharacters()` (`src/lib/server/characters.ts`), the only loader for `charactersCache` (layout SSR and `/api/tierlist` both use it).
- **Equipment base stats** (character/weapon bases, level curves, artifact main stats) → `ensureBaseStatData()` in `equipment-data.ts`, not auto-started; stat-sheet components use `useEquipmentData({ baseStats: true })`.
- **Weapon refinement text** → `ensureWeaponRefinements()`, started when a tooltip first opens (`HoverTooltip`'s `onopen`), read via `weaponRefinements()`. `weapon-index.json` / `weapon-refinements.json` are derived from the pipeline's `weapons.json` by `pnpm data:split-weapons`; never edit them by hand (a sync test fails when they drift).
- **GOOD key/name comparison** → `foldGoodKey()` in `src/lib/utils.ts` (loose form, next to `toGoodKey`).

A change that adds a _second_ path for boards, equipment, inventory slices, or auth-scoped data is a regression even when the feature works.

When a feature feels novel, first ask whether it's another board mode, another investment list, another equipment leaf, or another roster-keyed RPC — if so, extend that module. If it genuinely needs a new boundary, extract the named helper _in the same change_; don't leave the one-off in the page and don't record it here as an exception.

Features needing new columns / RPCs stop at the type gate: `pnpm update-types` is the owner's step. Migrations in `migrations/` run in CI: on staging when `develop` is pushed, and on production in the deploy from `main`, before the new version goes live. Never apply one by hand. Until generated types land, model the shape in `definitions.ts` or a narrow local type — never hand-edit `database.types.ts`.

## What's enforced automatically

`src/lib/architecture.test.ts` (part of `pnpm test:unit`, so it runs in CI)
fails the build when a lane rule is broken: static JSON imported outside
`equipment-data.ts`, a copied modal shell, a `#lib` barrel, server-only code
imported from client code, `../` or extensionless `#lib` imports, a second
writer to `charactersOwned`, a second caller of `/api/static`, a Svelte
component over 600 lines (the few existing ones have a fixed budget they may
shrink but not grow), a Supabase/Valkey client created outside
`supabaseServer.ts` / `valkey.ts` (those carry the request deadline and the
bounded, fail-open commands), or a server loader that calls `fetchWithTimeout`
itself instead of using `server/cdn-file.ts`, which also bounds the body.
It also fails when a domain folder imports `app`, `stores`, `ui`, `server` or a
route (ADR-0039). The messages say what to use instead.

Also: `pnpm check` (types + Svelte), `pnpm dlx knip@5` (dead code), and the
Playwright suite in `tests/`.
