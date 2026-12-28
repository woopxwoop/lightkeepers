# ADR-0043: Pull history

- **Status:** Proposed
- **Decider:** repo owner
- **Enforced by:** `pulls.fuzz.test.ts`, `pulls-store.test.ts` and
  `pulls-store.db.test.ts`; the UID wording by review only

## Context

The game shows only recent wishes, so players keep their history in tracker
files (UIGF). We want to show pity and past 5-stars from it.

Pull IDs are unique within one game UID, and files are per UID. The site has
never stored a UID ([ADR-0034](0034-battle-records-and-usage.md),
[ADR-0036](0036-battle-teams-from-the-game.md)).
[ADR-0032](0032-game-account-profiles.md) allows it for game accounts, but only
as later work.

## Decision

1. **The UID is stored with pulls**, and only there. The owner agreed on
   2026-12-27. Battle records still hold none. Only the signed-in owner gets it
   back; it is never logged or shared.
2. **Saving only adds.** Rows are keyed by user, UID and pull ID, so importing
   again changes nothing. Only deleting the account removes a pull. An import
   that disagrees with a saved pull is refused whole.
3. **Counts say what they know.** Next to the pulls we store reads: from which
   pull to which, and how many it held. While a read held every saved pull in
   its span, pity inside it is exact. Otherwise it is a minimum ("40+").
4. **Reads that can no longer count are deleted.** Pulls are never removed, so a
   read that missed one stays wrong. Past 100 reads on a banner, overlapping
   ones are joined.
5. **The wish URL and its key never reach the site.** They work like a password
   for about a day. `/api/pulls` has no field for them, refuses fields it doesn't
   know, and checks the rest against strict patterns. Files are read in the
   browser.
6. **One save per user at a time**, in a transaction on the direct pool. Later
   ones wait before taking a connection, because sign-in uses the same pool.
   PostgREST has no rights on either table, the service role included. Database
   errors are logged by code only, because the full text repeats the row.

## Consequences

- The import dialog says the UID and pulls are saved to the account. "What stays
  on my PC?" on the app page says a UID stays on the PC unless pulls are
  imported.
- A big file is sent in pieces, because the server takes 10 MB a request. Each
  piece repeats the last pull of every banner sent before it, so rule 3 still
  finds the counts exact. The page checks the whole import against the saved
  pulls before the first piece, because the server can only refuse a piece.
  If another tab saves a conflicting pull between that check and the last piece,
  the earlier pieces stay saved.
- Some trackers make up pull IDs. Such a pull would be saved twice once its real
  ID arrives, so these files are refused. The game's IDs start with a time close
  to the pull's. That comes from a few published files, not from a rule the game
  documents.
- Every pull is kept, about 100 bytes each, because pity needs the 3-stars too.
  An account can hold 100,000.
- Joining reads (rule 4) can turn an exact count into a minimum if a later
  import disagrees. It never does the reverse. Importing one of the joined
  files again restores its own read, so a retry can keep more counts exact.
- An import with a wrong pull can't be undone except by deleting the account.
- The database test needs a Postgres. CI starts an empty one for PRs into
  `main` and for PRs that change what the test uses (`ci-database.mjs`), and
  fails without it. Elsewhere it is skipped unless `TEST_DATABASE_URL` is set.
