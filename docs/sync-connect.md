# Connecting the companion app

How the app gets its own key through the browser (ADR-0037). It follows OAuth's
flow for desktop apps, with PKCE.

1. The app makes two random 32-byte values, `verifier` and `state`, in base64url
   without padding (43 characters). `challenge` is the SHA-256 of the
   `verifier` text, in the same encoding.
2. It listens on a free port of `127.0.0.1` and opens
   `/connect?port=…&state=…&challenge=…&name=…` in the browser. `name` is
   optional, and the player can change it.
3. The browser returns to `http://127.0.0.1:<port>/` with `state` and either
   `code` or `error=denied`. The app ignores a request with another `state`.
4. The app sends `POST /api/sync/app` with `{ "code", "verifier" }` and gets
   `{ "key" }`. This is the only response that contains the key.

A code works once, for five minutes, and a newer one replaces it. An account can
connect 10 computers.

Send `Authorization: Bearer <app key>` on uploads, reads and goal edits. To
disconnect, send `DELETE /api/sync/app` with it and
`Content-Type: application/json`. Without that type the site takes it for a
form from another site and answers 403.

| Status | Response                                                                                        |
| ------ | ----------------------------------------------------------------------------------------------- |
| 200    | `{ "key" }`, or `{ "ok": true }` for `DELETE`.                                                  |
| 400    | JSON `message`: malformed, or the code is unknown, used, expired or another app's. Start again. |
| 401    | `DELETE` without an app key.                                                                    |
| 410    | `POST` only. [Format too old](sync-versions.md). Update the app.                                |
| 429    | Over 60 requests a minute from one address.                                                     |
