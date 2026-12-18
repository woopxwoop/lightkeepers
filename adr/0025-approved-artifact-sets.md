# ADR-0025: Artifact sets are compared within each team

- **Status:** Proposed
- **Decider:** repo owner
- **Enforced by:** unit tests (`account-build-grade.test.ts`, `gear-goals.test.ts`)

## Context

Build Audit and the character page only knew the sets our sims wear. A player
with two other +80 EM sets failed the audit for Lauma, and good guide-listed
sets never appeared.

## Decision

`recommendedSets()` (`characters/character-builds.ts`) is the only answer to
"which sets are fine for this character". No set is a character's default. Every
set simmed in a team, our own pick included, is measured against the best one in
that team (`set_ranking`):

1. Sets within 3% team DPS of each other are equally good, because substats
   decide between them (`EQUAL_WITHIN_PCT`).
2. A set is recommended when it is best or equally good in at least one team, or
   its median is at most 5% behind the best (`SET_MAX_LOSS_PCT`). Those on top
   in the most teams come first.
3. A 2pc + 2pc build is one entry that accepts any two different sets with the
   right 2-piece bonuses.

`mainStatOptions()` in the same module does this for main stats: recommending
one crit circlet recommends both, because most characters can fix the ratio with
substats. CRIT Rate stays the only answer when it is there to proc a Favonius
weapon, and CRIT DMG when the set already grants 30-40% CRIT Rate
(`CRIT_RATE_SETS`) and a CRIT Rate circlet loses more than 3% team DPS. In that second case the audit still accepts CRIT Rate.

Deepwood Memories on a character who isn't Dendro is marked as needing a Dendro
team. Their other sets are measured against each other, not against losing the
team's only Dendro debuff.

## Consequences

- The pipeline decides equivalence from the game's bonus text; the app does not
  keep its own list.
- The limits are on team DPS, so supports pass with most sets they were tried in.
- A set that is top in one team passes even if it does badly in others. The
  tooltip says in how many teams it was best or close.
- Only sets we simmed can be ranked; a missing set is untested, not bad.
- Summaries without `set_ranking` fall back to what our teams wear.
