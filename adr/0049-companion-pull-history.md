# ADR-0049: The companion can add pulls for one game UID

- **Status:** Proposed
- **Decider:** repo owner
- **Enforced by:** `sync-pulls.test.ts`, `pulls-store.db.test.ts` and `desktop-api.spec.ts`

## Context

The game shows only recent wishes. A player may already have older ones in
a file. [ADR-0043](0043-pull-history.md) keeps those pulls by game UID.
The companion's other uploads leave the UID on the PC.

## Decision

An [app key](0037-edit-goals-from-the-companion.md) can add pulls through
[`POST /api/sync/pulls`](../docs/sync-pulls.md). It can't read or remove them.
Only this upload sends a game UID. Each record must carry the same UID as
the request. The wish URL and its temporary key stay on the PC.

The site saves the whole request through the file importer's `savePulls()`.
The History page remains dev-only. As with file imports, the API checks the
caller's credentials in every build.

## Consequences

Players can import a file before or after the app sends their pulls. Two
game accounts on the same server keep separate histories. The app must tell
players it sends the UID with pulls before it starts uploading them.
