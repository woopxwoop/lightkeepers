# ADR-0036: Battle teams read from the game

- **Status:** Accepted (2026-12-22), amended 2026-12-28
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

This replaces ADR-0034's rules 1 to 3. The UID is still never stored, and its
other rules stay.

1. `user_battle_teams` has one row per team that has beaten a stage, for each
   player, server, mode, season, difficulty, stage and Traveler element. Uploads
   only add rows, or raise a row's best result or fastest time. We don't count attempts.
   Characters are in `teams` and `team_characters`, shared with the usage stats.
2. The companion sends what the game said. The site works out the rest, such as
   when a season ends.
3. Any season the site knows can be uploaded, however old. Teams from an unknown
   season or stage, or with a character that `characters` lacks, are skipped and
   named in the answer. The companion sends them again later: the game shows a
   Theater or Abyss win only once.
4. Only wins are sent. Restarts and lost fights aren't. Theater teams with lent
   characters are, and nothing marks them.
5. The companion asks once for all three modes, saying what it reads, then
   uploads without asking again. It only uploads for the game account the player confirmed.
6. The owned characters stay one list per season in `user_battle_records`. A
   list is saved only if it was read before the season ended, because players
   get new characters later. The last list read during the season is kept, whichever
   arrives first. Theater has no list, because it has no usage rate.
7. A Theater team belongs to its stage and act. An Arcana Challenge can be taken
   on in different acts, so it is stored without one.

The site no longer imports HoYoLAB files. The tool that saves one stays, to check
what the companion reads. Records imported earlier stay in the `record` column,
unread, until the owner agrees to drop it.

## Accepted amendment (2026-12-28)

Reuse `record` for the newest solo Stygian menu read per user, server and
season. A marked `stygian-v1` record replaces any earlier import for that
season. Ignore unmarked values. Keep the difficulty, teams and fight times
together, even after the season closes. A repeated season in one upload
keeps only the marker and read time, so an older upload cannot supply a
misleading total. The owned list still follows rule 6.

## Consequences

- We know that a player used a team, not how often. Rates and the Theater list
  count players, so that is enough.
- Most past seasons have teams but no owned list, so they don't count towards
  rates.
- Someone who gets a character on a season's last day counts as owning it all
  season.
- The site keeps a list of season end dates (`stygian-seasons.ts`). New seasons
  must be added each game version. Until then their teams are skipped and sent
  again later, but a list read meanwhile isn't kept.
- Someone who first uploads after a season ends has teams for it, but doesn't
  count towards its rates.
- Two game accounts on one server have their teams mixed together, instead of
  replacing each other's.
- A team a player added stays in `teams` after they delete their account. It
  doesn't say who used it.
- Teams with Manekin or Manekina are never saved, because the site leaves them out
  of `characters`.
- Theater stages are checked against the pipeline's season file, which has the
  newest three seasons. Abyss has its own list of seasons (`abyss-seasons.ts`),
  extended each game version.
- A strong character lent by a friend can make a Theater team look better than it
  is.
