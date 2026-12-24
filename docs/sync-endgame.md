# Companion endgame format

Send `GET /api/sync/endgame` with `Accept: application/json` and
`Authorization: Bearer <app key>`. Get the [app key through the browser](sync-connect.md). No body or game UID is needed.

It gives the boards that `/tools/abyss` and `/tools/stygian` open on for the
player's saved roster, and their cast as on `/tools/theater`. Stygian uses that
page's default mode, "Usage rate". The
[example response](sync-endgame.example.json) is shortened, with a made-up roster.

## Query parameters

| Request                                 | Answer                                                                            |
| --------------------------------------- | --------------------------------------------------------------------------------- |
| `?utc_offset=-6`                        | The player's hours from UTC, to pick their season and its days left. Default `0`. |
| `?mode=abyss&top=<key>&bottom=<key>`    | Only `abyss`, with these teams fixed. Send an offer's `pins`.                     |
| `?mode=stygian&top=…&middle=…&bottom=…` | The same for `stygian`.                                                           |

Teams that can't be fixed, for example after the usage data changed, are
ignored: `changed` is then false and the board is the best one.

## Response fields

| Field               | Type and meaning                                                                                                 |
| ------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `hasRoster`         | Whether the account has a saved roster. Without one there are no boards and nobody is in the cast.               |
| `characters`        | Every character named below, by `name_id`: `name`, `element` (or null), `icon` (square), `card` and `art` (3:4). |
| `characters[].card` | Not every character has one. If it doesn't load, use `art`.                                                      |
| `abyss`, `stygian`  | Null without a roster, or when it couldn't be loaded.                                                            |
| `theater`           | The running season, then the next if it's known. Null when it couldn't be loaded.                                |

### Boards

| Field                    | Type and meaning                                                                  |
| ------------------------ | --------------------------------------------------------------------------------- |
| `meta`                   | Texts for under the title, such as the blessing and the date.                     |
| `predicted`              | The Abyss is new, so its teams are predicted from past ones and `usage` is null.  |
| `changed`                | The player's own choices are on the board.                                        |
| `closest`                | No board can be filled with owned characters, so this one names `missing` ones.   |
| `slots`                  | In order, or null when there is no board at all.                                  |
| `slots[].slot`           | `top`, `middle` or `bottom`, with its `label` to show.                            |
| `slots[].members`        | Four `name_id`s. `missing` lists those not owned.                                 |
| `slots[].usage`          | Percent of this team's uses that were in this slot.                               |
| `slots[].mark`           | `pick` when the player chose this team, `adjusted` when that changed it, or null. |
| `slots[].movedIn`        | On an `adjusted` slot, who wasn't in it on the best board.                        |
| `slots[].chambers`       | Abyss only: a `label` and up to three `enemies`, each a `name` and `icon`.        |
| `slots[].boss`           | Stygian only: `name` and `art`, or null.                                          |
| `slots[].offers`         | Teams that keep the board full, best first, with the one in use. Up to nine.      |
| `offers[].inUse`, `best` | Whether it's on the board, and whether it ranks first.                            |
| `offers[].changes`       | Short names of the other slots it would change.                                   |
| `offers[].pins`          | Query parameters to use it, besides `mode`. Empty goes back to the best board.    |

### Theater

| Field                        | Type and meaning                                                                                           |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `when`, `month`, `countdown` | `now` or `next`, and texts to show.                                                                        |
| `elements`                   | The season's elements.                                                                                     |
| `trials`                     | `name_id`s of the characters everyone can use.                                                             |
| `difficulty`                 | The one to open on: the hardest the player can enter.                                                      |
| `difficulties[]`             | Lowest first: `difficulty`, `name` and `minLevel`.                                                         |
| `count`, `required`, `limit` | Characters who can join, needed to enter and allowed at most. All three include the trial characters.      |
| `missing`, `friendFills`     | How many more are needed, and whether borrowing one is enough.                                             |
| `cast.ready`, `cast.below`   | Owned characters who can join, and who could at `minLevel`: `id`, `level` (null if not saved) and `guest`. |
| `steps`                      | The cheapest way in: level `levelCount` of `levelOptions`, then get `newCharacters`. `easier` may be null. |
| `acts[]`, `arcana[]`         | `enemyLevel` and the possible `stages`: `boss` or null, `elite`, `enemies` and `hints`.                    |
| `hints[]`                    | `kind` is `element` with an `element`, or `good` or `hazard` with a `label`.                               |

Every image is an absolute URL on `https://api.lightkeepers.moe`. Read this
again after an upload.

## Responses and limits

| Status | Response                                                                  |
| ------ | ------------------------------------------------------------------------- |
| 200    | JSON, with `Cache-Control: private, no-store`.                            |
| 400    | JSON `message`: an unknown `mode` or a `utc_offset` beyond 14 hours.      |
| 401    | No valid key.                                                             |
| 410    | [Format too old](sync-versions.md). Update the app.                       |
| 429    | JSON `message`: the shared limit of 60 requests per minute per client IP. |
| 500    | JSON `message`: reading the account failed.                               |
