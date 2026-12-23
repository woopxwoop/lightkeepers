# ADR-0028: Companion apps use a sync key to upload and read game data

- **Status:** Proposed
- **Decider:** repo owner
- **Enforced by:** review only; `sync-keys.test.ts` and `capture-upload.test.ts`
  cover the behavior

## Context

A desktop app that reads the game's data needs to update a player's roster
while they play. The site only knows browser sessions (Google / Discord), and a
session can do everything the player can, including deleting the account.

## Decision

A signed-in player creates one **sync key** in Settings. It is shown once and
only its SHA-256 is stored (`sync_keys`). Creating another replaces it;
revoking deletes it.

- A key is accepted only under `/api/sync/`: `POST /api/sync/upload`,
  `POST /api/sync/battle-records` ([ADR-0034](0034-battle-records-and-usage.md)), and
  `GET` routes that return that player's game data (roster, planner goals and
  materials). It never becomes a session, returns no account details such as
  an email or sign-in provider, and changes nothing except through those uploads.
  The planner overlay's `GET /api/sync/goals` is the first read route
  ([ADR-0031](0031-planner-overlay.md)).
- This is the pasted key. [ADR-0037](0037-edit-goals-from-the-companion.md)
  adds app keys, made by connecting in the browser: one per PC, and they can
  also edit planner goals. Not built yet.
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
- It writes through the account document's compare-and-swap, so every upload
  that changes something moves `rev`. A tab with no unsaved edits takes the new
  copy on its next read; a tab with unsaved edits asks which to keep, unless
  only gear moved and the tab has no gear of its own to send. An upload that changes nothing writes nothing.

## Consequences

- A leaked key lets someone read one player's game data and overwrite their
  roster and latest battle records until it is revoked. It can't sign in or show
  whose account it is.
  Revoking refuses every later request; an upload already accepted at that
  moment still finishes.
- One pasted key per account: a second computer uses the same key, or replaces
  it.
- Levels set by hand on the site for characters in the game are replaced by the
  next upload. That is intended: the game is right about them.
- Two game accounts uploading to one Lightkeepers account overwrite each other.
- Production accepts request bodies up to 10 MB (`BODY_SIZE_LIMIT`), matching
  the GOOD import's own limit. The default of 512 KB is smaller than a large
  inventory.
