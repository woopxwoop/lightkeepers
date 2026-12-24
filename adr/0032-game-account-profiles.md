# ADR-0032: One game account per server

- **Status:** Proposed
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
   account, adding it if there is none. The UID stays on the player's PC. It
   asks only when the sole account has characters and no server, or when that
   PC has synced a different UID for the same server.
5. A request that names no server means the account the sign-in started with,
   whichever is the default. Once that account has a server, companion uploads
   of characters or goals that name none are refused with a request to update.
6. With several accounts, each shows its in-game profile picture, sent by the
   companion, or its server's letters until then. With one, the sign-in's own
   picture stays.

## Consequences

- One Lightkeepers sign-in covers a player's accounts on every server, but not
  two accounts on the same server. Those need separate sign-ins.
- A PC that has never synced can't tell that a login is a second account on the
  same server, so it replaces that server's roster without asking.
- Rosters, goals and achievements need a server column: migrations and
  `pnpm update-types`, both the owner's steps.
- Browser copies and conflict handling must be separated per server. A mistake
  there can write one account over another.
