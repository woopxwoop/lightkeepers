# Companion materials format

The app sends how many ascension and talent materials, EXP books, ores and how
much Mora the player has (ADR-0045). Both requests need
`Accept: application/json` and `Authorization: Bearer <app key>`. The
[app key](sync-connect.md) identifies the player.

## The list

`GET /api/sync/materials` returns every material the planner knows, including
Mora and the EXP items. The [example list](sync-materials.list.example.json) is
shortened.

| Field              | Type and meaning                                                               |
| ------------------ | ------------------------------------------------------------------------------ |
| `materials[].id`   | Opaque string identifying the material, the same as in [goals](sync-goals.md). |
| `materials[].name` | English name. Match it to GOOD keys as described in [goals](sync-goals.md).    |

**Send amounts for these only.** Resin, Primogems, Genesis Crystals, food, quest
items and the game UID stay on the PC. Read the list again each time the app
starts, since a patch adds materials.

## Sending amounts

Send `POST /api/sync/materials` with `Content-Type: application/json`. The
[example upload](sync-materials.example.json) uses made-up amounts.

`materials` is a required object of `id` to amount. An amount is a whole number
from 0 to 4,294,967,295.

- **0 means the player has none.** Leave out a material that the app's own game
  data doesn't know, or that it couldn't read. The site then treats it as
  unknown. In the example that is Philosophies of Justice.
- Each upload replaces every saved amount, so always send all of them. This also
  replaces amounts from an imported file, and brings back amounts the player
  removed in Settings.
- The upload that reached the site last wins, even if an earlier one finishes
  after it.
- IDs that aren't on the list are dropped. Other keys in the body are ignored.
- One invalid amount or ID refuses the whole upload. So does an upload without
  any known material above 0. The saved amounts stay.
- The same amounts again only refresh the date the site shows, at most once an
  hour.

## When to send

- Only after this login's roster was uploaded, so never for a game account the
  player hasn't confirmed.
- After any waiting roster upload. Otherwise spent materials arrive before the
  levels they paid for.
- Then at most every 5 minutes if an amount changed, and once when the game
  closes.

## Responses and limits

| Status | Response                                                                      |
| ------ | ----------------------------------------------------------------------------- |
| 200    | The list, or `{"ok":true}` for an upload. `Cache-Control: private, no-store`. |
| 400    | JSON `message`: invalid `v`, an unreadable body, or a refused upload.         |
| 401    | No valid key.                                                                 |
| 410    | [Format too old](sync-versions.md). Update the app.                           |
| 429    | JSON `message`: the shared limit of 60 requests per minute per client IP.     |
| 500    | JSON `message`: reading the key or saving failed. Sending it again is safe.   |
| 502    | JSON `message`: the site couldn't load its material list. Try again later.    |
