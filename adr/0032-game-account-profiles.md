# ADR-0032: One game account per server

- **Status:** Accepted (2026-12-24)
- **Decider:** repo owner
- **Enforced by:** review only

## Context

A Lightkeepers sign-in holds one roster and one set of planner goals. Players
often have a Genshin account on more than one server. Their uploads replace
each other ([ADR-0028](0028-sync-keys.md)).

## Decision

For the future; not part of the first companion release. The plan is
[`docs/tasks/account-profiles.md`](../docs/tasks/account-profiles.md).

1. A sign-in starts with one game account, with no server. Existing data
   becomes it. One account is always the **default**, the one that opens first.
   The player can change which, and can't delete the default.
2. Players can add accounts under the same sign-in, one for each game server:
   America, Europe, Asia, and TW/HK/MO. Adding the first extra one also marks
   the original with its server. This works without the companion.
3. Each account has its own roster, inventory, planner goals, achievements and
   battle records. Consent to share battle records and connected computers
   belong to the sign-in.
4. The companion reads the server from the UID and syncs to that server's
   account, adding it if there is none. The site keeps the UID with the
   account, null until the companion sends it. If a login's UID differs from
   the saved one, nothing is saved until the player confirms. The companion
   also asks when the sole account has characters and no server.
5. A request that names no server means the account the sign-in started with,
   whichever is the default. Once that account has a server, companion uploads
   of characters or goals that name none are refused with a request to update.
6. With several accounts, each shows its in-game profile picture, sent by the
   companion, or its server's letters until then. With one, the sign-in's own
   picture stays.

## Consequences

- One Lightkeepers sign-in covers a player's accounts on every server, but not
  two accounts on the same server. Those need separate sign-ins.
- The site stores UIDs, which [ADR-0034](0034-battle-records-and-usage.md) and
  [ADR-0036](0036-battle-teams-from-the-game.md) rule out. This
  changes that rule for game accounts only: battle records still hold none.
  What players are told about UIDs must change before the companion sends one.
- An account made by hand has no UID, so the first login on its server is taken
  as that account without asking.
- Rosters, goals and achievements need a server column: migrations and
  `pnpm update-types`, both the owner's steps.
- Browser copies and conflict handling must be separated per server. A mistake
  there can write one account over another.
