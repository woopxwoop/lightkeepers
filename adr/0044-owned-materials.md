# ADR-0044: Owned materials are saved with the roster they came with

- **Status:** Proposed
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
- An import replaces every amount. One without materials changes nothing.
- A missing ID means unknown. A stored 0 means none.
- Removing deletes the row. The browser keeps what was removed until the page
  closes, and Undo puts it back only if nothing newer was saved.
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
- The code reads and writes the table through the direct pool, so it doesn't
  need generated types.
