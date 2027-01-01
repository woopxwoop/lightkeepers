# Companion goals format

Send `GET /api/sync/goals` with `Accept: application/json` and
`Authorization: Bearer <app key>`. The [app key](sync-connect.md) identifies the player.
No body, game UID or login session is needed.

## Query parameters

| Request                    | Costs included                                 |
| -------------------------- | ---------------------------------------------- |
| `?scope=starred` (default) | Every saved starred goal.                      |
| `?scope=all`               | Every saved goal.                              |
| `?scope=goal&goal=goal-1`  | Only the goal with that ID. URL-encode the ID. |

Add `needs=1` to also get what each goal needs by itself. With `scope=all`, the app
can then total any selection while the site can't be reached. An older site ignores it.

## Response fields

The [example response](sync-goals.example.json) uses illustrative values.
The planner combines the goals in the requested scope. The
companion compares them with the amounts it reads on the PC. It sends those to the
site [separately](sync-materials.md).

| Field                             | Type and meaning                                                                                     |
| --------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `goals`                           | Every saved goal in planner order, regardless of scope.                                              |
| `goals[].id`                      | Opaque string for the `goal` query parameter.                                                        |
| `goals[].name`                    | Character or weapon name, falling back to its identifier if missing from the catalog.                |
| `goals[].kind`                    | `character` or `weapon`.                                                                             |
| `goals[].item`                    | What it raises: a character's `name_id` or a weapon's numeric ID as a string.                        |
| `goals[].starred`                 | Boolean indicating whether the player starred the goal.                                              |
| `goals[].summary`                 | What the goal raises, worded as on the planner. A character's talents are attack, skill, burst.      |
| `goals[].start`, `goals[].target` | `level`, `ascension` (0 to 6) and, for a character, `talents` with `normal`, `skill` and `burst`.    |
| `goals[].icon`                    | Optional absolute URL on `https://api.lightkeepers.moe`.                                             |
| `mora`                            | Number of Mora required, including zero.                                                             |
| `materials`                       | Array of positive material totals, excluding Mora and EXP items.                                     |
| `materials[].id`                  | Opaque string identifying the material on the site. Current IDs are numeric strings.                 |
| `materials[].amount`              | Number of units required.                                                                            |
| `groups`                          | Where to get the `materials`, in display order. Every material is in exactly one group.              |
| `groups[].kind`                   | `domain`, `weekly` (boss), `boss` (world), `enemy`, or `other` when the site knows no place.         |
| `groups[].name`                   | The place or enemy. For `other`, the material's name.                                                |
| `groups[].icon`                   | Optional portrait of the boss or enemy. Domains and `other` have none.                               |
| `groups[].days`                   | Optional weekdays a domain is open, such as `["Mon", "Thu", "Sun"]`. Days start at 4 AM server time. |
| `groups[].materials`              | IDs from `materials[].id`, with ranks of one material together, lowest first.                        |
| `crafting`                        | Optional. Ranks of one material, lowest first. 3 of one craft into 1 of the next. See below.         |
| `crafting[][].id`, `[].name`      | As in `materials`. A rank the goals don't need is here but not in `materials`.                       |
| `exp`                             | Array of positive EXP totals, one per kind.                                                          |
| `exp[].kind`                      | `character` or `weapon`.                                                                             |
| `exp[].amount`                    | EXP points required.                                                                                 |
| `exp[].items`                     | Array of items that supply this kind of EXP.                                                         |
| `exp[].items[].value`             | EXP points supplied by one item.                                                                     |
| `needs`                           | Only with `needs=1`. What each goal needs, by goal ID, in any scope. See below.                      |

Each material and EXP item has an English `name`. Their optional `icon`, like a
group's, is an absolute URL on `https://api.lightkeepers.moe`. Match names to GOOD keys by
keeping ASCII letters and digits and lowercasing them. Treat icon URLs as
opaque. The site currently serves WebP.

`crafting` lists only materials that a goal needs above the lowest rank, and stops at
the highest rank needed. For example, a goal that needs only Philosophies of Justice gets:

```json
"crafting": [
  [
    { "id": "104341", "name": "Teachings of Justice" },
    { "id": "104342", "name": "Guide to Justice" },
    { "id": "104343", "name": "Philosophies of Justice" }
  ]
]
```

Each entry in `needs` covers one goal:

```json
"needs": {
  "goal-1": {
    "mora": 1673100,
    "materials": { "100058": 168 },
    "exp": { "character": 7000000, "weapon": 0 }
  }
}
```

To total a selection, add up its entries. Names, groups and crafting come from the
`scope=all` answer: drop the materials the selection doesn't need, then the empty
groups, and cut each crafting list after the highest rank still needed. An `other`
group takes the name of its last remaining material.

If no goals match, including when a selected goal was deleted, `mora` is 0
and `materials`, `groups`, `crafting` and `exp` are empty. The full `goals` list is still returned.

## Changing goals

Send `POST /api/sync/goals` with one change as JSON (ADR-0037). Use the same
app key as for reading goals.

| Body                                      | Effect                                                                                                             |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `{ "edit": "add", "id", "kind", "item" }` | Adds a starred goal. The app makes the `id`, up to 64 characters. The site sets its start and target.              |
| `{ "edit": "target", "id", "target" }`    | Sets the whole target, in the shape of `goals[].target`. It is raised where the start or its own levels need more. |
| `{ "edit": "star", "id", "starred" }`     | Stars or unstars it.                                                                                               |
| `{ "edit": "remove", "id" }`              | Removes it. Succeeds if it is already gone.                                                                        |
| `{ "edit": "audit", "ids" }`              | Adds missing character and weapon goals for the selected [Build Audit](sync-audit.md) rows.                        |

The change applies to the stored list, whatever the app last read, so read the
goals again after it. Sending one again is safe.

`GET /api/sync/goals/choices` lists what a goal can be added for, with the same
key: `{ "choices": [{ "kind", "item", "name", "owned", "icon" }] }`, owned
first. `icon` is optional.

## Responses and limits

| Status | Response                                                                                               |
| ------ | ------------------------------------------------------------------------------------------------------ |
| 200    | JSON totals with `Cache-Control: private, no-store`, or `{"ok":true}` for a change.                    |
| 400    | JSON `message` for an unknown scope or a missing or blank ID with `scope=goal`, or a malformed change. |
| 401    | JSON `message` of `Unauthorized` for a missing, malformed, unknown or revoked key.                     |
| 404    | JSON `message` for a new target or star on a goal that was removed.                                    |
| 409    | JSON `message` for the player: 100 goals already, or something the planner doesn't know.               |
| 410    | [Format too old](sync-versions.md). Update the app.                                                    |
| 429    | JSON `message` when the shared API budget is exhausted.                                                |
| 500    | Internal failure reading the key, goals or planner costs.                                              |

The shared API limit of 60 requests per minute per client IP applies before
authentication, as for [uploads](sync-upload.md).
