# ADR-0014: One endgame board behind two routes

- **Status:** Proposed
- **Decider:** repo owner
- **Enforced by:** review only; the offer rule by `src/lib/boards/solver.test.ts`

## Context

Spiral Abyss and Stygian Onslaught answer the same question ("what do I run
in each slot with what I own?") with the same solver, but the pages have
drifted apart. `tools/abyss/+page.svelte` is 687 lines, over the ADR-0006
budget, and copies the loading / empty / retry chain and pager that Stygian
already split into `StygianSolutionBoard.svelte` (499 lines) and its children.
The two look different too: Stygian has boss art per field, while Abyss has
small enemy icons behind a toggle.

Both pages page through ranked whole-board solutions ("Solution 1 of 6").
Players can't compare solutions without paging, can't keep one slot and
change another, and get nothing until they set up a roster. A design pass
(canvas "Abyss + Stygian board redesign", option B) tried several models.
Solution chips plus a per-slot drawer turned out to be two competing ways to
change the same thing. What held up was one board per mode that opens on the
best answer, with per-slot alternatives.

Both modes need their own search landing pages: the page SSR is SEO-only,
and "spiral abyss teams" and "stygian onslaught teams" are different
searches. Each mode also has sub-pages (`summary`, `stygian/enemies/[id]`,
`infographic`).

## Decision

**Routing.** The URLs stay `/tools/abyss` and `/tools/stygian`, each with its
own title, meta and SSR. Both route files are thin (about 15 lines) and render
one `EndgameBoard` component with `mode="abyss" | "stygian"`. Don't use one
URL with `?mode=`, and don't use a `[mode]` param route. A mode tab at the top
switches between the two routes by client navigation. `ensureStaticBoards()`
already loads both boards, so the switch is instant.

**Mode descriptions.** What differs per mode is data, not a second page: the
slots (two halves vs three fields), labels, the solver call, the slot card's
art (chamber strip vs boss hero), and extras (Abyss blessing; Stygian
difficulty, clear times, videos). They live in one description per mode in
`src/lib/boards/`, next to `board-solutions.ts`. Markup and state stay in
`EndgameBoard` and its children.

**Interaction: build your board.**

- The page opens on the solver's best board. There is no solution list or
  pager.
- A slot with valid alternatives shows "Other teams · N". On desktop it opens
  a tray inside that slot's card. On a phone it opens a bottom sheet. Both
  list every valid team at once, best first.
- Picking a team pins that slot and re-solves the others. Slots that changed
  are marked "Adjusted", with a ring on the characters that moved in. The
  pinned slot is marked "Your pick". Reset appears only after a change.

**Offer rule.** A team is listed for a slot only if, with that team pinned,
the solver still fills every other slot with fully owned teams at or above
`MIN_SLOT_RATE`. One pinned solve per candidate gives both the yes/no and the
knock-on tag ("Changes F1"). Unowned teams are never offered, unless the best
board itself already needs a missing character (the existing fallback). A
slot with no valid alternative shows no link.

## Consequences

- **Less code to maintain:** one board, one loading / empty / retry chain, one
  pager-free surface. The Abyss page drops back under the ADR-0006 budget.
- **New mode-specific behaviour** goes into the mode description, not into a
  third page, in line with ADR-0002.
- **New solver work:** a pinned-slot entry point for both modes, plus up to
  about 20 pinned solves per slot to build each list, memoized like today's
  solves. Tests in `solver.test.ts` cover the offer rule and the re-solve.
- **Lost: browsing alternate whole boards.** Players who browsed "Solution
  3" now get there by pinning a slot. The data behind the old pager is still
  computed and could come back as a "More boards" view if it's missed.
- **The phone bottom sheet needs a new placement in `ModalSheet`** (ADR-0005),
  not a second modal shell.
- **Controls follow ADR-0012:** neutral fills, with cream fill for "In use" and
  "Your pick". Gold is reserved for the no-roster "Set up roster" CTA.
- Not decided here: the no-roster default board (most-used teams with a setup
  prompt). It is compatible, but it is its own change.
