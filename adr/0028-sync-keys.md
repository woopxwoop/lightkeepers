# ADR-0028: The companion uses an app key for game data and goals

- **Status:** Proposed
- **Decider:** repo owner
- **Enforced by:** `app-keys.test.ts`, `capture-upload.test.ts`,
  `goals-from-roster.fuzz.test.ts` and `tests/settings.spec.ts`

## Context

A desktop app that reads the game's data needs to update a player's roster
while they play. A browser session (Google / Discord) can do everything the player can, including deleting the account.

## Decision

The player [connects the app in the browser](../docs/sync-connect.md).
Each computer gets its own **app key**. The site stores only the key's SHA-256
hash in `app_keys` ([ADR-0037](0037-edit-goals-from-the-companion.md)).

On 2026-12-23 the owner decided to remove pasted keys. They never reached production.

- Only routes under `/api/sync/` accept the key. The app can upload a capture
  (`POST /api/sync/upload`), [battle records](0034-battle-records-and-usage.md)
  (`POST /api/sync/battle-records`) and [materials](0045-companion-sends-materials.md)
  (`POST /api/sync/materials`), read the player's game data, read and edit
  [planner goals](0031-planner-overlay.md), and disconnect itself. The key
  never becomes a session or reveals an email address or sign-in provider.
- The body is a GOOD file with `characters`, `weapons` and `artifacts`, all
  three required, and a number it can't read refuses the upload rather than
  saving a default over real levels. It can also hold `achievements`: which are
  finished, when, and progress on the rest. Without them the stored ones stay,
  because a missing list means the game didn't send it. Every other key is
  ignored and never stored.
- Achievements have their own table, `user_achievements`. Only the upload writes
  it, so the newest upload replaces the row without a revision check.
- The upload is a full capture, so it runs the same import as the site: what
  the game knows (ownership, levels, talents, constellations, gear) replaces
  the stored copy. Characters the site doesn't list keep their stored entry.
  Character goals in the planner start from the new levels: starts only go
  up, and a target moves only when the level has passed it. Reached goals stay
  until the player clears them. An import in Settings does the same.
- Weapon goals move the same way, but only when it is certain which copy the
  goal is for. The player has exactly one copy of the weapon, and no other goal
  raises that weapon through the same levels. A goal from level 1 is left alone
  when the copy is already level 90, because the planner starts a goal there
  when it is for a second copy. If the weapon catalog can't be loaded, weapon
  goals wait for the next upload.
- It writes through the account document's compare-and-swap, so every upload
  that changes something moves `rev`. A tab with no unsaved edits takes the new
  copy on its next read; a tab with unsaved edits asks which to keep, unless
  only gear moved and the tab has no gear of its own to send. An upload that changes nothing writes nothing.

## Consequences

- A leaked key lets someone read one player's game data and overwrite their
  roster and latest battle records, and edit their goals until it is revoked. It can't sign in or show
  whose account it is.
  Revoking refuses every later request; an upload already accepted at that
  moment still finishes.
- Disconnecting one computer leaves the others connected.
- Levels set by hand on the site for characters in the game are replaced by the
  next upload. That is intended: the game is right about them.
- Two game accounts uploading to one Lightkeepers account overwrite each other.
- Production accepts request bodies up to 10 MB (`BODY_SIZE_LIMIT`), matching
  the GOOD import's own limit. The default of 512 KB is smaller than a large
  inventory.
