# ADR-0036: Battle teams read from the game

- **Status:** Proposed
- **Decider:** repo owner
- **Enforced by:** review only

## Context

[ADR-0034](0034-battle-records-and-usage.md) stores one record per season from
HoYoLAB's Battle Chronicle, and importing a season again replaces it. The
companion can read teams from the game instead. Opening the Stygian menu sends
every past season, and fights can be read as they are played.

Players replay these modes with other teams. Replacing a season's record would
lose the earlier ones.

## Decision

This replaces ADR-0034's rules 1 and 2 for teams the companion reads from the
game. Its other rules stay.

1. `user_battle_teams` has one row per team that has beaten a stage, for each
   player, server, mode, season, difficulty, stage and Traveler element. Uploads
   only add rows, or raise a row's best result. We don't count attempts.
2. The companion sends what the game said. The site works out the rest, such as
   when a season ends.
3. Any season the site knows can be uploaded, however old. Unknown ones are
   skipped and named in the answer, so the companion can send them again.
4. Only wins are sent. Restarts and lost fights aren't.
5. The companion asks once, saying what it reads, then uploads without asking
   again. It only uploads for the game account the player confirmed.
6. The owned characters stay one list per season in `user_battle_records`, under
   ADR-0034's rule 3.

Battle Chronicle imports keep their own format and records, as a check on what
the companion reads.

## Consequences

- We know that a player used a team, not how often. Rates and the Theater list
  count players, so that is enough.
- Most past seasons have teams but no owned list, so they don't count towards
  rates.
- Someone who gets a character on a season's last day counts as owning it all
  season.
- New seasons must be added to `stygian-seasons.ts` each game version.
- Two game accounts on one server have their teams mixed together, instead of
  replacing each other's.
- Theater and Abyss will use the same table. Only Stygian is accepted so far.
