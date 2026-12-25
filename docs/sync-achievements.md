# Companion achievements format

Send `GET /api/sync/achievements` with `Accept: application/json` and
`Authorization: Bearer <app key>`. Get the [app key through the browser](sync-connect.md). No body or game UID is needed.

The answer is what the site's Achievements page shows, already worded and
sorted. The [example response](sync-achievements.example.json) is made up.

`achievements` is null until the app has uploaded some. Otherwise:

| Field           | Type and meaning                                                                       |
| --------------- | -------------------------------------------------------------------------------------- |
| `done`, `total` | Finished achievements and all of them. Each tier of a series counts.                   |
| `primogemsLeft` | Primogems from the unfinished ones.                                                    |
| `categories`    | `id`, `name`, `icon`, `done` and `total`, in the game's order with complete ones last. |
| `todo`          | The next tier of each unfinished achievement, closest to finished first.               |
| `finished`      | The highest finished tier of each achievement, newest first and undated last.          |

An achievement with some tiers finished is in both lists. Each row has:

| Field                              | Type and meaning                                                                        |
| ---------------------------------- | --------------------------------------------------------------------------------------- |
| `id`                               | The game's ID of the tier. Unique within a list.                                        |
| `category`                         | The `id` of its category.                                                               |
| `name`, `description`, `primogems` | Text to show, and the tier's reward.                                                    |
| `tiers`                            | How many of its tiers are `done`, of the `total` (1 to 3).                              |
| `progress`                         | Null for one-offs and finished rows. Otherwise `label` to show and `part`, from 0 to 1. |
| `finishedAt`                       | Unix seconds. Null when unfinished or when the game has no date.                        |

`icon` is an absolute URL on `https://api.lightkeepers.moe` or null. Read this
again after an upload.

## Responses and limits

| Status | Response                                                                  |
| ------ | ------------------------------------------------------------------------- |
| 200    | JSON with `Cache-Control: private, no-store`.                             |
| 400    | Invalid `v`.                                                              |
| 401    | No valid key.                                                             |
| 410    | [Format too old](sync-versions.md). Update the app.                       |
| 429    | JSON `message`: the shared limit of 60 requests per minute per client IP. |
| 500    | JSON `message`: reading the key or the achievements failed.               |
