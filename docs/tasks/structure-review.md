# Structure review, 2026-12-23

Reviewed at `69a5236` (`develop`). Method: a throwaway import-graph script over
791 files and 2,144 imports, a duplicate-code scan, `knip@5`, and 260 commits
since 2026-10-15. Line numbers are from that commit, before the refactor in PR 1.

**The structure is mostly sound.** No runtime import cycles, no client code that
imports server code, and all 11 architecture rules pass. Most problems are the
same logic written two or more times where no lane or rule covers it.

## What exists

```mermaid
flowchart TD
  pages["routes: pages (+page, +layout)"] --> ui["ui: components"]
  pages --> app["app: browser loaders, sync wiring"]
  pages --> stores
  ui --> app
  ui --> stores
  app --> sync["sync: document engine"]
  app --> stores
  api["routes/api"] --> server["server: loaders, validation, tables"]
  app -. HTTP .-> api
  stores -. HTTP .-> api
  server --> domain
  sync --> domain
  ui --> domain
  stores --> domain
  domain["domain: boards, roster, planner, characters, equipment, investment, research"] --> basics["utils, definitions, asset-urls, cdn-fetch, types"]
  domain -. "4 imports go up" .-> app
  desktop["app-pages: desktop pages"] -. "HTTP through the companion, no imports yet" .-> api
```

- **Domain folders** hold the game logic, mostly pure and well tested.
- **`app/`** holds one browser loader per API route, plus roster and goal sync.
- **`server/`** holds loaders, validators and per-user tables. Handlers in
  `routes/api` are thin.
- **`app-pages/`** imports nothing from `src/lib` yet; it only serves four font
  and image files from it. ADR-0038 step 4 changes that.

Cycles and two-way folders:

| Pair                                   | Imports       | Verdict                                                                          |
| -------------------------------------- | ------------- | -------------------------------------------------------------------------------- |
| `sync/reconcile` and `sync/synced-doc` | types only    | Harmless. The only file-level cycle                                              |
| `planner` and `roster`                 | 5 and 7       | Goals start from the roster, and the roster shows goals. No file cycle. Leave it |
| `planner` to `app`                     | 1             | `planner-goal-edits.ts:6` loads data. See problem 5                              |
| `characters` to `ui`                   | 1             | `character-list-query.svelte.ts:27`. See problem 5                               |
| `boards` to `stores` and `app`         | 2, types only | `pull-view.ts:2`, `stygian-board.ts:46`. See problem 5                           |
| `server` to `app`                      | 2             | `app-keys.ts:12`, `validation/app-connect.ts:3` share a type and a limit         |
| `equipment` and `characters`           | 1 and 2       | `weapon-filter.ts:4` borrows a constant. Leave it                                |

## Problems, worst first

### 1. Two goal editors, kept in step by hand

`ui/components/PlannerItinerary.svelte:122-296` and
`routes/tools/planner/+page.svelte:143-305` both implement the same 12
functions: `cancelEdits`, `toggleStar`, `portraitFor`, `beginPick`,
`cancelPick`, `choosePick`, `autofillCharacterTarget`, `addCharacterWith`,
`addWeaponWith`, `openConfigure`, `closeConfigure` and `deleteGoal`. The pick option
lists are repeated too. `autofillCharacterTarget`, which guards against a race with
other edits, is the same code apart from variable names.

- 26 commits changed both files. Since 2026-10-15, leaving out commits that
  touch more than 30 files, 16 of the itinerary's 17 also changed the planner
  page. The run from `7d26b5d` to `2a07368`
  (11 to 13 November) is mostly review fixes to goal state and sync, applied to
  both files.
- `7610e38` copied the code when it added the itinerary.
- No unit test covers either copy. Only Playwright does.

### 2. The deadline on CDN downloads is missing from most loaders

`fetchWithTimeout` stops its timer when the headers arrive
(`cdn-fetch.ts:89-90`), so a body that stalls is not bounded. ADR-0007 requires
a bound, because `LRUCache.getOrSet` puts every caller behind one request. A
local server that sent headers and then stalled showed it: with a 300 ms
timeout the body was still pending after 4 seconds.

Three files each found this and fixed only themselves, with the same comment:
`abyss-forecast.ts:21` (`898f7b8`), `theater.ts:95` (`73ff236`) and
`app-release.ts:41`. These still have the problem:

- `emotes.ts:16`, `tcg-cards.ts:28`, `upgrade-costs.ts:36` and `:56`
- `character-kit.ts:63`, `character-summary.ts:174` and `:245`
- `team-config.ts:128`, `:166` and `:255` (investment, sim config, rotation)

The cause is structural. Each loader repeats the fetch, the 404/410 check, the
status error and sometimes the gunzip (`isGzipped` is in both `team-config.ts`
and `character-summary.ts`), so there was no single place to fix. ADR-0007
says it is enforced, but the rules only cover Supabase and Valkey.

PR 1 (done) gives these loaders one place to fetch from. PR 2 (done) adds the
deadline there.

### 3. The desktop pages restate site logic, and nothing checks the boundary

`app-pages/src/planner.ts:20-70` has its own level caps, talent caps and
reachable-target rules, next to `planner/upgrade-costs.ts` and
`planner/planner-targets.ts`. `app-pages/src/achievements.ts:38` and
`roster/achievements-view.ts:133` already search differently: the app ignores
accents, punctuation and word order, the site needs the exact text. About 900
lines in `server/sync-*.ts` build views for the app alone.

ADR-0038 (Accepted) already plans the fix. What's missing is a guard:
`loadSourceFiles` (`architecture-rules.ts:15`) reads only `src/`. When step 4
starts importing `#lib`, no test stops a page from importing a store, SvelteKit
or server code.

### 4. Three browser paths to character kits and summaries

| Path                                   | Caches                   | Deadline         | On failure            |
| -------------------------------------- | ------------------------ | ---------------- | --------------------- |
| `routes/characters/pane-data.ts:43-95` | kit and summary together | headers and body | one retry after a 429 |
| `app/character-kit-icons.ts:30-65`     | icons                    | **none**         | remembers for 30 s    |
| `app/character-summary.ts:61-91`       | summary                  | headers and body | next call retries     |

Opening a character fetches a kit its icon row already fetched, and a summary
that `loadCharacterIndex()` may already hold. ADR-0013 was written after these
requests used up the rate limit. `a4a35e2` then added a deadline to the pane's copy
only. Four other browser loaders also have no deadline:
`app/investment.ts:29`, `app/achievements.ts:11`, `stores/boards.ts:295` and
`stores/tierlist.ts:35`.

### 5. Some game logic reaches up into loading and UI code

ADR-0038 needs logic it can run without stores or SvelteKit. Four imports in
domain folders point up: `planner-goal-edits.ts:6` (calls a loader),
`character-list-query.svelte.ts:27` (page state, so arguably in the wrong
folder), `pull-view.ts:2` and `stygian-board.ts:46` (types defined beside their
store or loader). ADR-0039, accepted after this review, now rules these out.

### 6. Dropdown placement exists four times

`placeMenu` in `Select.svelte:54`, `ActionMenu.svelte:41`,
`CharacterSearchSelect.svelte:69` and `CharacterTagSearch.svelte:60`. The
vertical logic is the same in all four, and Select and ActionMenu differ in one
line. `4d10a85` and `711efda` fixed clipping in two copies at once, and two more
copies were added later (`1944a35`, `10a778c`). `portal` has five copies,
counting `InfoPopover.svelte:118`.

### 7. Smaller duplicates

- `characterTargetAhead` and `weaponTargetAhead`: `audit-planner-goals.ts:163`
  and `planner-goal-edits.ts:81`.
- `routes/tools/stygian/enemies/[id]/+page.svelte:144-150` rewrites two helpers
  that `boards/character-teams.ts:123-136` exports. That's why knip reports
  `dimmedKeysFromMembers` as unused.
- `isTravelerNameId` has two meanings: `character-filter.ts:42` accepts
  `PlayerBoy-Pyro`, `traveler-elements.ts:31` doesn't.
- `static-boards.ts:147` redeclares types from `types/schedules.ts`, the
  contract with the pipeline.
- `character-summary.ts:155-169` shares requests by hand, which `getOrSet`
  already does. Its header still says the kit loader works the same way, which
  is no longer true.
- `readBoundedResponseBody` lives in `team-config.ts`, so the research proxy
  imports the sim config module.

### Rules and docs that don't match the code

| Rule                                                                         | State                                                                                                                                                                          |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| No cache plumbing in a handler (`ARCHITECTURE.md`)                           | `api/tierlist`, `api/character-analytics` and `api/stygian-enemy-teams` each build an `LRUCache` in the route. `docs/server.md` describes that as normal, so the docs disagree |
| `/api/static` has a route-local cache (`docs/server.md`)                     | Moved to `server/static-boards.ts`                                                                                                                                             |
| Errors go through helpers (ADR-0004)                                         | `asset-proxy` and `research` still map their own, as the ADR notes                                                                                                             |
| Every upstream call is bounded (ADR-0007)                                    | Problem 2                                                                                                                                                                      |
| Pages don't touch `weaponByKey` / `equipmentVersion`                         | Holds, except the dev page `Controls.svelte:16`. Not tested                                                                                                                    |
| `loadCharacters()` is the only `charactersCache` loader                      | Holds. Not tested                                                                                                                                                              |
| Don't read `builds.sets` / `builds.main_stats` outside `character-builds.ts` | Holds. Not tested                                                                                                                                                              |
| Research stays out of production                                             | Holds, through `{#if dev}` and dynamic imports. Not tested                                                                                                                     |
| `stores/boards.ts:7-8`                                                       | Its comment names paths that moved in November                                                                                                                                 |

### Unused code

One file is dead: `ui/icons/IconAppsGrid.svelte`. The other knip results are
used inside their own file, so only the word `export` is unneeded (24 exports
and 2 types). `dimmedKeysFromMembers` is the exception described above.
`boards/battle-chronicle*.ts` and `server/battle-chronicle-proxy.ts` look
unused from `src/`, but the root-level Battle Chronicle tool uses them.

## Target structure

Keep the layout. The folders, the thin route handlers, the sync document engine
and the server/client split all work. The target is the same tree with these
gaps closed:

- Server loaders fetch CDN files only through `server/cdn-file.ts`.
- `planner/` holds the goal editor's state and actions. The itinerary and the
  planner page keep only their markup.
- `app/` has one browser loader for a character's kit and summary.
- `ui/` has one function that places a menu.
- Pages in `app-pages/` may import domain folders and basics, never `stores`,
  `app`, `server` or SvelteKit. A test checks it.

Leave these alone:

- `planner` and `roster` importing each other. Goals and rosters depend on each
  other in the game too.
- Long files with one job: `boards/solver.ts`, `characters/character-builds.ts`,
  `definitions.ts` and the rest.

## PRs, in order

Each one changes no behavior unless it says so. All of them run `pnpm check` and
`pnpm test:unit`.

| PR  | What                                                  | Files                                                                                                               | Risk                                                                              | Extra check                                                                                     | Can run with  |
| --- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------- |
| 1   | One CDN fetch for server loaders. **Done here**       | `server/cdn-file.ts` and its test, six loaders, `architecture-rules.ts` and its test                                | Low                                                                               | See "What PR 1 did"                                                                             | 3, 5, 6       |
| 2   | Give `fetchCdn` a deadline on the body. **Done here** | `server/cdn-file.ts` and its test, `theater.ts`, `abyss-forecast.ts`, `app-release.ts`, rule 12                     | Low. **Changes behavior:** a stalled download fails after 10 s instead of hanging | A test whose body never ends. It must fail first                                                | 3, 5, 6       |
| 3   | One goal editor                                       | New `planner/goal-editor.svelte.ts` and test, `PlannerItinerary.svelte`, `routes/tools/planner/+page.svelte`        | Medium. This code guards against edits racing each other                          | Write unit tests for the race and for cancel first, then Playwright's planner tests             | 1, 2, 5, 6    |
| 4   | Boundary test for the desktop pages                   | `architecture-rules.ts` and its test                                                                                | Low                                                                               | Plant a store import in `app-pages/` and see it fail                                            | 2, 3, 5, 6    |
| 5   | One browser loader for kits and summaries             | `routes/characters/pane-data.ts`, `app/character-kit-icons.ts`, `app/character-summary.ts` and tests                | Medium. Retry and "remember a failure" rules differ, so choose one on purpose     | Count requests when a character opens, then Playwright's character tests                        | 1, 2, 3, 4, 6 |
| 6   | One menu placement function                           | New `ui/menu-placement.ts` and test, the four components in problem 6                                               | Low. Placement is easy to see but hard to test                                    | Compare with the four old versions on random sizes, then check each menu near the screen's edge | 1 to 5        |
| 7   | Small cleanups                                        | Problem 7, the dead icon, unneeded `export` words, the comment in `stores/boards.ts`                                | Low                                                                               | Existing tests                                                                                  | After 3 and 5 |
| 8   | Move caches out of three API routes. **Done here**    | `api/tierlist`, `api/character-analytics`, `api/stygian-enemy-teams`, a `server/` loader for each, `docs/server.md` | Low                                                                               | Playwright for the pages that call them                                                         | Any           |

- PRs 1, 2 and 4 are small. 4 and 1 both edit the architecture rules, so 4 waits
  for 1.
- PR 3 touches `src/lib/planner` and PR 5 touches `src/lib/app`. Start them once
  the agents working there have finished.
- PR 4 must land before ADR-0038 step 4. When desktop pages start sharing planner
  logic, PR 3 should already be in.

## Rejected ideas

- **Splitting files because they are long.** `solver.ts` and
  `character-builds.ts` each do one job and have good tests. `utils.ts` is mixed,
  but I found no change or bug that the mix made harder.
- **A ban on folders importing each other.** It would mostly flag `planner` and
  `roster`, which causes no trouble.
- **One generic browser loader for everything in `app/`.** The loaders differ in
  caching, retries and what a failure means. PR 5 covers the only case where the
  same data is loaded more than once.
- **One component for the Abyss and Stygian boards.** They share the solver and
  board code already. What's left differs for real, and ADR-0014 is still
  Proposed.
- **Making every CDN loader handle a missing file the same way.** A missing TCG
  list falls back to manual cards, a missing kit tries beta, and a missing emote
  file is an error. PR 1 keeps those choices in each loader.
- **Moving the Battle Chronicle modules.** They look unused from `src/`, but a
  tool at the repo root uses them.

## Decisions

1. **PR 2:** approved, and done here.
2. **Game logic importing `app`, `stores` or `ui`:** the owner agreed it
   shouldn't. [ADR-0039](../../adr/0039-game-logic-does-not-import-the-app.md)
   is Accepted. One PR moves the four imports and adds the test, once the agents
   working in `planner` and `characters` have finished.
3. **Caches in API routes:** not allowed. PR 8 moved the three there were into
   `server/` loaders, and is done here.
4. **Achievement search:** the app's wins. The site should ignore accents,
   punctuation and word order too. The change goes in
   `roster/achievements-view.ts`, once the agent working in `src/lib/roster` has
   finished, and the app can then use the same function.

## What PR 1 did

`server/cdn-file.ts` now holds the fetch, the 404/410 check, the status error and
the unzip. `emotes`, `tcg-cards`, `upgrade-costs`, `character-kit`,
`character-summary` and `team-config` use it and keep their own caches, error
text and meaning of "missing".

**Rule kept:** for the same replies from the CDN, each loader makes the same
requests and gives the same value or error.

- The tests came first and passed on the old loaders. Of 25 breaks tried on the
  old code, 24 were caught. The other removed a 204 check that the next line
  repeats, so nothing changed.
- 29 breaks were tried on the new code. Two got past the tests at first: the
  reason logged for a failed beta file, and the size limit for a file that isn't
  zipped. Both tests were tightened, and all 29 are now caught.
- The old and new loaders were compared on 1,800 seeded random runs (statuses,
  bad JSON, zipped and cut-off files, sizes around the limit, network errors).
  Values, errors, requests, log lines and closed bodies all matched. A planted
  break in the 410 check was found on the third run.
- Architecture rule 12 stops a server loader from calling `fetchWithTimeout`
  itself. It flags all six old loaders and nothing
  in the repo now. It rests on ADR-0007, so there is no new ADR. The owner may
  want to add it to that ADR's "Enforced by" line.

## What PR 2 did

**Rule:** a CDN download that stops partway fails after 10 seconds and isn't
cached, so the next request tries again.

`fetchCdn` now bounds the headers and the body. `theater.ts`,
`abyss-forecast.ts` (3 seconds) and `app-release.ts` use it in place of their own
fixes, so rule 12 has no exceptions.

A test runs ten loads against a local server that stops partway. Without the
deadline all ten hang, and with it all ten fail and then ask again. The forecast
and installer already had their own stall tests, which still pass.
