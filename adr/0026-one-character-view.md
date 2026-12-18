# ADR-0026: One character view, in the drawer and on its own page

- **Status:** Proposed
- **Decider:** repo owner
- **Enforced by:** review only

## Context

A character had two designs: the Characters drawer (You, Builds, Teams & usage,
Kit) and an older full page with its own header, side tabs, and separate Teams
and Analytics tabs. Simulated teams existed only on the old page, the player's
own build only in the drawer, and links from boards opened the old one.

## Decision

- `CharacterPane.svelte` is the only character view. The drawer passes
  `onclose`; `/characters/[slug]` passes server-loaded data and shows it full
  width. A new character feature goes in the pane.
- The full page stays for direct links and search engines.
- Links inside the site open the drawer, through `characterHref()`
  (`characters/character-href.ts`).
- Teams & usage has three views: Stygian, Abyss and Simulated. Simulated teams
  rank at their baseline or at one cost, on standard talents and weapon levels
  only.

## Consequences

- Every change shows up in both places, and both need a look.
- The full page carries the roster draft and save bar, because it has the You
  tab.
- Following a link from a board lands on the Characters page with the drawer
  open; Back returns to the board.
