# Companion upload format

Send a whole-account GOOD snapshot as JSON to `POST /api/sync/upload`.
Use `Content-Type: application/json`, `Accept: application/json` and
`Authorization: Bearer <app key>`. The [app key](sync-connect.md) starts
with `lkapp_` followed by 43 ASCII letters, digits,
underscores or hyphens. The key identifies the destination site user.
The route does not use a login session or a game UID.

[Example upload](sync-upload.example.json) uses made-up account data.
The [first format](sync-upload.v1.example.json) had no `achievements`.

## Request fields

The body must be a JSON object. Required numbers in rows must be finite JSON
numbers. Where a field has an integer range below, the site truncates toward
zero and clamps to that range. Key strings are trimmed before length checks
(lengths are in UTF-16 code units).

| Field          | Type and requirement                                                 | Site behavior                                                                                                                                          |
| -------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `format`       | Required string, exactly `"GOOD"`                                    | Selects the GOOD parser.                                                                                                                               |
| `version`      | Optional for the site. Companion sends number `3`.                   | Ignored.                                                                                                                                               |
| `source`       | Optional for the site. Companion sends string `"Lightkeepers Sync"`. | Ignored.                                                                                                                                               |
| `characters`   | Required array of character objects                                  | Must list at least one catalog character before applying weapons. The resulting catalog roster is limited to 256 entries with IDs up to 64 code units. |
| `weapons`      | Required array of weapon objects                                     | Replaces the weapon inventory. Up to 2,048 readable rows. Empty clears it.                                                                             |
| `artifacts`    | Required array of artifact objects                                   | Replaces the artifact inventory. Up to 8,192 readable rows. Empty clears it.                                                                           |
| `achievements` | Optional object                                                      | Replaces the stored achievements. Missing means unknown and leaves them as they are.                                                                   |

Unrecognized keys at any level are ignored, including UID, profile, materials
([their own route](sync-materials.md)),
other account data, and producer item identifiers or experience. The companion
omits those fields. The route has no separate GOOD file-size check. The
production image configures a 10 MiB request-body limit at the adapter.

### Character

| Field                          | Type and requirement                                       | Site behavior                                                                                                                            |
| ------------------------------ | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `key`                          | String, required for a readable row, 1–64                  | GOOD character key used to match the catalog. For duplicate keys the highest level wins, then highest constellation, then the first row. |
| `level`                        | Required number, 1–90                                      | Character level.                                                                                                                         |
| `constellation`                | Required number, 0–6                                       | Constellation rank.                                                                                                                      |
| `ascension`                    | Required number, 0–6                                       | Ascension rank.                                                                                                                          |
| `talent`                       | Required object                                            | Talent levels in the roster.                                                                                                             |
| `talent.auto`                  | Number, 1–10. Required unless `talent.normal` supplies it. | Normal attack level.                                                                                                                     |
| `talent.normal`                | Optional number, 1–10                                      | Alias used when `auto` is missing or null.                                                                                               |
| `talent.skill`, `talent.burst` | Required numbers, 1–10                                     | Skill and burst levels.                                                                                                                  |

The site sets catalog characters in the snapshot to owned and clears ownership
and progress for absent characters. Unknown catalog keys do not become roster
entries.

### Weapon

| Field        | Type and requirement                      | Site behavior                                                                                        |
| ------------ | ----------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `key`        | String, required for a readable row, 1–64 | GOOD weapon key.                                                                                     |
| `level`      | Required number, 1–90                     | Weapon level.                                                                                        |
| `ascension`  | Required number, 0–6                      | Ascension rank.                                                                                      |
| `refinement` | Required number, 1–5                      | Refinement rank.                                                                                     |
| `location`   | Optional string, 0–64                     | GOOD key of the wearer. Missing, non-string and overlong values become an empty string (unequipped). |
| `lock`       | Optional boolean                          | Only literal `true` is locked. All other values become false.                                        |

The first weapon at a character's location supplies their equipped weapon
progress. Traveler gear can match element-specific Traveler records. A weapon
at an unmatched location can add a default-progress character record after the
listed-character check.

### Artifact

| Field                 | Type and requirement                                                                 | Site behavior                                                                       |
| --------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| `setKey`              | String, required for a readable row, 1–64                                            | GOOD set key.                                                                       |
| `slotKey`             | Required for a readable row. One of `flower`, `plume`, `sands`, `goblet`, `circlet`. | Equipment slot.                                                                     |
| `level`               | Required number, 0–20                                                                | Upgrade level.                                                                      |
| `rarity`              | Required number, 1–5                                                                 | Star count.                                                                         |
| `mainStatKey`         | String, required for a readable row, 1–32                                            | Main stat key.                                                                      |
| `location`            | Optional string, 0–64                                                                | Wearer key, with the same normalization as weapon location.                         |
| `lock`                | Optional boolean                                                                     | Same normalization as weapon lock.                                                  |
| `substats`            | Optional array of substat objects                                                    | Keeps the first 6 readable rows. Missing or non-array input becomes an empty array. |
| `totalRolls`          | Optional number, 0–9                                                                 | Total substat rolls. Non-numeric types are ignored.                                 |
| `astralMark`          | Optional boolean                                                                     | Keeps the mark flag. Non-booleans are ignored.                                      |
| `elixirCrafted`       | Optional boolean                                                                     | Keeps the crafting flag. Non-booleans are ignored.                                  |
| `unactivatedSubstats` | Optional array of substat objects                                                    | Keeps the first 4 readable rows. Omitted from stored data if none remain.           |

In either substat array, `key` is a trimmed string of 1–32 code units for a
readable row. Every input row must have a finite numeric `value`. Optional
`initialValue` records the initial roll and is kept only when it is a finite
number. Retained `value` and `initialValue` must be within
−1,000,000 to 1,000,000 inclusive. Character, weapon, artifact and substat
rows with unreadable keys can be skipped, but the required-number checks run
first. A nonempty weapon or artifact array with no readable rows is rejected.

### Achievements

Leave `achievements` out if the game never sent the list, or if nothing is
finished. Unlike the lists above, anything invalid here refuses the whole
upload, and numbers must be integers within range.

| Field                   | Type and requirement         | Site behavior                                                |
| ----------------------- | ---------------------------- | ------------------------------------------------------------ |
| `finished`              | Required array, not empty    | Finished achievements, whether or not the reward is claimed. |
| `finished[].id`         | Required, 1–1,000,000        | The game's achievement ID.                                   |
| `finished[].finishedAt` | Optional, 1–4,294,967,295    | Unix seconds. Left out when the game has no date.            |
| `inProgress`            | Required array, can be empty | Unfinished achievements that count toward a total.           |
| `inProgress[].id`       | Required, 1–1,000,000        | The game's achievement ID.                                   |
| `inProgress[].progress` | Required, 0–4,294,967,295    | Current count.                                               |
| `inProgress[].total`    | Required, 1–4,294,967,295    | Count needed.                                                |

An ID can appear only once across both arrays, which hold at most 5,000 rows
together.

## Responses and limits

| Status | Response                                                                                                                                                                                                                                                               |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 200    | `{"ok":true,"changed":true}` if the roster, inventory, planner goals or achievements changed. Otherwise `changed` is false. Goals are brought up to the captured progress even if the roster already matches; a weapon goal only when the player has exactly one copy. |
| 400    | JSON `message` for an unreadable body or rejected snapshot, such as missing arrays, missing required numbers, invalid achievements or no known listed character.                                                                                                       |
| 401    | JSON `message` of `Unauthorized` for a missing, malformed or unrecognized key, including a revoked key.                                                                                                                                                                |
| 410    | [Format too old](sync-versions.md). Update the app.                                                                                                                                                                                                                    |
| 429    | JSON `message` when the shared API budget is exhausted.                                                                                                                                                                                                                |
| 500    | Internal failure, including a failed key lookup, character catalog load or save. The roster, goals and achievements are saved separately in that order, so a later one can fail after an earlier one was saved. Sending the same upload again is safe.                 |

The route checks the shared API budget before authentication: 60 requests per
minute per client IP, with Valkey counters when available and an in-process
fallback. It prefers Cloudflare's client IP, then the framework's client
address in production. Development may use X-Forwarded-For. Requests with
no usable IP skip the limiter.

## Compatibility

Keep accepting snapshots already-installed companion apps send. When changing
the format, keep an example of each older format and keep testing site
acceptance. Update this reference, the current example (including its
companion copy) and both repositories' tests together.
