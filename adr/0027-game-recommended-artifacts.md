# ADR-0027: The game's recommended artifacts fill in after our sims

- **Status:** Proposed
- **Decider:** repo owner
- **Enforced by:** unit tests (`game-picks.test.ts`)

## Context

New characters had an empty Builds tab until someone simmed them. The game ships
its own recommended sets, main stats and substats for characters added since
7.0 or so. It has no weapons, and only covers some characters.

## Decision

`src/lib/data/game-builds.json` holds the game's picks. The pipeline's
`extract-recommended-builds.ts` writes it on patch day, and its diff is reviewed
like any other data change. The server attaches each entry to our summary as
`game_build`, so the Builds tab and Build Audit read one object.

1. Ours come first. The game only adds what we don't already list, through
   `recommendedSets()`, `mainStatOptions()` and `substatOptions()`.
2. Its picks use the same tiles, cards and chips as ours. Set and substat
   tooltips say "Recommended in-game".
3. Build Audit accepts gear the game lists. It never flags gear because the
   game left it out, so characters without sims are still not graded on gear.
4. When we recommend a crit circlet, our rules decide which one. The game lists
   both for nearly everyone.

## Consequences

- A set we simmed and found worse still shows if the game lists it. Its tooltip
  says how far behind it was.
- Substat grades read our sims only, so the game's list can't lower a grade.
- Game-only characters have no weapons, upgrade advice or team example.
- The game renames the table's fields every patch. The parser tells them apart
  by content and stops if there isn't exactly one reading.
- Main stat cards have no tooltip, so they don't say which stats are the game's.
- The Builds tab shows Traveler's Pyro summary for every element, so Cryo
  Traveler's picks aren't shown yet.
