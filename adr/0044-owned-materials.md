# ADR-0044: Owned materials are saved with the roster they came with

- **Status:** Accepted (2026-12-28)
- **Decider:** repo owner
- **Enforced by:** `src/lib/app/owned-materials.fuzz.test.ts`,
  `src/lib/sync/roster.fuzz.test.ts`,
  `src/lib/server/user-materials.db.test.ts`,
  `src/lib/planner/owned-materials.test.ts`

## Context

The planner lists what goals cost, not what is missing. GOOD files can hold the
player's materials, but the import ignored them. Amounts go out of date with
every pickup, and scanners leave things out: Inventory Kamera never saves
Enhancement Ores and writes 0 when it can't read a number.

## Decision

- Amounts have their own table, `user_materials`, one row per user. They aren't
  a roster column: they change far more often, and each change would count as a
  new roster and could ask other tabs which copy to keep.
- An import sends them with its roster. The server saves the roster first. If it
  refuses the roster, it doesn't touch the amounts.
- The row's date is the import's: set when the server first takes it, and the
  same if it arrives again. A save only replaces an older row, so requests that
  finish out of order leave the newest amounts.
- The companion app sends amounts on its own route, dated when they arrive
  ([ADR-0045](0045-companion-sends-materials.md)).
- An import replaces every amount. One without materials changes nothing.
- A missing ID means unknown. A stored 0 means none.
- Removing clears the amounts but keeps their date. It names the date the player
  saw, so newer amounts stay. The browser keeps what was removed until the page
  closes, and Undo works only while that date is still the row's. So a lost reply
  can't offer the wrong amounts, and a late save can't bring removed ones back.
- Every import has an id, and the roster row keeps the last 20 it took. An
  import that arrives again (its reply was lost, a second tab still held it,
  browser storage was full) writes its roster but leaves weapons, artifacts and
  amounts as they are. Choosing it over the server's copy makes it a new import.
- Signed out, they sit in the browser with the imported weapons and artifacts,
  and like those don't move to the account at sign-in.
- When the browser asks which of its two copies to keep, each copy has its own
  waiting weapons, artifacts and materials.

## Consequences

- If saving the amounts fails after the roster was saved, the player is told to
  import again, also when that happens after "which copy?" or a retry.
- An import that waited for a connection is dated when it reached the server.
- If the player uploads this device's roster over another device's, amounts
  already saved from the other one stay, as weapons and artifacts do. Settings
  can remove them.
- A file without materials passes on those of an import still waiting before it.
  If that one had arrived and the player removed its amounts, they come back.
- A tab that still runs the version before the ids can send an import twice, and
  the second replaces newer gear.
- A signed-out tab that still runs the version before this one drops the amounts
  when it imports.
- The code reads and writes the table through the direct pool, so it doesn't
  need generated types.
