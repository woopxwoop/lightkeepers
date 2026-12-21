# ADR-0032: One profile per server

- **Status:** Proposed
- **Decider:** repo owner
- **Enforced by:** review only

## Context

A Lightkeepers account holds one roster and one set of planner goals. Players
often have more than one Genshin account, on different servers or on the same
one. Their uploads replace each other ([ADR-0028](0028-sync-keys.md)).

## Decision

For the future; not part of the first companion release.

1. A Lightkeepers account can hold one **profile** per game server. Each has
   its own roster, inventory and planner goals. Existing data becomes the first
   profile.
2. The site has a switcher, and people without the companion can add profiles
   by hand.
3. One sync key stays enough. The companion sends the server with an upload,
   not the UID, which stays on the player's PC. It remembers the confirmed UID
   for each server and asks before a different one replaces that profile.
4. A second account on the same server uses a second Lightkeepers login.
5. Read routes for the companion, such as the overlay's
   ([ADR-0031](0031-planner-overlay.md)), say which profile they mean, so that
   adding profiles later doesn't change their shape.

## Consequences

- The companion holds one sync key, so syncing a second same-server account on
  the same PC means swapping keys.
- Rosters and goals need a profile column: a migration and
  `pnpm update-types`, both the owner's steps.
- Browser copies and conflict handling must be separated per profile. A mistake
  there can write one profile over another.
