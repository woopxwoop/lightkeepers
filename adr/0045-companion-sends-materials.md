# ADR-0045: The companion sends owned materials

- **Status:** Accepted (2026-12-28)
- **Decider:** repo owner
- **Enforced by:** `src/lib/server/sync-materials.test.ts`,
  `src/lib/server/user-materials.db.test.ts`

## Context

The planner can show what is still missing from amounts in an imported file
([ADR-0044](0044-owned-materials.md)). Those go out of date with every pickup.
The companion already counts materials while the player plays, but
[ADR-0038](0038-app-pages-in-the-site-repo.md) rule 7 keeps counts on the PC.

## Decision

1. The companion sends how many ascension and talent materials, EXP books, ores
   and how much Mora the player has. **This replaces the material half of
   ADR-0038 rule 7.** Resin still never leaves the PC, and neither do Primogems,
   Genesis Crystals, food, quest items or the game UID.
2. It has its own route, `/api/sync/materials`. The site gives the list of
   materials it knows, and the app answers for those only. The site drops
   anything else it receives.
3. A 0 from the app is a real 0. A material the app doesn't know is left out, and
   the site treats it as unknown. An app older than the last patch must never
   report 0 for a new material.
4. An upload replaces all amounts and is dated when it reached the site. The
   newest of uploads and imports wins.
5. The same amounts refresh the date at most once an hour.
6. It is on by default. The question before the first upload names materials, and
   the app has a switch. Turning it off stops sending. Amounts already on the site
   stay until the player removes them in Settings.
7. Only the signed-in player gets the amounts back. The app can't read them.

## Consequences

- The site must be live with this route before the app that uses it is released.
- A leaked app key can overwrite the amounts, as it can the roster.
- While the app is sending, amounts removed in Settings come back with its next
  upload. The switch in the app is what stops them.
- An unchanged upload within the hour leaves no trace. If an older one stalled on
  the server and finishes after it, the older amounts stay until the next change.
- The app's overlay shows live amounts and the site the last ones sent, so they
  can differ.
