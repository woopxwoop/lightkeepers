# Companion goals format

Send `GET /api/sync/goals` with `Accept: application/json` and
`Authorization: Bearer <sync key>`. Use the same key from Lightkeepers
Settings as for [uploads](sync-upload.md). The key identifies the player.
No body, game UID or login session is needed.

## Query parameters

| Request | Costs included |
| --- | --- |
| `?scope=starred` (default) | Every saved starred goal. |
| `?scope=all` | Every saved goal. |
| `?scope=goal&goal=goal-1` | Only the goal with that ID. URL-encode the ID. |

## Response fields

The [example response](sync-goals.example.json) uses illustrative values.
The planner combines the goals in the requested scope. The
companion compares them with local inventory. No inventory is uploaded.

| Field | Type and meaning |
| --- | --- |
| `goals` | Every saved goal in planner order, regardless of scope. |
| `goals[].id` | Opaque string for the `goal` query parameter. |
| `goals[].name` | Character or weapon name, falling back to its identifier if missing from the catalog. |
| `goals[].kind` | `character` or `weapon`. |
| `goals[].starred` | Boolean indicating whether the player starred the goal. |
| `goals[].icon` | Optional absolute URL on `https://api.lightkeepers.moe`. |
| `mora` | Number of Mora required, including zero. |
| `materials` | Array of positive material totals, excluding Mora and EXP items. |
| `materials[].id` | Opaque string identifying the material on the site. Current IDs are numeric strings. |
| `materials[].amount` | Number of units required. |
| `exp` | Array of positive EXP totals, one per kind. |
| `exp[].kind` | `character` or `weapon`. |
| `exp[].amount` | EXP points required. |
| `exp[].items` | Array of items that supply this kind of EXP. |
| `exp[].items[].value` | EXP points supplied by one item. |

Each material and EXP item has an English `name` and an optional absolute
`icon` URL on `https://api.lightkeepers.moe`. Match names to GOOD keys by
keeping ASCII letters and digits and lowercasing them. Treat icon URLs as
opaque. The site currently serves WebP.

If no goals match, including when a selected goal was deleted, `mora` is 0
and `materials` and `exp` are empty. The full `goals` list is still returned.

## Responses and limits

| Status | Response |
| --- | --- |
| 200 | JSON totals with `Cache-Control: private, no-store`. |
| 400 | JSON `message` for an unknown scope or a missing or blank ID with `scope=goal`. |
| 401 | JSON `message` of `Unauthorized` for a missing, malformed, unknown or revoked key. |
| 429 | JSON `message` when the shared API budget is exhausted. |
| 500 | Internal failure reading the key, goals or planner costs. |

The shared API limit of 60 requests per minute per client IP applies before
authentication, as for [uploads](sync-upload.md).
