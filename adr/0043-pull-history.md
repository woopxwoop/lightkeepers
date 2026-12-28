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
2. **Saving never loses a pull.** Rows are keyed by user, UID and pull ID, so
   importing again changes nothing. An import that disagrees with a saved pull is
   refused whole. The player can remove everything saved for one UID, after a
   confirmation that names it. Otherwise only deleting the account removes pulls.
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

7. **Pulls without IDs get made-up ones.** paimon.moe's Excel file has no pull
   IDs, and some UIGF trackers invent them. We build an 18-digit ID from the
   pull's second, its place among the banner's pulls in that second, and the
   banner. The game's have 19 digits. When a file with the real ID arrives, it
   replaces the made-up one. Pulls are matched by banner, second and item, in
   order. Files that can't be the same account's are refused: where both the
   saved pulls and the file are complete, they must hold the same pulls.
8. **The player types the UID when a file has none.** `isUid()` is the one check,
   on the page and on the server: 9 or 10 digits, no leading zero, and a server
   digit (ninth from the end) from 1 to 9. It can't show that the UID is theirs,
   so the page only names its server.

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
- We tell a tracker's invented IDs by their start: the game's begin with a time
  close to the pull's. The game doesn't document that. All 4,894 pulls in six
  published exports fit it, each ID starting from an hour before its pull to 20
  minutes after. They come from four trackers (Snap Hutao,
  genshin-wish-export, KeqingNiuza, ChiGacha), on China and Asia servers, from
  February 2021 to December 2026. None is from before version 1.3, when IDs
  began. UIGF 2.2 keeps IDs below 1612303200000000000 for trackers to make up,
  so those count as invented.
- One invented ID in a file, and none of its IDs are used. If the rule is wrong
  about a real ID, the file still imports, matched by second and item.
- Matching by second needs both files to show the same clock. A real ID next to
  a time shifted by hours is not recognised, and the import is refused or kept
  apart, never merged by guess.
- A file without IDs is sent in one piece, at most 50,000 pulls, because its
  pieces couldn't be joined for certain.
- Every pull is kept, about 100 bytes each, because pity needs the 3-stars too.
  An account can hold 100,000.
- Joining reads (rule 4) can turn an exact count into a minimum if a later
  import disagrees. It never does the reverse. Importing one of the joined
  files again restores its own read, so a retry can keep more counts exact.
- One wrong import can't be undone alone. Removing that UID's pulls and importing
  the right files again does it.
- The database test needs a Postgres. CI starts an empty one for PRs into
  `main` and for PRs that change what the test uses (`ci-database.mjs`), and
  fails without it. Elsewhere it is skipped unless `TEST_DATABASE_URL` is set.
