# Companion Build Audit

Use the [app key](sync-connect.md) and [format 1](sync-versions.md) for both requests.
The site reads the account's saved roster. The app sends no roster or game UID.

## GET /api/sync/audit?v=1

`buildNext` and `onTrack` are in site order. Each row has `id` (the character's
`name_id`), `name`, `element`, `icon` and `splash`. The alphabetical `ignored` list
has just those fields. Checked rows also have these fields.

- `usage` is a percentage like `"22%"`, or null when unavailable.
- `planner` is `add`, `in_planner`, `full` or `none`.
- `level` and `weapon` give `current`, `target`, `cap`, `targetCap`, `reached`
  and an optional weapon image in `icon`. A missing tile is null. An equipped
  weapon stays at its current level unless Builds recommends raising it.
- `talents` lists the site's meters in upgrade order. Each has `kind`, `label`,
  `name`, `current`, `target`, `currentPct`, `targetPct` and `reached`.
  Without saved levels the list is empty.

`hasRoster` means the account owns at least one character. `skipped` counts
characters without levels. `ungraded` explains missing Builds data or is null.
Show `emptyMessage` when Build next is empty.

## POST /api/sync/audit?v=1

Send `{"id":"Furina","ignored":true}` to ignore Furina or `false` to undo.
Only that character changes. Read the audit again after `{"ok":true}`.

To add one or more rows, send `{"edit":"audit","ids":["Furina","Yelan"]}` to
[POST /api/sync/goals?v=1](sync-goals.md). Send 1 to 256 character IDs of up to
64 characters each. The site checks the roster again and adds matching Build
next rows in rank order until Goals is full. It skips unknown IDs, ignored
characters and existing goals. Read Goals and Audit again after the change.

The shared limit is 60 requests per minute per IP (429). Both methods return
400 for invalid input, 401 for a missing or invalid app key and 500 for a
database failure. A full ignore list returns 409. A failed Builds fetch returns 502.
