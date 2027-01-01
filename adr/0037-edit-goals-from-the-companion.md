# ADR-0037: The companion can edit planner goals

- **Status:** Accepted (2026-12-22)
- **Decider:** repo owner
- **Enforced by:** `goal-edit.test.ts`, with seeded edits and saves in any order,
  `goals.fuzz.test.ts` and `app-keys.test.ts`
  ([ADR-0035](0035-prove-logic-changes.md))

**2026-12-23:** The owner removed pasted keys. Rule 4 no longer applies.

**2027-01-01:** The owner decided that the app saves the site's last goals answer, and
when it was read, in its data folder. Goals and materials then still show when the site
can't be reached, also after a restart. The file never holds the key and is only for the
connected account: the app deletes it when the player disconnects, when the site refuses
the key and when the key changes. Goals are still never logged, and rule 10 still holds.

## Context

The companion shows planner goals but can't change them
([ADR-0031](0031-planner-overlay.md)). Its sync key may only upload and read
game data ([ADR-0028](0028-sync-keys.md)), and the player has to paste it in. A
website session would allow edits, but it can also delete the account.

The site saves goals as one list and merges two copies when both changed. The
app keeps no saved copy to merge from.

## Decision

**Permission**

1. **The app connects through the browser.** The player presses Connect, signs
   in on the site if needed, sees which account it is and presses Allow. The
   browser hands the app a one-time code on `127.0.0.1`, and the app exchanges
   it for a key. The code expires within minutes and only works for the app
   that asked (PKCE).
2. That key does what a sync key does and can also **edit goals**. It is still
   accepted only under `/api/sync/`, is never a session, and only its hash is
   stored.
3. Each PC gets its own key. Settings lists them, and each can be revoked.
4. Pasted keys keep working but can't edit goals. No existing key gains power.

**Edits**

5. The app sends **one change at a time**, never the list: add a goal, set its
   target, star or unstar it, or remove it. The server applies it to the
   current list and tries again if another save got there first.
6. Different parts of a goal never conflict: a star set in the app and a target
   set on the site both stay. For the same part, the last save wins, as on the
   site.
7. Changing a goal that was removed elsewhere does nothing, and the app says it
   is gone. Removing it again succeeds.
8. The app makes the ID of a goal it adds, so sending an add twice makes one
   goal. An add past the 100-goal limit is refused.
9. The site checks every change. It sets the start of a new goal and keeps
   targets from falling below starts, by the planner's own rules.
10. **No offline edits.** Without the site, the controls are off. A change
    queued for later could undo a newer one.

`GET /api/sync/goals` also returns each goal's start and target. Goals are never
logged, and the app still doesn't save them.

## Consequences

- A leaked app key can also change or remove goals until it is revoked. It
  still can't sign in or show whose account it is.
- ADR-0028's limits still hold for pasted keys: one per account, and it changes
  nothing except through uploads.
- Several keys per account need a migration and `pnpm update-types`, both the
  owner's steps. Goal storage doesn't change.
- An open site tab picks up app edits on its next read. If it has unsaved edits
  to a goal the app removed, saving brings that goal back, as between two tabs
  today.
- With profiles ([ADR-0032](0032-game-account-profiles.md)), an edit names its
  profile.
- Not included: editing the roster or teams from the app.
