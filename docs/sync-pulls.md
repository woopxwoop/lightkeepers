# Companion pull history format

Send `POST /api/sync/pulls?v=1` with `Content-Type: application/json`,
`Accept: application/json` and `Authorization: Bearer <app key>`. The
[app key](sync-connect.md) identifies the Lightkeepers account. The UID
identifies the game account. The [example upload](sync-pulls.example.json)
uses made-up pulls.

## One UID per upload

Send only the fields below. Keep the wish URL and its temporary key in memory
on the PC. Never log them or send them to Lightkeepers.

| Field            | What to send                                                                                                            |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `uid`            | Game UID as a string of 9 or 10 digits. The first digit and the ninth from the end must be nonzero.                     |
| `pulls`          | A nonempty array. Include 3-stars and 4-stars too.                                                                      |
| `pulls[].uid`    | Copy the UID from each game record. One mismatch refuses the whole upload.                                              |
| `pulls[].id`     | The game's 19-digit pull ID as a string. Never convert it to a number.                                                  |
| `pulls[].banner` | `"100"` beginner, `"200"` standard, `"301"` character (send `"301"` for `"400"`), `"302"` weapon or `"500"` Chronicled. |
| `pulls[].itemId` | Item ID as a string of 1 to 9 digits without a leading zero, or `""` if unknown.                                        |
| `pulls[].rank`   | Number of stars, 3, 4 or 5.                                                                                             |
| `pulls[].time`   | `YYYY-MM-DD HH:mm:ss` on the game server's clock. Keep the time as sent.                                                |

## Keeping counts exact

Send all pulls between the first and last on each banner. Order doesn't matter.
When splitting a read, sort by ID and repeat the last pull of each banner in
the next request. Do the same when sending new pulls after an earlier read.
Without that overlap the site may show a minimum count.

The site merges each request with earlier uploads and file imports. A real
ID replaces a matching stand-in from a file. Sending the same pulls twice
adds nothing. A refused request leaves earlier requests saved.

## Responses and limits

The server takes up to 10 MB per request in production. A Lightkeepers
account can hold 100,000 pulls across all UIDs.

| Status | Response                                                                       |
| ------ | ------------------------------------------------------------------------------ |
| 200    | `{"ok":true,"added":2}` for two new pulls. `Cache-Control: private, no-store`. |
| 400    | Invalid [format version](sync-versions.md), body or record, or too many pulls. |
| 401    | Missing or invalid app key.                                                    |
| 409    | The pulls disagree with each other or with saved history.                      |
| 410    | The format is too old. Update the app.                                         |
| 429    | Shared limit of 60 requests per minute per client IP.                          |
| 500    | Reading the app key or saving failed. Retrying is safe.                        |
