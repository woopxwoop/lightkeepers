# Companion battle records upload

Send one Battle Chronicle refresh as JSON to `POST /api/sync/battle-records`.
Use `Content-Type: application/json`, `Accept: application/json` and
`Authorization: Bearer <sync key>`. The key names the Lightkeepers account, as
it does for the [roster upload](sync-upload.md). Never send the UID.

The body is the file `refresh-battle-chronicle.ts` writes, unchanged
([example](sync-battle-records.example.json), with made-up data).

## Request fields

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
[ADR-0034](../adr/0034-battle-records-and-usage.md) rule 3 allows; the response
doesn't say whether they were.

## Compatibility

Keep accepting what released companion apps send. When the format changes, keep
the older example and its test.
