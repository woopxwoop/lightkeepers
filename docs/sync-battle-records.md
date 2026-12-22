# Companion battle records upload

Send battle records as JSON to `POST /api/sync/battle-records`.
Use `Content-Type: application/json`, `Accept: application/json` and
`Authorization: Bearer <sync key>`. The key names the Lightkeepers account, as
it does for the [roster upload](sync-upload.md). Never send the UID.

There are two formats. The companion reads the game and sends version 2: teams
that beat a stage. A body without `version` is a Battle Chronicle refresh.

## Version 2: teams

Examples with made-up data: [the Stygian menu](sync-battle-records.v2.example.json)
and [Theater and Abyss wins](sync-battle-records.v2-wins.example.json). Unknown
keys are ignored. Anything invalid refuses the whole upload.

Send any of `stygian`, `theater` and `abyss`, but at least one, each with at
most 100 entries.

| Field               | Meaning                                                                                                                 |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `version`           | `2`                                                                                                                     |
| `server`            | `os_usa`, `os_euro`, `os_asia` or `os_cht`                                                                              |
| `readAt`            | ISO 8601 time the owned characters were read                                                                            |
| `ownedCharacterIds` | Optional. Every character the game account owns, each once. Leave it out if any couldn't be read. Not used for Theater. |
| `stygian[]`         | Solo runs. A season can repeat.                                                                                         |
| `scheduleId`        | The game's season id. Any past season is fine.                                                                          |
| `difficulty`        | 1 to 6                                                                                                                  |
| `fights[]`          | Fights won, each number once per run                                                                                    |
| `fights[].fight`    | 1 to 3, in the game's order                                                                                             |
| `fights[].team`     | 1 to 4 different character ids. Both Traveler twins count as `10000005`.                                                |
| `travelerElement`   | Optional, per fight. Leave it out when unsure.                                                                          |
| `fights[].seconds`  | Optional. How long the win took, 1 to 36,000.                                                                           |

`theater[]` has one entry per fight won. Teams with lent characters count too.

| Field                                | Meaning                                                             |
| ------------------------------------ | ------------------------------------------------------------------- |
| `scheduleId`                         | The game's season id                                                |
| `difficultyId`                       | The game's `RoleCombatDifficulty` id, one per season and difficulty |
| `stageId`                            | The game's `RoleCombatLevel` id                                     |
| `act`                                | 1 to 20. Leave it out for an Arcana Challenge.                      |
| `stella`                             | Whether the fight earned its Stella                                 |
| `team`, `travelerElement`, `seconds` | As in `fights[]`                                                    |

`abyss[]` has one entry per chamber cleared.

| Field      | Meaning                                                                                                         |
| ---------- | --------------------------------------------------------------------------------------------------------------- |
| `floorId`  | The game's `TowerFloor` id, for floors 9 to 12                                                                  |
| `chamber`  | 1 to 3                                                                                                          |
| `stars`    | Stars this clear earned, 0 to 3                                                                                 |
| `wonAt`    | ISO 8601 time. Tells the season of floors 9 and 10, whose ids are reused.                                       |
| `halves[]` | `half` (1 or 2), with `team`, `travelerElement` and `seconds` as in `fights[]`. No character is in both halves. |

Teams are added to what is stored; nothing is removed. A team is stored once per
season, difficulty and stage with its best result and fastest time, so sending it
again is safe.

The answer is
`{"ok":true,"saved":2,"unknownSeasons":["5269015"],"unknownCharacters":[10000999],"notSaved":{"theater":[0],"abyss":[]}}`.

- `saved` is how many seasons were stored.
- `unknownSeasons` are Stygian seasons that aren't in the site's list yet
  (`src/lib/boards/stygian-seasons.ts`) and weren't stored: send them again later.
- `unknownCharacters` were in teams that weren't stored. New characters are added
  after release; Manekin and Manekina never are.
- `notSaved` has the positions in `theater` and `abyss` of the wins to send again
  later, because of an unknown season, stage or character.

Other statuses are the same as below, with a limit of 10,000 stored teams.

## Battle Chronicle refresh: request fields

The body is the file `refresh-battle-chronicle.ts` writes, unchanged
([example](sync-battle-records.example.json), with made-up data).

Everything is required unless marked optional. Unknown keys are ignored.
Anything invalid refuses the whole upload. Times are ISO 8601. Character ids
are the game's, and both Traveler twins are stored as `10000005`.

| Field                             | Meaning                                                                                                                   |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `server`                          | `os_usa`, `os_euro`, `os_asia` or `os_cht`                                                                                |
| `refreshedAt`                     | When the owned characters were read                                                                                       |
| `ownedCharacterIds`               | Every character the game account owns, each once                                                                          |
| `abyss`, `theater`, `stygian`     | `{ mode, seasons }`. `mode` repeats the name. At most 2 seasons, which can be empty.                                      |
| `seasons[].scheduleId`            | The game's season id, up to 15 digits                                                                                     |
| `seasons[].closes`                | When the season ends, within 120 days of now                                                                              |
| Abyss `floors[].chambers[]`       | `chamber`, `stars`, `maxStars` and `halves[]` of `{ half, team }`                                                         |
| Theater `difficultyId`, `stellas` | The run's difficulty and Stellas earned                                                                                   |
| Theater `fights[]`                | `act`, `tarotBout` (null outside Arcana Challenges), `stella`, `enemies`, `team`, optional `travelerElement`. At most 20. |
| Stygian `difficulty`, `bosses[]`  | Solo only. `monsterId`, `enemy`, `team`, optional `travelerElement`. At most 3.                                           |

A floor, chamber, half, act, Arcana Challenge or boss can appear once per
season, and a character once per team of up to 4.

## Responses

| Status | Response                                                                                                               |
| ------ | ---------------------------------------------------------------------------------------------------------------------- |
| 200    | `{"ok":true,"saved":5}`: how many seasons were stored. A season sent again replaces its record. Seasons left out stay. |
| 400    | JSON `message`: the body isn't JSON, a field is invalid, or the account already holds 300 seasons and this adds one.   |
| 401    | JSON `message` of `Unauthorized`: the key is missing, malformed or revoked.                                            |
| 429    | The shared API budget is used up: 60 requests per minute per client IP.                                                |
| 500    | Nothing was saved. Sending the same refresh again is safe.                                                             |

The owned characters are kept only as
[ADR-0036](../adr/0036-battle-teams-from-the-game.md) rule 6 allows; the response
doesn't say whether they were.

## Compatibility

Keep accepting what released companion apps send. When the format changes, keep
the older example and its test.
