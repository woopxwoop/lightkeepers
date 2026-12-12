# ADR-0017: Nav sections are the questions a player brings

- **Status:** Accepted (2026-12-11)
- **Decider:** repo owner
- **Enforced by:** review only

## Context

Lightkeepers is a meta reference that caters to your own account. The nav
didn't say so: "Tools" lumped five unrelated pages together, and Settings mixed
preferences with the player's roster and inventory.

## Decision

1. **Each nav section answers one question a player has.** Today: Endgame (what
   do I play), Account (what do I have), Planner (what do I do next).
2. **A new page joins the section whose question it answers.** If it answers
   none, it stays out of the nav and is linked from where it helps. Teams is the
   example: it documents the teams behind our calculations.
3. **A new section needs a question the others don't answer.** The list is meant
   to grow, but not into a catch-all like "Tools" or "More".
4. **Settings holds preferences, not player data.** Roster and inventory belong
   to Account.

## Consequences

- Sections are one list, `navSections` in `src/lib/ui/nav-links.ts`; everything
  that shows them reads it. How they are shown is design, not part of this ADR.
- Someone looking up a character they don't own has to think of "Account".
