# ADR-0042: The ignored list saves itself and leaves with the account

- **Status:** Proposed
- **Decider:** repo owner
- **Enforced by:** `src/lib/app/ignored-sync.fuzz.test.ts`,
  `src/lib/app/ignored-sync.test.ts`

## Context

Players can ignore a character in the Build Audit, and the list follows their
account. It uses the same synced document as the roster and planner goals, but
two of those documents' habits don't fit it:

- They send only when the player presses Save. Ignoring someone has no Save
  button.
- They keep an account's copy in the browser after signing out. The owner wants
  none of this list left behind.

## Decision

- The list has its own table, `user_audit_ignored`, and its own document,
  `ignoredSync()`. It isn't part of the roster, because imports and app uploads
  rebuild every roster entry.
- Changes from two devices are both kept, character by character. The player is
  never asked which copy to use.
- Whatever a read leaves unsent is sent right away. After a failed save, the
  audit page says so and offers to try again.
- Signing out removes the account's copy from the browser. Unsent changes are
  tried once more first. If that fails, the player is asked before signing out.
  Every sign-out button calls `signOut()` (`app/sign-out.ts`).
- If a session ends without the player signing out, a copy with unsent changes
  stays until they sign back in. Any other copy is removed.

## Consequences

- The roster and goals keep working as before.
- A signed-in player's browser makes one more small request per page load and
  each time they return to the tab.
- As with the roster and goals, a save whose reply is lost can bring back a
  change undone meanwhile in another tab, or after another device saved.
