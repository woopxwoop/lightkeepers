# ADR-0034: Battle records and Lightkeepers usage

- **Status:** Accepted (2026-12-21; rules 1 to 3 replaced by
  [ADR-0036](0036-battle-teams-from-the-game.md) 2026-12-22)
- **Decider:** repo owner
- **Enforced by:** review only

## Context

Players can export their Abyss, Theater and solo Stygian teams from HoYoLAB's
Battle Chronicle. They want to see their own past teams, and the site wants
usage data.

Abyss and Stygian usage already comes from YSHelper, as players who used a team
divided by players who own all its characters. There is no Theater source.
Battle Chronicle also lists the characters an account owns today, but not the
ones it owned in a past season.

## Decision

**Records**

The HoYoLAB import is gone: the companion reads teams from the game instead.
Rules 1 to 3 describe it and no longer apply, except that the UID is never stored.

1. `user_battle_records` holds one row per player, game server, mode and
   season. Importing a season again replaces its record. Seasons missing from an
   import stay. The server says where a record came from; the UID is never
   stored, because it identifies the player in game.
2. An import comes from a file in Settings, which shows the exact payload first,
   or from the companion, which uploads with the sync key when the player asks
   it to refresh. The companion says what it reads before the first time. The
   server validates both the same way and stores only the listed fields. It
   refuses more than two seasons per mode, seasons that aren't recent, and more
   fights than a real run has.
3. For Abyss and Stygian, an import also stores the character ids HoYoLAB lists
   for that game account, if they were read while the season was open or at most
   7 days after it closed, by HoYoLAB's dates. Later imports keep the list
   already stored, or none. A list that lacks a character the record used isn't
   stored. The refresh fails if the list is shorter than HoYoLAB's own count.
   The site's saved roster isn't used: it can be out of date or from another
   game account.
4. Both twins are stored as the site's one Traveler (`10000005`). Theater and
   Stygian fights also store the Traveler's element. Abyss doesn't report it.

**Sharing**

5. Players opt in separately from importing (`battle_usage_opt_ins`). It is off
   by default, and the opt-in says what is shared: teams, including rare ones,
   and which characters they own.
6. A pipeline job reads opted-in rows and writes the results to one CDN file,
   without account ids. Pages read that file, never the records.
7. The results are labelled "Lightkeepers players" and kept separate from
   YSHelper's. Whether they later feed the solver, forecast or tier list is left
   open. The records keep every team, so that can be decided from real data.

**Theater: teams known to work**

8. Theater has no usage rate. Players don't choose freely who they field, and
   most of the cast gets used anyway. We list the teams that earned the Stella
   on each stage, with how many players did.
9. An act draws one of several stages, so a team belongs to the stage, not the
   act: season, difficulty, act or Arcana Challenge, and enemies. The record
   keeps the enemy names to tell which stage it was.
10. Trial and borrowed characters count. Past seasons count, whenever they are
    imported. One clear is enough to list a team. Teams whose Traveler has a
    different element are listed separately.

**Abyss and Stygian: usage rates**

11. Rate = players who used the team and own all its characters, divided by
    players who own all its characters. Rows without a character list don't
    count. A player's records on two servers count as two players, each with its
    own list.
12. Each rate covers one group: full-star Floor 12, or one Stygian difficulty.
13. The job leaves out rates with fewer than 100 owners and teams used by fewer
    than 5 players, before writing the public file.

Build order: personal history, then Theater teams, then Abyss and Stygian next
to YSHelper.

## Consequences

- Our players see our recommendations, so our usage leans towards them. A solver
  that used these results would need to allow for that.
- The file comes from the player's PC, so the server can't prove HoYoLAB sent it.
  Rule 13's minimums limit what one edited file can do to a rate, but under
  rule 10 it could add a Theater team.
- Lists stored before 2026-12-22 came from the saved roster. The import
  was dev-only then.
- YSHelper may include some of the same players, so the two can't be added up.
- Theater is useful from the first few players. Abyss and Stygian rates stay
  empty until enough opt in, and at 100 owners are only good to about ±10
  points.
- A Theater team that worked may have relied on investment or blessings we
  don't record.
- We haven't checked whether HoYoLAB reports the Traveler's element during the
  fight or their current one.
- Enemy names follow the player's HoYoLAB language. Only English names match
  the site's stages so far.
- Most past Abyss and Stygian seasons show in personal history only.
- Opting out or deleting an account takes effect in the public file at the
  job's next run.
- One player with two Lightkeepers logins counts twice. We don't collect the
  UID to prevent it.
- Both tables need their deletes in `deleteAccountRows()`, in a release that
  follows the migration.
- Records are already separate per server, as profiles would be
  ([ADR-0032](0032-game-account-profiles.md)). Two game accounts on one server
  still replace each other's records.
