# Companion characters format

## The player's characters

Send `GET /api/sync/characters` with `Accept: application/json` and
`Authorization: Bearer <app key>`. Get the [app key through the browser](sync-connect.md). No body or game UID is needed.

The [example response](sync-characters.example.json) uses illustrative values.

| Field                                            | Type and meaning                                                                                                                                                |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hasRoster`                                      | Whether the account has a saved roster. Without one, every `owned` is false because nothing is known yet.                                                       |
| `characters`                                     | Every character in the site's order. The Traveler is one entry.                                                                                                 |
| `characters[].id`                                | The character's `name_id`.                                                                                                                                      |
| `characters[].name`, `weaponType`, `rarity`      | Text to show and the number of stars.                                                                                                                           |
| `characters[].element`                           | Null for the Traveler.                                                                                                                                          |
| `characters[].beta`                              | Whether the character isn't released yet.                                                                                                                       |
| `characters[].icon`, `splash`, `art`             | Images: square portrait, wide and tall.                                                                                                                         |
| `characters[].owned`                             | Whether the saved roster has the character.                                                                                                                     |
| `characters[].progress`                          | Null when no levels are saved. Otherwise `level`, `ascension` (0 to 6), `constellation`, `talents`, `elements`, `weapon`, `sets`, `stats` and `artifacts`.      |
| `characters[].progress.constellation`, `talents` | Null for the Traveler, who has them per element in `elements`.                                                                                                  |
| `characters[].progress.elements`                 | The Traveler's known elements, the selected one first: `element`, `selected`, `constellation` and `talents`. Empty when unknown, and for everyone else.         |
| `characters[].progress.weapon`                   | Null when nothing is equipped. Otherwise `name`, `icon`, `rarity`, `level`, `maxLevel`, `refinement` and `stats`: base ATK, then the second stat if it has one. |
| `characters[].progress.sets`                     | Worn sets with 2 or more pieces: `name`, `icon` and `count`.                                                                                                    |
| `characters[].progress.stats`                    | Card totals. Positive Healing Bonus follows Energy Recharge, before DMG bonuses. Empty without base stats.                                                      |
| `characters[].progress.artifacts`                | Worn pieces, flower to circlet, without empty slots: `slot`, `set`, `icon`, `rarity`, `level`, `main` and `substats`.                                           |
| `characters[].goals`                             | What a goal can be added for. The Traveler has one per element; an empty list means none.                                                                       |
| `characters[].goals[].item`                      | The `item` to send in an [`add`](sync-goals.md#changing-goals).                                                                                                 |
| `characters[].goals[].suggested`                 | What that goal would raise, worded as on the planner. Null when Builds suggests nothing, or nothing above the player's levels.                                  |
| `characters[].goals[].build`                     | Only for an owned character with several builds who wears artifacts: the `id` in `separateBuilds` that the gear fits best.                                      |

Every stat is a `name`, an `icon` and ready-made `text`, such as `46.6%`.

Read this again after an upload. `suggested` starts from the saved roster.

## One character's builds

`GET /api/character-builds/<id>` is public and needs no key. Use a `goals[].item`
from above as the ID, such as `Hutao` or `PlayerBoy-Pyro`.

| Field                        | Type and meaning                                                                                                                                  |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `title`                      | The character's title, or empty.                                                                                                                  |
| `skills`                     | Icons for `normal`, `skill` and `burst`.                                                                                                          |
| `constellations`             | `name` and `icon` of all six, in order.                                                                                                           |
| `outdated`                   | True when the character changed since our sims, so `builds` is null.                                                                              |
| `builds`                     | Null when there are none. Any list in it can be empty.                                                                                            |
| `builds.weapons`             | `name` and `icon`, best first. `fallback` is true for usable but less recommended ones, always last.                                              |
| `builds.sets`                | `name`, `icons` (two for a 2 + 2 build), `fallback` as above, and optional `teams` it needs, such as `Furina teams`. `element` is for older apps. |
| `builds.sets[].wants`        | The pieces the build takes: `count` of any one of the named `sets`. Compare with `progress.sets`.                                                 |
| `builds.mainStats`           | `slot`, `icon` and `stats`, best first.                                                                                                           |
| `builds.substats`            | `name` and `icon`, best first.                                                                                                                    |
| `builds.talents.targets`     | Talents in leveling order, each with a `name`, `icon`, target `level`, `crown` marker and `tip` lines.                                            |
| `builds.talents.lowPriority` | Null or a list without levels. If `ranked`, show each row’s damage `rank`, ties and conditions.                                                   |
| `builds.invest`              | Cards of what to raise: `title`, `rows`, and `fromGuide` when there is no sim to measure it.                                                      |
| `builds.invest[].rows`       | `name`, `icon`, `rank`, `gain`, `tier` and `crown` as text or null, `bar` (0 to 100), `tone` and `tip`.                                           |
| `builds.invest[].rows[].tip` | Two lines for a tooltip: what the gain measures, then its range across teams.                                                                     |
| `separateBuilds`             | Only for a character with several builds, such as Raiden. Each has an `id`, a `name` and the same fields as `builds`, in the guide's order.       |

`builds` mixes all of a character's builds, for older apps. When `separateBuilds`
is there, show a switch with each `name` and take everything from the picked one.
Its lists can be empty: never fill them from `builds`. Open the switch on the
player's `goals[].build`, else on the first. `id` stays the same when a
name changes, so save that if you remember the pick.

The app skips the Talents card in `builds.invest` when it has `builds.talents`.
Version 0.3.0 still reads the ranked rows in that card.

Every image is an absolute URL on `https://api.lightkeepers.moe` or null.

## Responses and limits

| Status   | Response                                                                                                                         |
| -------- | -------------------------------------------------------------------------------------------------------------------------------- |
| 200      | JSON. The player's characters come with `Cache-Control: private, no-store`; builds can be cached.                                |
| 400      | Invalid `v`.                                                                                                                     |
| 401      | `/api/sync/characters` without a valid key.                                                                                      |
| 404      | `/api/character-builds` for an unknown ID.                                                                                       |
| 410      | [Format too old](sync-versions.md). Update the app.                                                                              |
| 429      | JSON `message`. Per client IP and minute: 60 for the player's characters, shared with the other sync routes, and 600 for builds. |
| 500, 502 | JSON `message`: reading the account or the builds failed.                                                                        |
