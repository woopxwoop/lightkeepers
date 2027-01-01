# ADR-0050: Weapon guides stay apart from simmed weapons

- **Status:** Accepted (2026-12-31)
- **Decider:** repo owner
- **Enforced by:** `weapon-guides.test.ts` and the static data rule in `architecture-rules.ts`

## Context

New characters have no sims, so Builds showed no weapons for them. The audit
takes a non-empty `weapons` list as "we have sims" and then passes any
artifact set, so guide weapons can't simply be added to it.

## Decision

Keep hand-written weapons in `weapon-guides.json`, best first, with
`fallback` on the usable but less recommended ones. The server attaches them
to the Builds summary as `guide_weapons`. Only `weaponPicks()` merges the two
lists, for display. Simmed weapons keep their order. A guide weapon they lack
goes right after the nearest better guide weapon they have, or first without
one.

**Usable stays usable (Accepted, owner, 2026-12-31).** A weapon the guide
marks `fallback` goes under "Also usable" even when we simmed it.

**List length (Accepted, owner, 2026-12-31).** Aim for about 10 weapons for
supports and 15 for damage dealers.

## Consequences

Builds and the desktop app show weapons for characters without sims. The
audit still doesn't grade weapons, and its results don't change.
