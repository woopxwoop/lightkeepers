# ADR-0040: Show Stygian bosses when their cycle opens

- **Status:** Accepted (2026-12-24)
- **Decider:** repo owner
- **Enforced by:** review, live-stygian.test.ts, solver.fuzz.test.ts and stygian.spec.ts

## Context

YSHelper can take days to publish usage. The game already lists the three
bosses, and videos from earlier cycles can show how to beat returning bosses.
Creating a usage version early would leave Pulls and Summary with empty teams.

## Decision

The game schedule decides which cycle is live. While it is ahead of the
latest measured cycle, only the Stygian board uses it. Usage is optional.
The board matches Fearless clears by enemy ID across cycles and keeps the
player's saved mode for when usage arrives.

Fill as many fields as possible without sharing characters. State the gaps.
"No clears yet" means nobody has a usable four-character clear for that boss.
A roster or team conflict gets a separate message.

Video clears keeps these partial boards and messages after usage arrives, so a
new boss without clears doesn't hide the other two teams. It still applies the
usage filters then. Usage rate and Balanced keep requiring a full board.

## Consequences

The live board can show fewer than three teams. Its swaps preserve coverage.
The other pages and the companion keep using the latest measured version.
If the schedule or clear availability cannot be read, log the failure and
keep the measured board. A failed roster lookup leaves the bosses visible
and lets the player retry.
