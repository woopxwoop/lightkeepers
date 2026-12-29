# ADR-0044: Owned materials are saved with the roster they came with

- **Status:** Accepted (2026-12-28)
- **Decider:** repo owner
- **Enforced by:** `src/lib/app/owned-materials.fuzz.test.ts`,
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
- The row's date is the revision of that roster save. A save only replaces an
  older row, so requests that finish out of order leave the newest amounts.
- The companion app sends amounts on its own route, dated when they arrive
  ([ADR-0045](0045-companion-sends-materials.md)).
- An import replaces every amount. One without materials changes nothing.
- A missing ID means unknown. A stored 0 means none.
- Removing clears the amounts but keeps their date. It names the date the player
  saw, so newer amounts stay. The browser keeps what was removed until the page
  closes, and Undo works only while that date is still the row's. So a lost reply
  can't offer the wrong amounts, and a late save can't bring removed ones back.
- Signed out, they sit in the browser with the imported weapons and artifacts,
  and like those don't move to the account at sign-in.
- When the browser asks which of its two copies to keep, each copy has its own
  waiting weapons, artifacts and materials.

## Consequences

- If saving the amounts fails after the roster was saved, the player is told to
  import again.
- An import that waited for a connection is dated when it reached the server.
- If the player uploads this device's roster over another device's, amounts
  already saved from the other one stay, as weapons and artifacts do. Settings
  can remove them.
- When a second tab still holds the same unsent import, or browser storage is
  full, the sync engine can send an import twice. Amounts removed in between come
  back. Weapons and artifacts have the same limit.
- A signed-out tab that still runs the version before this one drops the amounts
  when it imports.
- If the player answers "which copy?" for an import, a failure to save its
  amounts isn't shown. The same is true of weapons and artifacts.
- The code reads and writes the table through the direct pool, so it doesn't
  need generated types.
