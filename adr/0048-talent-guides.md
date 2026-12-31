# ADR-0048: Talent guides raise targets, never lower them

- **Status:** Proposed
- **Decider:** repo owner
- **Enforced by:** `talent-guides.test.ts`

## Context

Talent targets come from how much damage the sims lose when a talent drops
to level 1. Healing, shields and most buffs don't show up there, so Diona's
target was 1/1/1 and she counted as on track with untouched talents. Small
changes in the sims can also push a talent under the cutoff and drop its
target from 8 to 1.

## Decision

`talent-guides.json` lists each character's talents in order and marks them
main or useful. The server attaches it to the Builds summary as
`guide_priority`, so the audit, the Planner and the desktop app agree. A
main talent's target is at least 8 and a useful one's at least 6. A higher
target from the sims wins. The guides we use give an order without levels,
so the owner chose the two numbers.

The audit lists talents in the guide's order, or by what the sims measured
where there is no guide.

A character without sims enters the audit once they have a talent guide.
That also gives them a Builds page, even when the game recommends nothing.

A target is only read when a goal is created. Goals players already have
stay as they are.

## Consequences

Ascension follows the talents, so a main talent going from 1 to 8 also asks
for ascension 5. Some characters move from On track to Build next. The
Builds page still shows the sims' numbers where it has them, and the
guide's order only where it doesn't.
