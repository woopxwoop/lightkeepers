# ADR-0032: One profile per game account

- **Status:** Proposed
- **Decider:** repo owner
- **Enforced by:** review only

## Context

A Lightkeepers account holds one roster and one set of planner goals. Players
often have more than one Genshin account, on different servers or on the same
one. Their uploads replace each other ([ADR-0028](0028-sync-keys.md)).

## Decision

For the future; not part of the first companion release.

1. A Lightkeepers account can hold one **profile** per game account, including
   several on the same server. Each has its own server, roster, inventory and
   planner goals. Existing data becomes the first profile.
2. The site has a switcher, and people without the companion can add profiles
   by hand.
3. The site gives each profile an ID. The companion sends that ID and the
   server with an upload, not the UID, which stays on the player's PC. It
   remembers which UID goes with which profile and switches at login.
4. A UID the companion hasn't seen gets a new profile without asking if the
   account has none on that server. Otherwise the companion asks whether to add
   a profile or use an existing one. It never replaces one without asking.
5. Read routes for the companion, such as the overlay's
   ([ADR-0031](0031-planner-overlay.md)), say which profile they mean, so that
   adding profiles later doesn't change their shape.

## Consequences

- One Lightkeepers login covers all of a player's game accounts.
- A second PC doesn't know which UID goes with which profile, so it asks once
  for each game account that already has a profile on its server.
- Rosters and goals need a profile column: a migration and
  `pnpm update-types`, both the owner's steps.
- Browser copies and conflict handling must be separated per profile. A mistake
  there can write one profile over another.
